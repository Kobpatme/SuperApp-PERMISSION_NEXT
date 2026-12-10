"use server";

import { hash } from "@node-rs/argon2";
import { and, eq, gt, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { dataScopeGrants, localCredentials, permissions, positionSelectedTeams, positions, profiles, rolePermissions, roles, teams, userRoleAssignments, userTeams } from "@/db/schema";
import { revokeUserSessions } from "@/lib/auth-session-service";
import { adminCapabilityCatalog, ownRoleLockoutMessage, parseAssignmentScope, parseCapabilityScopeOverrides, parseCatalogCapabilities } from "@/lib/admin-access-contract";
import { buildGrantValues, unsupportedFallbackScope } from "@/lib/assignment-grant-plan";
import { dataScopeLabel } from "@/lib/access-request-domain";
import { getIdentityAccessContext } from "@/lib/access";
import { isAuthorized } from "@/lib/authorization";
import { dataScopeTypes, type DataScopeType } from "@/lib/authorization";
import { runMaterialChange } from "@/lib/material-change";
import { maskPiiForAudit } from "@/lib/mask-pii-for-audit";
import { countAuditActorReferences, formatDeletionBlockers, getDeletionBlockingReferences, isForeignKeyViolation } from "@/lib/deletion-reference-guard";
import { deletePositionOrTeamPermanentlyInTransaction, deleteUserPermanentlyInTransaction } from "@/lib/permanent-delete";
import { validatePassword } from "@/lib/password-policy";
import { activeAssignmentWindow } from "@/lib/assignment-window";
import { modules } from "@/lib/module-registry";
import {
  PLATFORM_ADMIN_ROLE_CODE,
  PRIVILEGED_REASON_MIN_LENGTH,
  capabilityCodes as guardCapabilityCodes,
  missingCapabilities,
  passwordResetDenial,
  privilegedOperationDenial,
  privilegedReason,
  roleAssignmentDenial,
  scopeContainmentDenial,
  scopeEscalations,
  selectedTeamIdsByCapability as guardSelectedTeams,
  scopesByCapability as guardScopeCollapse,
  scopeRank as guardScopeRank,
  selfAccessChangeDenial,
  type PrivilegeActor,
  type PrivilegedOperation,
} from "@/lib/admin-privilege-guard";

export type AdminActionState = { ok: boolean; message: string };
const denied = { ok: false, message: "ไม่มีสิทธิ์จัดการผู้ใช้" };
const passwordOptions = { memoryCost: 19456, timeCost: 2, parallelism: 1, outputLen: 32 };

async function requireAdmin(permission = "core.user.manage") {
  const access = await getIdentityAccessContext();
  if (access.passwordChangeRequired || !isAuthorized(access.subject, permission)) return null;
  return access;
}

async function requirePermanentDeleteAdmin(permission: string, action: string, entityType: string, message: string) {
  const access = await getIdentityAccessContext();
  if (!access.passwordChangeRequired && isAuthorized(access.subject, permission)) return access;
  if (access.userId) await recordRejectedAdminAction({ actorId: access.userId, action, entityType,
    reasonCode: access.passwordChangeRequired ? "PASSWORD_CHANGE_REQUIRED" : "CAPABILITY_REQUIRED", reason: message });
  return null;
}

type AdminAccess = NonNullable<Awaited<ReturnType<typeof requireAdmin>>>;

/** The actor's own effective capabilities and per-capability data scopes. */
function actorPrivileges(access: AdminAccess): PrivilegeActor {
  const grants = access.subject?.grants ?? [];
  return {
    userId: access.userId,
    isPlatformAdmin: Boolean(access.isPlatformAdmin),
    capabilities: guardCapabilityCodes(grants),
    scopesByCapability: guardScopeCollapse(grants),
    selectedTeamIdsByCapability: guardSelectedTeams(grants),
    teamIds: access.subject?.teamIds ?? [],
  };
}

/**
 * Capabilities the account holds through assignments in force now.
 *
 * Profile status is deliberately NOT filtered here: a deactivated administrator
 * is still an administrator to the guard, otherwise suspending the account would
 * make `resetPasswordAction` treat it as an ordinary user and skip the privileged
 * confirmation — the exact account an attacker would want to take over.
 */
async function loadUserPrivileges(userId: string) {
  const rows = await getDb().select({ roleCode: roles.code, capability: rolePermissions.permissionCode })
    .from(userRoleAssignments)
    .innerJoin(roles, eq(roles.id, userRoleAssignments.roleId))
    .leftJoin(rolePermissions, eq(rolePermissions.roleId, userRoleAssignments.roleId))
    .where(and(eq(userRoleAssignments.userId, userId), activeAssignmentWindow(new Date())));
  return {
    isPlatformAdmin: rows.some((row) => row.roleCode === PLATFORM_ADMIN_ROLE_CODE),
    capabilities: [...new Set(rows.map((row) => row.capability).filter((code): code is string => Boolean(code)))],
  };
}

/**
 * What an account can do right now, and through which assignment.
 *
 * The access editor replaces every live assignment, so it must be able to say what it
 * is removing: containment is checked against the target's CURRENT capabilities and
 * per-capability scopes (not only the ones being granted), and the same content is
 * recorded in the audit so a reviewer can reconstruct what the edit destroyed.
 */
async function loadAssignmentPrivileges(userId: string, db: Pick<ReturnType<typeof getDb>, "select"> = getDb()) {
  const now = new Date();
  const rows = await db.select({
    id: userRoleAssignments.id, roleId: userRoleAssignments.roleId, teamId: userRoleAssignments.teamId,
    source: userRoleAssignments.source, roleCode: roles.code,
    capability: rolePermissions.permissionCode, grantPermission: dataScopeGrants.permissionCode, scopeType: dataScopeGrants.scopeType,
    selectedTeamId: dataScopeGrants.selectedTeamId,
  })
    .from(userRoleAssignments)
    .innerJoin(roles, eq(roles.id, userRoleAssignments.roleId))
    .leftJoin(rolePermissions, eq(rolePermissions.roleId, userRoleAssignments.roleId))
    .leftJoin(dataScopeGrants, eq(dataScopeGrants.assignmentId, userRoleAssignments.id))
    .where(and(eq(userRoleAssignments.userId, userId), activeAssignmentWindow(now)));
  const assignments = new Map<string, { id: string; roleId: string; teamId: string | null; roleCode: string; source: string;
    capabilities: Set<string>; scopesByCapability: Record<string, DataScopeType>; selectedTeamIdsByCapability: Record<string, Set<string>> }>();
  for (const row of rows) {
    const key = String(row.id ?? "");
    let assignment = assignments.get(key);
    if (!assignment) {
      assignment = { id: key, roleId: String(row.roleId ?? ""), teamId: row.teamId ? String(row.teamId) : null,
        roleCode: String(row.roleCode ?? ""), source: String(row.source ?? "position"), capabilities: new Set<string>(),
        scopesByCapability: {}, selectedTeamIdsByCapability: {} };
      assignments.set(key, assignment);
    }
    if (!row.capability) continue;
    const scope = dataScopeTypes.find((type) => type === row.scopeType);
    if (!scope) continue;
    // Match the effective-access resolver: a broad grant row applies to the whole
    // assignment, while a permission-specific row contributes only to that capability.
    // A role permission without a matching scope grant is not effective access.
    if (row.grantPermission && row.grantPermission !== row.capability) continue;
    assignment.capabilities.add(row.capability);
    const current = assignment.scopesByCapability[row.capability];
    if (!current || guardScopeRank(scope) > guardScopeRank(current)) assignment.scopesByCapability[row.capability] = scope;
    if (scope === "SELECTED_TEAMS" && row.selectedTeamId) {
      (assignment.selectedTeamIdsByCapability[row.capability] ??= new Set()).add(row.selectedTeamId);
    }
  }
  const list = [...assignments.values()];
  const selectedTeamGrants = list.flatMap((item) => Object.entries(item.selectedTeamIdsByCapability)
    .flatMap(([permission, ids]) => [...ids].map((selectedTeamId) => ({ permission, scope: "SELECTED_TEAMS" as const, selectedTeamId }))));
  const teamIdsByCapability = Object.fromEntries([...new Set(list.flatMap((item) => [...item.capabilities]))].map((code) => [code,
    [...new Set(list.filter((item) => item.scopesByCapability[code] === "TEAM" && item.teamId)
      .map((item) => item.teamId as string))].sort()]));
  return {
    isPlatformAdmin: list.some((item) => item.roleCode === PLATFORM_ADMIN_ROLE_CODE),
    capabilities: [...new Set(list.flatMap((item) => [...item.capabilities]))],
    scopesByCapability: guardScopeCollapse(list.flatMap((item) =>
      Object.entries(item.scopesByCapability).map(([permission, scope]) => ({ permission, scope })))),
    selectedTeamIdsByCapability: guardSelectedTeams(selectedTeamGrants),
    teamIdsByCapability,
    assignments: list.map((item) => ({ id: item.id, roleId: item.roleId, teamId: item.teamId, roleCode: item.roleCode, source: item.source,
      capabilities: [...item.capabilities].sort(), scopesByCapability: item.scopesByCapability,
      selectedTeamIdsByCapability: Object.fromEntries(Object.entries(item.selectedTeamIdsByCapability).map(([code, ids]) => [code, [...ids].sort()])) })),
  };
}

async function roleCapabilityCodes(roleId: string, db: Pick<ReturnType<typeof getDb>, "select"> = getDb()) {
  const rows = await db.select({ code: rolePermissions.permissionCode }).from(rolePermissions).where(eq(rolePermissions.roleId, roleId));
  return rows.map((row) => row.code);
}

/**
 * A rejected privileged attempt is evidence the same way a successful change is:
 * record it before returning the refusal so an escalation attempt is never silent.
 */
async function recordRejectedAdminAction(input: {
  actorId: string;
  action: string;
  entityType: string;
  entityId?: string;
  reasonCode: string;
  reason: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await runMaterialChange({ audit: { actorId: input.actorId, moduleId: "core", action: `${input.action}.rejected`, entityType: input.entityType,
      entityId: input.entityId, requestId: crypto.randomUUID(),
      metadata: { rejected: true, reasonCode: input.reasonCode, reason: input.reason, ...input.metadata } } }, async () => undefined);
  } catch (error) {
    console.error("Unable to audit rejected admin operation", error);
  }
}


function validPassword(value: string) {
  return validatePassword(value).ok;
}

/** Narrows a stored scope column (guarded by a CHECK constraint) to the typed scope set. */
function scopeOf(value: string): DataScopeType {
  return dataScopeTypes.find((scope) => scope === value) ?? "OWN";
}

/** The scope a grant request asks for, per capability, before overrides narrow it. */
function uniformScopes(capabilities: readonly string[], scopeType: DataScopeType): Record<string, DataScopeType> {
  return Object.fromEntries(capabilities.map((code) => [code, scopeType]));
}

function selectedTeamsForCapabilities(capabilities: readonly string[], scopes: Readonly<Record<string, DataScopeType>>,
  selectedTeamIds: readonly string[]) {
  return Object.fromEntries(capabilities.filter((code) => scopes[code] === "SELECTED_TEAMS").map((code) => [code, [...selectedTeamIds]]));
}

function primaryTeamForCapabilities(capabilities: readonly string[], scopes: Readonly<Record<string, DataScopeType>>, teamId: string) {
  return Object.fromEntries(capabilities.filter((code) => scopes[code] === "TEAM").map((code) => [code, teamId ? [teamId] : []]));
}

/** TEAM positions are templates; use the actor's contained identities until a user supplies the concrete primary team. */
function actorTeamIdentitiesForCapabilities(actor: PrivilegeActor, capabilities: readonly string[],
  scopes: Readonly<Record<string, DataScopeType>>) {
  return Object.fromEntries(capabilities.filter((code) => scopes[code] === "TEAM").map((code) => [code,
    actor.scopesByCapability?.[code] === "SELECTED_TEAMS"
      ? actor.selectedTeamIdsByCapability?.[code] ?? []
      : actor.teamIds ?? []]));
}

function grantPlanContainment(actor: PrivilegeActor) {
  return actor.isPlatformAdmin ? { isPlatformAdmin: true as const } : { isPlatformAdmin: false as const,
    scopesByCapability: actor.scopesByCapability, selectedTeamIdsByCapability: actor.selectedTeamIdsByCapability,
    teamIds: actor.teamIds };
}

function normalizeRoleCode(value: string) {
  return value.trim().toLocaleLowerCase("en-US").replace(/[^a-z0-9_-]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
}

export async function createUserAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin();
  if (!access) return denied;
  const displayName = String(form.get("displayName") || "").trim();
  const email = String(form.get("email") || "").trim().toLocaleLowerCase("en-US");
  const employeeCode = String(form.get("employeeCode") || "").trim();
  const positionId = String(form.get("positionId") || "");
  const teamId = String(form.get("teamId") || "");
  const password = String(form.get("password") || "");
  if (displayName.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || !/^[0-9a-f-]{36}$/i.test(positionId)) return { ok: false, message: "กรอกชื่อ อีเมล และตำแหน่งให้ครบ" };
  if (!validPassword(password)) return { ok: false, message: "รหัสผ่านชั่วคราวต้องมีอย่างน้อย 12 ตัว และมีตัวอักษร ตัวเลข และสัญลักษณ์" };
  const [position] = await getDb().select().from(positions).where(and(eq(positions.id, positionId), eq(positions.isActive, true))).limit(1);
  if (!position) return { ok: false, message: "ไม่พบตำแหน่งที่เลือก" };
  const [positionRole] = await getDb().select({ code: roles.code }).from(roles).where(eq(roles.id, position.roleId)).limit(1);
  if (!positionRole) return { ok: false, message: "ไม่พบชุดสิทธิ์ของตำแหน่งที่เลือก" };
  const positionCapabilities = await roleCapabilityCodes(position.roleId);
  const actor = actorPrivileges(access);
  const assignmentDenial = roleAssignmentDenial({ actor, roleCode: positionRole.code, roleCapabilities: positionCapabilities });
  if (assignmentDenial) {
    await recordRejectedAdminAction({ actorId: access.userId, action: "user.create", entityType: "profile", reasonCode: assignmentDenial.code,
      reason: assignmentDenial.message, metadata: { positionId, roleCode: positionRole.code } });
    return { ok: false, message: assignmentDenial.message };
  }
  // Handing out a role is not enough: the data scope attached to it must also fit
  // inside what the actor holds, otherwise a TEAM-scope administrator could mint a
  // puppet account with ALL-scope access and then use it.
  const positionScope = scopeOf(position.scopeType);
  const positionTeams = positionScope === "SELECTED_TEAMS"
    ? await getDb().select({ teamId: positionSelectedTeams.teamId }).from(positionSelectedTeams).where(eq(positionSelectedTeams.positionId, position.id))
    : [];
  const positionTeamIds = positionTeams.map((row) => row.teamId);
  const positionScopes = uniformScopes(positionCapabilities, positionScope);
  if (positionScope === "TEAM" && !/^[0-9a-f-]{36}$/i.test(teamId)) return { ok: false, message: "ตำแหน่งนี้ต้องกำหนดทีม" };
  if (teamId && !(await getDb().select({ id: teams.id }).from(teams).where(and(eq(teams.id, teamId), eq(teams.isActive, true))).limit(1)).length) return { ok: false, message: "ไม่พบทีมที่เลือก" };
  const scopeDenial = scopeContainmentDenial({ actor, capabilities: positionCapabilities,
    scopesByCapability: positionScopes,
    selectedTeamIdsByCapability: selectedTeamsForCapabilities(positionCapabilities, positionScopes, positionTeamIds),
    teamIdsByCapability: primaryTeamForCapabilities(positionCapabilities, positionScopes, teamId), defaultScope: positionScope });
  if (scopeDenial) {
    await recordRejectedAdminAction({ actorId: access.userId, action: "user.create", entityType: "profile", reasonCode: scopeDenial.code,
      reason: scopeDenial.message, metadata: { positionId, roleCode: positionRole.code, scopeType: positionScope } });
    return { ok: false, message: scopeDenial.message };
  }
  const id = crypto.randomUUID();
  // A new account parked in a platform_admin position is the same grant as
  // promoting an existing one, so it needs the typed confirmation and a reason.
  const createsPlatformAdmin = positionRole.code === PLATFORM_ADMIN_ROLE_CODE;
  const privilegedReason = String(form.get("reason") || "");
  if (createsPlatformAdmin) {
    const privilegedDenial = privilegedOperationDenial({ operation: "grant_platform_admin", actorUserId: access.userId,
      actorIsPlatformAdmin: actor.isPlatformAdmin, targetUserId: id, targetEmail: email, targetIsPlatformAdmin: false,
      confirmEmail: String(form.get("confirmEmail") || ""), reason: privilegedReason });
    if (privilegedDenial) {
      await recordRejectedAdminAction({ actorId: access.userId, action: "user.create", entityType: "profile", entityId: id,
        reasonCode: privilegedDenial.code, reason: privilegedDenial.message, metadata: { positionId, roleCode: positionRole.code, attemptedOperation: "grant_platform_admin" } });
      return { ok: false, message: privilegedDenial.message };
    }
  }
  if (position.scopeType === "SELECTED_TEAMS" && positionTeams.length === 0) return { ok: false, message: "ตำแหน่งนี้ยังไม่ได้เลือกทีมสำหรับขอบเขตหลายทีม" };
  try {
    const passwordHash = await hash(password, passwordOptions);
    await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "user.create", entityType: "profile", entityId: id,
      requestId: crypto.randomUUID(), after: { email, displayName, employeeCode, positionId, teamId: teamId || null, scopeType: position.scopeType, selectedTeamIds: positionTeamIds, status: "active" },
      metadata: { ...(createsPlatformAdmin ? { privilegedOperation: "grant_platform_admin", affectedUserIds: [id], privilegedReason } : {}) } } }, async (tx) => {
      // The DB-level platform_admin assignment guard reads the acting identity.
      await tx.execute(sql`select set_config('app.user_id', ${access.userId}, true)`);
      // Archive and every writer that can create an active holder serialize on the
      // same position-scoped advisory lock. The status is then checked under that lock.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${positionId}, 0))`);
      const [activePosition] = await tx.select({ id: positions.id }).from(positions)
        .where(and(eq(positions.id, positionId), eq(positions.isActive, true))).limit(1);
      if (!activePosition) throw new Error("POSITION_NOT_ACTIVE");
      const referencedTeamIds = [...new Set([teamId, ...positionTeamIds].filter(Boolean))].sort();
      for (const referencedTeamId of referencedTeamIds) {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${referencedTeamId}, 1))`);
      }
      if (referencedTeamIds.length) {
        const activeTeams = await tx.select({ id: teams.id }).from(teams)
          .where(and(inArray(teams.id, referencedTeamIds), eq(teams.isActive, true)));
        if (activeTeams.length !== referencedTeamIds.length) throw new Error("TEAM_NOT_ACTIVE");
      }
      await tx.insert(profiles).values({ id, email, displayName, employeeCode: employeeCode || null, positionId, status: "active" });
      await tx.insert(localCredentials).values({ userId: id, passwordHash, mustChangePassword: true });
      if (teamId) await tx.insert(userTeams).values({ userId: id, teamId, isPrimary: true });
      const [assignment] = await tx.insert(userRoleAssignments).values({ userId: id, roleId: position.roleId, teamId: teamId || null, source: "position", createdBy: access.userId }).returning({ id: userRoleAssignments.id });
      if (position.scopeType === "SELECTED_TEAMS") await tx.insert(dataScopeGrants).values(positionTeamIds.map((selectedTeamId) => ({ assignmentId: assignment.id, scopeType: "SELECTED_TEAMS", selectedTeamId })));
      else await tx.insert(dataScopeGrants).values({ assignmentId: assignment.id, scopeType: position.scopeType });
    });
    revalidatePath("/admin");
    return { ok: true, message: "เพิ่มผู้ใช้แล้ว ผู้ใช้ควรเปลี่ยนรหัสผ่านหลังเข้าสู่ระบบครั้งแรก" };
  } catch (error) {
    if (error instanceof Error && error.message === "POSITION_NOT_ACTIVE") return { ok: false, message: "เพิ่มผู้ใช้ไม่ได้ เพราะตำแหน่งถูกปิดใช้งาน กรุณาเลือกตำแหน่งที่พร้อมใช้งาน" };
    if (error instanceof Error && error.message === "TEAM_NOT_ACTIVE") return { ok: false, message: "เพิ่มผู้ใช้ไม่ได้ เพราะมีทีมหลักหรือทีมในขอบเขตถูกปิดใช้งาน กรุณาเลือกทีมที่พร้อมใช้งาน" };
    console.error("Unable to create local user", error);
    return { ok: false, message: "เพิ่มผู้ใช้ไม่สำเร็จ อีเมลหรือรหัสพนักงานอาจซ้ำ" };
  }
}

export async function createPositionAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin("core.position.manage");
  if (!access) return denied;
  const code = String(form.get("code") || "").trim().toLocaleLowerCase("en-US").replace(/[^a-z0-9_-]/g, "_");
  const name = String(form.get("name") || "").trim();
  const roleId = String(form.get("roleId") || "");
  let scope: ReturnType<typeof parseAssignmentScope>;
  try { scope = parseAssignmentScope(form.get("scopeType"), form.getAll("selectedTeamId")); }
  catch { return { ok: false, message: "ขอบเขตข้อมูลไม่ถูกต้อง หรือยังไม่ได้เลือกทีมสำหรับขอบเขตหลายทีม" }; }
  if (!code || name.length < 2 || !/^[0-9a-f-]{36}$/i.test(roleId)) return { ok: false, message: "ข้อมูลตำแหน่งไม่ครบ" };
  const [newPositionRole] = await getDb().select({ code: roles.code }).from(roles).where(eq(roles.id, roleId)).limit(1);
  if (!newPositionRole) return { ok: false, message: "ไม่พบชุดสิทธิ์ที่เลือก" };
  const actor = actorPrivileges(access);
  const positionCapabilities = await roleCapabilityCodes(roleId);
  const positionDenial = roleAssignmentDenial({ actor, roleCode: newPositionRole.code, roleCapabilities: positionCapabilities });
  if (positionDenial) {
    await recordRejectedAdminAction({ actorId: access.userId, action: "position.create", entityType: "position", reasonCode: positionDenial.code,
      reason: positionDenial.message, metadata: { roleId } });
    return { ok: false, message: positionDenial.message };
  }
  const createPositionScopes = uniformScopes(positionCapabilities, scope.scopeType);
  const positionScopeDenial = scopeContainmentDenial({ actor, capabilities: positionCapabilities,
    scopesByCapability: createPositionScopes,
    selectedTeamIdsByCapability: selectedTeamsForCapabilities(positionCapabilities, createPositionScopes, scope.selectedTeamIds),
    teamIdsByCapability: actorTeamIdentitiesForCapabilities(actor, positionCapabilities, createPositionScopes),
    defaultScope: scope.scopeType });
  if (positionScopeDenial) {
    await recordRejectedAdminAction({ actorId: access.userId, action: "position.create", entityType: "position", reasonCode: positionScopeDenial.code,
      reason: positionScopeDenial.message, metadata: { roleId, scopeType: scope.scopeType } });
    return { ok: false, message: positionScopeDenial.message };
  }
  if (scope.selectedTeamIds.length) {
    const validTeams = await getDb().select({ id: teams.id }).from(teams).where(and(inArray(teams.id, scope.selectedTeamIds), eq(teams.isActive, true)));
    if (validTeams.length !== scope.selectedTeamIds.length) return { ok: false, message: "มีทีมในขอบเขตที่ไม่พร้อมใช้งาน" };
  }
  try {
    const id = crypto.randomUUID();
    await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "position.create", entityType: "position", entityId: id,
      requestId: crypto.randomUUID(), after: { code, name, roleId, scopeType: scope.scopeType, selectedTeamIds: scope.selectedTeamIds } } }, async (tx) => {
      const referencedTeamIds = [...new Set(scope.selectedTeamIds)].sort();
      for (const referencedTeamId of referencedTeamIds) {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${referencedTeamId}, 1))`);
      }
      if (referencedTeamIds.length) {
        const activeTeams = await tx.select({ id: teams.id }).from(teams)
          .where(and(inArray(teams.id, referencedTeamIds), eq(teams.isActive, true)));
        if (activeTeams.length !== referencedTeamIds.length) throw new Error("TEAM_NOT_ACTIVE");
      }
      await tx.insert(positions).values({ id, code, name, roleId, scopeType: scope.scopeType });
      if (scope.selectedTeamIds.length) await tx.insert(positionSelectedTeams).values(scope.selectedTeamIds.map((teamId) => ({ positionId: id, teamId })));
    });
    revalidatePath("/admin");
    return { ok: true, message: "เพิ่มตำแหน่งแล้ว" };
  } catch (error) {
    if (error instanceof Error && error.message === "TEAM_NOT_ACTIVE") return { ok: false, message: "เพิ่มตำแหน่งไม่ได้ เพราะมีทีมในขอบเขตถูกปิดใช้งาน กรุณาเลือกทีมที่พร้อมใช้งาน" };
    return { ok: false, message: "เพิ่มตำแหน่งไม่สำเร็จ รหัสตำแหน่งอาจซ้ำ" };
  }
}

