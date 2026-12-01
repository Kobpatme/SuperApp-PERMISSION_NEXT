import { and, eq, gt, isNull, lte, or } from "drizzle-orm";
import { getDb } from "@/db";
import { dataScopeGrants, profiles, rolePermissions, roles as rolesTable, userRoleAssignments, userTeams } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { dataScopeTypes, type AuthorizationSubject, type DataScopeType, type Role } from "@/lib/authorization";
import { getModule, modules, type ModuleId } from "@/lib/module-registry";
import { moduleEnabled, readModuleSettings } from "@/lib/module-lifecycle";
import { effectiveModuleEnabled } from "@/lib/module-lifecycle-contract";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSessionFailureReason } from "@/lib/auth";
import { logEvent } from "@/lib/logger";

export class AuthorizationGrantLoadError extends Error {
  readonly status = 503;
  readonly code = "AUTHORIZATION_GRANTS_UNAVAILABLE";
  readonly userMessage = "โหลดสิทธิ์ไม่สำเร็จ กรุณาลองอีกครั้ง";
  constructor(readonly requestId: string, options?: ErrorOptions) {
    super("Unable to load authorization grants", options);
    this.name = "AuthorizationGrantLoadError";
  }
}

export type AccessContext = {
  userId: string;
  email: string;
  displayName: string;
  role?: Role;
  permissions: string[];
  subject?: AuthorizationSubject;
  allowed: boolean;
  moduleEnabled?: boolean;
  passwordChangeRequired: boolean;
  isDevelopmentSession: boolean;
  isPlatformAdmin?: boolean;
};

function isDataScope(value: string): value is DataScopeType {
  return dataScopeTypes.includes(value as DataScopeType);
}

function legacyUiRole(roleCodes: readonly string[]): Role | undefined {
  if (roleCodes.includes("platform_admin")) return "admin";
  if (roleCodes.includes("operations_manager")) return "manager";
  if (roleCodes.includes("permission_specialist")) return "permission";
  if (roleCodes.includes("sales_operator")) return "sale";
  if (roleCodes.includes("viewer")) return "viewer";
}

export type EffectiveGrantSource = "position" | "access_request" | "manual";
export type EffectiveGrantRow = {
  assignmentId: string;
  source: EffectiveGrantSource;
  roleId: string;
  roleCode: string;
  roleName: string;
  permission: string;
  scope: string;
  selectedTeamId: string | null;
};
export type EffectiveGrantProvenance = Pick<EffectiveGrantRow, "assignmentId" | "source" | "roleId" | "roleCode" | "roleName">;
export type EffectiveGrantSummary = {
  permission: string;
  /** Exact runtime alternatives; scopes are not flattened because OWN and TEAM can both be material. */
  grants: Array<{ scope: DataScopeType; selectedTeamId: string | null; provenance: EffectiveGrantProvenance[] }>;
};

/** Pure runtime-compatible merge: invalid scopes fail closed and duplicate effective rows retain provenance. */
export function summarizeEffectiveGrantRows(rows: readonly EffectiveGrantRow[]): EffectiveGrantSummary[] {
  const permissions = new Map<string, Map<string, EffectiveGrantSummary["grants"][number]>>();
  for (const row of rows) {
    if (!isDataScope(row.scope)) continue;
    const byGrant = permissions.get(row.permission) ?? new Map<string, EffectiveGrantSummary["grants"][number]>();
    permissions.set(row.permission, byGrant);
    const selectedTeamId = row.scope === "SELECTED_TEAMS" ? row.selectedTeamId : null;
    if (row.scope === "SELECTED_TEAMS" && !selectedTeamId) continue;
    const key = `${row.scope}\u0000${selectedTeamId ?? ""}`;
    const grant = byGrant.get(key) ?? { scope: row.scope, selectedTeamId, provenance: [] };
    byGrant.set(key, grant);
    if (!grant.provenance.some((item) => item.assignmentId === row.assignmentId)) {
      grant.provenance.push({ assignmentId: row.assignmentId, source: row.source, roleId: row.roleId, roleCode: row.roleCode, roleName: row.roleName });
    }
  }
  const rank: Record<DataScopeType, number> = { OWN: 0, TEAM: 1, SELECTED_TEAMS: 2, ALL: 3 };
  return [...permissions.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([permission, byGrant]) => ({
    permission,
    grants: [...byGrant.values()]
      .map((grant) => ({ ...grant, provenance: grant.provenance.sort((a, b) => a.source.localeCompare(b.source) || a.assignmentId.localeCompare(b.assignmentId)) }))
      .sort((a, b) => rank[a.scope] - rank[b.scope] || String(a.selectedTeamId ?? "").localeCompare(String(b.selectedTeamId ?? ""))),
  }));
}

