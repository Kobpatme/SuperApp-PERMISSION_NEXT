import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, type SQL, type Table } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { attributionReferences } from "@/lib/deletion-reference-guard";

/**
 * Action-level tests for the Core administration guards.
 *
 * The pure predicates in `@/lib/admin-privilege-guard` are covered separately; what
 * these tests prove is that each *call site* actually reaches the guard, returns the
 * guard's Thai message instead of a generic failure, and records a `.rejected` audit
 * row — a rejected escalation attempt must never be silent.
 */

type Row = Record<string, unknown>;
type Audit = { actorId?: string; moduleId: string; action: string; entityType: string; entityId?: string; before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null; metadata?: Record<string, unknown> };
type Write = { kind: string; table: string; values?: unknown; where?: unknown };
type SelectStep = { table: string; rows: Row[] };

const mocks = vi.hoisted(() => ({
  db: null as unknown,
  script: [] as SelectStep[],
  cursor: 0,
  writes: [] as Write[],
  audits: [] as Audit[],
  revokes: [] as { userId: string; reason: string }[],
  returning: [] as Row[],
  events: [] as { kind: string; table?: string; sql?: string; params?: unknown[] }[],
  executeResults: [] as Row[],
  tablePrivilegeAllowed: true,
  access: null as unknown,
}));

vi.mock("@/db", () => ({
  getDb: () => {
    if (!mocks.db) throw new Error("fake db not installed");
    return mocks.db;
  },
}));

vi.mock("@/lib/access", () => ({ getIdentityAccessContext: async () => mocks.access }));

vi.mock("@/lib/material-change", () => ({
  runMaterialChange: async (change: { audit: Audit }, mutate: (tx: unknown) => Promise<unknown>) => {
    mocks.audits.push(change.audit);
    return mutate(mocks.db);
  },
}));

vi.mock("@/lib/auth-session-service", () => ({
  revokeUserSessions: async (_tx: unknown, userId: string, reason: string) => { mocks.revokes.push({ userId, reason }); },
}));

vi.mock("@/lib/notifications", () => ({ createNotification: async () => undefined }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@node-rs/argon2", () => ({ hash: async () => "argon2-hash" }));

class QueryBuilder implements PromiseLike<Row[]> {
  private table = "";
  private whereClause: unknown;
  private valuesToWrite: unknown;

  constructor(private readonly kind: "select" | "insert" | "update" | "delete" | "execute", target?: Table, private readonly statement?: unknown) {
    if (target) this.table = getTableName(target);
  }

  from(table: Table) { this.table = getTableName(table); return this; }
  innerJoin() { return this; }
  leftJoin() { return this; }
  where(clause: unknown) { this.whereClause = clause; return this; }
  for() { return this; }
  limit() { return this; }
  groupBy() { return this; }
  orderBy() { return this; }
  set(values: unknown) { this.valuesToWrite = values; return this; }
  values(values: unknown) { this.valuesToWrite = values; return this; }
  returning() { return this; }

  private settle(): Row[] {
    if (this.kind === "select") {
      mocks.events.push({ kind: "select", table: this.table });
      const step = mocks.script[mocks.cursor];
      mocks.cursor += 1;
      if (!step) throw new Error(`unexpected select #${mocks.cursor}`);
      if (step.table !== this.table) throw new Error(`select #${mocks.cursor}: scripted ${step.table} but queried ${this.table}`);
      return step.rows;
    }
    mocks.writes.push({ kind: this.kind, table: this.table, values: this.valuesToWrite, where: this.whereClause ?? this.statement });
    const query = this.kind === "execute" ? sqlQuery(this.statement) : undefined;
    mocks.events.push({ kind: this.kind, table: this.table, sql: query?.sql, params: query?.params });
    if (this.kind === "execute" && query?.sql.includes("count(distinct ura.user_id)")) return mocks.executeResults;
    if (this.kind === "execute" && query?.sql.includes("permanent_delete_attribution_references")) {
      const parent = String(query.params?.[0]);
      return (attributionReferences[parent as keyof typeof attributionReferences] ?? []).map(({ table, column }) => ({ table_name: table, column_name: column, count: 0 }));
    }
    if (this.kind === "execute" && query?.sql.includes("has_table_privilege")) return [{ allowed: mocks.tablePrivilegeAllowed }];
    return this.kind === "insert" ? mocks.returning : [];
  }

  then<TResult1 = Row[], TResult2 = never>(
    onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    try {
      return Promise.resolve(this.settle()).then(onfulfilled, onrejected);
    } catch (error) {
      return Promise.reject(error).then(onfulfilled, onrejected) as Promise<TResult1 | TResult2>;
    }
  }
}

function install(script: SelectStep[]) {
  mocks.script = script;
  mocks.cursor = 0;
  mocks.writes = [];
  mocks.audits = [];
  mocks.revokes = [];
  mocks.returning = [];
  mocks.events = [];
  mocks.executeResults = [];
  mocks.tablePrivilegeAllowed = true;
  mocks.db = {
    select: () => new QueryBuilder("select"),
    insert: (table: Table) => new QueryBuilder("insert", table),
    update: (table: Table) => new QueryBuilder("update", table),
    delete: (table: Table) => new QueryBuilder("delete", table),
    execute: (statement?: unknown) => new QueryBuilder("execute", undefined, statement),
    transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback(mocks.db),
  };
}

function grant(permission: string, scope: "OWN" | "TEAM" | "SELECTED_TEAMS" | "ALL", selectedTeamId?: string) {
  return { permission, scope, selectedTeamId };
}

function actorAccess(input: { grants: ReturnType<typeof grant>[]; isPlatformAdmin?: boolean; userId?: string; teamIds?: string[] }) {
  const userId = input.userId ?? ACTOR_ID;
  return {
    userId, email: "actor@example.test", displayName: "Actor", role: input.isPlatformAdmin ? "admin" : "manager",
    permissions: input.grants.map((item) => item.permission), passwordChangeRequired: false, isDevelopmentSession: false,
    isPlatformAdmin: Boolean(input.isPlatformAdmin),
    subject: { userId, teamIds: input.teamIds ?? [], grants: input.grants, isPlatformAdmin: Boolean(input.isPlatformAdmin) },
  };
}

function form(entries: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    if (Array.isArray(value)) for (const item of value) data.append(key, item);
    else data.set(key, value);
  }
  return data;
}

function rejectedAudits(action: string) {
  return mocks.audits.filter((audit) => audit.action === `${action}.rejected`);
}

function sqlText(where: unknown) {
  return sqlQuery(where).sql;
}

function sqlQuery(where: unknown) {
  return new PgDialect().sqlToQuery(where as SQL);
}

const ACTOR_ID = "11111111-1111-4111-8111-111111111111";
const TARGET_ID = "22222222-2222-4222-8222-222222222222";
const POSITION_ID = "33333333-3333-4333-8333-333333333333";
const ROLE_ID = "44444444-4444-4444-8444-444444444444";
const OTHER_ROLE_ID = "55555555-5555-4555-8555-555555555555";
const TEAM_ID = "66666666-6666-4666-8666-666666666666";
const VALID_PASSWORD = "Temporary123!password";

beforeEach(() => {
  install([]);
  mocks.access = null;
});

describe("F1: grants to another account are scope-contained", () => {
  it("updateUserAccessAction refuses to widen a capability beyond the actor's own scope", async () => {
    const { updateUserAccessAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "TEAM")],
      isPlatformAdmin: false });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "TEAM", roleCode: "viewer" }] },
      { table: "teams", rows: [{ id: TEAM_ID }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
      { table: "profiles", rows: [{ email: "target@example.test", displayName: "Target", employeeCode: null, status: "active",
        positionId: POSITION_ID, teamId: TEAM_ID, roleCode: "viewer", assignmentRoleId: ROLE_ID }] },
      { table: "user_role_assignments", rows: [{ roleCode: "viewer", capability: "work.task.read" }] },
    ]);
    const result = await updateUserAccessAction({ ok: false, message: "" }, form({
      userId: TARGET_ID, displayName: "Target", email: "target@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: TEAM_ID, status: "active", scopeType: "ALL",
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ขอบเขตข้อมูล");
    expect(result.message).toContain("ALL");
    const audits = rejectedAudits("user.access.update");
    expect(audits).toHaveLength(1);
    expect(audits[0].metadata).toMatchObject({ reasonCode: "SCOPE_NOT_CONTAINED" });
    expect(mocks.writes.some((write) => write.table === "user_role_assignments" && write.kind === "insert")).toBe(false);
  });

  it("createUserAction refuses to mint an account whose position exceeds the actor's scope", async () => {
    const { createUserAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "TEAM")] });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "ALL", isActive: true }] },
      { table: "roles", rows: [{ code: "viewer" }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
    ]);
    const result = await createUserAction({ ok: false, message: "" }, form({
      displayName: "Puppet", email: "puppet@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: "", password: VALID_PASSWORD,
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ขอบเขตข้อมูล");
    expect(rejectedAudits("user.create")[0].metadata).toMatchObject({ reasonCode: "SCOPE_NOT_CONTAINED" });
    expect(mocks.writes.filter((write) => write.kind === "insert")).toHaveLength(0);
  });
});

