import "./admin.css";
import { copy } from "@/lib/copy";
import type { Metadata } from "next";
export const metadata: Metadata = { title: copy.pages.admin };
import { and, asc, count, desc, eq, gt, gte, ilike, isNull, lte, or } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { auditLogs, accessRequests, authSessions, dataScopeGrants, permissions, positions, positionSelectedTeams, profiles, rolePermissions, roles, teams, userRoleAssignments, userTeams } from "@/db/schema";
import { AdminWorkspace } from "@/components/admin-workspace";
import { AdminPositionsTeams } from "@/components/admin-positions-teams";
import { AuthorizationGrantLoadError, getIdentityAccessContext } from "@/lib/access";
import { isAuthorized } from "@/lib/authorization";
import { adminCapabilityCatalog } from "@/lib/admin-access-contract";

import { getWorkAdminData } from "@/lib/work-admin-read";
import { WorkAdminPanels } from "@/features/work/components/admin-panels";
import { businessDateSchema } from "@/lib/work-admin-domain";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { BookingAcceptanceForm, AdminModuleSettings } from "@/components/admin-module-settings";
import { PricingPolicyForm } from "@/components/quotation-form";
import { PoExcelForm } from "@/features/po-tracking/po-excel-form";
import { AdminAccessRequests } from "@/components/admin-access-requests";
import { readModuleSettings } from "@/lib/module-lifecycle";
import { modules } from "@/lib/module-registry";
import { effectiveModuleEnabled } from "@/lib/module-lifecycle-contract";
import { listPricingPolicies } from "@/lib/quotation-server";
import { readBookingAcceptanceSetting } from "@/lib/car-booking-maintenance";