export async function updatePositionAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin("core.position.manage");
  if (!access) return denied;
  const positionId = String(form.get("positionId") || "");
  const name = String(form.get("name") || "").trim();
  const roleId = String(form.get("roleId") || "");
  let scope: ReturnType<typeof parseAssignmentScope>;
  try { scope = parseAssignmentScope(form.get("scopeType"), form.getAll("selectedTeamId")); }
  catch { return { ok: false, message: "ขอบเขตข้อมูลไม่ถูกต้อง หรือยังไม่ได้เลือกทีมสำหรับขอบเขตหลายทีม" }; }
  if (!/^[0-9a-f-]{36}$/i.test(positionId) || name.length < 2 || !/^[0-9a-f-]{36}$/i.test(roleId)) return { ok: false, message: "ข้อมูลตำแหน่งไม่ครบ" };
  const [before] = await getDb().select().from(positions).where(eq(positions.id, positionId)).limit(1);
  if (!before) return { ok: false, message: "ไม่พบตำแหน่ง" };
  const [role] = await getDb().select({ id: roles.id, code: roles.code }).from(roles).where(eq(roles.id, roleId)).limit(1);
  if (!role) return { ok: false, message: "ไม่พบชุดสิทธิ์" };
  const actor = actorPrivileges(access);
  const positionCapabilities = await roleCapabilityCodes(roleId);
  const updatePositionDenial = roleAssignmentDenial({ actor, roleCode: role.code, roleCapabilities: positionCapabilities });
  if (updatePositionDenial) {
    await recordRejectedAdminAction({ actorId: access.userId, action: "position.update", entityType: "position", entityId: positionId,
      reasonCode: updatePositionDenial.code, reason: updatePositionDenial.message, metadata: { roleId } });
    return { ok: false, message: updatePositionDenial.message };
  }
  const updatePositionScopes = uniformScopes(positionCapabilities, scope.scopeType);
  const positionScopeDenial = scopeContainmentDenial({ actor, capabilities: positionCapabilities,
    scopesByCapability: updatePositionScopes,
    selectedTeamIdsByCapability: selectedTeamsForCapabilities(positionCapabilities, updatePositionScopes, scope.selectedTeamIds),
    teamIdsByCapability: actorTeamIdentitiesForCapabilities(actor, positionCapabilities, updatePositionScopes),
    defaultScope: scope.scopeType });
  if (positionScopeDenial) {
    await recordRejectedAdminAction({ actorId: access.userId, action: "position.update", entityType: "position", entityId: positionId,
      reasonCode: positionScopeDenial.code, reason: positionScopeDenial.message, metadata: { roleId, scopeType: scope.scopeType } });
    return { ok: false, message: positionScopeDenial.message };
  }
  // Repointing a position at (or away from) the platform_admin role is a root-level
  // grant even though no user row is written: every holder becomes an administrator
  // the next time their access is saved. The 0077 trigger only watches
  // user_role_assignments, so this path needs its own gate and its own revocation.
  let beforeRoleCode = role.code;
  if (before.roleId !== roleId) {
    const [previousRole] = await getDb().select({ code: roles.code }).from(roles).where(eq(roles.id, before.roleId)).limit(1);
    beforeRoleCode = previousRole?.code ?? "";
  }
  const grantsPlatformAdmin = role.code === PLATFORM_ADMIN_ROLE_CODE && beforeRoleCode !== PLATFORM_ADMIN_ROLE_CODE;
  const revokesPlatformAdmin = beforeRoleCode === PLATFORM_ADMIN_ROLE_CODE && role.code !== PLATFORM_ADMIN_ROLE_CODE;
  const privilegedReason = String(form.get("reason") || "");
  let holders: { userId: string }[] = [];
  if (grantsPlatformAdmin || revokesPlatformAdmin) {
    holders = await getDb().select({ userId: profiles.id }).from(profiles).where(eq(profiles.positionId, positionId));
    const privilegedDenial = privilegedOperationDenial({
      operation: grantsPlatformAdmin ? "grant_platform_admin" : "revoke_platform_admin",
      actorUserId: access.userId, actorIsPlatformAdmin: actor.isPlatformAdmin,
      targetUserId: positionId, targetEmail: before.code, targetIsPlatformAdmin: grantsPlatformAdmin,
      confirmationTarget: "position_code", confirmEmail: String(form.get("confirmEmail") || ""), reason: privilegedReason,
    });
    if (privilegedDenial) {
      await recordRejectedAdminAction({ actorId: access.userId, action: "position.update", entityType: "position", entityId: positionId,
        reasonCode: privilegedDenial.code, reason: privilegedDenial.message,
        metadata: { roleId, beforeRoleCode, affectedUserIds: holders.map((holder) => holder.userId) } });
      return { ok: false, message: privilegedDenial.message };
    }
  }
  const affectedUserIds = holders.map((holder) => holder.userId);
  const roleSwap = before.roleId !== roleId;
  // Privileges are resolved from `user_role_assignments.role_id` (see `@/lib/access`),
  // never from the position row. Repointing or revoking the position therefore had no
  // effect on the holders: their live assignment still pointed at the old role, so the
  // next sign-in restored the old privileges while the audit claimed a clean revocation.
  // Load every live assignment now, so the transaction can expire the ones carrying the
  // old role and report the ones that came from another source instead of pretending
  // they were removed.
  const now = new Date();
  const holderAssignments = (grantsPlatformAdmin || revokesPlatformAdmin) && affectedUserIds.length
    ? await getDb().select({ id: userRoleAssignments.id, userId: userRoleAssignments.userId, roleId: userRoleAssignments.roleId,
        source: userRoleAssignments.source, roleCode: roles.code })
      .from(userRoleAssignments).innerJoin(roles, eq(roles.id, userRoleAssignments.roleId))
      .where(and(inArray(userRoleAssignments.userId, affectedUserIds), activeAssignmentWindow(now)))
    : [];
  const expiringAssignments = holderAssignments.filter((row) => row.roleId === before.roleId && row.source === "position");
  const holdersWithRoleChange = grantsPlatformAdmin
    ? affectedUserIds
    : [...new Set(expiringAssignments.map((row) => row.userId))];
  const survivingAssignments = holderAssignments.filter((row) => row.roleId !== before.roleId)
    .map((row) => ({ id: row.id, userId: row.userId, source: row.source, roleCode: row.roleCode }));
  if (scope.selectedTeamIds.length) {
    const validTeams = await getDb().select({ id: teams.id }).from(teams).where(and(inArray(teams.id, scope.selectedTeamIds), eq(teams.isActive, true)));
    if (validTeams.length !== scope.selectedTeamIds.length) return { ok: false, message: "มีทีมในขอบเขตที่ไม่พร้อมใช้งาน" };
  }
  const beforeTeams = await getDb().select({ teamId: positionSelectedTeams.teamId }).from(positionSelectedTeams).where(eq(positionSelectedTeams.positionId, positionId));
  const after = { ...before, name, roleId, scopeType: scope.scopeType, selectedTeamIds: scope.selectedTeamIds };
  try {
    await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "position.update", entityType: "position", entityId: positionId,
    requestId: crypto.randomUUID(), before: { ...before, beforeRoleCode, selectedTeamIds: beforeTeams.map((row) => row.teamId) }, after,
    metadata: { ...(affectedUserIds.length ? { affectedUserIds, sessionsRevoked: true, privilegedReason,
      privilegesRevoked: revokesPlatformAdmin && expiringAssignments.length > 0,
      holderRoleChanges: holdersWithRoleChange.map((userId) => ({ userId, oldRoleCode: beforeRoleCode, newRoleCode: role.code })),
      expiredAssignmentIds: expiringAssignments.map((row) => row.id),
      ...(survivingAssignments.length ? { survivingAssignments } : { survivingAssignments: [] }) } : {}) } } }, async (tx) => {
    // The 0077 guard reads the acting identity; the re-created assignments below may
    // carry the platform_admin role.
    await tx.execute(sql`select set_config('app.user_id', ${access.userId}, true)`);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${positionId}, 0))`);
    const [activePosition] = await tx.select({ id: positions.id }).from(positions)
      .where(and(eq(positions.id, positionId), eq(positions.isActive, true))).limit(1);
    if (!activePosition) throw new Error("POSITION_NOT_ACTIVE");
    const referencedTeamIds = [...new Set(scope.selectedTeamIds)].sort();
    for (const referencedTeamId of referencedTeamIds) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${referencedTeamId}, 1))`);
    }
    if (referencedTeamIds.length) {
      const activeTeams = await tx.select({ id: teams.id }).from(teams)
        .where(and(inArray(teams.id, referencedTeamIds), eq(teams.isActive, true)));
      if (activeTeams.length !== referencedTeamIds.length) throw new Error("TEAM_NOT_ACTIVE");
    }
    await tx.update(positions).set({ name, roleId, scopeType: scope.scopeType, updatedAt: new Date() }).where(eq(positions.id, positionId));
    await tx.delete(positionSelectedTeams).where(eq(positionSelectedTeams.positionId, positionId));
    if (scope.selectedTeamIds.length) await tx.insert(positionSelectedTeams).values(scope.selectedTeamIds.map((teamId) => ({ positionId, teamId })));
    if (roleSwap && expiringAssignments.length) {
      // The revocation itself: every live assignment the holders hold on the old role
      // must stop being in force, not just lose its session.
      await tx.update(userRoleAssignments).set({ validUntil: now })
        .where(and(eq(userRoleAssignments.roleId, before.roleId), eq(userRoleAssignments.source, "position"), inArray(userRoleAssignments.userId, affectedUserIds),
          lte(userRoleAssignments.validFrom, now), or(isNull(userRoleAssignments.validUntil), gt(userRoleAssignments.validUntil, now))));
    }
    if (grantsPlatformAdmin && affectedUserIds.length) {
      // The grant itself: a holder of the position becomes an administrator only when
      // their membership of the new role exists, so it is written here rather than
      // being implied by the position row.
      const grantValues = buildGrantValues({ capabilityCodes: positionCapabilities,
        defaultScope: { scopeType: scope.scopeType, selectedTeamIds: scope.selectedTeamIds }, overrides: [],
        containment: grantPlanContainment(actor) });
      for (const userId of affectedUserIds) {
        const [assignment] = await tx.insert(userRoleAssignments).values({ userId, roleId, teamId: null, source: "position", createdBy: access.userId })
          .returning({ id: userRoleAssignments.id });
        if (grantValues.length) await tx.insert(dataScopeGrants).values(grantValues.map((value) => ({ ...value, assignmentId: assignment.id })));
      }
    }
    for (const userId of [...affectedUserIds].sort()) await revokeUserSessions(tx, userId, "admin_revoked");
    });
  } catch (error) {
    if (error instanceof Error && error.message === "POSITION_NOT_ACTIVE") return { ok: false, message: "บันทึกตำแหน่งไม่ได้ เพราะตำแหน่งถูกปิดใช้งาน กรุณาเปิดใช้งานก่อนแก้ไข" };
    if (error instanceof Error && error.message === "TEAM_NOT_ACTIVE") return { ok: false, message: "บันทึกตำแหน่งไม่ได้ เพราะมีทีมในขอบเขตถูกปิดใช้งาน กรุณาเลือกทีมที่พร้อมใช้งาน" };
    throw error;
  }
  revalidatePath("/admin");
  const holderNote = !affectedUserIds.length ? " การมอบหมายเดิมยังคงเดิมจนกว่าจะทบทวนผู้ใช้"
    : revokesPlatformAdmin
      ? !expiringAssignments.length
        ? " ไม่พบการมอบหมาย platform_admin ที่ยังใช้งานอยู่ของผู้ถือตำแหน่ง จึงไม่มีสิทธิ์จากตำแหน่งนี้ให้เพิกถอน แต่เซสชันเดิมถูกยกเลิกเพื่อความปลอดภัย"
        : survivingAssignments.length
          ? ` ผู้ถือตำแหน่ง ${holdersWithRoleChange.length} คนถูกเพิกถอนสิทธิ์ผู้ดูแลระบบสูงสุดแล้ว แต่ยังมีการมอบหมายจากแหล่งอื่นคงอยู่ ${survivingAssignments.length} รายการ ซึ่งไม่ได้ให้สิทธิ์ผู้ดูแลระบบสูงสุด`
          : ` ผู้ถือตำแหน่ง ${holdersWithRoleChange.length} คนถูกเพิกถอนสิทธิ์ผู้ดูแลระบบสูงสุด การมอบหมายเดิมหมดอายุแล้ว และต้องเข้าสู่ระบบใหม่`
      : ` ผู้ถือตำแหน่ง ${affectedUserIds.length} คนได้รับสิทธิ์ผู้ดูแลระบบสูงสุด การมอบหมายถูกบันทึกเป็นบทบาทใหม่แล้ว และต้องเข้าสู่ระบบใหม่`;
  return { ok: true, message: `บันทึกตำแหน่ง ${name} แล้ว${holderNote}` };
}