describe("G5: direct selected-team mutation containment", () => {
  it("rejects a peer-team request with no mutation side effects", async () => {
    const { updateUserAccessAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "SELECTED_TEAMS", TEAM_ID)] });
    const peerTeamId = "77777777-7777-4777-8777-777777777777";
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "SELECTED_TEAMS", roleCode: "viewer" }] },
      { table: "position_selected_teams", rows: [{ teamId: TEAM_ID }] },
      { table: "teams", rows: [{ id: peerTeamId }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
      { table: "profiles", rows: [{ email: "target@example.test", displayName: "Target", employeeCode: null, status: "active",
        positionId: POSITION_ID, teamId: null, roleCode: "viewer", assignmentRoleId: ROLE_ID }] },
      { table: "user_role_assignments", rows: [] },
    ]);
    const result = await updateUserAccessAction({ ok: false, message: "" }, form({
      userId: TARGET_ID, displayName: "Target", email: "target@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: "", status: "active", scopeType: "SELECTED_TEAMS", selectedTeamId: peerTeamId,
    }));
    expect(result.ok).toBe(false);
    expect(rejectedAudits("user.access.update")[0].metadata).toMatchObject({ reasonCode: "SELECTED_TEAMS_NOT_CONTAINED" });
    expect(mocks.writes).toHaveLength(0);
    expect(mocks.revokes).toHaveLength(0);
  });
});

describe("F2: platform_admin cannot be reached through a position or a new account", () => {
  it("updatePositionAction requires the typed position code before a position becomes platform_admin", async () => {
    const { updatePositionAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.position.manage", "ALL")], isPlatformAdmin: true });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, code: "head_of_ops", name: "Head of Ops", roleId: OTHER_ROLE_ID,
        scopeType: "OWN", isActive: true }] },
      { table: "roles", rows: [{ id: ROLE_ID, code: "platform_admin" }] },
      { table: "role_permissions", rows: [] },
      { table: "roles", rows: [{ code: "operations_manager" }] },
      { table: "profiles", rows: [{ userId: TARGET_ID }] },
    ]);
    const result = await updatePositionAction({ ok: false, message: "" }, form({
      positionId: POSITION_ID, name: "Head of Ops", roleId: ROLE_ID, scopeType: "OWN", reason: "ยกระดับตำแหน่งผู้ดูแลระบบ",
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ยืนยัน");
    const audits = rejectedAudits("position.update");
    expect(audits[0].metadata).toMatchObject({ reasonCode: "PRIVILEGED_CONFIRM_REQUIRED", affectedUserIds: [TARGET_ID] });
    expect(mocks.revokes).toHaveLength(0);
  });

  it("updatePositionAction revokes every holder's session once the swap is confirmed", async () => {
    const { updatePositionAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.position.manage", "ALL")], isPlatformAdmin: true });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, code: "head_of_ops", name: "Head of Ops", roleId: OTHER_ROLE_ID,
        scopeType: "OWN", isActive: true }] },
      { table: "roles", rows: [{ id: ROLE_ID, code: "platform_admin" }] },
      { table: "role_permissions", rows: [] },
      { table: "roles", rows: [{ code: "operations_manager" }] },
      { table: "profiles", rows: [{ userId: TARGET_ID }] },
      { table: "user_role_assignments", rows: [{ id: "assignment-old", userId: TARGET_ID, roleId: OTHER_ROLE_ID,
        source: "position", roleCode: "operations_manager" }] },
      { table: "position_selected_teams", rows: [] },
      { table: "positions", rows: [{ id: POSITION_ID }] },
    ]);
    mocks.returning = [{ id: "assignment-new" }];
    const result = await updatePositionAction({ ok: false, message: "" }, form({
      positionId: POSITION_ID, name: "Head of Ops", roleId: ROLE_ID, scopeType: "OWN",
      confirmEmail: "head_of_ops", reason: "ยกระดับตำแหน่งผู้ดูแลระบบ",
    }));
    expect(result.ok).toBe(true);
    expect(mocks.revokes.map((item) => item.userId)).toEqual([TARGET_ID]);
    expect(mocks.audits.find((audit) => audit.action === "position.update")?.metadata)
      .toMatchObject({ affectedUserIds: [TARGET_ID], sessionsRevoked: true });
    // The grant is real only if the holder's membership of the new role is written.
    const granted = mocks.writes.find((write) => write.kind === "insert" && write.table === "user_role_assignments");
    expect(granted?.values).toMatchObject({ userId: TARGET_ID, roleId: ROLE_ID, source: "position" });
    expect(result.message).toContain("ได้รับสิทธิ์ผู้ดูแลระบบสูงสุด");
  });

  it("createUserAction refuses a platform_admin position without typed confirmation", async () => {
    const { createUserAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "ALL", isActive: true }] },
      { table: "roles", rows: [{ code: "platform_admin" }] },
      { table: "role_permissions", rows: [] },
    ]);
    const result = await createUserAction({ ok: false, message: "" }, form({
      displayName: "Root Two", email: "root2@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: "", password: VALID_PASSWORD, reason: "เพิ่มผู้ดูแลระบบคนที่สอง",
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ยืนยัน");
    expect(rejectedAudits("user.create")[0].metadata).toMatchObject({ reasonCode: "PRIVILEGED_CONFIRM_REQUIRED" });
  });
});

