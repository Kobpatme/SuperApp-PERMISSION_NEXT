import "../admin.css";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, asc, eq, gt, isNull, lte, or } from "drizzle-orm";
import { getDb } from "@/db";
import { dataScopeGrants, permissions, positions, positionSelectedTeams, profiles, rolePermissions, roles, teams, userRoleAssignments, userTeams } from "@/db/schema";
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
  const [userRows, positionRows, teamRows, rolePermissionRows, userScopeRows, positionTeamRows] = await Promise.all([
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
  ]);

  const requestedUserId = typeof params.userId === "string" && /^[0-9a-f-]{36}$/i.test(params.userId) ? params.userId : undefined;
  const selectedUser = canManageUsers ? userRows.find((user) => user.id === requestedUserId) ?? userRows[0] : undefined;
  let effectiveAccess: EffectiveGrantSummary[] | null = selectedUser ? [] : null;
  let effectiveAccessError: string | undefined;
  let selectedIsPlatformAdmin = false;
  if (selectedUser) {
    const [platformAdminAssignment] = await getDb().select({ id: userRoleAssignments.id }).from(userRoleAssignments)
      .innerJoin(roles, eq(roles.id, userRoleAssignments.roleId))
      .where(and(eq(userRoleAssignments.userId, selectedUser.id), eq(roles.code, "platform_admin"),
        lte(userRoleAssignments.validFrom, now), or(isNull(userRoleAssignments.validUntil), gt(userRoleAssignments.validUntil, now))))
      .limit(1);
    selectedIsPlatformAdmin = Boolean(platformAdminAssignment);
    try {
      effectiveAccess = await getEffectiveGrants(selectedUser.id);
    } catch (error) {
      if (!(error instanceof AuthorizationGrantLoadError)) throw error;
      effectiveAccess = null;
      effectiveAccessError = error.requestId;
    }
  }

  return (
    <div className="admin-page" data-ui-screen="admin-users">
      <PageHeader title="จัดการผู้ใช้" description="ค้นหา เลือกคน ตรวจสิทธิ์ที่มีผลจริง และแก้ไขด้วยขั้นตอนทบทวนก่อนบันทึก" parent={{ label: "ผู้ดูแลระบบ", href: "/admin" }} />
      <AdminUserList
        users={userRows}
        positions={positionRows}
        teams={teamRows}
        rolePermissions={rolePermissionRows}
        userScopes={userScopeRows}
        capabilities={adminCapabilityCatalog}
        positionTeams={positionTeamRows}
        selectedUserId={selectedUser?.id}
        selectedIsPlatformAdmin={selectedIsPlatformAdmin}
        effectiveAccess={effectiveAccess}
        effectiveAccessError={effectiveAccessError}
        canManageUsers={canManageUsers}
      />
    </div>
  );
}