export async function archivePositionAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin("core.position.manage");
  if (!access) return denied;
  const positionId = String(form.get("positionId") || "");
  if (!/^[0-9a-f-]{36}$/i.test(positionId)) return { ok: false, message: "ไม่พบตําแหน่งที่ต้องการปิดใช้งาน" };
  const [position] = await getDb().select().from(positions).where(eq(positions.id, positionId)).limit(1);
  if (!position || !position.isActive) return { ok: false, message: "ตําแหน่งนี้ถูกปิดใช้งานหรือไม่มีอยู่แล้ว" };
  try {
    await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "position.deactivate", entityType: "position", entityId: positionId,
      requestId: crypto.randomUUID(), before: position, after: { ...position, isActive: false } } }, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${positionId}, 0))`);
      const [activeUser] = await tx.select({ id: profiles.id }).from(profiles)
        .where(and(eq(profiles.positionId, positionId), eq(profiles.status, "active"))).limit(1);
      if (activeUser) throw new Error("POSITION_HAS_ACTIVE_USER");
      await tx.update(positions).set({ isActive: false, updatedAt: new Date() })
        .where(and(eq(positions.id, positionId), eq(positions.isActive, true)));
    });
  } catch (error) {
    if (error instanceof Error && error.message === "POSITION_HAS_ACTIVE_USER") {
      return { ok: false, message: `ยังปิดใช้งานตําแหน่ง ${position.name} ไม่ได้ เพราะยังมีผู้ใช้ที่ใช้งานอยู่ในตําแหน่งนี้` };
    }
    throw error;
  }
  revalidatePath("/admin");
  return { ok: true, message: `ปิดใช้งานตําแหน่ง ${position.name} แล้ว` };
}

export async function restorePositionAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin("core.position.manage");
  if (!access) return denied;
  const positionId = String(form.get("positionId") || "");
  if (!/^[0-9a-f-]{36}$/i.test(positionId)) return { ok: false, message: "ไม่พบตําแหน่งที่ต้องการเปิดใช้งาน" };
  const [position] = await getDb().select().from(positions).where(eq(positions.id, positionId)).limit(1);
  if (!position || position.isActive) return { ok: false, message: "ตําแหน่งนี้เปิดใช้งานอยู่หรือไม่มีอยู่" };
  const [role] = await getDb().select({ code: roles.code }).from(roles).where(eq(roles.id, position.roleId)).limit(1);
  if (!role) return { ok: false, message: "ไม่พบชุดสิทธิ์ของตําแหน่ง" };
  const actor = actorPrivileges(access);
  const capabilityCodes = await roleCapabilityCodes(position.roleId);
  const assignmentDenial = roleAssignmentDenial({ actor, roleCode: role.code, roleCapabilities: capabilityCodes });
  if (assignmentDenial) {
    await recordRejectedAdminAction({ actorId: access.userId, action: "position.reactivate", entityType: "position", entityId: positionId,
      reasonCode: assignmentDenial.code, reason: assignmentDenial.message, metadata: { roleId: position.roleId } });
    return { ok: false, message: assignmentDenial.message };
  }
  const selectedTeams = position.scopeType === "SELECTED_TEAMS"
    ? await getDb().select({ teamId: positionSelectedTeams.teamId }).from(positionSelectedTeams).where(eq(positionSelectedTeams.positionId, positionId))
    : [];
  const scopes = uniformScopes(capabilityCodes, scopeOf(position.scopeType));
  const scopeDenial = scopeContainmentDenial({ actor, capabilities: capabilityCodes, scopesByCapability: scopes,
    selectedTeamIdsByCapability: selectedTeamsForCapabilities(capabilityCodes, scopes, selectedTeams.map((row) => row.teamId)),
    teamIdsByCapability: actorTeamIdentitiesForCapabilities(actor, capabilityCodes, scopes), defaultScope: scopeOf(position.scopeType) });
  if (scopeDenial) {
    await recordRejectedAdminAction({ actorId: access.userId, action: "position.reactivate", entityType: "position", entityId: positionId,
      reasonCode: scopeDenial.code, reason: scopeDenial.message, metadata: { roleId: position.roleId, scopeType: position.scopeType } });
    return { ok: false, message: scopeDenial.message };
  }
  const reason = String(form.get("reason") || "");
  if (role.code === PLATFORM_ADMIN_ROLE_CODE) {
    const privilegedDenial = privilegedOperationDenial({ operation: "grant_platform_admin", actorUserId: access.userId,
      actorIsPlatformAdmin: actor.isPlatformAdmin, targetUserId: positionId, targetEmail: position.code,
      targetIsPlatformAdmin: false, confirmationTarget: "position_code", confirmEmail: String(form.get("confirmEmail") || ""), reason });
    if (privilegedDenial) {
      await recordRejectedAdminAction({ actorId: access.userId, action: "position.reactivate", entityType: "position", entityId: positionId,
        reasonCode: privilegedDenial.code, reason: privilegedDenial.message,
        metadata: { roleId: position.roleId, attemptedOperation: "grant_platform_admin" } });
      return { ok: false, message: privilegedDenial.message };
    }
  }
  await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "position.reactivate", entityType: "position", entityId: positionId,
    requestId: crypto.randomUUID(), before: position, after: { ...position, isActive: true },
    metadata: role.code === PLATFORM_ADMIN_ROLE_CODE ? { privilegedOperation: "grant_platform_admin", privilegedReason: reason } : {} } }, async (tx) => {
    await tx.update(positions).set({ isActive: true, updatedAt: new Date() }).where(eq(positions.id, positionId));
  });
  revalidatePath("/admin");
  return { ok: true, message: `เปิดใช้งานตําแหน่ง ${position.name} อีกครั้งแล้ว` };
}

export async function createTeamAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin("core.team.manage");
  if (!access) return { ok: false, message: "ไม่มีสิทธิ์จัดการทีม" };
  const code = String(form.get("code") || "").trim().toLocaleLowerCase("en-US").replace(/[^a-z0-9_-]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
  const name = String(form.get("name") || "").trim();
  if (code.length < 2 || code.length > 64 || name.length < 2 || name.length > 120) {
    return { ok: false, message: "กรอกรหัสทีม 2–64 ตัว และชื่อทีม 2–120 ตัวอักษร" };
  }
  try {
    const id = crypto.randomUUID();
    await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "team.create", entityType: "team", entityId: id,
      requestId: crypto.randomUUID(), after: { code, name, isActive: true } } }, async (tx) => {
      await tx.insert(teams).values({ id, code, name, isActive: true });
    });
    revalidatePath("/admin");
    return { ok: true, message: `เพิ่มทีม ${name} แล้ว และพร้อมกำหนดให้ผู้ใช้` };
  } catch (error) {
    console.error("Unable to create team", error);
    return { ok: false, message: "เพิ่มทีมไม่สำเร็จ รหัสทีมอาจซ้ำกับทีมที่มีอยู่" };
  }
}

export async function updateTeamAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin("core.team.manage");
  if (!access) return { ok: false, message: "ไม่มีสิทธิ์จัดการทีม" };
  const teamId = String(form.get("teamId") || "");
  const name = String(form.get("name") || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(teamId) || name.length < 2 || name.length > 120) return { ok: false, message: "ชื่อทีมต้องมี 2–120 ตัวอักษร" };
  const [before] = await getDb().select().from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!before || !before.isActive) return { ok: false, message: "ไม่พบทีม" };
  await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "team.update", entityType: "team", entityId: teamId, requestId: crypto.randomUUID(), before, after: { ...before, name } } }, async (tx) => {
    await tx.update(teams).set({ name, updatedAt: new Date() }).where(eq(teams.id, teamId));
  });
  revalidatePath("/admin");
  return { ok: true, message: `เปลี่ยนชื่อทีมเป็น ${name} แล้ว` };
}

export async function createRoleAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin("core.role.manage");
  if (!access) return { ok: false, message: "ไม่มีสิทธิ์จัดการบทบาท" };
  const code = normalizeRoleCode(String(form.get("code") || ""));
  const name = String(form.get("name") || "").trim();
  const description = String(form.get("description") || "").trim();
  const sourceRoleId = String(form.get("sourceRoleId") || "");
  if (code.length < 2 || code.length > 64 || name.length < 2 || name.length > 120) return { ok: false, message: "กรอกรหัสและชื่อบทบาทให้ครบ" };
  let capabilityCodes: string[] = [];
  if (sourceRoleId) {
    if (!/^[0-9a-f-]{36}$/i.test(sourceRoleId)) return { ok: false, message: "บทบาทต้นแบบไม่ถูกต้อง" };
    const rows = await getDb().select({ code: rolePermissions.permissionCode }).from(rolePermissions).where(eq(rolePermissions.roleId, sourceRoleId));
    capabilityCodes = rows.map((row) => row.code).filter((value) => adminCapabilityCatalog.some((item) => item.code === value));
  }
  // The reserved code is not a name an editor may choose: a role called
  // platform_admin would be treated as root by every read path.
  if (code === PLATFORM_ADMIN_ROLE_CODE) {
    await recordRejectedAdminAction({ actorId: access.userId, action: "role.create", entityType: "role", reasonCode: "RESERVED_ROLE_CODE",
      reason: "สร้างบทบาทด้วยรหัส platform_admin ไม่ได้ เพราะเป็นรหัสที่สงวนไว้สำหรับผู้ดูแลระบบสูงสุด", metadata: { code } });
    return { ok: false, message: "สร้างบทบาทด้วยรหัส platform_admin ไม่ได้ เพราะเป็นรหัสที่สงวนไว้สำหรับผู้ดูแลระบบสูงสุด" };
  }
  // Copying a template must not smuggle in capabilities the actor lacks; the same
  // containment that `updateRolePermissionsAction` applies has to apply here too.
  const unheld = access.isPlatformAdmin ? [] : missingCapabilities(actorPrivileges(access).capabilities, capabilityCodes);
  if (unheld.length) {
    const message = `สร้างไม่ได้ เพราะบทบาทจะได้รับความสามารถที่คุณไม่มี: ${unheld.slice(0, 3).join(", ")}${unheld.length > 3 ? ` และอีก ${unheld.length - 3} รายการ` : ""}`;
    await recordRejectedAdminAction({ actorId: access.userId, action: "role.create", entityType: "role",
      reasonCode: "ROLE_NOT_CONTAINED", reason: message, metadata: { code, sourceRoleId, unheldCapabilities: unheld } });
    return { ok: false, message };
  }
  try {
    const id = crypto.randomUUID();
    await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "role.create", entityType: "role", entityId: id, requestId: crypto.randomUUID(), after: { code, name, description, capabilityCodes } } }, async (tx) => {
      await tx.insert(roles).values({ id, code, name, description: description || null, isSystem: false });
      if (capabilityCodes.length) await tx.insert(rolePermissions).values(capabilityCodes.map((permissionCode) => ({ roleId: id, permissionCode })));
    });
    revalidatePath("/admin");
    return { ok: true, message: `สร้างบทบาท ${name} แล้ว` };
  } catch (error) {
    console.error("Unable to create role", error);
    return { ok: false, message: "สร้างบทบาทไม่สำเร็จ รหัสอาจซ้ำหรือ capability catalog ยังไม่ถูก sync" };
  }
}

export async function updateRolePermissionsAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin("core.role.manage");
  if (!access) return { ok: false, message: "ไม่มีสิทธิ์จัดการบทบาท" };
  const roleId = String(form.get("roleId") || "");
  const code = normalizeRoleCode(String(form.get("code") || ""));
  const name = String(form.get("name") || "").trim();
  const description = String(form.get("description") || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(roleId) || code.length < 2 || code.length > 64 || name.length < 2 || name.length > 120) return { ok: false, message: "ข้อมูลบทบาทไม่ครบ" };
  let capabilityCodes: string[];
  try { capabilityCodes = parseCatalogCapabilities(form.getAll("permissionCode")); }
  catch { return { ok: false, message: "พบ capability ที่ไม่ได้ประกาศใน module manifest" }; }
  const [role] = await getDb().select().from(roles).where(eq(roles.id, roleId)).limit(1);
  if (!role) return { ok: false, message: "ไม่พบบทบาท" };
  if (role.isSystem) return { ok: false, message: "บทบาทระบบแก้ไขไม่ได้ กรุณาสร้างสำเนาเพื่อปรับสิทธิ์" };
  // Renaming another role to the reserved code would promote every holder without
  // any assignment ever being written, so the code is pinned to its own row.
  if (code === PLATFORM_ADMIN_ROLE_CODE && role.code !== PLATFORM_ADMIN_ROLE_CODE) {
    await recordRejectedAdminAction({ actorId: access.userId, action: "role.permissions.update", entityType: "role", entityId: roleId,
      reasonCode: "RESERVED_ROLE_CODE", reason: "เปลี่ยนรหัสบทบาทเป็น platform_admin ไม่ได้ เพราะเป็นรหัสที่สงวนไว้สำหรับผู้ดูแลระบบสูงสุด",
      metadata: { beforeCode: role.code, afterCode: code } });
    return { ok: false, message: "เปลี่ยนรหัสบทบาทเป็น platform_admin ไม่ได้ เพราะเป็นรหัสที่สงวนไว้สำหรับผู้ดูแลระบบสูงสุด" };
  }
  // A role editor must not be able to add capabilities they do not hold: that is
  // the same escalation as assigning a higher role, one step removed.
  const unheld = access.isPlatformAdmin ? [] : missingCapabilities(actorPrivileges(access).capabilities, capabilityCodes);
  if (unheld.length) {
    const message = `บันทึกไม่ได้ เพราะบทบาทจะได้รับความสามารถที่คุณไม่มี: ${unheld.slice(0, 3).join(", ")}${unheld.length > 3 ? ` และอีก ${unheld.length - 3} รายการ` : ""}`;
    await recordRejectedAdminAction({ actorId: access.userId, action: "role.permissions.update", entityType: "role", entityId: roleId,
      reasonCode: "ROLE_NOT_CONTAINED", reason: message, metadata: { unheldCapabilities: unheld } });
    return { ok: false, message };
  }
  const now = new Date();
  const activeAssignment = and(lte(userRoleAssignments.validFrom, now), or(isNull(userRoleAssignments.validUntil), gt(userRoleAssignments.validUntil, now)));
  const [ownAssignment] = await getDb().select({ id: userRoleAssignments.id }).from(userRoleAssignments)
    .innerJoin(profiles, and(eq(profiles.id, userRoleAssignments.userId), eq(profiles.status, "active")))
    .where(and(eq(userRoleAssignments.userId, access.userId), eq(userRoleAssignments.roleId, roleId), activeAssignment)).limit(1);
  let otherRoleGrantsRoleManage = false;
  if (ownAssignment && !access.isPlatformAdmin && !capabilityCodes.includes("core.role.manage")) {
    const [other] = await getDb().select({ id: userRoleAssignments.id }).from(userRoleAssignments)
      .innerJoin(profiles, and(eq(profiles.id, userRoleAssignments.userId), eq(profiles.status, "active")))
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoleAssignments.roleId))
      .where(and(eq(userRoleAssignments.userId, access.userId), ne(userRoleAssignments.roleId, roleId),
        eq(rolePermissions.permissionCode, "core.role.manage"), activeAssignment)).limit(1);
    otherRoleGrantsRoleManage = Boolean(other);
  }
  const lockout = ownRoleLockoutMessage({ isPlatformAdmin: Boolean(access.isPlatformAdmin), actingOnOwnActiveAssignment: Boolean(ownAssignment),
    nextCapabilityCodes: capabilityCodes, otherActiveRoleGrantsRoleManage: otherRoleGrantsRoleManage });
  if (lockout) return { ok: false, message: lockout };
  const existing = await getDb().select({ code: rolePermissions.permissionCode }).from(rolePermissions).where(eq(rolePermissions.roleId, roleId));
  // Every assignment in force now, including time-boxed ones, must lose its session:
  // filtering on `valid_until is null` left elevated users logged in until expiry.
  const affected = await getDb().select({ userId: userRoleAssignments.userId }).from(userRoleAssignments)
    .where(and(eq(userRoleAssignments.roleId, roleId), activeAssignmentWindow(new Date())));
  try {
    await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "role.permissions.update", entityType: "role", entityId: roleId, requestId: crypto.randomUUID(), before: { code: role.code, name: role.name, description: role.description, capabilityCodes: existing.map((item) => item.code) }, after: { code, name, description, capabilityCodes }, metadata: { affectedUsers: affected.length, sessionsRevoked: true } } }, async (tx) => {
      const catalogRows = adminCapabilityCatalog.filter((item) => capabilityCodes.includes(item.code)).map((item) => {
        const [, resource, action] = item.code.split(".");
        return { code: item.code, moduleId: item.moduleId, resource, action, description: item.labelTh };
      });
      if (catalogRows.length) await tx.insert(permissions).values(catalogRows).onConflictDoNothing();
      await tx.update(roles).set({ code, name, description: description || null, updatedAt: new Date() }).where(eq(roles.id, roleId));
      await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
      if (capabilityCodes.length) await tx.insert(rolePermissions).values(capabilityCodes.map((permissionCode) => ({ roleId, permissionCode })));
      const affectedUserIds = [...new Set(affected.map((item) => item.userId))];
      for (const userId of [...affectedUserIds].sort()) await revokeUserSessions(tx, userId, "admin_revoked");
    });
    revalidatePath("/admin");
    return { ok: true, message: `บันทึกสิทธิ์ของ ${name} แล้ว ผู้ใช้ที่ได้รับผลต้องเข้าสู่ระบบใหม่` };
  } catch (error) {
    console.error("Unable to update role permissions", error);
    return { ok: false, message: "บันทึกบทบาทไม่สำเร็จ" };
  }
}

export async function deleteRoleAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin("core.role.manage");
  if (!access) return { ok: false, message: "ไม่มีสิทธิ์จัดการบทบาท" };
  const roleId = String(form.get("roleId") || "");
  if (!/^[0-9a-f-]{36}$/i.test(roleId)) return { ok: false, message: "ไม่พบบทบาทที่ต้องการลบ" };
  const [role] = await getDb().select({ id: roles.id, code: roles.code, name: roles.name, description: roles.description, isSystem: roles.isSystem })
    .from(roles).where(eq(roles.id, roleId)).limit(1);
  if (!role) return { ok: false, message: "ไม่พบบทบาท" };
  if (role.isSystem) return { ok: false, message: "บทบาทระบบลบไม่ได้" };
  const [positionReference, assignmentReference] = await Promise.all([
    getDb().select({ id: positions.id, code: positions.code }).from(positions).where(eq(positions.roleId, roleId)).limit(1),
    getDb().select({ id: userRoleAssignments.id }).from(userRoleAssignments).where(eq(userRoleAssignments.roleId, roleId)).limit(1),
  ]);
  if (positionReference.length || assignmentReference.length) return { ok: false, message: "ลบบทบาทไม่ได้ กรุณาเปลี่ยนตำแหน่งหรือยกเลิกการมอบหมายที่ใช้งานบทบาทนี้ก่อน" };
  try {
    await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "role.delete", entityType: "role", entityId: roleId, requestId: crypto.randomUUID(), before: role, metadata: { permissionsCascadeDeleted: true } } }, async (tx) => {
      await tx.delete(roles).where(eq(roles.id, roleId));
    });
    revalidatePath("/admin");
    return { ok: true, message: `ลบบทบาท ${role.name} แล้ว` };
  } catch (error) {
    console.error("Unable to delete role", error);
    return { ok: false, message: "ลบบทบาทไม่สำเร็จ บทบาทอาจถูกใช้งานอยู่" };
  }
}

export async function deleteTeamAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin("core.team.manage");
  if (!access) return { ok: false, message: "ไม่มีสิทธิ์จัดการทีม" };
  const teamId = String(form.get("teamId") || "");
  if (!/^[0-9a-f-]{36}$/i.test(teamId)) return { ok: false, message: "ไม่พบทีมที่ต้องการลบ" };
  const [team] = await getDb().select({ id: teams.id, code: teams.code, name: teams.name, isActive: teams.isActive })
    .from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!team || !team.isActive) return { ok: false, message: "ทีมนี้ถูกลบหรือไม่มีอยู่แล้ว" };
  try {
    await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "team.deactivate", entityType: "team", entityId: teamId,
      requestId: crypto.randomUUID(), before: team, after: { ...team, isActive: false }, metadata: { deletionMode: "soft", historyPreserved: true } } }, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${teamId}, 1))`);
      const [member] = await tx.select({ userId: userTeams.userId }).from(userTeams).where(eq(userTeams.teamId, teamId)).limit(1);
      const [activeAssignment] = await tx.select({ id: userRoleAssignments.id }).from(userRoleAssignments)
        .leftJoin(dataScopeGrants, eq(dataScopeGrants.assignmentId, userRoleAssignments.id))
        .where(and(or(eq(userRoleAssignments.teamId, teamId), eq(dataScopeGrants.selectedTeamId, teamId)), activeAssignmentWindow(new Date()))).limit(1);
      const [positionReference] = await tx.select({ positionId: positionSelectedTeams.positionId }).from(positionSelectedTeams)
        .where(eq(positionSelectedTeams.teamId, teamId)).limit(1);
      if (member || activeAssignment || positionReference) throw new Error("TEAM_HAS_ACTIVE_REFERENCES");
      await tx.update(teams).set({ isActive: false, updatedAt: new Date() })
        .where(and(eq(teams.id, teamId), eq(teams.isActive, true)));
    });
  } catch (error) {
    if (error instanceof Error && error.message === "TEAM_HAS_ACTIVE_REFERENCES") {
      return { ok: false, message: `ยังลบทีม ${team.name} ไม่ได้ กรุณาย้ายผู้ใช้ออกจากทีมก่อน` };
    }
    throw error;
  }
  revalidatePath("/admin");
  return { ok: true, message: `ปิดใช้งานทีม ${team.name} แล้ว โดยเก็บประวัติงานและ KPI เดิมไว้` };
}