describe("A1: a position's platform_admin revocation actually expires the holders' assignments", () => {
  const revokeScript = (extraAssignments: Row[] = []) => [
    { table: "positions", rows: [{ id: POSITION_ID, code: "root_position", name: "Root Position", roleId: ROLE_ID,
      scopeType: "OWN", isActive: true }] },
    { table: "roles", rows: [{ id: OTHER_ROLE_ID, code: "viewer" }] },
    { table: "role_permissions", rows: [{ code: "work.task.read" }] },
    { table: "roles", rows: [{ code: "platform_admin" }] },
    { table: "profiles", rows: [{ userId: TARGET_ID }] },
    { table: "user_role_assignments", rows: [{ id: "assignment-root", userId: TARGET_ID, roleId: ROLE_ID,
      source: "position", roleCode: "platform_admin" }, ...extraAssignments] },
    { table: "position_selected_teams", rows: [] },
    { table: "positions", rows: [{ id: POSITION_ID }] },
  ];

  it("expires every live assignment carrying the old role inside the same transaction", async () => {
    const { updatePositionAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.position.manage", "ALL")], isPlatformAdmin: true });
    install(revokeScript());
    const result = await updatePositionAction({ ok: false, message: "" }, form({
      positionId: POSITION_ID, name: "Root Position", roleId: OTHER_ROLE_ID, scopeType: "OWN",
      confirmEmail: "root_position", reason: "ยกเลิกสิทธิ์ผู้ดูแลระบบของตำแหน่งนี้",
    }));
    expect(result.ok).toBe(true);

    // The revocation is the assignment expiry: privileges resolve from role_id, so a
    // session revoke alone left every holder platform_admin at their next sign-in.
    const expiry = mocks.writes.find((write) => write.kind === "update" && write.table === "user_role_assignments");
    expect(expiry).toBeDefined();
    expect(expiry?.values).toMatchObject({ validUntil: expect.any(Date) });
    const where = sqlText(expiry?.where);
    expect(where).toContain("role_id");
    expect(where).toContain("user_id");
    expect(where).toContain("valid_until");

    const metadata = mocks.audits.find((audit) => audit.action === "position.update")?.metadata;
    expect(metadata).toMatchObject({
      affectedUserIds: [TARGET_ID],
      sessionsRevoked: true,
      expiredAssignmentIds: ["assignment-root"],
      holderRoleChanges: [{ userId: TARGET_ID, oldRoleCode: "platform_admin", newRoleCode: "viewer" }],
    });
    // A revocation never grants the new role.
    expect(mocks.writes.some((write) => write.kind === "insert" && write.table === "user_role_assignments")).toBe(false);
    expect(result.message).toContain("ถูกเพิกถอนสิทธิ์ผู้ดูแลระบบสูงสุด");
  });

  it("reports assignments from another source instead of claiming a clean revocation", async () => {
    const { updatePositionAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.position.manage", "ALL")], isPlatformAdmin: true });
    install(revokeScript([{ id: "assignment-request", userId: TARGET_ID, roleId: OTHER_ROLE_ID,
      source: "access_request", roleCode: "viewer" }]));
    const result = await updatePositionAction({ ok: false, message: "" }, form({
      positionId: POSITION_ID, name: "Root Position", roleId: OTHER_ROLE_ID, scopeType: "OWN",
      confirmEmail: "root_position", reason: "ยกเลิกสิทธิ์ผู้ดูแลระบบของตำแหน่งนี้",
    }));
    expect(result.ok).toBe(true);
    const metadata = mocks.audits.find((audit) => audit.action === "position.update")?.metadata;
    expect(metadata).toMatchObject({ expiredAssignmentIds: ["assignment-root"], privilegesRevoked: true,
      survivingAssignments: [{ id: "assignment-request", userId: TARGET_ID, source: "access_request", roleCode: "viewer" }] });
    expect(result.message).toContain("แหล่งอื่น");
  });

  it("does not claim a privilege revocation when no holder has a live old-role assignment", async () => {
    const { updatePositionAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.position.manage", "ALL")], isPlatformAdmin: true });
    const script = revokeScript();
    script[5] = { table: "user_role_assignments", rows: [] };
    install(script);
    const result = await updatePositionAction({ ok: false, message: "" }, form({
      positionId: POSITION_ID, name: "Root Position", roleId: OTHER_ROLE_ID, scopeType: "OWN",
      confirmEmail: "root_position", reason: "ยกเลิกสิทธิ์ผู้ดูแลระบบของตำแหน่งนี้",
    }));
    expect(result.ok).toBe(true);
    expect(result.message).toContain("ไม่พบการมอบหมาย");
    expect(result.message).not.toContain("ถูกเพิกถอนสิทธิ์ผู้ดูแลระบบสูงสุด");
    expect(mocks.audits.find((audit) => audit.action === "position.update")?.metadata).toMatchObject({
      privilegesRevoked: false,
      expiredAssignmentIds: [],
      holderRoleChanges: [],
    });
  });
});

describe("manual role assignments", () => {
  const ASSIGNMENT_ID = "77777777-7777-4777-8777-777777777777";
  const reason = "เพิ่มสิทธิ์ให้รับผิดชอบงานแทนชั่วคราว";

  it("resolves a module entry capability to the deterministic fewest-capability role", async () => {
    const { grantManualAccess } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("building.record.read", "OWN"), grant("work.task.read", "OWN")] });
    install([
      { table: "roles", rows: [
        { id: ROLE_ID, code: "wide_viewer", name: "Wide viewer", capability: "building.record.read" },
        { id: ROLE_ID, code: "wide_viewer", name: "Wide viewer", capability: "work.task.read" },
        { id: OTHER_ROLE_ID, code: "building_viewer", name: "Building viewer", capability: "building.record.read" },
      ] },
      { table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test" }] },
    ]);
    mocks.returning = [{ id: ASSIGNMENT_ID }];
    const result = await grantManualAccess({ ok: false, message: "" }, form({ userId: TARGET_ID, moduleId: "buildings", scopeType: "OWN", reason }));
    expect(result.ok).toBe(true);
    expect(mocks.writes.find((write) => write.kind === "insert" && write.table === "user_role_assignments")?.values)
      .toMatchObject({ roleId: OTHER_ROLE_ID, source: "manual" });
  });

  it("fails clearly when no role carries the module entry capability", async () => {
    const { grantManualAccess } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([{ table: "roles", rows: [{ id: ROLE_ID, code: "work_viewer", name: "Work viewer", capability: "work.task.read" }] }]);
    const result = await grantManualAccess({ ok: false, message: "" }, form({ userId: TARGET_ID, moduleId: "buildings", scopeType: "OWN", reason }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ไม่มีบทบาทที่ให้สิทธิ์เข้าโมดูล");
    expect(rejectedAudits("user.manual_access.grant")[0].metadata).toMatchObject({ reasonCode: "MODULE_ROLE_NOT_FOUND", moduleId: "buildings" });
    expect(mocks.writes.some((write) => write.table === "user_role_assignments")).toBe(false);
  });

  it("refuses platform_admin even for a platform administrator", async () => {
    const { grantManualAccess } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([{ table: "roles", rows: [{ id: ROLE_ID, code: "platform_admin", name: "Platform admin" }] }]);
    const result = await grantManualAccess({ ok: false, message: "" }, form({ userId: TARGET_ID, roleId: ROLE_ID, scopeType: "ALL", reason }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("platform_admin");
    expect(rejectedAudits("user.manual_access.grant")[0].metadata).toMatchObject({ reasonCode: "ROLE_FORBIDDEN" });
    expect(mocks.writes.some((write) => write.table === "user_role_assignments")).toBe(false);
  });

  it("refuses a manual grant outside the actor's capability containment", async () => {
    const { grantManualAccess } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")] });
    install([
      { table: "roles", rows: [{ id: ROLE_ID, code: "viewer", name: "Viewer" }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
    ]);
    const result = await grantManualAccess({ ok: false, message: "" }, form({ userId: TARGET_ID, roleId: ROLE_ID, scopeType: "OWN", reason }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ความสามารถ");
    expect(rejectedAudits("user.manual_access.grant")[0].metadata).toMatchObject({ reasonCode: "ROLE_NOT_CONTAINED" });
    expect(mocks.revokes).toHaveLength(0);
  });

  it("refuses to revoke a position-managed assignment", async () => {
    const { revokeManualAccess } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "OWN")] });
    install([{ table: "user_role_assignments", rows: [{ id: ASSIGNMENT_ID, userId: TARGET_ID, source: "position",
      roleId: ROLE_ID, roleCode: "viewer", roleName: "Viewer", teamId: null, capability: "work.task.read",
      grantPermission: null, scopeType: "OWN", selectedTeamId: null }] }]);
    const result = await revokeManualAccess({ ok: false, message: "" }, form({ assignmentId: ASSIGNMENT_ID, reason }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("เฉพาะสิทธิ์ที่เพิ่มด้วยตนเอง");
    expect(rejectedAudits("user.manual_access.revoke")[0].metadata).toMatchObject({ reasonCode: "SOURCE_FORBIDDEN" });
    expect(mocks.writes.some((write) => write.kind === "update" && write.table === "user_role_assignments")).toBe(false);
  });

  it("inserts a manual assignment and grants, audits it, and revokes sessions", async () => {
    const { grantManualAccess } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "SELECTED_TEAMS", TEAM_ID)] });
    install([
      { table: "roles", rows: [{ id: ROLE_ID, code: "viewer", name: "Viewer" }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
      { table: "teams", rows: [{ id: TEAM_ID }] },
      { table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test" }] },
      { table: "teams", rows: [{ id: TEAM_ID }] },
    ]);
    mocks.returning = [{ id: ASSIGNMENT_ID }];
    const result = await grantManualAccess({ ok: false, message: "" }, form({
      userId: TARGET_ID, roleId: ROLE_ID, scopeType: "SELECTED_TEAMS", selectedTeamIds: [TEAM_ID], reason,
    }));
    expect(result.ok).toBe(true);
    const assignmentWrite = mocks.writes.find((write) => write.kind === "insert" && write.table === "user_role_assignments");
    expect(assignmentWrite?.values).toMatchObject({ userId: TARGET_ID, roleId: ROLE_ID, source: "manual", createdBy: ACTOR_ID });
    const writtenAssignmentId = (assignmentWrite?.values as { id: string }).id;
    expect(mocks.writes.find((write) => write.kind === "insert" && write.table === "data_scope_grants")?.values)
      .toEqual([{ assignmentId: writtenAssignmentId, permissionCode: null, scopeType: "SELECTED_TEAMS", selectedTeamId: TEAM_ID }]);
    expect(mocks.audits.find((audit) => audit.action === "user.manual_access.grant")).toMatchObject({
      entityId: writtenAssignmentId,
      before: { assignmentId: null, userId: TARGET_ID, roleId: ROLE_ID, roleName: "Viewer", granted: false },
      after: { assignmentId: writtenAssignmentId, userId: TARGET_ID, roleId: ROLE_ID, roleName: "Viewer",
        scopeType: "SELECTED_TEAMS", selectedTeamIds: [TEAM_ID], capabilityCodes: ["work.task.read"] },
      metadata: { sessionsRevoked: true, privilegedReason: reason },
    });
    expect(mocks.revokes).toEqual([{ userId: TARGET_ID, reason: "admin_revoked" }]);
  });

  it("expires a contained manual assignment, audits before and after, and revokes sessions", async () => {
    const { revokeManualAccess } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "OWN")] });
    install([{ table: "user_role_assignments", rows: [{ id: ASSIGNMENT_ID, userId: TARGET_ID, source: "manual",
      roleId: ROLE_ID, roleCode: "viewer", roleName: "Viewer", teamId: null, capability: "work.task.read",
      grantPermission: "work.task.read", scopeType: "OWN", selectedTeamId: null }] }]);
    const result = await revokeManualAccess({ ok: false, message: "" }, form({ assignmentId: ASSIGNMENT_ID, reason }));
    expect(result.ok).toBe(true);
    expect(mocks.writes.find((write) => write.kind === "update" && write.table === "user_role_assignments")?.values)
      .toMatchObject({ validUntil: expect.any(Date) });
    expect(mocks.audits.find((audit) => audit.action === "user.manual_access.revoke")).toMatchObject({
      entityId: ASSIGNMENT_ID,
      before: { assignmentId: ASSIGNMENT_ID, userId: TARGET_ID, roleId: ROLE_ID, roleName: "Viewer",
        capabilityCodes: ["work.task.read"] },
      after: { assignmentId: ASSIGNMENT_ID, revoked: true },
      metadata: { sessionsRevoked: true, privilegedReason: reason },
    });
    expect(mocks.revokes).toEqual([{ userId: TARGET_ID, reason: "admin_revoked" }]);
  });
});

describe("F3: changing position access preserves independent grants", () => {
  it("expires only position assignments and audits preserved access-request grants", async () => {
    const { updateUserAccessAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "OWN", roleCode: "viewer" }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
      { table: "profiles", rows: [{ email: "target@example.test", displayName: "Target", employeeCode: null, status: "active",
        positionId: null, teamId: null, roleCode: null, assignmentRoleId: null }] },
      { table: "user_role_assignments", rows: [
        { id: "assignment-approved", roleId: ROLE_ID, source: "access_request", roleCode: "viewer",
          capability: "work.task.read", grantPermission: null, scopeType: "OWN" },
        { id: "assignment-manual", roleId: OTHER_ROLE_ID, source: "manual", roleCode: "manual_viewer",
          capability: "work.task.read", grantPermission: null, scopeType: "OWN" },
      ] },
      { table: "user_role_assignments", rows: [{ permissionCode: null, scopeType: "OWN", selectedTeamId: null }] },
      { table: "user_role_assignments", rows: [
        { id: "assignment-approved", source: "access_request", roleId: ROLE_ID },
        { id: "assignment-manual", source: "manual", roleId: OTHER_ROLE_ID },
      ] },
      { table: "positions", rows: [{ id: POSITION_ID }] },
      { table: "position_selected_teams", rows: [] },
    ]);
    mocks.returning = [{ id: "assignment-new" }];
    const result = await updateUserAccessAction({ ok: false, message: "" }, form({
      userId: TARGET_ID, displayName: "Target", email: "target@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: "", status: "active", scopeType: "OWN",
    }));
    expect(result.ok).toBe(true);
    expect(result.message).toContain("คงไว้");
    const expiry = mocks.writes.find((write) => write.kind === "update" && write.table === "user_role_assignments");
    expect(expiry).toBeDefined();
    const where = sqlText(expiry?.where);
    expect(where).toContain("valid_until");
    expect(where).toContain("valid_from");
    expect(where).toContain("source");
    expect(mocks.audits.find((audit) => audit.action === "user.access.update")?.metadata)
      .toMatchObject({ preservedAssignments: [
        { id: "assignment-approved", source: "access_request", roleId: ROLE_ID },
        { id: "assignment-manual", source: "manual", roleId: OTHER_ROLE_ID },
      ] });
    // Independent assignments stay effective and are not reported as removed.
    const audit = mocks.audits.find((item) => item.action === "user.access.update");
    const preservedAssignment = expect.objectContaining({ roleCode: "viewer", source: "access_request", capabilities: ["work.task.read"],
      scopesByCapability: { "work.task.read": "OWN" } });
    expect(audit?.before).toMatchObject({ currentAssignments: expect.arrayContaining([preservedAssignment,
      expect.objectContaining({ source: "manual", roleCode: "manual_viewer" })]) });
    expect(audit?.metadata).not.toHaveProperty("expiredAssignments");
  });
});