export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  let access: Awaited<ReturnType<typeof getIdentityAccessContext>>;
  try { access = await getIdentityAccessContext(); }
  catch (error) {
    if (!(error instanceof AuthorizationGrantLoadError)) throw error;
    return <div className="admin-page" data-ui-screen="admin"><PageHeader title="ผู้ดูแลระบบ" description="โหลดสิทธิ์ไม่สำเร็จ กรุณาลองอีกครั้ง" parent={{ label: "ภาพรวม", href: "/" }} /><section className="admin-panel" role="alert"><h2>โหลดสิทธิ์ไม่สำเร็จ กรุณาลองอีกครั้ง</h2><p>รหัสอ้างอิง {error.requestId}</p></section></div>;
  }
  const params=await searchParams;
  const workAdmin=await getWorkAdminData();
  const permissionsGranted = {
    users: isAuthorized(access.subject, "core.user.manage"), profiles: isAuthorized(access.subject, "core.profile.read"),
    positions: isAuthorized(access.subject, "core.position.manage"), teams: isAuthorized(access.subject, "core.team.manage"),
    roles: isAuthorized(access.subject, "core.role.manage"), audit: isAuthorized(access.subject, "core.audit.read"), modules: isAuthorized(access.subject, "core.module.manage"),
    accessRequests: isAuthorized(access.subject, "core.access_request.approve"),
  };
  if (access.passwordChangeRequired || (!Object.values(permissionsGranted).some(Boolean) && !Object.values(workAdmin.granted).some(Boolean))) redirect("/");
  const auditFilter=and(
    typeof params.auditModule==="string"&&params.auditModule ? eq(auditLogs.moduleId,params.auditModule):undefined,
    typeof params.auditAction==="string"&&params.auditAction ? ilike(auditLogs.action,`%${params.auditAction.slice(0,100).replace(/[\\%_]/g,"\\$&")}%`):undefined,
    typeof params.auditActor==="string"&&/^[0-9a-f-]{36}$/i.test(params.auditActor) ? eq(auditLogs.actorId,params.auditActor):undefined,
    typeof params.auditFrom==="string"&&businessDateSchema.safeParse(params.auditFrom).success ? gte(auditLogs.createdAt,new Date(`${params.auditFrom}T00:00:00+07:00`)):undefined,
    typeof params.auditTo==="string"&&businessDateSchema.safeParse(params.auditTo).success ? lte(auditLogs.createdAt,new Date(`${params.auditTo}T23:59:59.999+07:00`)):undefined,
  );
  const canReadUsers = permissionsGranted.users || permissionsGranted.profiles;
  const needsAccessReferences = permissionsGranted.users || permissionsGranted.positions || permissionsGranted.roles || permissionsGranted.accessRequests;
  const now = new Date();
  const accessRequestPage = Math.max(1, Number(typeof params.accessRequestPage === "string" ? params.accessRequestPage : "1") || 1);
  const accessRequestPageSize = 50;
  const [userRows, positionRows, roleRows, teamRows, rolePermissionRows, userScopeRows, sessionRows, auditRows, positionTeamRows, accessRequestRows, pendingAccessRequestCount, accessRequestHistoryRows] = await Promise.all([
    canReadUsers ? getDb().select({ id: profiles.id, email: profiles.email, displayName: profiles.displayName, employeeCode: profiles.employeeCode,
      status: profiles.status, positionId: profiles.positionId, positionName: positions.name, teamId: userTeams.teamId }).from(profiles)
      .leftJoin(positions, eq(positions.id, profiles.positionId)).leftJoin(userTeams, and(eq(userTeams.userId, profiles.id), eq(userTeams.isPrimary, true))).orderBy(asc(profiles.displayName)) : Promise.resolve([]),
    needsAccessReferences ? getDb().select({ id: positions.id, code: positions.code, name: positions.name, scopeType: positions.scopeType, roleId: positions.roleId, roleName: roles.name, isActive: positions.isActive })
      .from(positions).leftJoin(roles, eq(roles.id, positions.roleId)).orderBy(asc(positions.name)) : Promise.resolve([]),
    needsAccessReferences ? getDb().select({ id: roles.id, code: roles.code, name: roles.name, description: roles.description, isSystem: roles.isSystem }).from(roles).orderBy(asc(roles.name)) : Promise.resolve([]),
    (permissionsGranted.users || permissionsGranted.teams || permissionsGranted.positions) ? getDb().select({ id: teams.id, code: teams.code, name: teams.name, isActive: teams.isActive }).from(teams).orderBy(asc(teams.name)) : Promise.resolve([]),
    needsAccessReferences ? getDb().select({ roleId: rolePermissions.roleId, code: permissions.code, description: permissions.description })
      .from(rolePermissions).innerJoin(permissions, eq(permissions.code, rolePermissions.permissionCode)).orderBy(asc(permissions.code)) : Promise.resolve([]),
    canReadUsers ? getDb().select({ userId: userRoleAssignments.userId, permissionCode: dataScopeGrants.permissionCode, scopeType: dataScopeGrants.scopeType, selectedTeamId: dataScopeGrants.selectedTeamId })
      .from(userRoleAssignments).innerJoin(dataScopeGrants, eq(dataScopeGrants.assignmentId, userRoleAssignments.id))
      .where(and(lte(userRoleAssignments.validFrom, now), or(isNull(userRoleAssignments.validUntil), gt(userRoleAssignments.validUntil, now)))) : Promise.resolve([]),
    permissionsGranted.users ? getDb().select({ userId: authSessions.userId, count: count() }).from(authSessions).where(and(gt(authSessions.expiresAt, now), isNull(authSessions.revokedAt))).groupBy(authSessions.userId) : Promise.resolve([]),
    permissionsGranted.audit ? getDb().select({ id: auditLogs.id, actorId: auditLogs.actorId, moduleId: auditLogs.moduleId, action: auditLogs.action,
      entityType: auditLogs.entityType, entityId: auditLogs.entityId, before: auditLogs.before, after: auditLogs.after, createdAt: auditLogs.createdAt }).from(auditLogs).where(auditFilter).orderBy(desc(auditLogs.createdAt)).limit(100) : Promise.resolve([]),
    needsAccessReferences ? getDb().select({ positionId: positionSelectedTeams.positionId, teamId: positionSelectedTeams.teamId }).from(positionSelectedTeams) : Promise.resolve([]),
    permissionsGranted.accessRequests ? getDb().select({ id: accessRequests.id, status: accessRequests.status, moduleId: accessRequests.moduleId, reason: accessRequests.reason,
      decidedAt: accessRequests.decidedAt, decisionNote: accessRequests.decisionNote, createdAt: accessRequests.createdAt,
      requesterName: profiles.displayName, requesterEmail: profiles.email })
      .from(accessRequests).innerJoin(profiles, eq(profiles.id, accessRequests.requesterId)).where(eq(accessRequests.status, "pending")).orderBy(desc(accessRequests.createdAt)).limit(accessRequestPageSize).offset((accessRequestPage - 1) * accessRequestPageSize) : Promise.resolve([]),
    permissionsGranted.accessRequests ? getDb().select({ value: count() }).from(accessRequests).where(eq(accessRequests.status, "pending")) : Promise.resolve([]),
    permissionsGranted.accessRequests ? getDb().select({ id: accessRequests.id, status: accessRequests.status, moduleId: accessRequests.moduleId, decisionNote: accessRequests.decisionNote, decidedAt: accessRequests.decidedAt, requesterName: profiles.displayName }).from(accessRequests).innerJoin(profiles, eq(profiles.id, accessRequests.requesterId)).where(or(eq(accessRequests.status, "approved"), eq(accessRequests.status, "rejected"))).orderBy(desc(accessRequests.decidedAt)).limit(10) : Promise.resolve([]),
  ]);
  const moduleState = permissionsGranted.modules ? await readModuleSettings() : { available: false, rows: [] };
  const moduleName = (id: string) => modules.find((module) => module.id === id)?.name ?? id;
  const moduleVisibleRoleCount = (module: (typeof modules)[number]) => {
    if (!permissionsGranted.roles) return undefined;
    const entry = new Set(module.entryPermissions);
    return new Set(rolePermissionRows.filter((row) => entry.has(row.code)).map((row) => row.roleId)).size;
  };
  const roleCapabilityOptions = roleRows.map((role) => ({
    id: role.id,
    name: role.name,
    capabilities: rolePermissionRows
      .filter((row) => row.roleId === role.id)
      .flatMap((row) => {
        const capability = adminCapabilityCatalog.find((item) => item.code === row.code);
        return capability ? [{ code: capability.code, labelTh: capability.labelTh, allowedScopes: [...capability.allowedScopes] }] : [];
      }),
  }));
  const pendingAccessRequests = accessRequestRows.map((row) => ({
    id: row.id, requesterName: row.requesterName || row.requesterEmail || "ผู้ใช้", requesterEmail: row.requesterEmail || "",
    moduleName: moduleName(row.moduleId), reason: row.reason, createdAt: row.createdAt.toISOString(),
  }));
  const accessRequestTotal = Number(pendingAccessRequestCount[0]?.value ?? 0);
  const accessRequestHistory = accessRequestHistoryRows.map((row) => ({ id: row.id, requesterName: row.requesterName || "ผู้ใช้", moduleName: moduleName(row.moduleId), status: row.status, note: row.decisionNote, decidedAt: row.decidedAt?.toISOString() ?? null }));
  const sections = [
    { id:"overview", label:"ภาพรวม", allowed:true, description:"" },
    { id:"positions", label:"ตำแหน่ง", allowed:permissionsGranted.positions, description:"กำหนดตำแหน่ง บทบาท และขอบเขตข้อมูลเริ่มต้น" },
    { id:"teams", label:"ทีม", allowed:permissionsGranted.teams, description:"จัดทีมสำหรับมอบหมายงานและกำหนดขอบเขตข้อมูล" },
    { id:"access-requests", label:"คำขอสิทธิ์", allowed:permissionsGranted.accessRequests, description:"พิจารณาคำขอใช้โมดูลจากผู้ใช้ และมอบสิทธิ์เมื่ออนุมัติ" },
    { id:"roles", label:"บทบาทและรหัสสิทธิ์", allowed:permissionsGranted.roles && access.isPlatformAdmin, description:"สำหรับดูแลทางเทคนิค: ปรับบทบาทและรหัสสิทธิ์ของระบบ" },
    { id:"kpi", label:"KPI และ SLA", allowed:workAdmin.granted.kpi, description:"จัดการ Main KPI, Sub KPI และจำนวนวัน SLA" },
    { id:"personal-kpi", label:"KPI รายบุคคล", allowed:workAdmin.granted.kpi, description:"กำหนด KPI และน้ำหนักของผู้รับผิดชอบแต่ละคน" },
    { id:"calendar", label:"วันหยุด", allowed:workAdmin.granted.calendar, description:"จัดการวันหยุดที่ใช้คำนวณกำหนดส่งงาน" },
    { id:"recalculate", label:"คำนวณงานใหม่", allowed:workAdmin.granted.kpi, description:"ตรวจผลกระทบก่อนคำนวณกำหนดส่ง หรือดูตัวอย่าง KPI งานเก่า" },
    { id:"modules", label:"การเปิดใช้โมดูล", allowed:permissionsGranted.modules, description:"ควบคุมการเปิดใช้งาน โดยเก็บสิทธิ์และประวัติข้อมูลไว้" },
    { id:"announcement", label:"ประกาศ", allowed:workAdmin.granted.announcement, description:"จัดการข้อความประกาศบนหน้าแรก" },
    { id:"systems", label:"ลิงก์ระบบ", allowed:workAdmin.granted.systems, description:"จัดการทางลัดและผู้ที่มองเห็นแต่ละระบบ" },
    { id:"restore", label:"กู้คืนงาน", allowed:access.permissions.includes("work.task.delete") && access.permissions.includes("work.task.manage"), description:"ตรวจและกู้คืนงานที่ถูกซ่อนจากรายการ" },
    { id:"audit", label:"ประวัติการเปลี่ยนแปลง", allowed:permissionsGranted.audit, description:"ค้นหาและตรวจการเปลี่ยนแปลงในระบบ" },
  ].filter(item=>item.allowed);
  const current = sections.find(item=>item.id===params.section) ?? sections[0];
  const additionalSections = sections.filter((item) => !["overview", "positions", "teams"].includes(item.id));
  const positionsTeamsOnly = params.positionsTeamsOnly === "true";
  const positionsTeamsSection = params.section === "teams" && permissionsGranted.teams
    ? "teams"
    : permissionsGranted.positions ? "positions" : permissionsGranted.teams ? "teams" : null;
  const adminModulesOnly = params.adminModulesOnly === "true";
  const workspaceProps = {
    users: userRows,
    positions: positionRows.filter((position) => position.isActive).map(({ isActive: _isActive, ...position }) => position),
    roles: roleRows,
    teams: teamRows.filter((team) => team.isActive).map(({ isActive: _isActive, ...team }) => team),
    rolePermissions: rolePermissionRows,
    userScopes: userScopeRows,
    sessions: sessionRows,
    auditRows: auditRows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    capabilities: adminCapabilityCatalog,
    permissionsGranted,
    positionTeams: positionTeamRows,
    filterPositionId: typeof params.positionId === "string" && /^[0-9a-f-]{36}$/i.test(params.positionId) ? params.positionId : undefined,
  };
  if (positionsTeamsOnly) {
    if (!positionsTeamsSection) redirect("/admin");
    return <div className="admin-page" data-ui-screen="admin">
      <PageHeader title="ตำแหน่งและทีม" parent={{ label: "ผู้ดูแลระบบ", href: "/admin" }} />
      <nav className="admin-tabs" aria-label="ตำแหน่งและทีม" role="tablist">
        {permissionsGranted.positions && <Link href="/admin/positions-teams?tab=positions" role="tab" aria-selected={positionsTeamsSection === "positions"}>ตำแหน่ง</Link>}
        {permissionsGranted.teams && <Link href="/admin/positions-teams?tab=teams" role="tab" aria-selected={positionsTeamsSection === "teams"}>ทีม</Link>}
      </nav>
      <AdminPositionsTeams section={positionsTeamsSection}
        positions={positionRows.map((position) => ({ ...position, userCount: userRows.filter((user) => user.positionId === position.id && user.status === "active").length }))}
        roles={roleRows} teams={teamRows.map((team) => ({ ...team, memberCount: userRows.filter((user) => user.teamId === team.id && user.status === "active").length }))}
        positionTeams={positionTeamRows} />
    </div>;
  }
  if (adminModulesOnly) {
    if (!permissionsGranted.modules) redirect("/admin");
    const [bookingAcceptance, pricingPolicies] = await Promise.all([
      readBookingAcceptanceSetting({ actorId: access.userId }),
      access.isPlatformAdmin ? listPricingPolicies().catch(() => null) : Promise.resolve(null),
    ]);
    const canImportPo = isAuthorized(access.subject, "po_tracking.import.manage");
    return <div className="admin-page" data-ui-screen="admin">
      <PageHeader title="โมดูล" parent={{ label: "ผู้ดูแลระบบ", href: "/admin" }} />
      <div className="admin-module-directory">
        {modules.map((module) => <section className="admin-panel" key={module.id}>
          <h2>{module.name}</h2>
          {module.id === "car-booking" ? bookingAcceptance === null
            ? <p role="alert">ยังใช้สวิตช์รับจองใหม่ไม่ได้ กรุณาตรวจสอบ migration</p>
            : <BookingAcceptanceForm acceptNewBookings={bookingAcceptance} />
          : module.id === "buildings" ? access.isPlatformAdmin
            ? pricingPolicies === null ? <p role="alert">โหลดค่าตั้งไม่ได้ กรุณาตรวจฐานข้อมูลและ migration</p> : <>
              <PricingPolicyForm />
              <h3>ค่าตั้งที่อนุมัติแล้ว</h3>
              {!pricingPolicies.length && <p>ยังไม่มีค่าตั้งที่อนุมัติ ใบเสนอราคาจะบันทึกได้เฉพาะร่าง</p>}
              <ol>{pricingPolicies.map(row => <li key={row.id}>{row.approvedAt.toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })} · {String(row.config.reason)}</li>)}</ol>
            </>
            : <p>ไม่มีสิทธิ์อนุมัติค่าตั้งใบเสนอราคา</p>
          : module.id === "po-tracking" ? <>
              <h3>นำเข้าและกระทบยอด PO</h3>
              {canImportPo ? <PoExcelForm /> : <p>ไม่มีสิทธิ์นำเข้าและกระทบยอด PO</p>}
              <h3>Stock</h3>
              <p>ยังไม่มีตั้งค่าในระบบ</p>
            </>
          : module.id === "work" ? workAdmin.granted.kpi
            ? <WorkAdminPanels section="kpi" data={workAdmin} />
            : <p>ไม่มีสิทธิ์จัดการ KPI และ SLA</p>
          : <p>ยังไม่มีตั้งค่าในระบบ</p>}
        </section>)}
      </div>
    </div>;
  }
  return (
    <div className="admin-page" data-ui-screen="admin">
      <PageHeader title="ผู้ดูแลระบบ" parent={{ label: "ภาพรวม", href: "/" }} />
      <nav className="admin-primary-menu" aria-label="เมนูผู้ดูแลระบบ">
        {canReadUsers && <Link href="/admin/users">ผู้ใช้</Link>}
        {(permissionsGranted.positions || permissionsGranted.teams) && <Link href="/admin/positions-teams">ตำแหน่งและทีม</Link>}
        <Link href="/admin/modules">โมดูล</Link>
      </nav>
      <div className="admin-content" key={current.id}>
          {current.id === "overview" ? null : (
            <>
              {current.id !== "roles" && <div className="admin-section-heading"><h2>{current.label}</h2><p>{current.description}</p></div>}
              {current.id === "audit" && permissionsGranted.audit && (
                <form method="get" className="admin-filter-form" aria-label="ตัวกรองประวัติ">
                  <input type="hidden" name="section" value="audit" />
                  <label>ส่วนงาน<input className="ui-building-field" name="auditModule" defaultValue={typeof params.auditModule === "string" ? params.auditModule : ""} /></label>
                  <label>ค้นหาการเปลี่ยนแปลง<input className="ui-building-field" name="auditAction" defaultValue={typeof params.auditAction === "string" ? params.auditAction : ""} /></label>
                  <label>ผู้ดำเนินการ<select className="ui-building-field" name="auditActor" defaultValue={typeof params.auditActor === "string" ? params.auditActor : ""}>
                    <option value="">ทั้งหมด</option>
                    {userRows.map(user => <option key={user.id} value={user.id}>{user.displayName}</option>)}
                  </select></label>
                  <label>ตั้งแต่<input className="ui-building-field" type="date" name="auditFrom" defaultValue={typeof params.auditFrom === "string" ? params.auditFrom : ""} /></label>
                  <label>ถึง<input className="ui-building-field" type="date" name="auditTo" defaultValue={typeof params.auditTo === "string" ? params.auditTo : ""} /></label>
                  <div className="admin-filter-actions">
                    <Button type="submit" variant="secondary">ใช้ตัวกรอง</Button>
                    <ButtonLink href="/admin?section=audit" variant="ghost">ล้างตัวกรอง</ButtonLink>
                  </div>
                </form>
              )}
              {current.id === "modules" && (
                <AdminModuleSettings available={moduleState.available} items={modules.map(module => {
                  const row = moduleState.rows.find(item => item.moduleId === module.id);
                  return { id: module.id, name: module.name, description: module.description, ready: module.lifecycle === "active", enabled: effectiveModuleEnabled(module, row?.enabled), version: row?.version ?? 0, lifecycle: module.lifecycle, entryPermissions: module.entryPermissions, visibleRoleCount: moduleVisibleRoleCount(module) };
                })} />
              )}
            </>
          )}
          {current.id === "access-requests" && permissionsGranted.accessRequests && (
            <AdminAccessRequests requests={pendingAccessRequests} history={accessRequestHistory} total={accessRequestTotal} page={accessRequestPage} pageSize={accessRequestPageSize}
              roles={roleCapabilityOptions} teams={teamRows.map((team) => ({ id: team.id, name: team.name }))} />
          )}
          {current.id === "roles" && <div className="admin-section-heading"><h2>บทบาทและรหัสสิทธิ์</h2><p>{current.description}</p></div>}
          <AdminWorkspace section={current.id} {...workspaceProps} />
          <WorkAdminPanels section={current.id} data={workAdmin} />
      </div>
      <details className="admin-more">
        <summary>ตั้งค่าเพิ่มเติม</summary>
        <ul>
          {additionalSections.map((item) => <li key={item.id}><Link href={`/admin?section=${item.id}`}>{item.label}</Link></li>)}
        </ul>
      </details>
    </div>
  );
}