/** Typed admin read model; contains authorization facts only, never profile/private domain data. */
export async function getEffectiveGrants(userId: string, requestId = crypto.randomUUID()): Promise<EffectiveGrantSummary[]> {
  try {
    if (!process.env.DATABASE_URL) throw new Error("Database connection configuration is unavailable");
    const now = new Date();
    const rows = await getDb().select({
      assignmentId: userRoleAssignments.id, source: userRoleAssignments.source, roleId: rolesTable.id,
      roleCode: rolesTable.code, roleName: rolesTable.name, permission: rolePermissions.permissionCode,
      scope: dataScopeGrants.scopeType, selectedTeamId: dataScopeGrants.selectedTeamId,
    }).from(userRoleAssignments)
      .innerJoin(profiles, and(eq(profiles.id, userRoleAssignments.userId), eq(profiles.status, "active")))
      .innerJoin(rolesTable, eq(rolesTable.id, userRoleAssignments.roleId))
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoleAssignments.roleId))
      .innerJoin(dataScopeGrants, and(eq(dataScopeGrants.assignmentId, userRoleAssignments.id),
        or(isNull(dataScopeGrants.permissionCode), eq(dataScopeGrants.permissionCode, rolePermissions.permissionCode))))
      .where(and(eq(userRoleAssignments.userId, userId), lte(userRoleAssignments.validFrom, now),
        or(isNull(userRoleAssignments.validUntil), gt(userRoleAssignments.validUntil, now))));
    return summarizeEffectiveGrantRows(rows as EffectiveGrantRow[]);
  } catch (error) {
    logEvent("error", "authorization.grants.load_failed", { requestId, userId, errorType: error instanceof Error ? error.name : "unknown" });
    throw new AuthorizationGrantLoadError(requestId, { cause: error });
  }
}

export async function loadAuthorizationSubject(userId: string, requestId = crypto.randomUUID()) {
  if (!process.env.DATABASE_URL) return undefined;
  try {
    const now = new Date();
    const [grantRows, teamRows, roleRows] = await Promise.all([
      getDb().select({ permission: rolePermissions.permissionCode, scope: dataScopeGrants.scopeType, selectedTeamId: dataScopeGrants.selectedTeamId, roleCode: rolesTable.code })
        .from(userRoleAssignments)
        .innerJoin(profiles, and(eq(profiles.id, userRoleAssignments.userId), eq(profiles.status, "active")))
        .innerJoin(rolesTable, eq(rolesTable.id, userRoleAssignments.roleId))
        .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoleAssignments.roleId))
        .innerJoin(dataScopeGrants, and(eq(dataScopeGrants.assignmentId, userRoleAssignments.id), or(isNull(dataScopeGrants.permissionCode), eq(dataScopeGrants.permissionCode, rolePermissions.permissionCode))))
        .where(and(eq(userRoleAssignments.userId, userId), lte(userRoleAssignments.validFrom, now), or(isNull(userRoleAssignments.validUntil), gt(userRoleAssignments.validUntil, now)))),
      getDb().select({ teamId: userTeams.teamId }).from(userTeams).where(eq(userTeams.userId, userId)),
      getDb().select({ roleCode: rolesTable.code })
        .from(userRoleAssignments)
        .innerJoin(profiles, and(eq(profiles.id, userRoleAssignments.userId), eq(profiles.status, "active")))
        .innerJoin(rolesTable, eq(rolesTable.id, userRoleAssignments.roleId))
        .where(and(eq(userRoleAssignments.userId, userId), lte(userRoleAssignments.validFrom, now), or(isNull(userRoleAssignments.validUntil), gt(userRoleAssignments.validUntil, now)))),
    ]);
    const isPlatformAdmin = roleRows.some((row) => row.roleCode === "platform_admin");
    const grants = grantRows.flatMap((row) => isDataScope(row.scope) ? [{ permission: row.permission, scope: row.scope, selectedTeamId: row.selectedTeamId ?? undefined }] : []);
    return {
      subject: { userId, teamIds: teamRows.map((row) => row.teamId), grants, isPlatformAdmin } satisfies AuthorizationSubject,
      role: legacyUiRole(roleRows.map((row) => row.roleCode)),
      isPlatformAdmin,
    };
  } catch (error) {
    logEvent("error", "authorization.grants.load_failed", { requestId, userId, errorType: error instanceof Error ? error.name : "unknown" });
    throw new AuthorizationGrantLoadError(requestId, { cause: error });
  }
}