describe("A2: an access edit must contain the target's CURRENT privileges", () => {
  it("refuses to wipe a capability the actor does not hold, naming it", async () => {
    const { updateUserAccessAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "ALL")], isPlatformAdmin: false });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "OWN", roleCode: "viewer" }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
      { table: "profiles", rows: [{ email: "target@example.test", displayName: "Target", employeeCode: null, status: "active",
        positionId: POSITION_ID, teamId: null, roleCode: "viewer", assignmentRoleId: ROLE_ID }] },
      // The target is stronger than the actor: it also holds core.role.manage.
      { table: "user_role_assignments", rows: [{ id: "assignment-strong", roleId: OTHER_ROLE_ID, source: "manual", roleCode: "ops_manager",
        capability: "core.role.manage", grantPermission: null, scopeType: "ALL" }] },
      { table: "position_selected_teams", rows: [] },
    ]);
    const result = await updateUserAccessAction({ ok: false, message: "" }, form({
      userId: TARGET_ID, displayName: "Target", email: "target@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: "", status: "active", scopeType: "OWN",
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("core.role.manage");
    expect(rejectedAudits("user.access.update")[0].metadata).toMatchObject({ reasonCode: "CURRENT_ACCESS_NOT_CONTAINED" });
    expect(mocks.writes).toHaveLength(0);
  });

  it("refuses to wipe a wider data scope than the actor holds", async () => {
    const { updateUserAccessAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "TEAM")] });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "OWN", roleCode: "viewer" }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
      { table: "profiles", rows: [{ email: "target@example.test", displayName: "Target", employeeCode: null, status: "active",
        positionId: POSITION_ID, teamId: null, roleCode: "viewer", assignmentRoleId: ROLE_ID }] },
      { table: "user_role_assignments", rows: [{ id: "assignment-wide", roleId: OTHER_ROLE_ID, source: "position", roleCode: "viewer",
        capability: "work.task.read", grantPermission: null, scopeType: "ALL" }] },
      { table: "position_selected_teams", rows: [] },
    ]);
    const result = await updateUserAccessAction({ ok: false, message: "" }, form({
      userId: TARGET_ID, displayName: "Target", email: "target@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: "", status: "active", scopeType: "OWN",
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ขอบเขตข้อมูล");
    expect(result.message).toContain("work.task.read");
    expect(result.message).toContain("ALL");
    expect(rejectedAudits("user.access.update")[0].metadata).toMatchObject({ reasonCode: "CURRENT_SCOPE_NOT_CONTAINED" });
    expect(mocks.writes).toHaveLength(0);
  });
});

describe("A3: session revocation is contained and explained", () => {
  it("rejects revocation when the target has privileges outside the actor boundary", async () => {
    const { revokeUserSessionsAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "TEAM")], teamIds: [TEAM_ID] });
    install([
      { table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test" }] },
      { table: "user_role_assignments", rows: [{ id: "assignment-strong", roleId: ROLE_ID, source: "manual", roleCode: "manager",
        capability: "core.role.manage", grantPermission: null, scopeType: "ALL", teamId: TEAM_ID }] },
    ]);
    const result = await revokeUserSessionsAction({ ok: false, message: "" }, form({
      userId: TARGET_ID, reason: "ตรวจสอบเหตุการณ์ผิดปกติของบัญชี",
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("core.role.manage");
    expect(rejectedAudits("user.sessions.revoke")[0].metadata).toMatchObject({ reasonCode: "CURRENT_ACCESS_NOT_CONTAINED" });
    expect(mocks.revokes).toHaveLength(0);
  });

  it("revokes a contained target when a server-validated reason is supplied", async () => {
    const { revokeUserSessionsAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "TEAM")], teamIds: [TEAM_ID] });
    install([
      { table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test" }] },
      { table: "user_role_assignments", rows: [{ id: "assignment-contained", roleId: ROLE_ID, source: "position", roleCode: "viewer",
        capability: "work.task.read", grantPermission: null, scopeType: "TEAM", teamId: TEAM_ID }] },
    ]);
    const result = await revokeUserSessionsAction({ ok: false, message: "" }, form({
      userId: TARGET_ID, reason: "ตรวจสอบเหตุการณ์ผิดปกติของบัญชี",
    }));
    expect(result.ok).toBe(true);
    expect(mocks.revokes).toEqual([{ userId: TARGET_ID, reason: "admin_revoked" }]);
    expect(mocks.audits.find((audit) => audit.action === "user.sessions.revoke")?.metadata)
      .toMatchObject({ allSessions: true, privilegedReason: "ตรวจสอบเหตุการณ์ผิดปกติของบัญชี" });
  });
});

describe("A4: TEAM scope follows team identity", () => {
  it("rejects creating an account on a primary team outside the actor's own team set", async () => {
    const { createUserAction } = await import("./actions");
    const peerTeamId = "77777777-7777-4777-8777-777777777777";
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "TEAM")], teamIds: [TEAM_ID] });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "TEAM", isActive: true }] },
      { table: "roles", rows: [{ code: "viewer" }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
      { table: "teams", rows: [{ id: peerTeamId }] },
    ]);
    const result = await createUserAction({ ok: false, message: "" }, form({
      displayName: "Peer User", email: "peer@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: peerTeamId, password: VALID_PASSWORD,
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ทีมนอกขอบเขต");
    expect(rejectedAudits("user.create")[0].metadata).toMatchObject({ reasonCode: "TEAM_NOT_CONTAINED" });
    expect(mocks.writes.filter((write) => write.kind === "insert")).toHaveLength(0);
  });

  it("rejects assigning a peer team outside the actor's own team set", async () => {
    const { updateUserAccessAction } = await import("./actions");
    const peerTeamId = "77777777-7777-4777-8777-777777777777";
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "TEAM")], teamIds: [TEAM_ID] });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "TEAM", roleCode: "viewer" }] },
      { table: "teams", rows: [{ id: peerTeamId }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
      { table: "profiles", rows: [{ email: "target@example.test", displayName: "Target", employeeCode: null, status: "active",
        positionId: POSITION_ID, teamId: TEAM_ID, roleCode: "viewer", assignmentRoleId: ROLE_ID }] },
      { table: "user_role_assignments", rows: [{ id: "assignment-current", roleId: ROLE_ID, source: "position", roleCode: "viewer",
        capability: "work.task.read", grantPermission: null, scopeType: "TEAM", teamId: TEAM_ID }] },
    ]);
    const result = await updateUserAccessAction({ ok: false, message: "" }, form({
      userId: TARGET_ID, displayName: "Target", email: "target@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: peerTeamId, status: "active", scopeType: "TEAM",
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ทีมนอกขอบเขต");
    expect(rejectedAudits("user.access.update")[0].metadata).toMatchObject({ reasonCode: "TEAM_NOT_CONTAINED" });
    expect(mocks.writes).toHaveLength(0);
  });

  it("rejects a TEAM capability override whose primary team is outside the actor's team set", async () => {
    const { updateUserAccessAction } = await import("./actions");
    const peerTeamId = "77777777-7777-4777-8777-777777777777";
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "TEAM")], teamIds: [TEAM_ID] });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "OWN", roleCode: "viewer" }] },
      { table: "teams", rows: [{ id: peerTeamId }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
      { table: "profiles", rows: [{ email: "target@example.test", displayName: "Target", employeeCode: null, status: "active",
        positionId: POSITION_ID, teamId: TEAM_ID, roleCode: "viewer", assignmentRoleId: ROLE_ID }] },
      { table: "user_role_assignments", rows: [{ id: "assignment-current", roleId: ROLE_ID, source: "position", roleCode: "viewer",
        capability: "work.task.read", grantPermission: null, scopeType: "OWN", teamId: TEAM_ID }] },
    ]);
    const result = await updateUserAccessAction({ ok: false, message: "" }, form({
      userId: TARGET_ID, displayName: "Target", email: "target@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: peerTeamId, status: "active", scopeType: "OWN", "capScope.work.task.read": "TEAM",
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ทีมนอกขอบเขต");
    expect(rejectedAudits("user.access.update")[0].metadata).toMatchObject({ reasonCode: "TEAM_NOT_CONTAINED" });
    expect(mocks.writes).toHaveLength(0);
  });

  it("allows assigning a primary team in the actor's own team set", async () => {
    const { updateUserAccessAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "TEAM")], teamIds: [TEAM_ID] });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "TEAM", roleCode: "viewer" }] },
      { table: "teams", rows: [{ id: TEAM_ID }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
      { table: "profiles", rows: [{ email: "target@example.test", displayName: "Target", employeeCode: null, status: "active",
        positionId: POSITION_ID, teamId: TEAM_ID, roleCode: "viewer", assignmentRoleId: ROLE_ID }] },
      { table: "user_role_assignments", rows: [{ id: "assignment-current", roleId: ROLE_ID, source: "position", roleCode: "viewer",
        capability: "work.task.read", grantPermission: null, scopeType: "TEAM", teamId: TEAM_ID }] },
      { table: "user_role_assignments", rows: [{ permissionCode: null, scopeType: "TEAM", selectedTeamId: null }] },
      { table: "user_role_assignments", rows: [] },
      { table: "positions", rows: [{ id: POSITION_ID }] },
      { table: "teams", rows: [{ id: TEAM_ID }] },
    ]);
    const result = await updateUserAccessAction({ ok: false, message: "" }, form({
      userId: TARGET_ID, displayName: "Target", email: "target@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: TEAM_ID, status: "active", scopeType: "TEAM",
    }));
    expect(result.ok).toBe(true);
    expect(rejectedAudits("user.access.update")).toHaveLength(0);
  });
});

