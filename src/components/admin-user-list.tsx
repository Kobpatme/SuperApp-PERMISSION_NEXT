"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import {
  createUserAction,
  updateUserAccessAction,
  type AdminActionState,
} from "@/app/(platform)/admin/actions";
import { AdminActionForm } from "@/components/admin-action-form";
import { AdminChangeReview } from "@/components/admin-capability-filter";
import { AdminSearchFeedback } from "@/components/admin-workspace-ux";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { effectiveCapabilityGroups } from "@/lib/admin-access-contract";
import { diffCapabilityGrants, diffFields, summarizeAdminFormDiff } from "@/lib/admin-form-diff";
import type { EffectiveGrantSummary } from "@/lib/access";
import type { ModuleCapability } from "@/lib/module-contract";

export type AdminUser = {
  id: string;
  email: string;
  displayName: string | null;
  employeeCode: string | null;
  status: string;
  positionId: string | null;
  positionName: string | null;
  positionRoleCode: string | null;
  teamId: string | null;
};
type AdminPosition = { id: string; code: string; name: string; scopeType: string; roleId: string; roleName: string | null };
type AdminTeam = { id: string; code: string; name: string };
type AdminPermission = { roleId: string; code: string; description: string | null };
type AdminCapability = ModuleCapability & { moduleId: string; moduleName: string };
type UserScope = { userId: string; permissionCode: string | null; scopeType: string; selectedTeamId: string | null };
type PositionTeam = { positionId: string; teamId: string };

export type AdminUserListProps = {
  users: AdminUser[];
  positions: AdminPosition[];
  teams: AdminTeam[];
  rolePermissions: AdminPermission[];
  userScopes: UserScope[];
  capabilities: AdminCapability[];
  positionTeams: PositionTeam[];
  selectedUserId?: string;
  selectedIsPlatformAdmin?: boolean;
  effectiveAccess: EffectiveGrantSummary[] | null;
  effectiveAccessError?: string;
  canManageUsers: boolean;
};

const initial: AdminActionState = { ok: false, message: "" };

function Result({ state }: { state: AdminActionState }) {
  return state.message ? <p className={state.ok ? "admin-success" : "admin-error"} role="status">{state.message}</p> : null;
}

function scopeLabel(scope: string) {
  if (scope === "ALL") return "ทุกข้อมูลในระบบ";
  if (scope === "TEAM") return "ทีมหลักของผู้ใช้";
  if (scope === "SELECTED_TEAMS") return "เฉพาะทีมที่เลือก";
  return "เฉพาะงานของผู้ใช้";
}

function sourceLabel(source: "position" | "manual" | "access_request") {
  if (source === "position") return "จากตำแหน่ง";
  if (source === "access_request") return "จากคำขอสิทธิ์";
  return "กำหนดโดยผู้ดูแล";
}

