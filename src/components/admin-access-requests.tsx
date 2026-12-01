"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AdminActionForm } from "@/components/admin-action-form";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { decideAccessRequestAction } from "@/app/(platform)/admin/access-request-actions";
import { accessRequestStatusLabel, dataScopeLabel } from "@/lib/access-request-domain";
import { buildGrantValues, type GrantOverride } from "@/lib/assignment-grant-plan";
import type { DataScopeType } from "@/lib/authorization";

type Option = { id: string; name: string };
type CapabilityOption = { code: string; labelTh: string; allowedScopes: string[] };
type RoleOption = Option & { capabilities: CapabilityOption[] };
type PendingRequest = { id: string; requesterName: string; requesterEmail: string; moduleName: string; reason: string; createdAt: string };
type HistoryRow = { id: string; requesterName: string; moduleName: string; status: string; note: string | null; decidedAt: string | null };
const initial = { ok: false, message: "" };
const scopeOptions = ["OWN", "TEAM", "SELECTED_TEAMS", "ALL"] as const;

function ScopeOverrideFields({ role, values, onChange }: { role: RoleOption; values: Record<string, string>; onChange: (code: string, value: string) => void }) {
  if (role.capabilities.length === 0) return null;
  return <details className="admin-capability-scopes">
    <summary>ขอบเขตเฉพาะสิทธิ์ ({role.capabilities.length} สิทธิ์)</summary>
    <p className="sub">เว้นเป็น “ตามค่าเริ่มต้น” เพื่อใช้ขอบเขตข้อมูลด้านบนกับทุกสิทธิ์</p>
    <div className="admin-capability-scope-list">
      {role.capabilities.map((capability) => <label key={capability.code}>
        <span>{capability.labelTh}</span>
        <select className="ui-building-field" name={`capScope.${capability.code}`} value={values[capability.code] ?? "DEFAULT"} onChange={(event) => onChange(capability.code, event.target.value)}>
          <option value="DEFAULT">ตามค่าเริ่มต้น</option>
          {capability.allowedScopes.map((scope) => <option key={scope} value={scope}>{dataScopeLabel(scope)}</option>)}
        </select>
      </label>)}
    </div>
  </details>;
}

function DecideRow({ request, roles, teams }: { request: PendingRequest; roles: RoleOption[]; teams: Option[] }) {
  const [state, action, pending] = useActionState(decideAccessRequestAction, initial);
  const [decision, setDecision] = useState("approve");
  const [roleId, setRoleId] = useState("");
  const [scopeType, setScopeType] = useState("OWN");
  const [teamId, setTeamId] = useState("");
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const selectedRole = roles.find((role) => role.id === roleId);
  const preview = selectedRole ? buildGrantValues({
    capabilityCodes: selectedRole.capabilities.map((capability) => capability.code),
    defaultScope: { scopeType: scopeType as DataScopeType, selectedTeamIds: scopeType === "SELECTED_TEAMS" ? teamIds : [] },
    overrides: Object.entries(overrides).filter(([, scope]) => scope !== "DEFAULT").map(([permissionCode, scopeType]) => ({ permissionCode, scopeType: scopeType as DataScopeType } satisfies GrantOverride)),
    teamIdsByCapability: Object.fromEntries(selectedRole.capabilities.filter((capability) => (overrides[capability.code] ?? scopeType) === "TEAM").map((capability) => [capability.code, teamId ? [teamId] : []])),
    containment: { isPlatformAdmin: true },
  }) : [];
  const teamName = (id: string) => teams.find((team) => team.id === id)?.name ?? id;
  return <tr>
    <td><strong>{request.requesterName}</strong><small>{request.requesterEmail}</small></td>
    <td>{request.moduleName}<small>{new Date(request.createdAt).toLocaleString("th-TH")}</small></td>
    <td>{request.reason}</td>
    <td>
      <AdminActionForm action={action} className="admin-request-form" resetOnSuccess={state.ok}>
        <input type="hidden" name="requestId" value={request.id}/>
        <label>การตัดสินใจ<select className="ui-building-field" name="decision" value={decision} onChange={(event) => setDecision(event.target.value)}><option value="approve">อนุมัติและให้สิทธิ์</option><option value="reject">ปฏิเสธ</option></select></label>
        {decision === "approve" && <>
          <label>บทบาทที่จะให้<select className="ui-building-field" name="roleId" value={roleId} onChange={(event) => setRoleId(event.target.value)}><option value="">เลือกบทบาท</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
          <label>ขอบเขตข้อมูล<select className="ui-building-field" name="scopeType" value={scopeType} onChange={(event) => setScopeType(event.target.value)}>
            {scopeOptions.map((scope) => <option key={scope} value={scope}>{dataScopeLabel(scope)}</option>)}
          </select></label>
          {scopeType === "TEAM" && <label>ทีม<select className="ui-building-field" name="teamId" value={teamId} onChange={(event) => setTeamId(event.target.value)}><option value="">เลือกทีม</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>}
          {scopeType === "SELECTED_TEAMS" && <fieldset className="admin-team-picker">
            <legend>ทีมที่ให้เข้าถึง</legend>
            {teams.map((team) => <label key={team.id}><input type="checkbox" name="teamIds" value={team.id} checked={teamIds.includes(team.id)} onChange={(event) => setTeamIds((current) => event.target.checked ? [...current, team.id] : current.filter((id) => id !== team.id))}/>{team.name}</label>)}
          </fieldset>}
          {selectedRole && <ScopeOverrideFields role={selectedRole} values={overrides} onChange={(code, value) => setOverrides((current) => ({ ...current, [code]: value }))}/>} 
          {selectedRole && <section className="admin-effective-preview" aria-label="ผลลัพธ์สิทธิ์ที่จะได้รับ"><h4>ผลลัพธ์สิทธิ์ที่จะได้รับ</h4><p>ระบบจะบันทึกขอบเขตจริงจากตัวคำนวณสิทธิ์ ไม่ใช่เพียงค่าที่เลือกในฟอร์ม</p><ul>{selectedRole.capabilities.map((capability) => {
            const grants = preview.filter((grant) => grant.permissionCode === null || grant.permissionCode === capability.code);
            // Render the resolved grant rows, not the raw form state. This keeps
            // the preview aligned with the same grant calculator used on submit.
            const scope = grants[0]?.scopeType as DataScopeType | undefined;
            const selectedTeamNames = grants.map((grant) => grant.selectedTeamId).filter((id): id is string => Boolean(id)).map(teamName);
            return <li key={capability.code}><strong>{capability.labelTh}</strong> · {scope ? dataScopeLabel(scope) : "ไม่สามารถคำนวณได้"}{scope === "TEAM" && teamId ? ` · ${teamName(teamId)}` : ""}{scope === "SELECTED_TEAMS" && selectedTeamNames.length ? ` · ${selectedTeamNames.join(", ")}` : ""} · {grants.length} รายการ</li>;
          })}</ul></section>}
        </>}
        <label>หมายเหตุ<textarea className="ui-building-field" name="note" maxLength={300} rows={2} placeholder="บังคับเมื่อปฏิเสธ"/></label>
        <Button type="submit" variant="primary" disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึกการตัดสินใจ"}</Button>
        {state.message && <p className={state.ok ? "admin-success" : "admin-error"} role="status">{state.message}</p>}
      </AdminActionForm>
    </td>
  </tr>;
}