export const getIdentityAccessContext = cache(async function getIdentityAccessContext() {
  const user = await getCurrentUser();
  if (!user && (await headers()).has("next-action")) redirect(`/login?reason=${await getSessionFailureReason()}`);
  if (!user) return { userId: "", email: "", displayName: "", permissions: [] as string[], subject: undefined, role: undefined, moduleEnabled: false, passwordChangeRequired: false, isDevelopmentSession: false, isPlatformAdmin: false };
  const authorization = await loadAuthorizationSubject(user.id);
  const email = user.email || "";
  const isPlatformAdmin = Boolean(authorization?.isPlatformAdmin);
  const permissions = authorization ? [...new Set(authorization.subject.grants.map((grant) => grant.permission))] : [];
  return { userId: user.id, email, displayName: String(user.user_metadata?.display_name || email.split("@")[0] || "ผู้ใช้งาน"),
    role: authorization?.role, permissions: isPlatformAdmin ? ["*", ...modules.flatMap((module) => module.capabilities.map((capability) => capability.code))] : permissions,
    subject: authorization?.subject, passwordChangeRequired: Boolean(user.mustChangePassword), isDevelopmentSession: false, isPlatformAdmin };
});

export const getAccessContext = cache(async function getAccessContext(moduleId: ModuleId): Promise<AccessContext> {
  const identity = await getIdentityAccessContext();
  const manifest = getModule(moduleId);
  if (!identity.userId || identity.passwordChangeRequired) return { ...identity, allowed: false, moduleEnabled: false };
  const enabled = Boolean(manifest && await moduleEnabled(manifest, identity.isPlatformAdmin));
  return {
    ...identity,
    moduleEnabled: enabled,
    // Module visibility requires the action grant; row queries still enforce its data scope.
    allowed: Boolean(manifest && enabled && (identity.isPlatformAdmin || identity.subject?.grants.some((grant) => manifest.entryPermissions.includes(grant.permission)))),
  };
});

/** Explicit request-local fan-out for API callers; no cross-user/global identity cache. */
export async function getAllAccessContexts(): Promise<Record<ModuleId, AccessContext>> {
  const identity = await getIdentityAccessContext();
  let settings: Awaited<ReturnType<typeof readModuleSettings>> | undefined;
  try { settings = await readModuleSettings(); } catch { /* Fail closed for every module. */ }
  return Object.fromEntries(modules.map(module => [module.id, {
    ...identity,
    moduleEnabled: Boolean(settings && effectiveModuleEnabled(module, settings.rows.find(row => row.moduleId === module.id)?.enabled, identity.isPlatformAdmin)),
    allowed: Boolean(settings && identity.userId && !identity.passwordChangeRequired && effectiveModuleEnabled(module, settings.rows.find(row => row.moduleId === module.id)?.enabled, identity.isPlatformAdmin) && (identity.isPlatformAdmin || identity.subject?.grants.some(grant => module.entryPermissions.includes(grant.permission)))),
  }])) as Record<ModuleId, AccessContext>;
}