describe("A5: an administrator cannot suspend their own account", () => {
  it("rejects self-suspension and records the attempt", async () => {
    const { updateUserAccessAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "OWN")], userId: ACTOR_ID });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "OWN", roleCode: "viewer" }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
      { table: "profiles", rows: [{ email: "actor@example.test", displayName: "Actor", employeeCode: null, status: "active",
        positionId: POSITION_ID, teamId: null, roleCode: "viewer", assignmentRoleId: ROLE_ID }] },
      { table: "user_role_assignments", rows: [{ id: "assignment-self", roleId: ROLE_ID, source: "position", roleCode: "viewer",
        capability: "work.task.read", grantPermission: null, scopeType: "OWN", teamId: null }] },
    ]);
    const result = await updateUserAccessAction({ ok: false, message: "" }, form({
      userId: ACTOR_ID, displayName: "Actor", email: "actor@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: "", status: "inactive", scopeType: "OWN",
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ระงับบัญชีของตนเองไม่ได้");
    expect(rejectedAudits("user.access.update")[0].metadata).toMatchObject({ reasonCode: "SELF_SUSPENSION_FORBIDDEN" });
    expect(mocks.revokes).toHaveLength(0);
  });
});

describe("F7: a deactivated administrator is still an administrator to the guards", () => {
  it("resetPasswordAction demands the privileged confirmation for an inactive platform_admin", async () => {
    const { resetPasswordAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([
      { table: "profiles", rows: [{ id: TARGET_ID, email: "root2@example.test" }] },
      { table: "user_role_assignments", rows: [{ roleCode: "platform_admin", capability: null }] },
    ]);
    const result = await resetPasswordAction({ ok: false, message: "" }, form({
      userId: TARGET_ID, password: VALID_PASSWORD, reason: "ปลดล็อกบัญชีผู้ดูแลระบบ",
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ยืนยัน");
    const audits = rejectedAudits("user.password.reset");
    expect(audits[0].metadata).toMatchObject({ reasonCode: "PRIVILEGED_CONFIRM_REQUIRED", targetIsPlatformAdmin: true });
  });
});

describe("F5/F8: the reserved role code cannot be taken", () => {
  it("updateRolePermissionsAction refuses to rename a role to platform_admin", async () => {
    const { updateRolePermissionsAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.role.manage", "ALL")], isPlatformAdmin: true });
    install([
      { table: "roles", rows: [{ id: ROLE_ID, code: "viewer", name: "Viewer", description: null, isSystem: false }] },
    ]);
    const result = await updateRolePermissionsAction({ ok: false, message: "" }, form({
      roleId: ROLE_ID, code: "platform_admin", name: "Viewer", description: "", permissionCode: ["work.task.read"],
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("platform_admin");
    expect(rejectedAudits("role.permissions.update")[0].metadata).toMatchObject({ reasonCode: "RESERVED_ROLE_CODE" });
    expect(mocks.writes).toHaveLength(0);
  });

  it("createRoleAction rejects the reserved code and capabilities the actor does not hold", async () => {
    const { createRoleAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.role.manage", "ALL"), grant("work.task.read", "ALL")] });
    install([]);
    const reserved = await createRoleAction({ ok: false, message: "" }, form({ code: "platform_admin", name: "Root copy" }));
    expect(reserved.ok).toBe(false);
    expect(reserved.message).toContain("platform_admin");
    expect(rejectedAudits("role.create")[0].metadata).toMatchObject({ reasonCode: "RESERVED_ROLE_CODE" });

    install([{ table: "role_permissions", rows: [{ code: "kpi.rule.manage" }] }]);
    const uncontained = await createRoleAction({ ok: false, message: "" }, form({ code: "role_copy", name: "Copy", sourceRoleId: ROLE_ID }));
    expect(uncontained.ok).toBe(false);
    expect(uncontained.message).toContain("kpi.rule.manage");
    expect(rejectedAudits("role.create")[0].metadata).toMatchObject({ reasonCode: "ROLE_NOT_CONTAINED" });
  });
});

describe("B security: position archive and restore boundaries", () => {
  it("restores an archived position and records the state transition", async () => {
    const { restorePositionAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.position.manage", "ALL")], isPlatformAdmin: true });
    const archived = { id: POSITION_ID, code: "ops", name: "Ops", roleId: ROLE_ID, scopeType: "OWN", isActive: false };
    install([
      { table: "positions", rows: [archived] },
      { table: "roles", rows: [{ code: "operations_manager" }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
    ]);

    const result = await restorePositionAction({ ok: false, message: "" }, form({ positionId: POSITION_ID }));

    expect(result).toMatchObject({ ok: true, message: expect.stringContaining("เปิดใช้งานตําแหน่ง Ops") });
    expect(mocks.writes.find((write) => write.kind === "update" && write.table === "positions")?.values)
      .toMatchObject({ isActive: true, updatedAt: expect.any(Date) });
    expect(mocks.audits.find((audit) => audit.action === "position.reactivate")).toMatchObject({
      entityId: POSITION_ID,
      before: archived,
      after: { ...archived, isActive: true },
    });
  });

  it("denies restoration when the actor cannot contain the position role", async () => {
    const { restorePositionAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.position.manage", "ALL")] });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, code: "ops", name: "Ops", roleId: ROLE_ID, scopeType: "OWN", isActive: false }] },
      { table: "roles", rows: [{ code: "ops_manager" }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
    ]);

    const result = await restorePositionAction({ ok: false, message: "" }, form({ positionId: POSITION_ID }));

    expect(result.ok).toBe(false);
    expect(result.message).toContain("ความสามารถ");
    expect(rejectedAudits("position.reactivate")[0].metadata).toMatchObject({ reasonCode: "ROLE_NOT_CONTAINED" });
    expect(mocks.writes.some((write) => write.kind === "update" && write.table === "positions")).toBe(false);
  });

  it("rejects account reactivation when its assigned position is archived", async () => {
    const { setUserStatusAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([
      { table: "profiles", rows: [{ id: TARGET_ID, positionId: POSITION_ID, status: "inactive" }] },
      { table: "user_role_assignments", rows: [] },
      { table: "positions", rows: [] },
    ]);

    const result = await setUserStatusAction({ ok: false, message: "" }, form({ userId: TARGET_ID, status: "active" }));

    expect(result.ok).toBe(false);
    expect(result.message).toContain("ตําแหน่งถูกปิดใช้งานหรือไม่มีอยู่");
    expect(mocks.writes.some((write) => write.kind === "update" && write.table === "profiles")).toBe(false);
    const lock = mocks.events.findIndex((event) => event.kind === "execute" && event.sql?.includes("pg_advisory_xact_lock"));
    const statusRead = mocks.events.findIndex((event, index) => index > lock && event.kind === "select" && event.table === "positions");
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(statusRead).toBeGreaterThan(lock);
  });

  it("rechecks position status under the shared lock before a concurrent account creation writes", async () => {
    const { createUserAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL"), grant("work.task.read", "OWN")] });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "OWN", isActive: true }] },
      { table: "roles", rows: [{ code: "viewer" }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
      // Simulates archive winning the same advisory lock after the preflight read.
      { table: "positions", rows: [] },
    ]);

    const result = await createUserAction({ ok: false, message: "" }, form({
      displayName: "Concurrent User", email: "concurrent@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: "", password: VALID_PASSWORD,
    }));

    expect(result.ok).toBe(false);
    expect(mocks.writes.some((write) => write.kind === "insert" && write.table === "profiles")).toBe(false);
    const lock = mocks.events.findIndex((event) => event.kind === "execute" && event.sql?.includes("pg_advisory_xact_lock"));
    const statusRead = mocks.events.findIndex((event, index) => index > lock && event.kind === "select" && event.table === "positions");
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(statusRead).toBeGreaterThan(lock);
  });

  it("all active-holder writers use the archive position lock protocol", () => {
    const source = readFileSync(join(process.cwd(), "src/app/(platform)/admin/actions.ts"), "utf8");
    const actions = ["createUserAction", "updateUserAccessAction", "setUserStatusAction"];
    for (const [index, action] of actions.entries()) {
      const start = source.indexOf(`export async function ${action}`);
      const end = index + 1 < actions.length
        ? source.indexOf(`export async function ${actions[index + 1]}`, start)
        : source.indexOf("export async function resetPasswordAction", start);
      const body = source.slice(start, end > start ? end : undefined);
      expect(body, `${action} takes the shared advisory lock`).toContain("pg_advisory_xact_lock(hashtextextended");
      expect(body, `${action} rechecks active position under the lock`).toContain("eq(positions.isActive, true)");
    }
  });

  it("refuses to archive a position while an active user still holds it", async () => {
    const { archivePositionAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.position.manage", "ALL")] });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, name: "Ops", isActive: true }] },
      { table: "profiles", rows: [{ id: TARGET_ID }] },
    ]);

    const result = await archivePositionAction({ ok: false, message: "" }, form({ positionId: POSITION_ID }));

    expect(result.ok).toBe(false);
    expect(result.message).toContain("ยังมีผู้ใช้ที่ใช้งานอยู่");
    const lock = mocks.events.findIndex((event) => event.kind === "execute" && event.sql?.includes("pg_advisory_xact_lock"));
    const holderRead = mocks.events.findIndex((event, index) => index > lock && event.kind === "select" && event.table === "profiles");
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(holderRead).toBeGreaterThan(lock);
    expect(mocks.writes.some((write) => write.kind === "update" && write.table === "positions")).toBe(false);
  });

  it("archives a position when it has no active users", async () => {
    const { archivePositionAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.position.manage", "ALL")] });
    const active = { id: POSITION_ID, code: "ops", name: "Ops", roleId: ROLE_ID, scopeType: "OWN", isActive: true };
    install([
      { table: "positions", rows: [active] },
      { table: "profiles", rows: [] },
    ]);

    const result = await archivePositionAction({ ok: false, message: "" }, form({ positionId: POSITION_ID }));

    expect(result).toMatchObject({ ok: true, message: expect.stringContaining("ปิดใช้งานตําแหน่ง Ops") });
    expect(mocks.writes.find((write) => write.kind === "update" && write.table === "positions")?.values)
      .toMatchObject({ isActive: false, updatedAt: expect.any(Date) });
    expect(mocks.audits.find((audit) => audit.action === "position.deactivate")).toMatchObject({
      entityId: POSITION_ID,
      before: active,
      after: { ...active, isActive: false },
    });
  });
});

describe("B security: team archive concurrency", () => {
  it("restores an archived team and records the state transition", async () => {
    const { restoreTeamAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.team.manage", "ALL")] });
    const archived = { id: TEAM_ID, code: "ops", name: "Ops", isActive: false };
    install([{ table: "teams", rows: [archived] }]);

    const result = await restoreTeamAction({ ok: false, message: "" }, form({ teamId: TEAM_ID }));

    expect(result).toMatchObject({ ok: true, message: expect.stringContaining("เปิดใช้งานทีม Ops") });
    expect(mocks.writes.find((write) => write.kind === "update" && write.table === "teams")?.values)
      .toMatchObject({ isActive: true, updatedAt: expect.any(Date) });
    expect(mocks.audits.find((audit) => audit.action === "team.reactivate")).toMatchObject({
      entityId: TEAM_ID,
      before: archived,
      after: { ...archived, isActive: true },
    });
  });

  it("locks before checking references and refuses archive when a concurrent member exists", async () => {
    const { deleteTeamAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.team.manage", "ALL")] });
    install([
      { table: "teams", rows: [{ id: TEAM_ID, code: "ops", name: "Ops", isActive: true }] },
      { table: "user_teams", rows: [{ userId: TARGET_ID }] },
      { table: "user_role_assignments", rows: [] },
      { table: "position_selected_teams", rows: [] },
    ]);

    const result = await deleteTeamAction({ ok: false, message: "" }, form({ teamId: TEAM_ID }));

    expect(result.ok).toBe(false);
    const lock = mocks.events.findIndex((event) => event.kind === "execute" && event.sql?.includes("pg_advisory_xact_lock"));
    const memberRead = mocks.events.findIndex((event, index) => index > lock && event.kind === "select" && event.table === "user_teams");
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(memberRead).toBeGreaterThan(lock);
    expect(mocks.writes.some((write) => write.kind === "update" && write.table === "teams")).toBe(false);
  });

  it("soft archives only after locked membership and active-assignment checks", async () => {
    const { deleteTeamAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.team.manage", "ALL")] });
    install([
      { table: "teams", rows: [{ id: TEAM_ID, code: "ops", name: "Ops", isActive: true }] },
      { table: "user_teams", rows: [] },
      { table: "user_role_assignments", rows: [] },
      { table: "position_selected_teams", rows: [] },
    ]);

    const result = await deleteTeamAction({ ok: false, message: "" }, form({ teamId: TEAM_ID }));

    expect(result.ok).toBe(true);
    const teamWrite = mocks.writes.find((write) => write.kind === "update" && write.table === "teams");
    expect(teamWrite?.values).toMatchObject({ isActive: false });
    expect(mocks.writes.some((write) => write.kind === "delete" && write.table === "teams")).toBe(false);
    expect(mocks.audits.find((audit) => audit.action === "team.deactivate")?.metadata)
      .toMatchObject({ deletionMode: "soft", historyPreserved: true });
  });

  it("refuses archive when an active assignment references the team through a selected-team grant", async () => {
    const { deleteTeamAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.team.manage", "ALL")] });
    install([
      { table: "teams", rows: [{ id: TEAM_ID, code: "ops", name: "Ops", isActive: true }] },
      { table: "user_teams", rows: [] },
      { table: "user_role_assignments", rows: [{ id: "assignment-selected-team" }] },
      { table: "position_selected_teams", rows: [] },
    ]);

    const result = await deleteTeamAction({ ok: false, message: "" }, form({ teamId: TEAM_ID }));

    expect(result.ok).toBe(false);
    expect(result.message).toContain("ยังลบทีม Ops ไม่ได้");
    expect(mocks.writes.some((write) => write.kind === "update" && write.table === "teams")).toBe(false);
    expect(mocks.writes.some((write) => write.kind === "insert" && write.table === "audit_logs")).toBe(false);
  });

  it("createUserAction locks the sorted unique union of primary and position-selected teams before rejecting an inactive team", async () => {
    const { createUserAction } = await import("./actions");
    const earlierTeamId = "00000000-0000-4000-8000-000000000001";
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "SELECTED_TEAMS", isActive: true }] },
      { table: "roles", rows: [{ code: "viewer" }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
      { table: "position_selected_teams", rows: [{ teamId: TEAM_ID }, { teamId: earlierTeamId }, { teamId: TEAM_ID }] },
      { table: "teams", rows: [{ id: TEAM_ID }] },
      { table: "positions", rows: [{ id: POSITION_ID }] },
      { table: "teams", rows: [{ id: TEAM_ID }] },
    ]);

    const result = await createUserAction({ ok: false, message: "" }, form({
      displayName: "Concurrent User", email: "concurrent-teams@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: TEAM_ID, password: VALID_PASSWORD,
    }));

    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("ทีมหลักหรือทีมในขอบเขตถูกปิดใช้งาน") });
    const teamLocks = mocks.events.filter((event) => event.kind === "execute" && event.sql?.includes("hashtextextended") && event.sql.includes(", 1)"));
    expect(teamLocks.map((event) => event.params?.[0])).toEqual([earlierTeamId, TEAM_ID]);
    const lastLock = mocks.events.lastIndexOf(teamLocks.at(-1)!);
    expect(mocks.events.findIndex((event, index) => index > lastLock && event.kind === "select" && event.table === "teams")).toBeGreaterThan(lastLock);
    expect(mocks.writes.some((write) => write.kind === "insert" && write.table === "profiles")).toBe(false);
  });

  it("updateUserAccessAction locks primary, selected-team, and capability-override references before rejecting an inactive team", async () => {
    const { updateUserAccessAction } = await import("./actions");
    const earlierTeamId = "00000000-0000-4000-8000-000000000001";
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([
      { table: "positions", rows: [{ id: POSITION_ID, roleId: ROLE_ID, scopeType: "SELECTED_TEAMS", roleCode: "viewer" }] },
      { table: "position_selected_teams", rows: [{ teamId: TEAM_ID }] },
      { table: "teams", rows: [{ id: TEAM_ID }] },
      { table: "teams", rows: [{ id: TEAM_ID }, { id: earlierTeamId }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
      { table: "profiles", rows: [{ email: "target@example.test", displayName: "Target", employeeCode: null, status: "active",
        positionId: POSITION_ID, teamId: TEAM_ID, roleCode: "viewer", assignmentRoleId: ROLE_ID }] },
      { table: "user_role_assignments", rows: [] },
      { table: "user_role_assignments", rows: [] },
      { table: "user_role_assignments", rows: [] },
      { table: "positions", rows: [{ id: POSITION_ID }] },
      { table: "teams", rows: [{ id: TEAM_ID }] },
    ]);

    const result = await updateUserAccessAction({ ok: false, message: "" }, form({
      userId: TARGET_ID, displayName: "Target", email: "target@example.test", employeeCode: "", positionId: POSITION_ID,
      teamId: TEAM_ID, status: "active", scopeType: "SELECTED_TEAMS", selectedTeamId: [TEAM_ID, earlierTeamId, TEAM_ID],
      "capScope.work.task.read": "SELECTED_TEAMS",
    }));

    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("ทีมหลักหรือทีมในขอบเขตถูกปิดใช้งาน") });
    const teamLocks = mocks.events.filter((event) => event.kind === "execute" && event.sql?.includes("hashtextextended") && event.sql.includes(", 1)"));
    expect(teamLocks.map((event) => event.params?.[0])).toEqual([earlierTeamId, TEAM_ID]);
    const lastLock = mocks.events.lastIndexOf(teamLocks.at(-1)!);
    expect(mocks.events.findIndex((event, index) => index > lastLock && event.kind === "select" && event.table === "teams")).toBeGreaterThan(lastLock);
    expect(mocks.writes.some((write) => write.kind === "update" && write.table === "profiles")).toBe(false);
  });

  it("all in-file team membership and assignment writers use the archive lock protocol", () => {
    const source = readFileSync(join(process.cwd(), "src/app/(platform)/admin/actions.ts"), "utf8");
    for (const action of ["createUserAction", "grantManualAccess", "updateUserAccessAction"]) {
      const start = source.indexOf(`export async function ${action}`);
      const end = source.indexOf("\nexport async function ", start + 1);
      const body = source.slice(start, end > start ? end : undefined);
      expect(body, `${action} takes the team advisory lock`).toContain(", 1))");
      expect(body, `${action} rechecks active teams after locking`).toContain("eq(teams.isActive, true)");
    }
  });
});

describe("permanent deletion guards", () => {
  it("denies users without the matching capability before reading the target", async () => {
    const { deleteUserPermanentlyAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [] });
    install([]);
    const result = await deleteUserPermanentlyAction({ ok: false, message: "" }, form({ userId: TARGET_ID }));
    expect(result.ok).toBe(false);
    expect(mocks.cursor).toBe(0);
    expect(mocks.writes).toHaveLength(0);
  });

  it("rejects self-deletion and records a rejected audit event", async () => {
    const { deleteUserPermanentlyAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([]);
    const result = await deleteUserPermanentlyAction({ ok: false, message: "" }, form({ userId: ACTOR_ID }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ตนเอง");
    expect(rejectedAudits("user.delete.permanent")).toHaveLength(1);
    expect(mocks.writes.filter((write) => write.kind === "delete")).toHaveLength(0);
  });

  it("rejects a mismatched typed email before deleting", async () => {
    const { deleteUserPermanentlyAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([{ table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test", displayName: "Target" }] }]);
    const result = await deleteUserPermanentlyAction({ ok: false, message: "" }, form({ userId: TARGET_ID, confirmEmail: "wrong@example.test", reason: "เหตุผลที่ยาวพอสมควร" }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ไม่ตรง");
    expect(mocks.writes.filter((write) => write.kind === "delete")).toHaveLength(0);
    expect(rejectedAudits("user.delete.permanent")[0].metadata).toMatchObject({ reasonCode: "TYPED_CONFIRM_MISMATCH" });
  });

  it("rejects a short deletion reason", async () => {
    const { deleteUserPermanentlyAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([{ table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test", displayName: "Target" }] }]);
    const result = await deleteUserPermanentlyAction({ ok: false, message: "" }, form({ userId: TARGET_ID, confirmEmail: "target@example.test", reason: "สั้น" }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("อย่างน้อย");
    expect(mocks.writes.filter((write) => write.kind === "delete")).toHaveLength(0);
    expect(rejectedAudits("user.delete.permanent")[0].metadata).toMatchObject({ reasonCode: "REASON_TOO_SHORT" });
  });

  it("rejects deletion reasons longer than 500 characters", async () => {
    const { deleteUserPermanentlyAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([{ table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test", displayName: "Target" }] }]);
    const result = await deleteUserPermanentlyAction({ ok: false, message: "" }, form({ userId: TARGET_ID,
      confirmEmail: "target@example.test", reason: "x".repeat(501) }));
    expect(result).toEqual({ ok: false, message: "เหตุผลต้องมีความยาวไม่เกิน 500 ตัวอักษร" });
    expect(rejectedAudits("user.delete.permanent")[0].metadata).toMatchObject({ reasonCode: "REASON_TOO_LONG" });
  });

  it("refuses to delete the last platform administrator and records the rejection", async () => {
    const { deleteUserPermanentlyAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([
      { table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test", displayName: "Last admin", positionId: POSITION_ID }] },
      { table: "user_role_assignments", rows: [{ id: "assignment", roleId: ROLE_ID, roleCode: "platform_admin", teamId: null,
        source: "manual", capability: null, grantPermission: null, scopeType: null, selectedTeamId: null }] },
    ]);
    const result = await deleteUserPermanentlyAction({ ok: false, message: "" }, form({ userId: TARGET_ID,
      confirmEmail: "target@example.test", reason: "ลบบัญชีตามคำขอและสิ้นสุดสัญญาจ้าง" }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("คนสุดท้าย");
    expect(rejectedAudits("user.delete.permanent")[0].metadata).toMatchObject({ reasonCode: "LAST_PLATFORM_ADMIN" });
    expect(mocks.writes.some((write) => write.kind === "delete")).toBe(false);
  });

  it("blocks deleting a platform admin when every peer is inactive", async () => {
    const { deleteUserPermanentlyAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([
      { table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test", displayName: "Last admin", positionId: POSITION_ID }] },
      { table: "user_role_assignments", rows: [{ id: "assignment", roleId: ROLE_ID, roleCode: "platform_admin", teamId: null,
        source: "manual", capability: null, grantPermission: null, scopeType: null, selectedTeamId: null }] },
    ]);
    mocks.executeResults = [{ count: 0 }];
    const result = await deleteUserPermanentlyAction({ ok: false, message: "" }, form({ userId: TARGET_ID,
      confirmEmail: "target@example.test", reason: "ลบบัญชีตามคำขอและสิ้นสุดสัญญาจ้าง" }));
    expect(result).toEqual({ ok: false, message: "ไม่สามารถลบผู้ดูแลระบบ platform_admin คนสุดท้ายได้" });
    expect(rejectedAudits("user.delete.permanent")[0].metadata).toMatchObject({ reasonCode: "LAST_PLATFORM_ADMIN" });
    expect(mocks.writes.some((write) => write.kind === "delete")).toBe(false);
  });

  it("deletes a platform admin when another active platform admin exists", async () => {
    const { deleteUserPermanentlyAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([
      { table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test", displayName: "Target", status: "active", positionId: POSITION_ID }] },
      { table: "user_role_assignments", rows: [{ id: "assignment", roleId: ROLE_ID, roleCode: "platform_admin", teamId: null,
        source: "manual", capability: null, grantPermission: null, scopeType: null, selectedTeamId: null }] },
    ]);
    mocks.executeResults = [{ count: 1 }];
    const result = await deleteUserPermanentlyAction({ ok: false, message: "" }, form({ userId: TARGET_ID,
      confirmEmail: "target@example.test", reason: "ลบบัญชีตามคำขอและสิ้นสุดสัญญาจ้าง" }));
    expect(result.ok).toBe(true);
    expect(rejectedAudits("user.delete.permanent")).toHaveLength(0);
    expect(mocks.writes.some((write) => write.kind === "delete" && write.table === "profiles")).toBe(true);
  });

  it("no longer depends on application SELECT grants for attribution references", async () => {
    const { deleteUserPermanentlyAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([
      { table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test", displayName: "Target", status: "inactive" }] },
      { table: "user_role_assignments", rows: [] },
    ]);
    mocks.tablePrivilegeAllowed = false;

    const result = await deleteUserPermanentlyAction({ ok: false, message: "" }, form({ userId: TARGET_ID,
      confirmEmail: "target@example.test", reason: "ลบบัญชีตามคำขอและสิ้นสุดสัญญาจ้าง" }));

    expect(result.ok).toBe(true);
    expect(mocks.writes.some((write) => write.kind === "delete" && write.table === "profiles")).toBe(true);
    expect(rejectedAudits("user.delete.permanent")).toHaveLength(0);
  });

  it("audits and deletes a clean user after catalog checks pass", async () => {
    const { deleteUserPermanentlyAction } = await import("./actions");
    mocks.access = actorAccess({ grants: [grant("core.user.manage", "ALL")], isPlatformAdmin: true });
    install([
      { table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test", displayName: "Target", status: "inactive", positionId: POSITION_ID }] },
      { table: "user_role_assignments", rows: [] },
    ]);
    const result = await deleteUserPermanentlyAction({ ok: false, message: "" }, form({ userId: TARGET_ID,
      confirmEmail: "target@example.test", reason: "ลบบัญชีตามคำขอและสิ้นสุดสัญญาจ้าง" }));
    expect(result.ok).toBe(true);
    expect(mocks.writes.some((write) => write.kind === "delete" && write.table === "profiles")).toBe(true);
    expect(mocks.audits).toHaveLength(1);
    expect(mocks.audits[0]).toMatchObject({ action: "user.delete.permanent", entityId: TARGET_ID,
      before: { id: TARGET_ID, email: "t***@example.test", displayName: "***" }, metadata: { references: [], auditActorReferences: 0 } });
  });
});

describe("F9: access-request approval guards", () => {
  function approverAccess(teamIds: string[] = []) {
    return actorAccess({ grants: [grant("core.access_request.approve", "ALL"), grant("work.task.read", "TEAM")], teamIds });
  }

  it("refuses to approve your own request and audits the attempt", async () => {
    const { decideAccessRequestAction } = await import("./access-request-actions");
    mocks.access = approverAccess();
    install([
      { table: "access_requests", rows: [{ id: "request-1", requesterId: ACTOR_ID, moduleId: "work", status: "pending", reason: "need it" }] },
    ]);
    const result = await decideAccessRequestAction({ ok: false, message: "" }, form({
      requestId: "77777777-7777-4777-8777-777777777777", decision: "approve", roleId: ROLE_ID, scopeType: "OWN",
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("คำขอของตนเอง");
    const audits = mocks.writes.filter((write) => write.kind === "insert" && write.table === "audit_logs");
    expect(audits).toHaveLength(1);
    expect((audits[0].values as { action: string; metadata: Record<string, unknown> }).action).toBe("access.request.decision.rejected");
    expect((audits[0].values as { metadata: Record<string, unknown> }).metadata).toMatchObject({ reasonCode: "ACCESS_REQUEST_SELF_APPROVAL" });
  });

  it("refuses an ALL-scope grant by a TEAM-scope approver and audits the attempt", async () => {
    const { decideAccessRequestAction } = await import("./access-request-actions");
    mocks.access = approverAccess();
    install([
      { table: "access_requests", rows: [{ id: "request-2", requesterId: TARGET_ID, moduleId: "work", status: "pending", reason: "need it" }] },
      { table: "roles", rows: [{ id: ROLE_ID, code: "viewer", name: "Viewer" }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
    ]);
    const result = await decideAccessRequestAction({ ok: false, message: "" }, form({
      requestId: "88888888-8888-4888-8888-888888888888", decision: "approve", roleId: ROLE_ID, scopeType: "ALL",
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ขอบเขตข้อมูล");
    const audits = mocks.writes.filter((write) => write.kind === "insert" && write.table === "audit_logs");
    expect((audits[0].values as { metadata: Record<string, unknown> }).metadata)
      .toMatchObject({ reasonCode: "ACCESS_REQUEST_SCOPE_NOT_CONTAINED" });
    expect(mocks.writes.some((write) => write.kind === "insert" && write.table === "user_role_assignments")).toBe(false);
  });

  it("denies a TEAM approval for a primary team outside the approver's teams", async () => {
    const { decideAccessRequestAction } = await import("./access-request-actions");
    const peerTeamId = "77777777-7777-4777-8777-777777777777";
    mocks.access = approverAccess([TEAM_ID]);
    install([
      { table: "access_requests", rows: [{ id: "request-peer", requesterId: TARGET_ID, moduleId: "work", status: "pending", reason: "need it" }] },
      { table: "roles", rows: [{ id: ROLE_ID, code: "viewer", name: "Viewer" }] },
      { table: "teams", rows: [{ id: peerTeamId }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
    ]);
    const result = await decideAccessRequestAction({ ok: false, message: "" }, form({
      requestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", decision: "approve", roleId: ROLE_ID,
      scopeType: "TEAM", teamId: peerTeamId,
    }));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ทีมนอกขอบเขต");
    const audits = mocks.writes.filter((write) => write.kind === "insert" && write.table === "audit_logs");
    expect((audits[0].values as { metadata: Record<string, unknown> }).metadata)
      .toMatchObject({ reasonCode: "ACCESS_REQUEST_SCOPE_NOT_CONTAINED" });
    expect(mocks.writes.some((write) => write.kind === "insert" && write.table === "user_role_assignments")).toBe(false);
  });

  it("allows a TEAM approval for a primary team inside the approver's teams", async () => {
    const { decideAccessRequestAction } = await import("./access-request-actions");
    mocks.access = approverAccess([TEAM_ID]);
    install([
      { table: "access_requests", rows: [{ id: "request-contained", requesterId: TARGET_ID, moduleId: "work", status: "pending", reason: "need it" }] },
      { table: "roles", rows: [{ id: ROLE_ID, code: "viewer", name: "Viewer" }] },
      { table: "teams", rows: [{ id: TEAM_ID }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
    ]);
    mocks.returning = [{ id: "assignment-new" }];
    const result = await decideAccessRequestAction({ ok: false, message: "" }, form({
      requestId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", decision: "approve", roleId: ROLE_ID,
      scopeType: "TEAM", teamId: TEAM_ID,
    }));
    expect(result.ok).toBe(true);
    expect(mocks.writes.find((write) => write.kind === "insert" && write.table === "user_role_assignments")?.values)
      .toMatchObject({ teamId: TEAM_ID });
  });

  it("locks and rechecks the team before writing an approved assignment", async () => {
    const { decideAccessRequestAction } = await import("./access-request-actions");
    mocks.access = approverAccess([TEAM_ID]);
    install([
      { table: "access_requests", rows: [{ id: "request-concurrent", requesterId: TARGET_ID, moduleId: "work", status: "pending", reason: "need it" }] },
      { table: "roles", rows: [{ id: ROLE_ID, code: "viewer", name: "Viewer" }] },
      { table: "teams", rows: [] },
    ]);

    const result = await decideAccessRequestAction({ ok: false, message: "" }, form({
      requestId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", decision: "approve", roleId: ROLE_ID,
      scopeType: "TEAM", teamId: TEAM_ID,
    }));

    expect(result).toMatchObject({ ok: false, message: "มีทีมที่เลือกไม่พร้อมใช้งาน" });
    const lock = mocks.events.findIndex((event) => event.kind === "execute" && event.sql?.includes("pg_advisory_xact_lock"));
    const statusRead = mocks.events.findIndex((event, index) => index > lock && event.kind === "select" && event.table === "teams");
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(statusRead).toBeGreaterThan(lock);
    expect(mocks.writes.some((write) => write.kind === "insert" && write.table === "user_role_assignments")).toBe(false);
    expect(mocks.audits.some((audit) => audit.action === "access.request.approve")).toBe(false);
  });

  it("uses sorted unique team locks for multi-team approvals", () => {
    const source = readFileSync(join(process.cwd(), "src/app/(platform)/admin/access-request-actions.ts"), "utf8");
    expect(source).toContain("const lockedTeamIds = [...new Set(teamIdsToCheck)].sort()");
    expect(source).toContain("pg_advisory_xact_lock(hashtextextended(${lockedTeamId}, 1))");
  });

  it("states the acting identity before writing an approved assignment", async () => {
    const { decideAccessRequestAction } = await import("./access-request-actions");
    mocks.access = approverAccess();
    install([
      { table: "access_requests", rows: [{ id: "request-3", requesterId: TARGET_ID, moduleId: "work", status: "pending", reason: "need it" }] },
      { table: "roles", rows: [{ id: ROLE_ID, code: "viewer", name: "Viewer" }] },
      { table: "role_permissions", rows: [{ code: "work.task.read" }] },
    ]);
    mocks.returning = [{ id: "assignment-new" }];
    const result = await decideAccessRequestAction({ ok: false, message: "" }, form({
      requestId: "99999999-9999-4999-8999-999999999999", decision: "approve", roleId: ROLE_ID, scopeType: "OWN",
    }));
    expect(result.ok).toBe(true);
    // The 0077 assignment guard reads app.user_id; the approval used to rely on the
    // runtime login happening to own the table instead.
    const identity = mocks.writes.findIndex((write) => write.kind === "execute");
    expect(sqlText(mocks.writes[identity].where)).toContain("set_config('app.user_id'");
    const assignmentWrite = mocks.writes.findIndex((write) => write.kind === "insert" && write.table === "user_role_assignments");
    expect(assignmentWrite).toBeGreaterThan(identity);
  });

  it("sets app.user_id inside every transaction that writes user_role_assignments", () => {
    for (const file of ["src/app/(platform)/admin/actions.ts", "src/app/(platform)/admin/access-request-actions.ts"]) {
      const source = readFileSync(join(process.cwd(), file), "utf8");
      const writes = [...source.matchAll(/(?:tx\.)?(insert|update)\(userRoleAssignments\)/g)].map((match) => match.index ?? 0);
      expect(writes.length, `${file} writes assignments`).toBeGreaterThan(0);
      for (const index of writes) {
        const materialTransaction = source.lastIndexOf("async (tx) => {", index);
        const directTransaction = source.lastIndexOf("transaction(async (tx) => {", index);
        const transactionStart = Math.max(materialTransaction, directTransaction);
        const identity = source.lastIndexOf("set_config('app.user_id'", index);
        expect(transactionStart, `${file}: assignment write is in a transaction`).toBeGreaterThanOrEqual(0);
        expect(identity, `${file}: assignment-writing transaction sets the acting GUC`).toBeGreaterThan(transactionStart);
      }
    }
  });
});