export async function restoreTeamAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin("core.team.manage");
  if (!access) return { ok: false, message: "ไม่มีสิทธิ์จัดการทีม" };
  const teamId = String(form.get("teamId") || "");
  if (!/^[0-9a-f-]{36}$/i.test(teamId)) return { ok: false, message: "ไม่พบทีมที่ต้องการเปิดใช้งาน" };
  const [team] = await getDb().select().from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!team || team.isActive) return { ok: false, message: "ทีมนี้เปิดใช้งานอยู่หรือไม่มีอยู่" };
  await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "team.reactivate", entityType: "team", entityId: teamId,
    requestId: crypto.randomUUID(), before: team, after: { ...team, isActive: true } } }, async (tx) => {
    await tx.update(teams).set({ isActive: true, updatedAt: new Date() }).where(eq(teams.id, teamId));
  });
  revalidatePath("/admin");
  return { ok: true, message: `เปิดใช้งานทีม ${team.name} อีกครั้งแล้ว` };
}

type ResolvedManualModuleRole = { id: string; code: string; name: string; capabilityCodes: string[] };

async function resolveManualModuleRole(moduleId: string): Promise<ResolvedManualModuleRole> {
  const moduleDefinition = modules.find((item) => item.id === moduleId);
  if (!moduleDefinition) throw new Error("ไม่พบโมดูลที่เลือก");
  if (!moduleDefinition.entryPermissions.length) throw new Error(`โมดูล ${moduleDefinition.name} ยังไม่ได้กำหนดสิทธิ์เข้าใช้งาน`);

  const rows = await getDb().select({ id: roles.id, code: roles.code, name: roles.name, capability: rolePermissions.permissionCode })
    .from(roles).innerJoin(rolePermissions, eq(rolePermissions.roleId, roles.id));
  const grouped = new Map<string, ResolvedManualModuleRole>();
  for (const row of rows) {
    if (row.code === PLATFORM_ADMIN_ROLE_CODE) continue;
    const role = grouped.get(row.id) ?? { id: row.id, code: row.code, name: row.name, capabilityCodes: [] };
    if (!role.capabilityCodes.includes(row.capability)) role.capabilityCodes.push(row.capability);
    grouped.set(row.id, role);
  }
  const entryOrder = new Map(moduleDefinition.entryPermissions.map((capability, index) => [capability, index]));
  const candidates = [...grouped.values()].map((role) => ({
    role,
    entryIndex: Math.min(...role.capabilityCodes.map((capability) => entryOrder.get(capability) ?? Number.POSITIVE_INFINITY)),
  })).filter((candidate) => Number.isFinite(candidate.entryIndex));
  candidates.sort((left, right) => left.role.capabilityCodes.length - right.role.capabilityCodes.length
    || left.entryIndex - right.entryIndex || left.role.code.localeCompare(right.role.code, "en") || left.role.id.localeCompare(right.role.id, "en"));
  const resolved = candidates[0]?.role;
  if (!resolved) throw new Error(`ไม่มีบทบาทที่ให้สิทธิ์เข้าโมดูล ${moduleDefinition.name}`);
  return { ...resolved, capabilityCodes: resolved.capabilityCodes.sort() };
}

