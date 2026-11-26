import "./admin.css";
import { copy } from "@/lib/copy";
import type { Metadata } from "next";
export const metadata: Metadata = { title: copy.pages.admin };
import { and, asc, count, desc, eq, gt, gte, ilike, isNull, lte, or, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { auditLogs, accessRequests, authSessions, dataScopeGrants, kpiEventJobs, outboxMessages, permissions, positions, positionSelectedTeams, profiles, rolePermissions, roles, teams, userRoleAssignments, userTeams } from "@/db/schema";
import { AdminWorkspace } from "@/components/admin-workspace";
import { AuthorizationGrantLoadError, getIdentityAccessContext } from "@/lib/access";
import { isAuthorized } from "@/lib/authorization";
import { adminCapabilityCatalog } from "@/lib/admin-access-contract";

import { getWorkspaceData } from "@/lib/workspace-server";
import { getWorkAdminData } from "@/lib/work-admin-read";
import { WorkAdminPanels } from "@/features/work/components/admin-panels";
import { businessDateSchema } from "@/lib/work-admin-domain";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { AdminModuleSettings } from "@/components/admin-module-settings";
import { AdminAccessRequests } from "@/components/admin-access-requests";
import { readModuleSettings } from "@/lib/module-lifecycle";
import { modules } from "@/lib/module-registry";
import { effectiveModuleEnabled } from "@/lib/module-lifecycle-contract";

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
  const [userRows, positionRows, roleRows, teamRows, rolePermissionRows, userScopeRows, sessionRows, auditRows, positionTeamRows, accessRequestRows] = await Promise.all([
    canReadUsers ? getDb().select({ id: profiles.id, email: profiles.email, displayName: profiles.displayName, employeeCode: profiles.employeeCode,
      status: profiles.status, positionId: profiles.positionId, positionName: positions.name, teamId: userTeams.teamId }).from(profiles)
      .leftJoin(positions, eq(positions.id, profiles.positionId)).leftJoin(userTeams, and(eq(userTeams.userId, profiles.id), eq(userTeams.isPrimary, true))).orderBy(asc(profiles.displayName)) : Promise.resolve([]),
    needsAccessReferences ? getDb().select({ id: positions.id, code: positions.code, name: positions.name, scopeType: positions.scopeType, roleId: positions.roleId, roleName: roles.name })
      .from(positions).leftJoin(roles, eq(roles.id, positions.roleId)).where(eq(positions.isActive, true)).orderBy(asc(positions.name)) : Promise.resolve([]),
    needsAccessReferences ? getDb().select({ id: roles.id, code: roles.code, name: roles.name, description: roles.description, isSystem: roles.isSystem }).from(roles).orderBy(asc(roles.name)) : Promise.resolve([]),
    (permissionsGranted.users || permissionsGranted.teams || permissionsGranted.positions) ? getDb().select({ id: teams.id, code: teams.code, name: teams.name }).from(teams).where(eq(teams.isActive, true)).orderBy(asc(teams.name)) : Promise.resolve([]),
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
      .from(accessRequests).innerJoin(profiles, eq(profiles.id, accessRequests.requesterId)).orderBy(desc(accessRequests.createdAt)).limit(50) : Promise.resolve([]),
  ]);
  const diagnostics = permissionsGranted.audit ? (await getWorkspaceData()).snapshot.sources : [];
  const [kpiQueue] = permissionsGranted.audit ? await getDb().select({
    waiting: sql<number>`count(*) filter(where ${outboxMessages.payload} ? 'activityEventId' and (${kpiEventJobs.id} is null or (${kpiEventJobs.status}<>'completed' and ${kpiEventJobs.attemptCount}<8)))::int`,
    failed: sql<number>`count(*) filter(where ${kpiEventJobs.status}='failed' and ${kpiEventJobs.attemptCount}>=8)::int`,
    legacy: sql<number>`count(*) filter(where not (${outboxMessages.payload} ? 'activityEventId'))::int`,
  }).from(outboxMessages).leftJoin(kpiEventJobs, sql`${kpiEventJobs.activityEventId}::text=${outboxMessages.payload}->>'activityEventId'`)
    .where(eq(outboxMessages.topic, "work.task.completed.v1")).catch(() => []) : [];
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
  const pendingAccessRequests = accessRequestRows.filter((row) => row.status === "pending").map((row) => ({
    id: row.id, requesterName: row.requesterName || row.requesterEmail || "ผู้ใช้", requesterEmail: row.requesterEmail || "",
    moduleName: moduleName(row.moduleId), reason: row.reason, createdAt: row.createdAt.toISOString(),
  }));
  const accessRequestHistory = accessRequestRows.filter((row) => row.status !== "pending").slice(0, 10).map((row) => ({
    id: row.id, requesterName: row.requesterName || "ผู้ใช้", moduleName: moduleName(row.moduleId), status: row.status,
    note: row.decisionNote, decidedAt: row.decidedAt?.toISOString() ?? null,
  }));
  const groupOrder = ["คนและตำแหน่ง", "สิทธิ์", "กติกางาน", "โมดูล", "ระบบ", "ตรวจสอบ"] as const;
  const sections = [
    { id:"overview", label:"ภาพรวม", group:null, allowed:true, description:"เลือกส่วนที่ต้องการจัดการ หรือตรวจสถานะข้อมูล", count:null },
    { id:"positions", label:"ตำแหน่ง", group:"คนและตำแหน่ง", allowed:permissionsGranted.positions, description:"กำหนดตำแหน่ง บทบาท และขอบเขตข้อมูลเริ่มต้น", count:positionRows.length },
    { id:"teams", label:"ทีม", group:"คนและตำแหน่ง", allowed:permissionsGranted.teams, description:"จัดทีมสำหรับมอบหมายงานและกำหนดขอบเขตข้อมูล", count:teamRows.length },
    { id:"access-requests", label:"คำขอสิทธิ์", group:"สิทธิ์", allowed:permissionsGranted.accessRequests, description:"พิจารณาคำขอใช้โมดูลจากผู้ใช้ และมอบสิทธิ์เมื่ออนุมัติ", count:pendingAccessRequests.length },
    { id:"roles", label:"บทบาทและรหัสสิทธิ์", group:"สิทธิ์", allowed:permissionsGranted.roles && access.isPlatformAdmin, description:"สำหรับดูแลทางเทคนิค: ปรับบทบาทและรหัสสิทธิ์ของระบบ", count:roleRows.length },
    { id:"kpi", label:"KPI และ SLA", group:"กติกางาน", allowed:workAdmin.granted.kpi, description:"จัดการ Main KPI, Sub KPI และจำนวนวัน SLA", count:workAdmin.catalog.length },
    { id:"personal-kpi", label:"KPI รายบุคคล", group:"กติกางาน", allowed:workAdmin.granted.kpi, description:"กำหนด KPI และน้ำหนักของผู้รับผิดชอบแต่ละคน", count:null },
    { id:"calendar", label:"วันหยุด", group:"กติกางาน", allowed:workAdmin.granted.calendar, description:"จัดการวันหยุดที่ใช้คำนวณกำหนดส่งงาน", count:workAdmin.calendar.length },
    { id:"recalculate", label:"คำนวณงานใหม่", group:"กติกางาน", allowed:workAdmin.granted.kpi, description:"ตรวจผลกระทบก่อนคำนวณกำหนดส่ง หรือดูตัวอย่าง KPI งานเก่า", count:null },
    { id:"modules", label:"การเปิดใช้โมดูล", group:"โมดูล", allowed:permissionsGranted.modules, description:"ควบคุมการเปิดใช้งาน โดยเก็บสิทธิ์และประวัติข้อมูลไว้", count:modules.length },
    { id:"announcement", label:"ประกาศ", group:"ระบบ", allowed:workAdmin.granted.announcement, description:"จัดการข้อความประกาศบนหน้าแรก", count:workAdmin.announcements.length },
    { id:"systems", label:"ลิงก์ระบบ", group:"ระบบ", allowed:workAdmin.granted.systems, description:"จัดการทางลัดและผู้ที่มองเห็นแต่ละระบบ", count:workAdmin.links.length },
    { id:"restore", label:"กู้คืนงาน", group:"ตรวจสอบ", allowed:access.permissions.includes("work.task.delete") && access.permissions.includes("work.task.manage"), description:"ตรวจและกู้คืนงานที่ถูกซ่อนจากรายการ", count:workAdmin.deleted.length },
    { id:"audit", label:"ประวัติการเปลี่ยนแปลง", group:"ตรวจสอบ", allowed:permissionsGranted.audit, description:"ค้นหาและตรวจการเปลี่ยนแปลงในระบบ", count:null },
  ].filter(item=>item.allowed);
  const current = sections.find(item=>item.id===params.section) ?? sections[0];
  const visibleGroups = groupOrder.filter((group) => sections.some((item) => item.group === group));
  const roleSection = sections.find((item) => item.id === "roles");
  return (
    <div className="admin-page" data-ui-screen="admin">
      <PageHeader title="ผู้ดูแลระบบ" description="การจัดการภายในแอป: บัญชี สิทธิ์ และการตั้งค่าพื้นที่ทำงาน" parent={{ label: "ภาพรวม", href: "/" }} actions={<>{canReadUsers && <ButtonLink variant="primary" href="/admin/users">จัดการผู้ใช้</ButtonLink>}{permissionsGranted.users && <ButtonLink variant="secondary" href="/admin/car-booking">สิทธิ์ระบบจองรถ</ButtonLink>}</>} />
      <div className="admin-layout">
        <nav className="admin-navigation" aria-label="ส่วนจัดการระบบ">
          <Link href="/admin" aria-current={current.id === "overview" ? "page" : undefined}>ภาพรวม</Link>
          {visibleGroups.map(group => (
            <div className="admin-navigation-group" key={group}>
              <span>{group}</span>
              {sections.filter(item => item.group === group && item.id !== "roles").map(item => (
                <Link key={item.id} href={`/admin?section=${item.id}`} aria-current={current.id === item.id ? "page" : undefined}>{item.label}</Link>
              ))}
              {group === "สิทธิ์" && roleSection?.id === "roles" && (
                <details open={current.id === "roles"}>
                  <summary>ขั้นสูง</summary>
                  <Link href="/admin?section=roles" aria-current={current.id === "roles" ? "page" : undefined}>ดูแลบทบาทและรหัสสิทธิ์</Link>
                </details>
              )}
            </div>
          ))}
        </nav>
        <div className="admin-content" key={current.id}>
          {current.id === "overview" ? (
            <>
              <section className="admin-overview">
                <h2>ภาพรวมผู้ดูแล</h2>
                <p>เลือกงานตามหมวดการดูแลระบบ · แสดงเฉพาะส่วนที่คุณมีสิทธิ์เข้าถึง</p>
                <div className="admin-overview-groups">
                  {visibleGroups.map(group => (
                    <section className="admin-overview-group" key={group} aria-labelledby={`overview-${group}`}>
                      <h3 id={`overview-${group}`}>{group}</h3>
                      <div className="admin-overview-grid">
                        {sections.filter(item => item.group === group && item.id !== "roles").map(item => (
                          <Link key={item.id} href={`/admin?section=${item.id}`} className="admin-overview-link">
                            <span><strong>{item.label}</strong><small>{item.description}</small></span>
                            {item.count !== null && <b>{item.count}<span className="sr-only"> รายการ</span></b>}
                            <span aria-hidden="true">→</span>
                          </Link>
                        ))}
                      </div>
                      {group === "สิทธิ์" && roleSection?.id === "roles" && (
                        <details className="admin-panel">
                          <summary>ขั้นสูง</summary>
                          <h4>สำหรับดูแลทางเทคนิค: บทบาทและรหัสสิทธิ์</h4>
                          <p>ใช้เมื่อต้องปรับโครงสร้างสิทธิ์ของระบบเท่านั้น</p>
                          <ButtonLink href="/admin?section=roles" variant="secondary">เปิดส่วนดูแลทางเทคนิค</ButtonLink>
                        </details>
                      )}
                    </section>
                  ))}
                </div>
              </section>
              {permissionsGranted.audit && (
                <details className="admin-panel">
                  <summary>สถานะการเชื่อมต่อข้อมูล</summary>
                  <ul>
                    {kpiQueue && <li>คิว KPI · รอประมวลผล {kpiQueue.waiting} · ต้องตรวจสอบ {kpiQueue.failed} · รายการเก่าที่ต้องทบทวน {kpiQueue.legacy}</li>}
                    {!kpiQueue && <li>สถานะคิว KPI ยังไม่พร้อมใช้งาน</li>}
                    {diagnostics.map(source => (
                      <li key={source.moduleId}><code>{source.moduleId}</code> · {source.status === "ready" ? "พร้อมใช้งาน" : "ยังไม่พร้อมใช้งาน"}</li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          ) : (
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
            <AdminAccessRequests requests={pendingAccessRequests} history={accessRequestHistory}
              roles={roleCapabilityOptions} teams={teamRows.map((team) => ({ id: team.id, name: team.name }))} />
          )}
          {current.id === "roles" ? (
            <details className="admin-panel" open>
              <summary>ขั้นสูง</summary>
              <div className="admin-section-heading">
                <h2>สำหรับดูแลทางเทคนิค: บทบาทและรหัสสิทธิ์</h2>
                <p>ใช้เมื่อต้องปรับโครงสร้างสิทธิ์ของระบบเท่านั้น</p>
              </div>
              <AdminWorkspace section={current.id} users={userRows} positions={positionRows} roles={roleRows} teams={teamRows} rolePermissions={rolePermissionRows}
                userScopes={userScopeRows} sessions={sessionRows} auditRows={auditRows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }))}
                capabilities={adminCapabilityCatalog} permissionsGranted={permissionsGranted} positionTeams={positionTeamRows}
                filterPositionId={typeof params.positionId === "string" && /^[0-9a-f-]{36}$/i.test(params.positionId) ? params.positionId : undefined}
              />
            </details>
          ) : (
            <AdminWorkspace section={current.id} users={userRows} positions={positionRows} roles={roleRows} teams={teamRows} rolePermissions={rolePermissionRows}
              userScopes={userScopeRows} sessions={sessionRows} auditRows={auditRows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }))}
              capabilities={adminCapabilityCatalog} permissionsGranted={permissionsGranted} positionTeams={positionTeamRows}
              filterPositionId={typeof params.positionId === "string" && /^[0-9a-f-]{36}$/i.test(params.positionId) ? params.positionId : undefined}
            />
          )}
          <WorkAdminPanels section={current.id} data={workAdmin} />
        </div>
      </div>
    </div>
  );
}
