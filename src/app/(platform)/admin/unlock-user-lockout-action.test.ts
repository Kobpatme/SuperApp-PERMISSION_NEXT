import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, type Table } from "drizzle-orm";

type Row = Record<string, unknown>;
type Step = { table: string; rows: Row[] };
type Audit = { action: string; metadata?: Record<string, unknown> };

const state = vi.hoisted(() => ({
  access: null as unknown,
  steps: [] as Step[],
  cursor: 0,
  audits: [] as Audit[],
  writes: [] as { kind: string; table: string; values?: unknown }[],
  revokes: [] as { userId: string; reason: string }[],
  db: null as unknown,
}));

vi.mock("@/lib/access", () => ({ getIdentityAccessContext: async () => state.access }));
vi.mock("@/db", () => ({ getDb: () => state.db }));
vi.mock("@/lib/material-change", () => ({
  runMaterialChange: async (change: { audit: Audit }, mutate: (tx: unknown) => Promise<unknown>) => {
    state.audits.push(change.audit);
    return mutate(state.db);
  },
}));
vi.mock("@/lib/auth-session-service", () => ({
  revokeUserSessions: async (_tx: unknown, userId: string, reason: string) => { state.revokes.push({ userId, reason }); },
}));
vi.mock("@/lib/notifications", () => ({ createNotification: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@node-rs/argon2", () => ({ hash: vi.fn() }));

class Query implements PromiseLike<Row[]> {
  private table = "";
  private valuesToWrite: unknown;

  constructor(private readonly kind: "select" | "update" | "execute", table?: Table) {
    if (table) this.table = getTableName(table);
  }

  from(table: Table) { this.table = getTableName(table); return this; }
  innerJoin() { return this; }
  leftJoin() { return this; }
  where() { return this; }
  limit() { return this; }
  set(values: unknown) { this.valuesToWrite = values; return this; }

  private settle() {
    if (this.kind === "select") {
      const step = state.steps[state.cursor++];
      if (!step || step.table !== this.table) throw new Error(`unexpected select from ${this.table}`);
      return step.rows;
    }
    state.writes.push({ kind: this.kind, table: this.table, values: this.valuesToWrite });
    return [];
  }

  then<TResult1 = Row[], TResult2 = never>(
    onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve().then(() => this.settle()).then(onfulfilled, onrejected);
  }
}

const ACTOR_ID = "11111111-1111-4111-8111-111111111111";
const TARGET_ID = "22222222-2222-4222-8222-222222222222";

function install(steps: Step[]) {
  state.steps = steps;
  state.cursor = 0;
  state.audits = [];
  state.writes = [];
  state.revokes = [];
  state.db = {
    select: () => new Query("select"),
    update: (table: Table) => new Query("update", table),
    execute: () => new Query("execute"),
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({
      execute: async (query: unknown) => {
        // The action reads local_credentials through a raw SQL select inside the
        // transaction; route it to the next staged step when the SQL names it.
        const sqlText = JSON.stringify((query as { queryChunks?: unknown })?.queryChunks ?? "");
        const step = state.steps[state.cursor];
        if (step && step.table === "local_credentials" && sqlText.includes("local_credentials")) {
          state.cursor += 1;
          return step.rows;
        }
        return [];
      },
      select: () => new Query("select"),
      update: (table: Table) => new Query("update", table),
    }),
  };
}

function unlockForm(userId: string) {
  const form = new FormData();
  form.set("userId", userId);
  form.set("reason", "ปลดล็อกหลังตรวจสอบตัวตนแล้ว");
  return form;
}

beforeEach(() => {
  state.access = {
    userId: ACTOR_ID,
    passwordChangeRequired: false,
    isPlatformAdmin: false,
    subject: { userId: ACTOR_ID, teamIds: [], grants: [{ permission: "core.user.manage", scope: "ALL" }] },
  };
  install([]);
});

describe("unlockUserLockoutAction", () => {
  it("refuses self-unlock, directs the actor to another administrator, and audits the rejection", async () => {
    const { unlockUserLockoutAction } = await import("./actions");

    const result = await unlockUserLockoutAction({ ok: false, message: "" }, unlockForm(ACTOR_ID));

    expect(result).toMatchObject({ ok: false });
    expect(result.message).toContain("ผู้ดูแลระบบคนอื่น");
    expect(state.audits).toEqual([expect.objectContaining({
      action: "user.lockout.unlock.rejected",
      metadata: expect.objectContaining({ rejected: true, reasonCode: "SELF_UNLOCK_FORBIDDEN" }),
    })]);
    expect(state.writes).toHaveLength(0);
  });

  it("refuses a TEAM-scoped actor unlocking an ALL-scoped target and audits the rejection", async () => {
    const { unlockUserLockoutAction } = await import("./actions");
    state.access = {
      userId: ACTOR_ID,
      passwordChangeRequired: false,
      isPlatformAdmin: false,
      subject: { userId: ACTOR_ID, teamIds: [], grants: [
        { permission: "core.user.manage", scope: "ALL" },
        { permission: "work.task.read", scope: "TEAM" },
      ] },
    };
    install([
      { table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test" }] },
      { table: "user_role_assignments", rows: [{ roleCode: "user", capability: "work.task.read" }] },
      { table: "user_role_assignments", rows: [{ id: "assignment-1", roleId: "role-1", source: "manual", roleCode: "user",
        capability: "work.task.read", grantPermission: null, scopeType: "ALL" }] },
    ]);

    const result = await unlockUserLockoutAction({ ok: false, message: "" }, unlockForm(TARGET_ID));

    expect(result).toMatchObject({ ok: false });
    expect(result.message).toContain("ขอบเขตข้อมูล");
    expect(result.message).toContain("ALL");
    expect(state.audits).toEqual([expect.objectContaining({
      action: "user.lockout.unlock.rejected",
      metadata: expect.objectContaining({ rejected: true, reasonCode: "CURRENT_SCOPE_NOT_CONTAINED" }),
    })]);
    expect(state.writes).toHaveLength(0);
  });

  it("audits a rejection when the target is not locked", async () => {
    const { unlockUserLockoutAction } = await import("./actions");
    install([
      { table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test" }] },
      { table: "user_role_assignments", rows: [] },
      { table: "user_role_assignments", rows: [] },
      { table: "local_credentials", rows: [{ failedAttempts: 3, lockedUntil: null }] },
    ]);

    const result = await unlockUserLockoutAction({ ok: false, message: "" }, unlockForm(TARGET_ID));

    expect(result).toMatchObject({ ok: false });
    expect(result.message).toContain("ไม่ได้ถูกล็อก");
    expect(state.audits).toEqual([expect.objectContaining({
      action: "user.lockout.unlock.rejected",
      metadata: expect.objectContaining({ rejected: true, reasonCode: "ACCOUNT_NOT_LOCKED" }),
    })]);
    expect(state.writes).toHaveLength(0);
    expect(state.revokes).toHaveLength(0);
  });

  it("lets a platform administrator unlock an ALL-scoped target and preserves the audit trail", async () => {
    const { unlockUserLockoutAction } = await import("./actions");
    state.access = { ...state.access as object, isPlatformAdmin: true };
    const lockedUntil = new Date("2099-11-22T12:00:00.000Z");
    install([
      { table: "profiles", rows: [{ id: TARGET_ID, email: "target@example.test" }] },
      { table: "user_role_assignments", rows: [{ roleCode: "user", capability: "core.user.manage" }] },
      { table: "user_role_assignments", rows: [{ id: "assignment-1", roleId: "role-1", source: "manual", roleCode: "user",
        capability: "core.user.manage", grantPermission: null, scopeType: "ALL" }] },
      { table: "local_credentials", rows: [{ failedAttempts: 5, lockedUntil }] },
    ]);

    const result = await unlockUserLockoutAction({ ok: false, message: "" }, unlockForm(TARGET_ID));

    expect(result).toMatchObject({ ok: true });
    expect(state.writes.find((write) => write.table === "local_credentials")?.values).toMatchObject({ failedAttempts: 0, lockedUntil: null });
    expect(state.revokes).toEqual([{ userId: TARGET_ID, reason: "admin_revoked" }]);
    expect(state.audits).toHaveLength(1);
    expect(state.audits[0]).toMatchObject({
      action: "user.lockout.unlock",
      metadata: { sessionsRevoked: true, previousFailedAttempts: 5, previousLockedUntil: lockedUntil.toISOString() },
    });
  });
});