export async function grantManualAccess(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin();
  if (!access) return denied;
  const userId = String(form.get("userId") || "");
  const requestedRoleId = String(form.get("roleId") || "");
  const moduleId = String(form.get("moduleId") || "");
  const reason = privilegedReason(String(form.get("reason") || ""));
  const reject = async (reasonCode: string, message: string, metadata?: Record<string, unknown>) => {
    await recordRejectedAdminAction({ actorId: access.userId, action: "user.manual_access.grant", entityType: "user_role_assignment",
      entityId: /^[0-9a-f-]{36}$/i.test(userId) ? userId : undefined, reasonCode, reason: message, metadata });
    return { ok: false, message };
  };
  if (!/^[0-9a-f-]{36}$/i.test(userId) || (!moduleId && !/^[0-9a-f-]{36}$/i.test(requestedRoleId))) return reject("INVALID_INPUT", "ผู้ใช้หรือบทบาทไม่ถูกต้อง");
  if (reason.length < PRIVILEGED_REASON_MIN_LENGTH) return reject("REASON_REQUIRED", `กรุณาระบุเหตุผลอย่างน้อย ${PRIVILEGED_REASON_MIN_LENGTH} ตัวอักษร`);

  let role: ResolvedManualModuleRole | undefined;
  if (moduleId) {
    try { role = await resolveManualModuleRole(moduleId); }
    catch (error) {
      const message = error instanceof Error ? error.message : "ไม่สามารถหาบทบาทสำหรับโมดูลนี้ได้";
      return reject("MODULE_ROLE_NOT_FOUND", message, { moduleId });
    }
  } else {
    const [selectedRole] = await getDb().select({ id: roles.id, code: roles.code, name: roles.name }).from(roles).where(eq(roles.id, requestedRoleId)).limit(1);
    if (!selectedRole) return reject("ROLE_NOT_FOUND", "ไม่พบบทบาทที่เลือก", { roleId: requestedRoleId });
    role = { ...selectedRole, capabilityCodes: [] };
  }
  const roleId = role.id;
  if (role.code === PLATFORM_ADMIN_ROLE_CODE) return reject("ROLE_FORBIDDEN", "เพิ่มบทบาท platform_admin ด้วยตนเองไม่ได้", { roleId, roleCode: role.code });
  if (!moduleId) role.capabilityCodes = await roleCapabilityCodes(role.id);
  const capabilityCodes = role.capabilityCodes;
  const actor = actorPrivileges(access);
  const assignmentDenial = roleAssignmentDenial({ actor, roleCode: role.code, roleCapabilities: capabilityCodes });
  if (assignmentDenial) return reject(assignmentDenial.code, assignmentDenial.message, { roleId, roleCode: role.code, capabilityCodes });

  let requestedScope: ReturnType<typeof parseAssignmentScope>;
  try { requestedScope = parseAssignmentScope(form.get("scopeType"), form.getAll("selectedTeamIds")); }
  catch { return reject("INVALID_SCOPE", "ขอบเขตข้อมูลไม่ถูกต้อง หรือยังไม่ได้เลือกทีมสำหรับขอบเขตหลายทีม", { roleId }); }
  const unsupported = unsupportedFallbackScope(capabilityCodes, requestedScope.scopeType, []);
  if (unsupported) return reject("SCOPE_NOT_ALLOWED", `สิทธิ์ “${unsupported.label}” ไม่รองรับขอบเขต ${dataScopeLabel(requestedScope.scopeType)}`, { roleId, scopeType: requestedScope.scopeType });
  const teamIds = requestedScope.selectedTeamIds;
  if (requestedScope.scopeType === "TEAM" && teamIds.length !== 1) return reject("TEAM_REQUIRED", "ขอบเขต TEAM ต้องเลือกทีมหนึ่งทีม", { roleId });
  if (teamIds.length) {
    const activeTeams = await getDb().select({ id: teams.id }).from(teams).where(and(inArray(teams.id, teamIds), eq(teams.isActive, true)));
    if (activeTeams.length !== teamIds.length) return reject("TEAM_INVALID", "มีทีมที่เลือกไม่พร้อมใช้งาน", { roleId, teamIds });
  }
  const scopes = uniformScopes(capabilityCodes, requestedScope.scopeType);
  const selectedTeamIdsByCapability = selectedTeamsForCapabilities(capabilityCodes, scopes, teamIds);
  const teamIdsByCapability = requestedScope.scopeType === "TEAM"
    ? Object.fromEntries(capabilityCodes.map((code) => [code, teamIds]))
    : {};
  const scopeDenial = scopeContainmentDenial({ actor, capabilities: capabilityCodes, scopesByCapability: scopes,
    selectedTeamIdsByCapability, teamIdsByCapability, defaultScope: requestedScope.scopeType });
  if (scopeDenial) return reject(scopeDenial.code, scopeDenial.message, { roleId, roleCode: role.code, scopeType: requestedScope.scopeType, teamIds });
  const [target] = await getDb().select({ id: profiles.id, email: profiles.email }).from(profiles).where(eq(profiles.id, userId)).limit(1);
  if (!target) return reject("TARGET_NOT_FOUND", "ไม่พบบัญชีผู้ใช้", { roleId });

  const assignmentId = crypto.randomUUID();
  const grantValues = buildGrantValues({ capabilityCodes, defaultScope: requestedScope, overrides: [], teamIdsByCapability,
    containment: grantPlanContainment(actor) });
  await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "user.manual_access.grant",
    entityType: "user_role_assignment", entityId: assignmentId, requestId: crypto.randomUUID(),
    before: { assignmentId: null, userId, roleId: role.id, roleName: role.name, granted: false },
    after: { assignmentId, userId, roleId: role.id, roleName: role.name, roleCode: role.code, scopeType: requestedScope.scopeType,
      selectedTeamIds: teamIds, capabilityCodes }, metadata: { sessionsRevoked: true, privilegedReason: reason } } }, async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${access.userId}, true)`);
    for (const teamId of [...new Set(teamIds)].sort()) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${teamId}, 1))`);
    }
    if (teamIds.length) {
      const activeTeams = await tx.select({ id: teams.id }).from(teams)
        .where(and(inArray(teams.id, teamIds), eq(teams.isActive, true)));
      if (activeTeams.length !== teamIds.length) throw new Error("TEAM_NOT_ACTIVE");
    }
    await tx.insert(userRoleAssignments).values({ id: assignmentId, userId, roleId: role.id,
      teamId: requestedScope.scopeType === "TEAM" ? teamIds[0] : null, source: "manual", createdBy: access.userId });
    if (grantValues.length) await tx.insert(dataScopeGrants).values(grantValues.map((value) => ({ ...value, assignmentId })));
    await revokeUserSessions(tx, userId, "admin_revoked");
  });
  revalidatePath("/admin");
  return { ok: true, message: `เพิ่มบทบาท ${role.name} ให้ ${target.email} แล้ว ผู้ใช้ต้องเข้าสู่ระบบใหม่` };
}