function EffectiveAccess({
  user,
  isPlatformAdmin,
  access,
  error,
  capabilities,
  teams,
}: {
  user?: AdminUser;
  isPlatformAdmin: boolean;
  access: EffectiveGrantSummary[] | null;
  error?: string;
  capabilities: AdminCapability[];
  teams: AdminTeam[];
}) {
  const labels = new Map(capabilities.map((item) => [item.code, item.labelTh]));
  const isRoot = isPlatformAdmin;
  return (
    <section className="admin-panel" aria-labelledby="effective-access-title">
      <div className="admin-panel-title">
        <h2 id="effective-access-title">สิทธิ์ที่มีผลจริง</h2>
        <span className="admin-status-badge admin-status-neutral">รวมทุกแหล่งสิทธิ์</span>
      </div>
      {!user && <p className="admin-empty">ยังไม่มีผู้ใช้ให้ตรวจสอบ</p>}
      {user && error && <p className="admin-error" role="alert">โหลดสิทธิ์ที่มีผลจริงไม่สำเร็จ กรุณาลองอีกครั้ง · รหัสอ้างอิง {error}</p>}
      {user && !error && isRoot && (
        <p className="admin-access-note">บัญชีนี้เป็นผู้ดูแลระบบสูงสุด จึงเข้าถึงทุกโมดูลตามนโยบายระบบ รายการด้านล่างแสดงสิทธิ์ที่บันทึกไว้เพิ่มเติมเท่านั้น</p>
      )}
      {user && !error && !isRoot && access?.length === 0 && <p className="admin-empty">บัญชีนี้ยังไม่มีสิทธิ์ที่มีผลในขณะนี้</p>}
      {user && !error && access && access.length > 0 && (
        <ul className="admin-inline-list">
          {access.map((item) => (
            <li key={item.permission}>
              <strong>{labels.get(item.permission) ?? item.permission}</strong>
              <small>{item.permission}</small>
              <ul>
                {item.grants.map((grant) => {
                  const sources = [...new Set(grant.provenance.map((entry) => sourceLabel(entry.source)))];
                  const selectedTeam = grant.selectedTeamId ? teams.find((team) => team.id === grant.selectedTeamId)?.name : null;
                  return (
                    <li key={`${grant.scope}:${grant.selectedTeamId ?? ""}`}>
                      {scopeLabel(grant.scope)}{selectedTeam ? ` · ${selectedTeam}` : ""} · {sources.join(", ")}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EditUserDialog({
  user,
  positions,
  teams,
  rolePermissions,
  userScopes,
  positionTeams,
  capabilities,
}: {
  user: AdminUser;
  positions: AdminPosition[];
  teams: AdminTeam[];
  rolePermissions: AdminPermission[];
  userScopes: UserScope[];
  positionTeams: PositionTeam[];
  capabilities: AdminCapability[];
}) {
  const [open, setOpen] = useState(false);
  const positionTeamIds = (id: string) => positionTeams.filter((row) => row.positionId === id).map((row) => row.teamId);
  const savedSelectedTeams = () => {
    const ids = userScopes.map((scope) => scope.selectedTeamId).filter(Boolean) as string[];
    return ids.length ? ids : positionTeamIds(user.positionId ?? "");
  };
  const savedCapabilityScopes = () => Object.fromEntries(userScopes.filter((scope) => scope.permissionCode).map((scope) => [scope.permissionCode as string, scope.scopeType]));
  const initialScope = userScopes.find((scope) => !scope.permissionCode)?.scopeType
    ?? positions.find((item) => item.id === user.positionId)?.scopeType
    ?? "OWN";
  const initialPositionPermissions = rolePermissions.filter((permission) => permission.roleId === positions.find((item) => item.id === user.positionId)?.roleId).map((permission) => permission.code);

  const [displayName, setDisplayName] = useState(user.displayName ?? "");
  const [email, setEmail] = useState(user.email);
  const [employeeCode, setEmployeeCode] = useState(user.employeeCode ?? "");
  const [status, setStatus] = useState(user.status);
  const [positionId, setPositionId] = useState(user.positionId ?? "");
  const [teamId, setTeamId] = useState(user.teamId ?? "");
  const [scopeType, setScopeType] = useState(initialScope);
  const [selectedTeams, setSelectedTeams] = useState(savedSelectedTeams);
  const [capabilityScopes, setCapabilityScopes] = useState<Record<string, string>>(savedCapabilityScopes);
  const [state, action, pending] = useActionState(updateUserAccessAction, initial);
  const position = positions.find((item) => item.id === positionId);
  const permissionCodes = rolePermissions.filter((permission) => permission.roleId === position?.roleId).map((permission) => permission.code);
  const groups = effectiveCapabilityGroups(permissionCodes);
  const capabilityLabels = new Map(capabilities.map((capability) => [capability.code, capability.labelTh]));
  const capabilityDiff = diffCapabilityGrants(initialPositionPermissions, permissionCodes);
  const fieldLabels: Record<string, string> = {
    displayName: "ชื่อที่แสดง", email: "อีเมลสำหรับเข้าสู่ระบบ", employeeCode: "รหัสพนักงาน", status: "สถานะบัญชี",
    positionId: "ตำแหน่ง", teamId: "ทีมหลัก", scopeType: "ขอบเขตข้อมูล", selectedTeamId: "ทีมที่เข้าถึงได้",
    ...Object.fromEntries(capabilities.map((capability) => [`capScope.${capability.code}`, `ขอบเขตสิทธิ์: ${capability.labelTh}`])),
  };
  const reviewFields = (values: { displayName: string; email: string; employeeCode: string; status: string; positionId: string; teamId: string; scopeType: string; selectedTeams: string[]; capabilityScopes: Record<string, string>; capabilityCodes: string[] }) => {
    const fields: Record<string, unknown> = {
      displayName: values.displayName,
      email: values.email,
      employeeCode: values.employeeCode,
      status: values.status === "active" ? "เปิดใช้งาน" : "ระงับการใช้งาน",
      positionId: positions.find((item) => item.id === values.positionId)?.name ?? "",
      teamId: teams.find((team) => team.id === values.teamId)?.name ?? "",
      scopeType: scopeLabel(values.scopeType),
      selectedTeamId: values.scopeType === "SELECTED_TEAMS" ? teams.filter((team) => values.selectedTeams.includes(team.id)).map((team) => team.name) : [],
    };
    for (const code of values.capabilityCodes) fields[`capScope.${code}`] = values.capabilityScopes[code] && values.capabilityScopes[code] !== "DEFAULT" ? values.capabilityScopes[code] : "ใช้ขอบเขตด้านบน";
    return fields;
  };
  const savedFields = () => reviewFields({
    displayName: user.displayName ?? "", email: user.email, employeeCode: user.employeeCode ?? "", status: user.status,
    positionId: user.positionId ?? "", teamId: user.teamId ?? "", scopeType: initialScope, selectedTeams: savedSelectedTeams(),
    capabilityScopes: savedCapabilityScopes(), capabilityCodes: initialPositionPermissions,
  });
  const currentFields = reviewFields({ displayName, email, employeeCode, status, positionId, teamId, scopeType, selectedTeams, capabilityScopes, capabilityCodes: permissionCodes });
  const [baseline, setBaseline] = useState<Record<string, unknown>>(savedFields);
  const fieldDiff = diffFields(baseline, currentFields, fieldLabels);
  const review = summarizeAdminFormDiff({ ...capabilityDiff, fields: fieldDiff });
  const lastSuccess = useRef<AdminActionState | null>(null);
  useEffect(() => {
    if (state.ok && lastSuccess.current !== state) {
      setBaseline(currentFields);
      lastSuccess.current = state;
    }
  }, [currentFields, state]);

  function resetDraft() {
    setDisplayName(user.displayName ?? ""); setEmail(user.email); setEmployeeCode(user.employeeCode ?? ""); setStatus(user.status);
    setPositionId(user.positionId ?? ""); setTeamId(user.teamId ?? ""); setScopeType(initialScope); setSelectedTeams(savedSelectedTeams());
    setCapabilityScopes(savedCapabilityScopes()); setBaseline(savedFields());
  }

  return (
    <>
      <Button type="button" variant="secondary" onClick={() => { resetDraft(); setOpen(true); }}>แก้ไขบัญชีและสิทธิ์จากตำแหน่ง</Button>
      <Dialog open={open} onOpenChange={setOpen} busy={pending} title={user.displayName ?? user.email} description={user.email} className="admin-user-dialog shell-nested-popup">
        <AdminActionForm action={action} resetOnSuccess={state.ok} className="admin-user-edit-form">
          <input type="hidden" name="userId" value={user.id} />
          <section className="admin-dialog-fields" aria-label="ข้อมูลบัญชีและสิทธิ์จากตำแหน่ง">
            <h3>ข้อมูลบัญชี</h3>
            <label>ชื่อที่แสดง<input className="ui-building-field" name="displayName" value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength={2} maxLength={120} required /></label>
            <label>อีเมลสำหรับเข้าสู่ระบบ<input className="ui-building-field" name="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required /></label>
            <label>รหัสพนักงาน<input className="ui-building-field" name="employeeCode" value={employeeCode} onChange={(event) => setEmployeeCode(event.target.value)} maxLength={64} /></label>
            <label>สถานะบัญชี<select className="ui-building-field" name="status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">เปิดใช้งาน</option><option value="inactive">ระงับการใช้งาน</option></select></label>
            <h3>ตำแหน่ง ทีม และขอบเขตข้อมูล</h3>
            <label>ตำแหน่ง<select className="ui-building-field" name="positionId" value={positionId} onChange={(event) => {
              const next = event.target.value; const nextScope = positions.find((item) => item.id === next)?.scopeType ?? "OWN";
              setPositionId(next); setScopeType(nextScope); setCapabilityScopes({});
              if (nextScope === "SELECTED_TEAMS") setSelectedTeams(positionTeamIds(next));
            }} required><option value="">เลือกตำแหน่ง</option>{positions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>ทีมหลัก<select className="ui-building-field" name="teamId" value={teamId} onChange={(event) => setTeamId(event.target.value)} required={scopeType === "TEAM"}><option value="">ไม่กำหนดทีม</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>
            <label className="admin-span">ขอบเขตข้อมูล<select className="ui-building-field" name="scopeType" value={scopeType} onChange={(event) => setScopeType(event.target.value)}><option value="OWN">เฉพาะงานตนเอง</option><option value="TEAM">ทีมหลัก</option><option value="SELECTED_TEAMS">เลือกหลายทีม</option><option value="ALL">ทุกข้อมูล</option></select></label>
            {scopeType === "SELECTED_TEAMS" && <fieldset className="admin-team-picker admin-span"><legend>ทีมที่เข้าถึงได้</legend>{teams.map((team) => <label key={team.id}><input type="checkbox" name="selectedTeamId" value={team.id} checked={selectedTeams.includes(team.id)} onChange={(event) => setSelectedTeams((current) => event.target.checked ? [...current, team.id] : current.filter((id) => id !== team.id))} />{team.name}</label>)}</fieldset>}
            {permissionCodes.length > 0 && <details className="admin-capability-scopes admin-span"><summary>ขั้นสูง: ขอบเขตเฉพาะสิทธิ์</summary><p className="admin-access-note">รายการเหล่านี้เป็นสิทธิ์จากตำแหน่ง ไม่ใช่สิทธิ์ทั้งหมดของบัญชี</p><div className="admin-scope-list">{permissionCodes.map((code) => {
              const capability = capabilities.find((item) => item.code === code);
              return <label key={code}>{capability?.labelTh ?? code}<select className="ui-building-field" name={`capScope.${code}`} value={capabilityScopes[code] ?? "DEFAULT"} onChange={(event) => setCapabilityScopes((current) => ({ ...current, [code]: event.target.value }))}><option value="DEFAULT">ใช้ขอบเขตด้านบน</option>{(capability?.allowedScopes ?? ["OWN", "TEAM", "SELECTED_TEAMS", "ALL"]).map((scope) => <option key={scope} value={scope}>{scopeLabel(scope)}</option>)}</select></label>;
            })}</div></details>}
            <h3>ยืนยันการเปลี่ยนแปลงสิทธิ์สำคัญ</h3>
            <p className="admin-access-note admin-span">หากบัญชีเป็นผู้ดูแลระบบสูงสุด ต้องระบุเหตุผลและพิมพ์อีเมลเป้าหมายเพื่อยืนยัน</p>
            <label className="admin-span">เหตุผลการเปลี่ยนแปลง<input className="ui-building-field" name="reason" maxLength={500} /></label>
            <label className="admin-span">ยืนยันอีเมลเป้าหมาย<input className="ui-building-field" name="confirmEmail" type="email" maxLength={254} /></label>
          </section>
          <aside className="admin-access-preview" aria-live="polite">
            <div><span>ตัวอย่างสิทธิ์จากตำแหน่งหลังบันทึก</span><strong>{position?.roleName ?? "ยังไม่เลือกตำแหน่ง"}</strong></div>
            <div><span>ขอบเขตข้อมูลจากตำแหน่ง</span><strong>{scopeLabel(scopeType)}</strong></div>
            <div className="admin-permission-list"><span>{permissionCodes.length} สิทธิ์จากตำแหน่ง</span>{Object.entries(groups).map(([moduleId, group]) => <section key={moduleId}><strong>{group.moduleName}</strong><ul>{group.capabilities.map((capability) => <li key={capability.code}>{capability.labelTh}</li>)}</ul></section>)}</div>
            <p className="admin-access-note">การบันทึกเปลี่ยนเฉพาะสิทธิ์ที่มาจากตำแหน่ง สิทธิ์ที่อนุมัติจากคำขอและสิทธิ์ที่กำหนดแยกยังคงอยู่</p>
          </aside>
          <div className="admin-user-change-review"><AdminChangeReview capabilityDiff={capabilityDiff} capabilityLabels={capabilityLabels} fields={fieldDiff} warning={review.hasChanges} /></div>
          <Result state={state} />
          <footer><Button type="button" variant="secondary" onClick={() => setOpen(false)}>ยกเลิก</Button><Button type="submit" variant="primary" disabled={pending || !review.hasChanges}>{pending ? "กำลังบันทึก…" : "ตรวจแล้ว บันทึกการเปลี่ยนแปลง"}</Button></footer>
        </AdminActionForm>
      </Dialog>
    </>
  );
}

export function filterAdminUsers(users: AdminUser[], teams: AdminTeam[], query: string) {
  const normalizedQuery = query.trim().toLocaleLowerCase("th-TH");
  return users.filter((user) => [user.displayName, user.email, user.employeeCode, user.positionName, teams.find((team) => team.id === user.teamId)?.name]
    .some((value) => value?.toLocaleLowerCase("th-TH").includes(normalizedQuery)));
}

export function AdminUserList(props: AdminUserListProps) {
  const { users, positions, teams, rolePermissions, userScopes, capabilities, positionTeams, selectedUserId, selectedIsPlatformAdmin = false, effectiveAccess, effectiveAccessError, canManageUsers } = props;
  const [query, setQuery] = useState("");
  const [createState, createUser, createPending] = useActionState(createUserAction, initial);
  const visibleUsers = filterAdminUsers(users, teams, query);
  const selectedUser = users.find((user) => user.id === selectedUserId);
  return (
    <div className="admin-workspace" data-admin-surface="users">
      <section className="admin-panel admin-users">
        <header><div className="admin-panel-title"><h2>ผู้ใช้</h2><span className="admin-status-badge admin-status-neutral">เริ่มจากคน</span><p>ค้นหา เลือกผู้ใช้ แล้วตรวจสิทธิ์ที่มีผลจริงก่อนแก้ไข</p></div><strong>{users.length} บัญชี</strong></header>
        <form method="get" className="admin-list-toolbar" aria-label="เลือกผู้ใช้เพื่อตรวจสิทธิ์">
          <label>เลือกผู้ใช้<select className="ui-building-field" name="userId" defaultValue={selectedUserId ?? ""} onChange={(event) => event.currentTarget.form?.requestSubmit()}><option value="">เลือกผู้ใช้</option>{users.map((user) => <option key={user.id} value={user.id}>{user.displayName ?? user.email} · {user.positionName ?? "ยังไม่กำหนดตำแหน่ง"}</option>)}</select></label>
          <Button type="submit" variant="secondary">ดูสิทธิ์</Button>
        </form>
        <div className="admin-list-toolbar"><label>ค้นหาบัญชี<input className="ui-building-field" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ชื่อ อีเมล รหัสพนักงาน ตำแหน่ง หรือทีม" /></label><span role="status">แสดง {visibleUsers.length} จาก {users.length} บัญชี</span></div>
        {canManageUsers && <details className="admin-create-disclosure"><summary>เพิ่มผู้ใช้</summary><AdminActionForm action={createUser} resetOnSuccess={createState.ok} className="admin-form admin-create-row"><label>ชื่อที่แสดง<input className="ui-building-field" name="displayName" required minLength={2} /></label><label>อีเมล<input className="ui-building-field" name="email" type="email" required /></label><label>รหัสพนักงาน<input className="ui-building-field" name="employeeCode" /></label><label>ตำแหน่ง<select className="ui-building-field" name="positionId" required><option value="">เลือกตำแหน่ง</option>{positions.map((position) => <option key={position.id} value={position.id}>{position.name} · {position.roleName}</option>)}</select></label><label>ทีมหลัก<select className="ui-building-field" name="teamId"><option value="">ไม่กำหนดทีม</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label><label>รหัสผ่านชั่วคราว<input className="ui-building-field" name="password" type="password" minLength={12} autoComplete="new-password" required /></label><label>เหตุผล (กรณีผู้ดูแลระบบสูงสุด)<input className="ui-building-field" name="reason" maxLength={500} /></label><label>ยืนยันอีเมลใหม่ (กรณีผู้ดูแลระบบสูงสุด)<input className="ui-building-field" name="confirmEmail" type="email" maxLength={254} /></label><Button type="submit" variant="primary" disabled={createPending || !positions.length}>{createPending ? "กำลังเพิ่ม…" : "เพิ่มผู้ใช้"}</Button><Result state={createState} /></AdminActionForm></details>}
        <AdminSearchFeedback total={users.length} visible={visibleUsers.length} onClear={() => setQuery("")} />
        <div className="admin-table-wrap" role="region" aria-label="รายชื่อผู้ใช้" tabIndex={0}><table><thead><tr><th>ผู้ใช้</th><th>ตำแหน่ง / ทีม</th><th>สถานะ</th><th>จัดการ</th></tr></thead><tbody>{visibleUsers.map((user) => <tr key={user.id}><td><strong>{user.displayName ?? "ไม่ระบุชื่อ"}</strong><small>{user.email}</small><small>{user.employeeCode ?? "—"}</small></td><td><strong>{user.positionName ?? "ยังไม่กำหนด"}</strong><small>{teams.find((team) => team.id === user.teamId)?.name ?? "ไม่กำหนดทีม"}</small></td><td><span className={`admin-status ${user.status}`}>{user.status === "active" ? "ใช้งาน" : "ระงับ"}</span></td><td>{canManageUsers ? <EditUserDialog user={user} positions={positions} teams={teams} rolePermissions={rolePermissions} userScopes={userScopes.filter((scope) => scope.userId === user.id)} positionTeams={positionTeams} capabilities={capabilities} /> : <span>ดูข้อมูลเท่านั้น</span>}</td></tr>)}</tbody></table></div>
      </section>
      <EffectiveAccess user={selectedUser} isPlatformAdmin={selectedIsPlatformAdmin} access={effectiveAccess} error={effectiveAccessError} capabilities={capabilities} teams={teams} />
      <aside className="admin-panel"><h2>การตั้งค่าขั้นสูง</h2><p>ตำแหน่ง ทีม บทบาท โมดูล คำขอสิทธิ์ และประวัติการเปลี่ยนแปลงยังอยู่ในหน้าผู้ดูแลเดิม</p><Link className="ui-button ui-button-secondary" href="/admin">เปิดการตั้งค่าขั้นสูง</Link></aside>
    </div>
  );
}