export function AdminAccessRequests({ requests, history, roles, teams, total, page, pageSize }: { requests: PendingRequest[]; history: HistoryRow[]; roles: RoleOption[]; teams: Option[]; total: number; page: number; pageSize: number }) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  return <Panel className="admin-access-requests" title="คำขอสิทธิ์" description="อนุมัติพร้อมมอบบทบาท ขอบเขตข้อมูล และขอบเขตเฉพาะสิทธิ์ในครั้งเดียว ระบบจะแจ้งผู้ขอและให้เข้าสู่ระบบใหม่">
    <p className="admin-request-count" role="status">คำขอที่ยังรอดำเนินการทั้งหมด {total.toLocaleString("th-TH")} รายการ · หน้านี้ {page} / {pageCount}</p>
    {requests.length === 0
      ? <p className="admin-empty">ไม่มีคำขอที่รอดำเนินการ</p>
      : <div className="admin-table-wrap" role="region" aria-label="คำขอสิทธิ์ที่รอดำเนินการ"><table>
          <thead><tr><th>ผู้ขอ</th><th>โมดูล</th><th>เหตุผล</th><th>พิจารณา</th></tr></thead>
          <tbody>{requests.map((request) => <DecideRow key={request.id} request={request} roles={roles} teams={teams}/>)}</tbody>
        </table></div>}
    {pageCount > 1 && <nav className="admin-request-pagination" aria-label="หน้าคำขอสิทธิ์"><Link aria-disabled={page <= 1} tabIndex={page <= 1 ? -1 : undefined} href={`/admin?section=access-requests&accessRequestPage=${page - 1}`}>← ก่อนหน้า</Link><span>หน้า {page} / {pageCount}</span><Link aria-disabled={page >= pageCount} tabIndex={page >= pageCount ? -1 : undefined} href={`/admin?section=access-requests&accessRequestPage=${page + 1}`}>ถัดไป →</Link></nav>}
    {history.length > 0 && <details className="admin-request-history"><summary>คำขอล่าสุดที่พิจารณาแล้ว ({history.length})</summary>
      <ul>{history.map((row) => <li key={row.id}><strong>{row.requesterName}</strong> · {row.moduleName} · {accessRequestStatusLabel(row.status)}
        {row.decidedAt && <small> · {new Date(row.decidedAt).toLocaleString("th-TH")}</small>}
        {row.note && <small> · {row.note}</small>}</li>)}</ul>
    </details>}
  </Panel>;
}