export async function revokeManualAccess(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin();
  if (!access) return denied;
  const assignmentId = String(form.get("assignmentId") || "");
  const reason = privilegedReason(String(form.get("reason") || ""));
  const reject = async (reasonCode: string, message: string, metadata?: Record<string, unknown>) => {
    await recordRejectedAdminAction({ actorId: access.userId, action: "user.manual_access.revoke", entityType: "user_role_assignment",
      entityId: /^[0-9a-f-]{36}$/i.test(assignmentId) ? assignmentId : undefined, reasonCode, reason: message, metadata });
    return { ok: false, message };
  };
  if (!/^[0-9a-f-]{36}$/i.test(assignmentId)) return reject("INVALID_ASSIGNMENT", "ไม่พบสิทธิ์ที่ต้องการถอด");
  if (reason.length < PRIVILEGED_REASON_MIN_LENGTH) return reject("REASON_REQUIRED", `กรุณาระบุเหตุผลอย่างน้อย ${PRIVILEGED_REASON_MIN_LENGTH} ตัวอักษร`);

  const rows = await getDb().select({ id: userRoleAssignments.id, userId: userRoleAssignments.userId, source: userRoleAssignments.source,
    roleId: userRoleAssignments.roleId, teamId: userRoleAssignments.teamId, roleCode: roles.code, roleName: roles.name,
    capability: rolePermissions.permissionCode, grantPermission: dataScopeGrants.permissionCode,
    scopeType: dataScopeGrants.scopeType, selectedTeamId: dataScopeGrants.selectedTeamId })
    .from(userRoleAssignments).innerJoin(roles, eq(roles.id, userRoleAssignments.roleId))
    .leftJoin(rolePermissions, eq(rolePermissions.roleId, userRoleAssignments.roleId))
    .leftJoin(dataScopeGrants, eq(dataScopeGrants.assignmentId, userRoleAssignments.id))
    .where(and(eq(userRoleAssignments.id, assignmentId), activeAssignmentWindow(new Date())));
  const first = rows[0];
  if (!first) return reject("ASSIGNMENT_NOT_FOUND", "ไม่พบสิทธิ์ที่ต้องการถอด");
  if (first.source !== "manual") return reject("SOURCE_FORBIDDEN", "ถอดได้เฉพาะสิทธิ์ที่เพิ่มด้วยตนเองเท่านั้น", { source: first.source, userId: first.userId });

  const effectiveRows = rows.filter((row) => row.capability && row.scopeType && (!row.grantPermission || row.grantPermission === row.capability));
  const capabilityCodes = [...new Set(effectiveRows.map((row) => row.capability as string))].sort();
  const scopesByCapability: Record<string, DataScopeType> = {};
  const selectedTeamIdsByCapability: Record<string, string[]> = {};
  const teamIdsByCapability: Record<string, string[]> = {};
  for (const row of effectiveRows) {
    const code = row.capability as string;
    const scope = scopeOf(row.scopeType as string);
    const current = scopesByCapability[code];
    if (!current || guardScopeRank(scope) > guardScopeRank(current)) scopesByCapability[code] = scope;
    if (scope === "SELECTED_TEAMS" && row.selectedTeamId) (selectedTeamIdsByCapability[code] ??= []).push(row.selectedTeamId);
    if (scope === "TEAM" && first.teamId) teamIdsByCapability[code] = [first.teamId];
  }
  const actor = actorPrivileges(access);
  const assignmentDenial = roleAssignmentDenial({ actor, roleCode: first.roleCode, roleCapabilities: capabilityCodes });
  const scopeDenial = assignmentDenial ? null : scopeContainmentDenial({ actor, capabilities: capabilityCodes, scopesByCapability,
    selectedTeamIdsByCapability, teamIdsByCapability, defaultScope: "OWN" });
  const containmentDenial = assignmentDenial ?? scopeDenial;
  if (containmentDenial) return reject(containmentDenial.code, containmentDenial.message,
    { userId: first.userId, roleId: first.roleId, roleCode: first.roleCode, capabilityCodes, scopesByCapability });

  const before = { assignmentId, userId: first.userId, roleId: first.roleId, roleName: first.roleName, roleCode: first.roleCode,
    capabilityCodes, scopesByCapability, selectedTeamIdsByCapability, teamIdsByCapability };
  const now = new Date();
  await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "user.manual_access.revoke",
    entityType: "user_role_assignment", entityId: assignmentId, requestId: crypto.randomUUID(), before,
    after: { assignmentId, revoked: true }, metadata: { sessionsRevoked: true, privilegedReason: reason } } }, async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${access.userId}, true)`);
    await tx.update(userRoleAssignments).set({ validUntil: now }).where(and(eq(userRoleAssignments.id, assignmentId),
      eq(userRoleAssignments.source, "manual"), activeAssignmentWindow(now)));
    await revokeUserSessions(tx, first.userId, "admin_revoked");
  });
  revalidatePath("/admin");
  return { ok: true, message: `ถอดบทบาท ${first.roleName} แล้ว ผู้ใช้ต้องเข้าสู่ระบบใหม่` };
}

export async function updateUserAccessAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin();
  if (!access) return denied;
  const userId = String(form.get("userId") || "");
  const displayName = String(form.get("displayName") || "").trim();
  const email = String(form.get("email") || "").trim().toLocaleLowerCase("en-US");
  const employeeCode = String(form.get("employeeCode") || "").trim();
  const positionId = String(form.get("positionId") || "");
  const teamId = String(form.get("teamId") || "");
  const status = String(form.get("status") || "");
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return { ok: false, message: "ไม่พบบัญชีผู้ใช้ที่ต้องการแก้ไข" };
  if (displayName.length < 2 || displayName.length > 120) return { ok: false, message: "ชื่อต้องมี 2–120 ตัวอักษร" };
  if (email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)) return { ok: false, message: "รูปแบบอีเมลไม่ถูกต้อง" };
  if (employeeCode.length > 64) return { ok: false, message: "รหัสพนักงานต้องไม่เกิน 64 ตัวอักษร" };
  if (!/^[0-9a-f-]{36}$/i.test(positionId) || !["active", "inactive"].includes(status)) return { ok: false, message: "เลือกตำแหน่งและสถานะให้ครบ" };

  const [position] = await getDb().select({ id: positions.id, roleId: positions.roleId, scopeType: positions.scopeType, roleCode: roles.code })
    .from(positions).innerJoin(roles, eq(roles.id, positions.roleId)).where(and(eq(positions.id, positionId), eq(positions.isActive, true))).limit(1);
  if (!position) return { ok: false, message: "ไม่พบตำแหน่งที่เลือก" };
  const submittedScope = form.get("scopeType");
  const positionScopeTeams = position.scopeType === "SELECTED_TEAMS"
    ? await getDb().select({ teamId: positionSelectedTeams.teamId }).from(positionSelectedTeams).where(eq(positionSelectedTeams.positionId, position.id))
    : [];
  let requestedScope: ReturnType<typeof parseAssignmentScope>;
  try {
    requestedScope = submittedScope
      ? parseAssignmentScope(submittedScope, form.getAll("selectedTeamId"))
      : parseAssignmentScope(position.scopeType, positionScopeTeams.map((row) => row.teamId));
  } catch { return { ok: false, message: "ขอบเขต SELECTED_TEAMS ต้องเลือกอย่างน้อยหนึ่งทีม" }; }
  if (requestedScope.scopeType === "TEAM" && !/^[0-9a-f-]{36}$/i.test(teamId)) return { ok: false, message: "ขอบเขต TEAM ต้องกำหนดทีมหลัก" };
  if (teamId && !(await getDb().select({ id: teams.id }).from(teams).where(and(eq(teams.id, teamId), eq(teams.isActive, true))).limit(1)).length) {
    return { ok: false, message: "ไม่พบทีมที่เลือก" };
  }
  if (requestedScope.selectedTeamIds.length) {
    const validTeams = await getDb().select({ id: teams.id }).from(teams).where(and(inArray(teams.id, requestedScope.selectedTeamIds), eq(teams.isActive, true)));
    if (validTeams.length !== requestedScope.selectedTeamIds.length) return { ok: false, message: "มีทีมในขอบเขตที่ไม่พร้อมใช้งาน" };
  }
  const roleCapabilityCodes = (await getDb().select({ code: rolePermissions.permissionCode }).from(rolePermissions).where(eq(rolePermissions.roleId, position.roleId))).map((row) => row.code);
  const scopeEntries = [...form.entries()].filter(([key]) => key.startsWith("capScope.")).map(([key, value]) => ({ code: key.slice("capScope.".length), scope: String(value) }));
  let scopeOverrides: ReturnType<typeof parseCapabilityScopeOverrides>;
  try { scopeOverrides = parseCapabilityScopeOverrides(scopeEntries, roleCapabilityCodes); }
  catch (error) {
    return { ok: false, message: error instanceof Error && error.message === "SCOPE_NOT_ALLOWED" ? "มีสิทธิ์ที่เลือกขอบเขตซึ่งสิทธิ์นั้นไม่อนุญาต" : "ขอบเขตเฉพาะสิทธิ์ไม่ถูกต้อง" };
  }
  const unsupported = unsupportedFallbackScope(roleCapabilityCodes, requestedScope.scopeType, scopeOverrides);
  if (unsupported) {
    return { ok: false, message: `สิทธิ์ "${unsupported.label}" ไม่รองรับขอบเขต ${dataScopeLabel(requestedScope.scopeType)} กรุณากำหนดขอบเขตเฉพาะสิทธิ์นี้` };
  }

  const [before] = await getDb().select({ email: profiles.email, displayName: profiles.displayName, employeeCode: profiles.employeeCode,
    status: profiles.status, positionId: profiles.positionId, teamId: userTeams.teamId, roleCode: roles.code,
    assignmentRoleId: userRoleAssignments.roleId })
    .from(profiles).leftJoin(positions, eq(positions.id, profiles.positionId)).leftJoin(roles, eq(roles.id, positions.roleId))
    .leftJoin(userTeams, and(eq(userTeams.userId, profiles.id), eq(userTeams.isPrimary, true)))
    .leftJoin(userRoleAssignments, and(eq(userRoleAssignments.userId, profiles.id), isNull(userRoleAssignments.validUntil), eq(userRoleAssignments.source, "position")))
    .where(eq(profiles.id, userId)).limit(1);
  if (!before) return { ok: false, message: "ไม่พบบัญชีผู้ใช้ที่ต้องการแก้ไข" };

  // --- Containment and privileged-operation gates -------------------------------
  const actor = actorPrivileges(access);
  // Loaded as assignments (role, capabilities and scopes each) because the edit below
  // expires every live row: the actor must contain what the account holds NOW, and the
  // audit must record what was removed.
  const targetPrivileges = await loadAssignmentPrivileges(userId);
  const nextIsPlatformAdmin = status === "active" && position.roleCode === PLATFORM_ADMIN_ROLE_CODE;
  const nextScopes: Record<string, DataScopeType> = Object.fromEntries(roleCapabilityCodes.map((code) => [code, requestedScope.scopeType]));
  for (const override of scopeOverrides) nextScopes[override.permissionCode] = override.scopeType;
  const nextSelectedTeamIds = selectedTeamsForCapabilities(roleCapabilityCodes, nextScopes, requestedScope.selectedTeamIds);
  const nextTeamIds = primaryTeamForCapabilities(roleCapabilityCodes, nextScopes, teamId);
  const confirmEmail = String(form.get("confirmEmail") || "");
  const privilegedReason = String(form.get("reason") || "");

  if (userId === access.userId) {
    if (status === "inactive") {
      const message = "ระงับบัญชีของตนเองไม่ได้ กรุณาให้ผู้ดูแลระบบคนอื่นดำเนินการ";
      await recordRejectedAdminAction({ actorId: access.userId, action: "user.access.update", entityType: "profile", entityId: userId,
        reasonCode: "SELF_SUSPENSION_FORBIDDEN", reason: message, metadata: { roleCode: position.roleCode, status } });
      return { ok: false, message };
    }
    // Reducing your own access stays allowed; widening it or becoming root does not.
    const selfDenial = selfAccessChangeDenial({ actor, next: { isPlatformAdmin: nextIsPlatformAdmin,
      capabilities: status === "active" ? roleCapabilityCodes : [], scopesByCapability: nextScopes,
      selectedTeamIdsByCapability: nextSelectedTeamIds, teamIdsByCapability: nextTeamIds,
      defaultScope: requestedScope.scopeType } });
    if (selfDenial) {
      await recordRejectedAdminAction({ actorId: access.userId, action: "user.access.update", entityType: "profile", entityId: userId,
        reasonCode: selfDenial.code, reason: selfDenial.message, metadata: { roleCode: position.roleCode, status } });
      return { ok: false, message: selfDenial.message };
    }
  } else {
    const assignmentDenial = roleAssignmentDenial({ actor, roleCode: position.roleCode, roleCapabilities: roleCapabilityCodes });
    if (assignmentDenial) {
      await recordRejectedAdminAction({ actorId: access.userId, action: "user.access.update", entityType: "profile", entityId: userId,
        reasonCode: assignmentDenial.code, reason: assignmentDenial.message, metadata: { roleCode: position.roleCode } });
      return { ok: false, message: assignmentDenial.message };
    }
    // Same rule as access-request approval: the capability may be shared, but the
    // data scope attached to it must stay inside the actor's own scope.
    const scopeDenial = scopeContainmentDenial({ actor, capabilities: roleCapabilityCodes,
      scopesByCapability: nextScopes, selectedTeamIdsByCapability: nextSelectedTeamIds,
      teamIdsByCapability: nextTeamIds, defaultScope: requestedScope.scopeType });
    if (scopeDenial) {
      await recordRejectedAdminAction({ actorId: access.userId, action: "user.access.update", entityType: "profile", entityId: userId,
        reasonCode: scopeDenial.code, reason: scopeDenial.message,
        metadata: { roleCode: position.roleCode, scopeType: requestedScope.scopeType, overrides: scopeOverrides } });
      return { ok: false, message: scopeDenial.message };
    }
    // Containment against the NEW role is not enough: the save expires every live
    // assignment, so an actor could wipe a stronger administrator's grants with a
    // smaller position and never be stopped. The actor must already contain what the
    // account can do right now (platform_admin exempt); otherwise the edit is refused
    // with the capabilities/scopes that are missing.
    const currentMissing = actor.isPlatformAdmin ? [] : missingCapabilities(actor.capabilities, targetPrivileges.capabilities);
    const currentScopeEscalations = actor.isPlatformAdmin ? [] : scopeEscalations(actor, {
      capabilities: targetPrivileges.capabilities,
      scopesByCapability: targetPrivileges.scopesByCapability,
      selectedTeamIdsByCapability: targetPrivileges.selectedTeamIdsByCapability,
      teamIdsByCapability: targetPrivileges.teamIdsByCapability,
      defaultScope: "OWN",
    });
    const currentScopeDenial = actor.isPlatformAdmin ? null : scopeContainmentDenial({ actor, capabilities: targetPrivileges.capabilities,
      scopesByCapability: targetPrivileges.scopesByCapability, selectedTeamIdsByCapability: targetPrivileges.selectedTeamIdsByCapability,
      teamIdsByCapability: targetPrivileges.teamIdsByCapability, defaultScope: "OWN" });
    if (currentMissing.length || currentScopeDenial) {
      const scopeDetails = currentScopeEscalations.map((code) =>
        `${code} (บัญชีมี ${targetPrivileges.scopesByCapability[code] ?? "OWN"}, คุณมี ${actor.scopesByCapability?.[code] ?? "OWN"})`);
      const message = currentMissing.length
        ? `แก้ไขสิทธิ์บัญชีนี้ไม่ได้ เพราะบัญชีนี้มีความสามารถที่คุณไม่มีอยู่: ${currentMissing.slice(0, 3).join(", ")}${currentMissing.length > 3 ? ` และอีก ${currentMissing.length - 3} รายการ` : ""}`
        : `แก้ไขสิทธิ์บัญชีนี้ไม่ได้ เพราะบัญชีนี้มีขอบเขตข้อมูลสูงกว่าที่คุณมี: ${scopeDetails.slice(0, 3).join(", ")}${scopeDetails.length > 3 ? ` และอีก ${scopeDetails.length - 3} รายการ` : ""}`;
      await recordRejectedAdminAction({ actorId: access.userId, action: "user.access.update", entityType: "profile", entityId: userId,
        reasonCode: currentMissing.length ? "CURRENT_ACCESS_NOT_CONTAINED" : "CURRENT_SCOPE_NOT_CONTAINED", reason: message,
        metadata: { targetCapabilities: targetPrivileges.capabilities, targetScopes: targetPrivileges.scopesByCapability,
          missingCapabilities: currentMissing } });
      return { ok: false, message };
    }
    const operation: PrivilegedOperation | null = position.roleCode === PLATFORM_ADMIN_ROLE_CODE
      ? (before.roleCode === PLATFORM_ADMIN_ROLE_CODE ? "admin_access_change" : "grant_platform_admin")
      : before.roleCode === PLATFORM_ADMIN_ROLE_CODE ? "revoke_platform_admin"
        : targetPrivileges.isPlatformAdmin ? "admin_access_change" : null;
    if (operation) {
      const privilegedDenial = privilegedOperationDenial({ operation, actorUserId: access.userId, actorIsPlatformAdmin: actor.isPlatformAdmin,
        targetUserId: userId, targetEmail: before.email ?? "", targetIsPlatformAdmin: targetPrivileges.isPlatformAdmin,
        confirmEmail, reason: privilegedReason });
      if (privilegedDenial) {
        await recordRejectedAdminAction({ actorId: access.userId, action: "user.access.update", entityType: "profile", entityId: userId,
          reasonCode: privilegedDenial.code, reason: privilegedDenial.message, metadata: { operation, roleCode: position.roleCode, status } });
        return { ok: false, message: privilegedDenial.message };
      }
    }
  }

  if (userId === access.userId && !access.isPlatformAdmin && status === "active" && position.roleCode !== "platform_admin") {
    const now = new Date();
    const activeWindow = and(lte(userRoleAssignments.validFrom, now), or(isNull(userRoleAssignments.validUntil), gt(userRoleAssignments.validUntil, now)));
    const newRoleCapabilities = await getDb().select({ code: rolePermissions.permissionCode }).from(rolePermissions).where(eq(rolePermissions.roleId, position.roleId));
    if (!newRoleCapabilities.some((row) => row.code === "core.role.manage")) {
      const [other] = await getDb().select({ id: userRoleAssignments.id }).from(userRoleAssignments)
        .innerJoin(profiles, and(eq(profiles.id, userRoleAssignments.userId), eq(profiles.status, "active")))
        .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoleAssignments.roleId))
        .where(and(eq(userRoleAssignments.userId, access.userId), ne(userRoleAssignments.roleId, position.roleId),
          eq(rolePermissions.permissionCode, "core.role.manage"), activeWindow)).limit(1);
      if (!other) return { ok: false, message: "เปลี่ยนสิทธิ์ของตนเองจะทำให้ไม่เหลือทางจัดการสิทธิ์ ต้องให้ผู้ดูแลระบบอีกคนยืนยัน" };
    }
  }
  const assignmentNow = new Date();
  const beforeGrants = await getDb().select({ permissionCode: dataScopeGrants.permissionCode, scopeType: dataScopeGrants.scopeType, selectedTeamId: dataScopeGrants.selectedTeamId })
    .from(userRoleAssignments).innerJoin(dataScopeGrants, eq(dataScopeGrants.assignmentId, userRoleAssignments.id))
    .where(and(eq(userRoleAssignments.userId, userId), eq(userRoleAssignments.source, "position"), activeAssignmentWindow(assignmentNow)));
  const preservedAssignments = await getDb().select({ id: userRoleAssignments.id, source: userRoleAssignments.source, roleId: userRoleAssignments.roleId })
    .from(userRoleAssignments)
    .where(and(eq(userRoleAssignments.userId, userId), ne(userRoleAssignments.source, "position"), activeAssignmentWindow(assignmentNow)));

  const removesAdminAccess = before.roleCode === "platform_admin" && (position.roleCode !== "platform_admin" || status !== "active");
  const normalizedTeamId = teamId || null;
  const currentScope = (beforeGrants.find((grant) => grant.permissionCode === null) ?? beforeGrants[0])?.scopeType;
  const currentSelected = beforeGrants.map((grant) => grant.selectedTeamId).filter(Boolean).sort().join(",");
  const requestedSelected = [...requestedScope.selectedTeamIds].sort().join(",");
  const currentOverrides = beforeGrants.filter((grant) => grant.permissionCode).map((grant) => `${grant.permissionCode}:${grant.scopeType}`).sort().join(",");
  const requestedOverrides = scopeOverrides.map((override) => `${override.permissionCode}:${override.scopeType}`).sort().join(",");
  const accessChanged = before.positionId !== positionId || before.teamId !== normalizedTeamId || before.assignmentRoleId !== position.roleId ||
    currentScope !== requestedScope.scopeType || currentSelected !== requestedSelected || currentOverrides !== requestedOverrides;
  const statusChanged = before.status !== status;
  const after = { email, displayName, employeeCode: employeeCode || null, status, positionId, teamId: normalizedTeamId,
    roleId: position.roleId, scopeType: requestedScope.scopeType, selectedTeamIds: requestedScope.selectedTeamIds,
    capabilityScopeOverrides: scopeOverrides };
  try {
    await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "user.access.update", entityType: "profile",
      entityId: userId, requestId: crypto.randomUUID(), before: { ...before, currentAssignments: targetPrivileges.assignments }, after,
      metadata: { sessionsRevoked: accessChanged || statusChanged,
        ...(accessChanged && targetPrivileges.assignments.some((item) => item.source === "position")
          ? { expiredAssignments: targetPrivileges.assignments.filter((item) => item.source === "position") } : {}),
        ...(preservedAssignments.length ? { preservedAssignments: preservedAssignments.map((row) => ({ id: row.id, source: row.source, roleId: row.roleId })) } : {}),
        ...(privilegedReason ? { privilegedReason } : {}) } } }, async (tx) => {
      const now = new Date();
      // The DB-level platform_admin assignment guard reads the acting identity.
      await tx.execute(sql`select set_config('app.user_id', ${access.userId}, true)`);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${positionId}, 0))`);
      const [activePosition] = await tx.select({ id: positions.id }).from(positions)
        .where(and(eq(positions.id, positionId), eq(positions.isActive, true))).limit(1);
      if (!activePosition) throw new Error("POSITION_NOT_ACTIVE");
      const referencedTeamIds = [...new Set([normalizedTeamId, ...requestedScope.selectedTeamIds].filter((id): id is string => Boolean(id)))].sort();
      for (const referencedTeamId of referencedTeamIds) {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${referencedTeamId}, 1))`);
      }
      if (referencedTeamIds.length) {
        const activeTeams = await tx.select({ id: teams.id }).from(teams)
          .where(and(inArray(teams.id, referencedTeamIds), eq(teams.isActive, true)));
        if (activeTeams.length !== referencedTeamIds.length) throw new Error("TEAM_NOT_ACTIVE");
      }
      if (removesAdminAccess) {
        await tx.execute(sql`select ${roles.id} from ${roles} where ${roles.code} = 'platform_admin' for update`);
        const otherAdmins = await tx.select({ id: profiles.id }).from(profiles)
          .innerJoin(positions, eq(positions.id, profiles.positionId)).innerJoin(roles, eq(roles.id, positions.roleId))
          .where(and(eq(profiles.status, "active"), eq(roles.code, "platform_admin"), ne(profiles.id, userId))).limit(1);
        if (!otherAdmins.length) throw new Error("LAST_PLATFORM_ADMIN");
      }
      await tx.update(profiles).set({ email, displayName, employeeCode: employeeCode || null, status, positionId, updatedAt: now }).where(eq(profiles.id, userId));
      if (accessChanged) {
        // Replace only position-managed access. Manual and approved-request grants
        // remain independent, while every active/time-boxed position row is closed
        // before the single replacement is inserted.
        await tx.update(userRoleAssignments).set({ validUntil: now }).where(and(eq(userRoleAssignments.userId, userId),
          eq(userRoleAssignments.source, "position"), activeAssignmentWindow(now)));
        await tx.delete(userTeams).where(eq(userTeams.userId, userId));
        if (normalizedTeamId) await tx.insert(userTeams).values({ userId, teamId: normalizedTeamId, isPrimary: true });
        const [assignment] = await tx.insert(userRoleAssignments).values({ userId, roleId: position.roleId, teamId: normalizedTeamId, source: "position", createdBy: access.userId })
          .returning({ id: userRoleAssignments.id });
        const grantValues = buildGrantValues({ capabilityCodes: roleCapabilityCodes, defaultScope: requestedScope, overrides: scopeOverrides,
          teamIdsByCapability: nextTeamIds, containment: grantPlanContainment(actor) });
        if (grantValues.length) await tx.insert(dataScopeGrants).values(grantValues.map((value) => ({ ...value, assignmentId: assignment.id })));
      }
      if ((accessChanged || statusChanged) && userId !== access.userId) await revokeUserSessions(tx, userId, "admin_revoked");
    });
    revalidatePath("/admin");
    const preservedNote = accessChanged && preservedAssignments.length
      ? ` สิทธิ์อิสระจากคำขอหรือการกำหนดด้วยตนเอง ${preservedAssignments.length} รายการถูกคงไว้`
      : "";
    return { ok: true, message: `บันทึกข้อมูลและสิทธิ์ของ ${displayName} แล้ว${preservedNote}` };
  } catch (error) {
    if (error instanceof Error && error.message === "LAST_PLATFORM_ADMIN") return { ok: false, message: "ไม่สามารถลดสิทธิ์ผู้ดูแลระบบคนสุดท้ายได้" };
    if (error instanceof Error && error.message === "POSITION_NOT_ACTIVE") return { ok: false, message: "บันทึกไม่ได้ เพราะตำแหน่งถูกปิดใช้งาน กรุณาเลือกตำแหน่งที่พร้อมใช้งาน" };
    if (error instanceof Error && error.message === "TEAM_NOT_ACTIVE") return { ok: false, message: "บันทึกไม่ได้ เพราะมีทีมหลักหรือทีมในขอบเขตถูกปิดใช้งาน กรุณาเลือกทีมที่พร้อมใช้งาน" };
    console.error("Unable to update user access", error);
    return { ok: false, message: "บันทึกไม่สำเร็จ อีเมลหรือรหัสพนักงานอาจซ้ำกับบัญชีอื่น" };
  }
}

export async function setUserStatusAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin("core.user.manage");
  if (!access) return denied;
  const userId = String(form.get("userId") || "");
  const status = String(form.get("status") || "");
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !["active", "inactive"].includes(status)) return { ok: false, message: "ข้อมูลบัญชีไม่ถูกต้อง" };
  if (userId === access.userId && status === "inactive") return { ok: false, message: "ปิดใช้งานบัญชีของตนเองไม่ได้ กรุณาให้ผู้ดูแลระบบคนอื่นดําเนินการ" };
  const [before] = await getDb().select().from(profiles).where(eq(profiles.id, userId)).limit(1);
  if (!before) return { ok: false, message: "ไม่พบบัญชีผู้ใช้" };
  if (before.status === status) return { ok: false, message: status === "active" ? "บัญชีนี้เปิดใช้งานอยู่แล้ว" : "บัญชีนี้ปิดใช้งานอยู่แล้ว" };
  if (status === "active" && !before.positionId) return { ok: false, message: "เปิดใช้งานบัญชีไม่ได้ เพราะไม่มีตําแหน่งที่กำหนดไว้" };
  const actor = actorPrivileges(access);
  const target = await loadAssignmentPrivileges(userId);
  if (target.isPlatformAdmin) return { ok: false, message: "บัญชีผู้ดูแลระบบสูงสุดต้องเปลี่ยนสถานะผ่านหน้าจัดการสิทธิ์ เพื่อยืนยันเหตุผลและป้องกันผู้ดูแลระบบคนสุดท้าย" };
  if (!actor.isPlatformAdmin) {
    const missing = missingCapabilities(actor.capabilities, target.capabilities);
    const scopeDenial = scopeContainmentDenial({ actor, capabilities: target.capabilities, scopesByCapability: target.scopesByCapability,
      selectedTeamIdsByCapability: target.selectedTeamIdsByCapability, teamIdsByCapability: target.teamIdsByCapability, defaultScope: "OWN" });
    if (missing.length || scopeDenial) return { ok: false, message: "เปลี่ยนสถานะบัญชีนี้ไม่ได้ เพราะบัญชีมีสิทธิ์หรือขอบเขตข้อมูลสูงกว่าที่คุณจัดการได้" };
  }
  const action = status === "active" ? "user.reactivate" : "user.deactivate";
  try {
    await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action, entityType: "profile", entityId: userId,
      requestId: crypto.randomUUID(), before, after: { ...before, status }, metadata: { sessionsRevoked: status === "inactive" } } }, async (tx) => {
      if (status === "active") {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${before.positionId}, 0))`);
        const [activePosition] = await tx.select({ id: positions.id }).from(positions)
          .where(and(eq(positions.id, before.positionId as string), eq(positions.isActive, true))).limit(1);
        if (!activePosition) throw new Error("POSITION_NOT_ACTIVE");
      }
      await tx.update(profiles).set({ status, updatedAt: new Date() }).where(eq(profiles.id, userId));
      if (status === "inactive") await revokeUserSessions(tx, userId, "admin_revoked");
    });
  } catch (error) {
    if (error instanceof Error && error.message === "POSITION_NOT_ACTIVE") {
      return { ok: false, message: "เปิดใช้งานบัญชีไม่ได้ เพราะตําแหน่งถูกปิดใช้งานหรือไม่มีอยู่" };
    }
    throw error;
  }
  revalidatePath("/admin");
  return { ok: true, message: status === "active" ? "เปิดใช้งานบัญชีอีกครั้งแล้ว" : "ปิดใช้งานบัญชีและยกเลิกทุกเซสชันแล้ว" };
}

