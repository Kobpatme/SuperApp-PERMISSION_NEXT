import "../admin.css";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, asc, count, eq, gt, inArray, isNull, lte, or } from "drizzle-orm";
import { getDb } from "@/db";
import { authSessions, auditLogs, dataScopeGrants, permissions, positions, positionSelectedTeams, profiles, rolePermissions, roles, teams, userRoleAssignments, userTeams } from "@/db/schema";
import { AdminUserList } from "@/components/admin-user-list";
import { PageHeader } from "@/components/ui/page-header";
import { adminCapabilityCatalog } from "@/lib/admin-access-contract";
import { AuthorizationGrantLoadError, getEffectiveGrants, getIdentityAccessContext, type EffectiveGrantSummary } from "@/lib/access";
import { isAuthorized } from "@/lib/authorization";
import { copy } from "@/lib/copy";

export const metadata: Metadata = { title: copy.pages.admin_users };

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  let access: Awaited<ReturnType<typeof getIdentityAccessContext>>;
  try {
    access = await getIdentityAccessContext();
  } catch (error) {
    if (!(error instanceof AuthorizationGrantLoadError)) throw error;
    return <div className="admin-page" data-ui-screen="admin-users"><PageHeader title="จัดการผู้ใช้" description="โหลดสิทธิ์ไม่สำเร็จ กรุณาลองอีกครั้ง" parent={{ label: "ผู้ดูแลระบบ", href: "/admin" }} /><section className="admin-panel" role="alert"><h2>โหลดสิทธิ์ไม่สำเร็จ กรุณาลองอีกครั้ง</h2><p>รหัสอ้างอิง {error.requestId}</p></section></div>;
  }

  if (access.passwordChangeRequired) redirect("/");
  const canManageUsers = isAuthorized(access.subject, "core.user.manage");
  const canReadUsers = canManageUsers || isAuthorized(access.subject, "core.profile.read");
  if (!canReadUsers) redirect("/admin");

  const params = await searchParams;
  const now = new Date();
  const [userRows, positionRows, teamRows, rolePermissionRows, userScopeRows, positionTeamRows, manualRoleRows] = await Promise.all([
    getDb().select({
      id: profiles.id, email: profiles.email, displayName: profiles.displayName, employeeCode: profiles.employeeCode,
      status: profiles.status, positionId: profiles.positionId, positionName: positions.name, positionRoleCode: roles.code, teamId: userTeams.teamId,
    }).from(profiles).leftJoin(positions, eq(positions.id, profiles.positionId)).leftJoin(roles, eq(roles.id, positions.roleId))
      .leftJoin(userTeams, and(eq(userTeams.userId, profiles.id), eq(userTeams.isPrimary, true))).orderBy(asc(profiles.displayName)),
    canManageUsers
      ? getDb().select({ id: positions.id, code: positions.code, name: positions.name, scopeType: positions.scopeType, roleId: positions.roleId, roleName: roles.name })
          .from(positions).leftJoin(roles, eq(roles.id, positions.roleId)).where(eq(positions.isActive, true)).orderBy(asc(positions.name))
      : Promise.resolve([]),
    canManageUsers
      ? getDb().select({ id: teams.id, code: teams.code, name: teams.name }).from(teams).where(eq(teams.isActive, true)).orderBy(asc(teams.name))
      : Promise.resolve([]),
    canManageUsers
      ? getDb().select({ roleId: rolePermissions.roleId, code: permissions.code, description: permissions.description }).from(rolePermissions)
          .innerJoin(permissions, eq(permissions.code, rolePermissions.permissionCode)).orderBy(asc(permissions.code))
      : Promise.resolve([]),
    canManageUsers
      ? getDb().select({ userId: userRoleAssignments.userId, permissionCode: dataScopeGrants.permissionCode, scopeType: dataScopeGrants.scopeType, selectedTeamId: dataScopeGrants.selectedTeamId })
          .from(userRoleAssignments).innerJoin(dataScopeGrants, eq(dataScopeGrants.assignmentId, userRoleAssignments.id))
          .where(and(eq(userRoleAssignments.source, "position"), lte(userRoleAssignments.validFrom, now), or(isNull(userRoleAssignments.validUntil), gt(userRoleAssignments.validUntil, now))))
      : Promise.resolve([]),
    canManageUsers
      ? getDb().select({ positionId: positionSelectedTeams.positionId, teamId: positionSelectedTeams.teamId }).from(positionSelectedTeams)
      : Promise.resolve([]),
    canManageUsers
      ? getDb().select({ id: roles.id, code: roles.code, name: roles.name, description: roles.description,
          permissionCode: rolePermissions.permissionCode }).from(roles)
          .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id)).orderBy(asc(roles.name), asc(rolePermissions.permissionCode))
      : Promise.resolve([]),
  ]);

  const auditActorCounts = canManageUsers && userRows.length
    ? await getDb().select({ userId: auditLogs.actorId, count: count() }).from(auditLogs)
        .where(inArray(auditLogs.actorId, userRows.map((row) => row.id))).groupBy(auditLogs.actorId)
    : [];
  const auditActorCountByUser = Object.fromEntries(auditActorCounts.filter((row) => row.userId).map((row) => [row.userId as string, row.count]));
  const actorCapabilityCodes = new Set(access.subject?.grants.map((grant) => grant.permission) ?? []);
  const manualRoleMap = new Map<string, { id: string; code: string; name: string; description: string | null; capabilityCodes: string[] }>();
  for (const row of manualRoleRows) {
    if (row.code === "platform_admin" || !row.permissionCode) continue;
    const role = manualRoleMap.get(row.id) ?? { id: row.id, code: row.code, name: row.name, description: row.description, capabilityCodes: [] };
    role.capabilityCodes.push(row.permissionCode);
    manualRoleMap.set(row.id, role);
  }
  const manualRoles = [...manualRoleMap.values()].filter((role) => access.isPlatformAdmin || role.capabilityCodes.every((code) => actorCapabilityCodes.has(code)));

  const requestedUserId = typeof params.userId === "string" && /^[0-9a-f-]{36}$/i.test(params.userId) ? params.userId : undefined;
  const effectiveAccessByUser: Record<string, EffectiveGrantSummary[] | null> = {};
  const effectiveAccessErrorsByUser: Record<string, string | undefined> = {};
  const effectiveResults = canManageUsers ? await Promise.all(userRows.map(async (user) => {
    try { return { id: user.id, access: await getEffectiveGrants(user.id) }; }
    catch (error) { if (!(error instanceof AuthorizationGrantLoadError)) throw error; return { id: user.id, access: null, requestId: error.requestId }; }
  })) : [];
  for (const result of effectiveResults) { effectiveAccessByUser[result.id] = result.access; effectiveAccessErrorsByUser[result.id] = result.requestId; }
  const [platformAdminRows, sessionRows] = canManageUsers ? await Promise.all([
    getDb().select({ userId: userRoleAssignments.userId }).from(userRoleAssignments).innerJoin(roles, eq(roles.id, userRoleAssignments.roleId))
      .where(and(eq(roles.code, "platform_admin"), lte(userRoleAssignments.validFrom, now), or(isNull(userRoleAssignments.validUntil), gt(userRoleAssignments.validUntil, now)))),
    getDb().select({ userId: authSessions.userId, count: count() }).from(authSessions)
      .where(and(gt(authSessions.expiresAt, now), isNull(authSessions.revokedAt))).groupBy(authSessions.userId),
  ]) : [[], []];

  return (
    <div className="admin-page" data-ui-screen="admin-users">
      <PageHeader title="จัดการผู้ใช้" description="ค้นหา เลือกคน ตรวจสิทธิ์ที่มีผลจริง และแก้ไขด้วยขั้นตอนทบทวนก่อนบันทึก" parent={{ label: "ผู้ดูแลระบบ", href: "/admin" }} />
      <AdminUserList
        users={userRows}
        positions={positionRows}
        teams={teamRows}
        rolePermissions={rolePermissionRows}
        manualRoles={manualRoles}
        userScopes={userScopeRows}
        capabilities={adminCapabilityCatalog}
        positionTeams={positionTeamRows}
        selectedUserId={requestedUserId}
        effectiveAccessByUser={effectiveAccessByUser}
        effectiveAccessErrorsByUser={effectiveAccessErrorsByUser}
        platformAdminUserIds={[...new Set(platformAdminRows.map((row) => row.userId))]}
        sessions={sessionRows}
        auditActorCountByUser={auditActorCountByUser}
        canManageUsers={canManageUsers}
      />
    </div>
  );
}