export async function deleteUserPermanentlyAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const action = "user.delete.permanent";
  const access = await requirePermanentDeleteAdmin("core.user.manage", action, "profile", "ไม่มีสิทธิ์ลบบัญชีถาวร");
  if (!access) return denied;
  const userId = String(form.get("userId") || "");
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return { ok: false, message: "ข้อมูลบัญชีไม่ถูกต้อง" };
  if (userId === access.userId) {
    const message = "ลบบัญชีของตนเองไม่ได้ กรุณาให้ผู้ดูแลระบบคนอื่นดําเนินการ";
    await recordRejectedAdminAction({ actorId: access.userId, action, entityType: "profile", entityId: userId, reasonCode: "SELF_DELETE", reason: message });
    return { ok: false, message };
  }
  const before = (await getDb().select().from(profiles).where(eq(profiles.id, userId)).limit(1))[0];
  if (!before) return { ok: false, message: "ไม่พบบัญชีผู้ใช้" };
  const privilegedReason = String(form.get("reason") || "").trim();
  const confirmEmail = String(form.get("confirmEmail") || "").trim().toLocaleLowerCase("en-US");
  if (confirmEmail !== before.email.toLocaleLowerCase("en-US")) {
    const message = "อีเมลยืนยันไม่ตรงกับบัญชีเป้าหมาย";
    await recordRejectedAdminAction({ actorId: access.userId, action, entityType: "profile", entityId: userId, reasonCode: "TYPED_CONFIRM_MISMATCH", reason: message });
    return { ok: false, message };
  }
  if (privilegedReason.length < PRIVILEGED_REASON_MIN_LENGTH || privilegedReason.length > 500) {
    const tooLong = privilegedReason.length > 500;
    const message = tooLong ? "เหตุผลต้องมีความยาวไม่เกิน 500 ตัวอักษร" : `กรุณาระบุเหตุผลอย่างน้อย ${PRIVILEGED_REASON_MIN_LENGTH} ตัวอักษร`;
    await recordRejectedAdminAction({ actorId: access.userId, action, entityType: "profile", entityId: userId,
      reasonCode: tooLong ? "REASON_TOO_LONG" : "REASON_TOO_SHORT", reason: message });
    return { ok: false, message };
  }

  let blockers: Awaited<ReturnType<typeof getDeletionBlockingReferences>> = [];
  let auditActorReferences = 0;
  let targetIsPlatformAdmin = false;
  const auditMetadata: Record<string, unknown> = { privilegedReason, references: [], auditActorReferences: 0 };
  try {
    await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action, entityType: "profile", entityId: userId,
      requestId: crypto.randomUUID(), before: maskPiiForAudit(before), metadata: auditMetadata } }, async (tx) => {
      const result = await deleteUserPermanentlyInTransaction({ tx, actorId: access.userId, userId,
        assertContainment: async (transaction) => {
          const targetPrivileges = await loadAssignmentPrivileges(userId, transaction);
          targetIsPlatformAdmin = targetPrivileges.isPlatformAdmin;
          if (!actorPrivileges(access).isPlatformAdmin) {
            const scopeDenial = scopeContainmentDenial({ actor: actorPrivileges(access), capabilities: targetPrivileges.capabilities,
              scopesByCapability: targetPrivileges.scopesByCapability, selectedTeamIdsByCapability: targetPrivileges.selectedTeamIdsByCapability,
              teamIdsByCapability: targetPrivileges.teamIdsByCapability, defaultScope: "OWN" });
            if (scopeDenial) throw new Error(`DELETE_CONTAINMENT_DENIED:${scopeDenial.code}:${scopeDenial.message}`);
          }
        },
        assertNotLastPlatformAdmin: async (transaction) => {
          if (!targetIsPlatformAdmin) return;
          const adminResult = await transaction.execute(sql`select count(distinct ura.user_id)::int as count from user_role_assignments ura join roles r on r.id=ura.role_id join profiles p on p.id=ura.user_id where r.code=${PLATFORM_ADMIN_ROLE_CODE} and p.status='active' and ura.user_id<>${userId}::uuid and (ura.valid_from is null or ura.valid_from<=now()) and (ura.valid_until is null or ura.valid_until>now())`);
          const adminRows = Array.isArray(adminResult) ? adminResult as unknown as { count: number }[] : [];
          if (Number(adminRows[0]?.count ?? 0) === 0) throw new Error("LAST_PLATFORM_ADMIN");
        }, deleteTarget: async (transaction) => { await transaction.delete(profiles).where(eq(profiles.id, userId)); } });
      blockers = result.blockers;
      auditActorReferences = result.auditActorReferences ?? 0;
      auditMetadata.references = blockers;
      auditMetadata.auditActorReferences = auditActorReferences;
    });
  } catch (error) {
    if (error instanceof Error && error.message === "DELETE_REFERENCE_CHECK_UNAVAILABLE") {
      const message = "ยังตรวจสอบรายการอ้างอิงได้ไม่ครบ จึงลบถาวรไม่ได้ กรุณาใช้ ‘ปิดใช้งาน’ แทน";
      await recordRejectedAdminAction({ actorId: access.userId, action, entityType: "profile", entityId: userId,
        reasonCode: "DELETE_REFERENCE_CHECK_UNAVAILABLE", reason: message });
      return { ok: false, message };
    }
    if (error instanceof Error && error.message === "DELETE_REFERENCES_BLOCKED") {
        const message = formatDeletionBlockers(blockers);
      await recordRejectedAdminAction({ actorId: access.userId, action, entityType: "profile", entityId: userId,
        reasonCode: "REFERENCES_BLOCK_DELETE", reason: message, metadata: { references: blockers } });
      return { ok: false, message };
    }
    if (error instanceof Error && error.message === "LAST_PLATFORM_ADMIN") {
      const message = "ไม่สามารถลบผู้ดูแลระบบ platform_admin คนสุดท้ายได้";
      await recordRejectedAdminAction({ actorId: access.userId, action, entityType: "profile", entityId: userId, reasonCode: "LAST_PLATFORM_ADMIN", reason: message });
      return { ok: false, message };
    }
    if (isForeignKeyViolation(error)) return { ok: false, message: "ลบไม่ได้เพราะยังมีรายการอ้างอิง กรุณาใช้ ‘ปิดใช้งาน’ แทน" };
    throw error;
  }
  revalidatePath("/admin");
  return { ok: true, message: `ลบบัญชีถาวรแล้ว; ประวัติ audit ${auditActorReferences} รายการจะไม่ระบุชื่อผู้ทำอีก` };
}

export async function deletePositionPermanentlyAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requirePermanentDeleteAdmin("core.position.manage", "position.delete.permanent", "position", "ไม่มีสิทธิ์ลบตำแหน่งถาวร");
  if (!access) return { ok: false, message: "ไม่มีสิทธิ์จัดการตําแหน่ง" };
  return deleteSimpleAdminEntity(access, form, "positionId", "position", "ตำแหน่ง", positions);
}

export async function deleteTeamPermanentlyAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requirePermanentDeleteAdmin("core.team.manage", "team.delete.permanent", "team", "ไม่มีสิทธิ์ลบทีมถาวร");
  if (!access) return { ok: false, message: "ไม่มีสิทธิ์จัดการทีม" };
  return deleteSimpleAdminEntity(access, form, "teamId", "team", "ทีม", teams);
}

async function deleteSimpleAdminEntity(access: AdminAccess, form: FormData, field: string, entity: "position" | "team", label: string,
  table: typeof positions | typeof teams): Promise<AdminActionState> {
  const id = String(form.get(field) || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, message: `ข้อมูล${label}ไม่ถูกต้อง` };
  const before = (await getDb().select().from(table).where(eq(table.id, id)).limit(1))[0];
  if (!before) return { ok: false, message: `ไม่พบ${label}ที่ต้องการลบ` };
  const actor = actorPrivileges(access);
  const confirmValue = String(form.get("confirmEmail") || "").trim().toLocaleLowerCase("en-US");
  if (confirmValue !== before.code.toLocaleLowerCase("en-US")) {
    const message = `รหัส${label}ยืนยันไม่ตรงกัน`;
    await recordRejectedAdminAction({ actorId: access.userId, action: `${entity}.delete.permanent`, entityType: entity, entityId: id,
      reasonCode: "TYPED_CONFIRM_MISMATCH", reason: message });
    return { ok: false, message };
  }
  const reason = String(form.get("reason") || "").trim();
  if (reason.length < PRIVILEGED_REASON_MIN_LENGTH || reason.length > 500) {
    const tooLong = reason.length > 500;
    const message = tooLong ? "เหตุผลต้องมีความยาวไม่เกิน 500 ตัวอักษร" : `กรุณาระบุเหตุผลอย่างน้อย ${PRIVILEGED_REASON_MIN_LENGTH} ตัวอักษร`;
    await recordRejectedAdminAction({ actorId: access.userId, action: `${entity}.delete.permanent`, entityType: entity, entityId: id,
      reasonCode: tooLong ? "REASON_TOO_LONG" : "REASON_TOO_SHORT", reason: message });
    return { ok: false, message };
  }
  const parent = entity === "team" ? "teams" : "positions";
  const action = `${entity}.delete.permanent`;
  let blockers: Awaited<ReturnType<typeof getDeletionBlockingReferences>> = [];
  const auditMetadata: Record<string, unknown> = { reason, references: [] };
  try {
    await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action, entityType: entity, entityId: id,
      requestId: crypto.randomUUID(), before: maskPiiForAudit(before), metadata: auditMetadata } }, async (tx) => {
      const result = await deletePositionOrTeamPermanentlyInTransaction({ tx, actorId: access.userId, id, entity,
        assertContainment: async (transaction) => {
          let denial: { code: string; message: string } | null = null;
          if (entity === "position") {
            const position = before as typeof positions.$inferSelect;
            const [role] = await transaction.select({ code: roles.code }).from(roles).where(eq(roles.id, position.roleId)).limit(1);
            if (!role) throw new Error("DELETE_POSITION_ROLE_NOT_FOUND");
            const capabilities = await roleCapabilityCodes(position.roleId, transaction);
            const assignmentDenial = roleAssignmentDenial({ actor, roleCode: role.code, roleCapabilities: capabilities });
            const scopes = uniformScopes(capabilities, scopeOf(position.scopeType));
            const selectedTeams = position.scopeType === "SELECTED_TEAMS"
              ? await transaction.select({ teamId: positionSelectedTeams.teamId }).from(positionSelectedTeams).where(eq(positionSelectedTeams.positionId, id))
              : [];
            denial = assignmentDenial ?? scopeContainmentDenial({ actor, capabilities, scopesByCapability: scopes,
              selectedTeamIdsByCapability: selectedTeamsForCapabilities(capabilities, scopes, selectedTeams.map((row) => row.teamId)),
              teamIdsByCapability: actorTeamIdentitiesForCapabilities(actor, capabilities, scopes), defaultScope: scopeOf(position.scopeType) });
          } else if (!actor.isPlatformAdmin) {
            const manageScope = actor.scopesByCapability?.["core.team.manage"] ?? "OWN";
            const inScope = manageScope === "ALL" || (manageScope === "TEAM" && actor.teamIds?.includes(id)) ||
              (manageScope === "SELECTED_TEAMS" && actor.selectedTeamIdsByCapability?.["core.team.manage"]?.includes(id));
            if (!inScope) denial = { code: "SCOPE_NOT_CONTAINED", message: "จัดการทีมนี้ไม่ได้ เพราะอยู่นอกขอบเขตข้อมูลที่คุณดูแล" };
          }
          if (denial) throw new Error(`DELETE_CONTAINMENT_DENIED:${denial.code}:${denial.message}`);
        }, deleteTarget: async (transaction) => { await transaction.delete(table).where(eq(table.id, id)); } });
      blockers = result.blockers;
      auditMetadata.references = blockers;
    });
  } catch (error) {
    if (error instanceof Error && error.message === "DELETE_REFERENCE_CHECK_UNAVAILABLE") {
      const message = "ยังตรวจสอบรายการอ้างอิงได้ไม่ครบ จึงลบถาวรไม่ได้ กรุณาใช้ ‘ปิดใช้งาน’ แทน";
      await recordRejectedAdminAction({ actorId: access.userId, action, entityType: entity, entityId: id,
        reasonCode: "DELETE_REFERENCE_CHECK_UNAVAILABLE", reason: message });
      return { ok: false, message };
    }
    if (error instanceof Error && error.message === "DELETE_POSITION_ROLE_NOT_FOUND") return { ok: false, message: "ไม่พบชุดสิทธิ์ที่ผูกกับตำแหน่งนี้" };
    if (error instanceof Error && error.message.startsWith("DELETE_CONTAINMENT_DENIED:")) {
      const [, code, ...messageParts] = error.message.split(":");
      const message = messageParts.join(":");
      await recordRejectedAdminAction({ actorId: access.userId, action, entityType: entity, entityId: id, reasonCode: code, reason: message });
      return { ok: false, message };
    }
    if (error instanceof Error && error.message === "DELETE_REFERENCES_BLOCKED") {
      const message = formatDeletionBlockers(blockers);
      await recordRejectedAdminAction({ actorId: access.userId, action, entityType: entity, entityId: id,
        reasonCode: "REFERENCES_BLOCK_DELETE", reason: message, metadata: { references: blockers } });
      return { ok: false, message };
    }
    if (isForeignKeyViolation(error)) return { ok: false, message: `ลบ${label}ไม่ได้เพราะยังมีรายการอ้างอิง กรุณาใช้ ‘ปิดใช้งาน’ แทน` };
    throw error;
  }
  revalidatePath("/admin");
  return { ok: true, message: `ลบ${label}ถาวรแล้ว` };
}

export async function resetPasswordAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin();
  if (!access) return denied;
  const userId = String(form.get("userId") || "");
  const password = String(form.get("password") || "");
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !validPassword(password)) return { ok: false, message: "รหัสผ่านต้องมีอย่างน้อย 12 ตัว และมีตัวอักษร ตัวเลข และสัญลักษณ์" };
  const [target] = await getDb().select({ id: profiles.id, email: profiles.email }).from(profiles).where(eq(profiles.id, userId)).limit(1);
  if (!target) return { ok: false, message: "ไม่พบบัญชีผู้ใช้" };
  const targetPrivileges = await loadUserPrivileges(userId);
  const guardFailure = passwordResetDenial({
    actor: actorPrivileges(access),
    target: { userId: target.id, email: target.email, ...targetPrivileges },
    confirmEmail: String(form.get("confirmEmail") || ""),
    reason: String(form.get("reason") || ""),
  });
  if (guardFailure) {
    await recordRejectedAdminAction({ actorId: access.userId, action: "user.password.reset", entityType: "profile", entityId: userId,
      reasonCode: guardFailure.code, reason: guardFailure.message,
      metadata: { targetIsPlatformAdmin: targetPrivileges.isPlatformAdmin, selfTarget: userId === access.userId } });
    return { ok: false, message: guardFailure.message };
  }
  const passwordHash = await hash(password, passwordOptions);
  const privilegedReason = String(form.get("reason") || "").trim().slice(0, 500);
  await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "user.password.reset", entityType: "profile",
    entityId: userId, requestId: crypto.randomUUID(), metadata: { sessionsRevoked: true,
      ...(targetPrivileges.isPlatformAdmin && privilegedReason ? { privilegedReason } : {}) } } }, async (tx) => {
  await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
  await tx.update(localCredentials).set({ passwordHash, failedAttempts: 0, lockedUntil: null, mustChangePassword: true, passwordChangedAt: new Date(), updatedAt: new Date() }).where(eq(localCredentials.userId, userId));
    await revokeUserSessions(tx, userId, "password_changed");
  });
  revalidatePath("/admin");
  return { ok: true, message: "รีเซ็ตรหัสผ่านและออกจากระบบทุกอุปกรณ์แล้ว" };
}

export async function unlockUserLockoutAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin();
  if (!access) return denied;
  const userId = String(form.get("userId") || "");
  const reason = String(form.get("reason") || "").trim();
  const reject = async (reasonCode: string, message: string, metadata?: Record<string, unknown>) => {
    await recordRejectedAdminAction({ actorId: access.userId, action: "user.lockout.unlock", entityType: "profile",
      entityId: /^[0-9a-f-]{36}$/i.test(userId) ? userId : undefined, reasonCode, reason: message, metadata });
    return { ok: false, message };
  };
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return reject("INVALID_TARGET", "ไม่พบบัญชีผู้ใช้");
  if (reason.length < 10) return reject("REASON_REQUIRED", "กรุณาระบุเหตุผลอย่างน้อย 10 ตัวอักษร");
  if (userId === access.userId) return reject("SELF_UNLOCK_FORBIDDEN", "ไม่สามารถปลดล็อกบัญชีของตนเองได้ กรุณาให้ผู้ดูแลระบบคนอื่นดำเนินการ");
  const [target] = await getDb().select({ id: profiles.id, email: profiles.email }).from(profiles).where(eq(profiles.id, userId)).limit(1);
  if (!target) return reject("TARGET_NOT_FOUND", "ไม่พบบัญชีผู้ใช้");

  const actor = actorPrivileges(access);
  const targetPrivileges = await loadUserPrivileges(userId);
  const targetAssignments = await loadAssignmentPrivileges(userId);
  const currentMissing = actor.isPlatformAdmin ? [] : missingCapabilities(actor.capabilities, targetPrivileges.capabilities);
  const currentScopeEscalations = actor.isPlatformAdmin ? [] : scopeEscalations(actor, {
    capabilities: targetPrivileges.capabilities,
    scopesByCapability: targetAssignments.scopesByCapability,
    selectedTeamIdsByCapability: targetAssignments.selectedTeamIdsByCapability,
    teamIdsByCapability: targetAssignments.teamIdsByCapability,
    defaultScope: "OWN",
  });
  const currentScopeDenial = actor.isPlatformAdmin ? null : scopeContainmentDenial({ actor,
    capabilities: targetPrivileges.capabilities, scopesByCapability: targetAssignments.scopesByCapability,
    selectedTeamIdsByCapability: targetAssignments.selectedTeamIdsByCapability,
    teamIdsByCapability: targetAssignments.teamIdsByCapability, defaultScope: "OWN" });
  if (!actor.isPlatformAdmin && (targetPrivileges.isPlatformAdmin || currentMissing.length || currentScopeDenial)) {
    const scopeDetails = currentScopeEscalations.map((code) =>
      `${code} (บัญชีมี ${targetAssignments.scopesByCapability[code] ?? "OWN"}, คุณมี ${actor.scopesByCapability?.[code] ?? "OWN"})`);
    const message = targetPrivileges.isPlatformAdmin
      ? "ปลดล็อกบัญชีผู้ดูแลระบบแพลตฟอร์มไม่ได้ ต้องให้ผู้ดูแลระบบแพลตฟอร์มคนอื่นดำเนินการ"
      : currentMissing.length
        ? `ปลดล็อกบัญชีนี้ไม่ได้ เพราะบัญชีนี้มีความสามารถที่คุณไม่มีอยู่: ${currentMissing.slice(0, 3).join(", ")}`
        : `ปลดล็อกบัญชีนี้ไม่ได้ เพราะบัญชีนี้มีขอบเขตข้อมูลสูงกว่าที่คุณมี: ${scopeDetails.slice(0, 3).join(", ")}`;
    return reject(targetPrivileges.isPlatformAdmin ? "TARGET_PLATFORM_ADMIN" : currentMissing.length
      ? "CURRENT_ACCESS_NOT_CONTAINED" : "CURRENT_SCOPE_NOT_CONTAINED", message,
    { targetIsPlatformAdmin: targetPrivileges.isPlatformAdmin, targetCapabilities: targetPrivileges.capabilities,
      targetScopes: targetAssignments.scopesByCapability, missingCapabilities: currentMissing });
  }

  const [cred] = await getDb().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return tx.execute(sql`select failed_attempts as "failedAttempts", locked_until as "lockedUntil" from public.local_credentials where user_id = ${userId} limit 1`) as Promise<Array<{ failedAttempts: number; lockedUntil: Date | null }>>;
  });
  if (!cred?.lockedUntil || cred.lockedUntil <= new Date()) return reject("ACCOUNT_NOT_LOCKED", "บัญชีนี้ไม่ได้ถูกล็อก");
  const privilegedReason = reason.slice(0, 500);
  await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "user.lockout.unlock", entityType: "profile", entityId: userId, requestId: crypto.randomUUID(), metadata: { sessionsRevoked: true, previousFailedAttempts: cred.failedAttempts, previousLockedUntil: cred.lockedUntil.toISOString(), privilegedReason, targetIsPlatformAdmin: targetPrivileges.isPlatformAdmin } } }, async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    await tx.update(localCredentials).set({ failedAttempts: 0, lockedUntil: null, passwordChangedAt: new Date(), updatedAt: new Date() }).where(eq(localCredentials.userId, userId));
    await revokeUserSessions(tx, userId, "admin_revoked");
  });
  revalidatePath("/admin");
  return { ok: true, message: `ปลดล็อกบัญชี ${target.email} แล้ว และยกเลิกทุกเซสชัน ผู้ใช้ต้องเข้าสู่ระบบใหม่ค่ะ`};
}

export async function revokeUserSessionsAction(_state: AdminActionState, form: FormData): Promise<AdminActionState> {
  const access = await requireAdmin();
  if (!access) return denied;
  const userId = String(form.get("userId") || "");
  const reject = async (reasonCode: string, message: string, metadata?: Record<string, unknown>) => {
    await recordRejectedAdminAction({ actorId: access.userId, action: "user.sessions.revoke", entityType: "profile",
      entityId: /^[0-9a-f-]{36}$/i.test(userId) ? userId : undefined, reasonCode, reason: message, metadata });
    return { ok: false, message };
  };
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return reject("INVALID_TARGET", "ไม่พบบัญชีผู้ใช้");
  const validatedReason = privilegedReason(String(form.get("reason") || ""));
  if (validatedReason.length < PRIVILEGED_REASON_MIN_LENGTH) {
    return reject("REASON_REQUIRED", `กรุณาระบุเหตุผลอย่างน้อย ${PRIVILEGED_REASON_MIN_LENGTH} ตัวอักษร`);
  }
  const [target] = await getDb().select({ id: profiles.id, email: profiles.email }).from(profiles).where(eq(profiles.id, userId)).limit(1);
  if (!target) return reject("TARGET_NOT_FOUND", "ไม่พบบัญชีผู้ใช้");

  const actor = actorPrivileges(access);
  const targetPrivileges = await loadAssignmentPrivileges(userId);
  if (userId !== access.userId && targetPrivileges.isPlatformAdmin) {
    const guardFailure = privilegedOperationDenial({ operation: "admin_session_revoke", actorUserId: access.userId,
      actorIsPlatformAdmin: actor.isPlatformAdmin, targetUserId: userId, targetEmail: target.email, targetIsPlatformAdmin: true,
      confirmEmail: String(form.get("confirmEmail") || ""), reason: validatedReason });
    if (guardFailure) return reject(guardFailure.code, guardFailure.message, { targetIsPlatformAdmin: true });
  }

  if (!actor.isPlatformAdmin) {
    const currentMissing = missingCapabilities(actor.capabilities, targetPrivileges.capabilities);
    const currentScopeEscalations = scopeEscalations(actor, { capabilities: targetPrivileges.capabilities,
      scopesByCapability: targetPrivileges.scopesByCapability,
      selectedTeamIdsByCapability: targetPrivileges.selectedTeamIdsByCapability,
      teamIdsByCapability: targetPrivileges.teamIdsByCapability, defaultScope: "OWN" });
    const currentScopeDenial = scopeContainmentDenial({ actor, capabilities: targetPrivileges.capabilities,
      scopesByCapability: targetPrivileges.scopesByCapability,
      selectedTeamIdsByCapability: targetPrivileges.selectedTeamIdsByCapability,
      teamIdsByCapability: targetPrivileges.teamIdsByCapability, defaultScope: "OWN" });
    if (currentMissing.length || currentScopeDenial) {
      const scopeDetails = currentScopeEscalations.map((code) =>
        `${code} (บัญชีมี ${targetPrivileges.scopesByCapability[code] ?? "OWN"}, คุณมี ${actor.scopesByCapability?.[code] ?? "OWN"})`);
      const message = currentMissing.length
        ? `ยกเลิกเซสชันบัญชีนี้ไม่ได้ เพราะบัญชีนี้มีความสามารถที่คุณไม่มีอยู่: ${currentMissing.slice(0, 3).join(", ")}`
        : `ยกเลิกเซสชันบัญชีนี้ไม่ได้ เพราะบัญชีนี้มีขอบเขตทีมหรือข้อมูลสูงกว่าที่คุณมี: ${scopeDetails.slice(0, 3).join(", ")}`;
      return reject(currentMissing.length ? "CURRENT_ACCESS_NOT_CONTAINED" : "CURRENT_SCOPE_NOT_CONTAINED", message,
        { targetCapabilities: targetPrivileges.capabilities, targetScopes: targetPrivileges.scopesByCapability,
          targetTeamIds: targetPrivileges.teamIdsByCapability, missingCapabilities: currentMissing });
    }
  }

  await runMaterialChange({ audit: { actorId: access.userId, moduleId: "core", action: "user.sessions.revoke", entityType: "profile", entityId: userId, requestId: crypto.randomUUID(),
    metadata: { allSessions: true, privilegedReason: validatedReason, targetIsPlatformAdmin: targetPrivileges.isPlatformAdmin } } }, async (tx) => {
    await revokeUserSessions(tx, userId, "admin_revoked");
  });
  revalidatePath("/admin");
  return { ok: true, message: `ยกเลิกเซสชันทั้งหมดของ ${target.email} แล้ว` };
}
