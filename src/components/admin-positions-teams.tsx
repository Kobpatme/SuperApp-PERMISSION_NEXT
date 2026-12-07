"use client";

import { useActionState, useId, useState, type SyntheticEvent } from "react";
import {
  archivePositionAction, createPositionAction, createTeamAction, deleteTeamAction,
  deletePositionPermanentlyAction, deleteTeamPermanentlyAction, restorePositionAction,
  restoreTeamAction, updatePositionAction, updateTeamAction, type AdminActionState,
} from "@/app/(platform)/admin/actions";
import { AdminActionForm } from "@/components/admin-action-form";
import { AdminPermanentDelete } from "@/components/admin-permanent-delete";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

type Position = { id: string; code: string; name: string; scopeType: string; roleId: string; roleName: string | null; isActive: boolean; userCount: number };
type Role = { id: string; name: string };
type Team = { id: string; code: string; name: string; isActive: boolean; memberCount: number };
type PositionTeam = { positionId: string; teamId: string };
type Organization = Position | Team;
type Props = { section: "positions" | "teams"; positions: Position[]; roles: Role[]; teams: Team[]; positionTeams: PositionTeam[] };
type DeleteState = AdminActionState & { targetId?: FormDataEntryValue | null };
const initial: AdminActionState = { ok: false, message: "" };

function Result({ state }: { state: AdminActionState }) {
  return state.message ? <p className={state.ok ? "admin-success" : "admin-error"} role="status">{state.message}</p> : null;
}
function scopeLabel(scope: string) {
  return scope === "ALL" ? "ทุกข้อมูลในระบบ" : scope === "TEAM" ? "ทีมหลัก" : scope === "SELECTED_TEAMS" ? "เฉพาะทีมที่เลือก" : "เฉพาะงานตนเอง";
}
function ScopeFields({ position, teams, positionTeams }: { position?: Position; teams: Team[]; positionTeams: PositionTeam[] }) {
  return <>
    <label>ขอบเขตเริ่มต้น<select name="scopeType" defaultValue={position?.scopeType ?? "OWN"}><option value="OWN">OWN · เฉพาะงานตนเอง</option><option value="TEAM">TEAM · ทีมหลัก</option><option value="SELECTED_TEAMS">SELECTED_TEAMS · เลือกหลายทีม</option><option value="ALL">ALL · ทุกข้อมูล</option></select></label>
    <fieldset className="admin-team-picker admin-span"><legend>ทีมที่เลือก เมื่อใช้ขอบเขตเฉพาะทีมที่เลือก</legend>{teams.filter((team) => team.isActive).map((team) => <label key={team.id}><input type="checkbox" name="selectedTeamId" value={team.id} defaultChecked={positionTeams.some((row) => row.positionId === position?.id && row.teamId === team.id)} />{team.name}</label>)}</fieldset>
  </>;
}

function OrganizationTable({ items, position, label, onManage }: { items: Organization[]; position: boolean; label: string; onManage: (id: string) => void }) {
  if (!items.length) return <p className="admin-organization-empty">ไม่มีรายการ</p>;
  return <div className="admin-table-wrap admin-compact-table-wrap">
    <table className="admin-compact-table" aria-label={label}>
      <colgroup><col /><col /><col /><col /></colgroup>
      <thead><tr>
        <th scope="col">{position ? "ตำแหน่ง" : "ทีม"}</th>
        <th scope="col">{position ? "บทบาท / ขอบเขต" : "สมาชิก"}</th>
        <th scope="col">สถานะ</th><th scope="col">จัดการ</th>
      </tr></thead>
      <tbody>{items.map((item) => <tr key={item.id}>
        <td><strong className="admin-table-text" title={item.name}>{item.name}</strong><small className="admin-table-text" title={item.code}>{item.code}</small></td>
        <td>{"userCount" in item ? <>
          <strong className="admin-table-text" title={item.roleName ?? undefined}>{item.roleName ?? "ไม่กําหนด"}</strong>
          <small className="admin-table-text" title={scopeLabel(item.scopeType)}>{scopeLabel(item.scopeType)}</small>
          <small className="admin-table-text">{item.userCount} คน</small>
        </> : <span className="admin-table-text">{item.memberCount} คน</span>}</td>
        <td><span className={`ui-status ${item.isActive ? "ui-status-success" : "ui-status-neutral"}`}>{item.isActive ? "ใช้งาน" : "ระงับ"}</span></td>
        <td><Button type="button" variant="secondary" aria-haspopup="dialog" aria-label={`จัดการ${position ? "ตำแหน่ง" : "ทีม"} ${item.name}`} onClick={() => onManage(item.id)}>จัดการ</Button></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function OrganizationDrawer({ item, roles, teams, positionTeams, open, onOpenChange, deletion }: {
  item: Organization; roles: Role[]; teams: Team[]; positionTeams: PositionTeam[];
  open: boolean; onOpenChange: (open: boolean) => void;
  deletion: { action: (data: FormData) => void; state: AdminActionState; pending: boolean };
}) {
  const formId = useId();
  const position = "userCount" in item ? item : undefined;
  const label = position ? "ตําแหน่ง" : "ทีม";
  const field = position ? "positionId" : "teamId";
  const [updateState, update, updating] = useActionState(position ? updatePositionAction : updateTeamAction, initial);
  const [archiveState, archive, archiving] = useActionState(position ? archivePositionAction : deleteTeamAction, initial);
  const [restoreState, restore, restoring] = useActionState(position ? restorePositionAction : restoreTeamAction, initial);
  const busy = updating || archiving || restoring || deletion.pending;
  const hasMembers = "memberCount" in item && item.memberCount > 0;

  return <Dialog open={open} title={item.name} description={`${label} · ${item.code}`} onOpenChange={onOpenChange} className="admin-manage-drawer" busy={busy}>
    <div className="admin-drawer-scroll" {...{
      onCancel: (event: SyntheticEvent) => event.stopPropagation(),
      onClose: (event: SyntheticEvent) => event.stopPropagation(),
    }}>
      {open && item.isActive && <section className="admin-drawer-section">
        <h3>แก้ไข{label}</h3>
        <AdminActionForm id={formId} action={update}>
          <input type="hidden" name={field} value={item.id} />
          <label>{position ? "ชื่อ" : "ชื่อทีม"}<input name="name" defaultValue={item.name} minLength={position ? undefined : 2} maxLength={position ? undefined : 120} required /></label>
          {position && <>
            <label>บทบาท<select name="roleId" defaultValue={position.roleId}>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
            <ScopeFields position={position} teams={teams} positionTeams={positionTeams} />
            <label>เหตุผลเมื่อเปลี่ยนบทบาทผู้ดูแลระบบ<input name="reason" maxLength={500} /></label>
            <label>ยืนยันรหัสตําแหน่งเมื่อเปลี่ยนบทบาทผู้ดูแลระบบ<input name="confirmEmail" defaultValue={position.code} /></label>
          </>}
        </AdminActionForm>
        <Result state={updateState} />
      </section>}
      {open && <section className="admin-drawer-section">
        <h3>จัดการสถานะ</h3>
        {item.isActive ? <AdminActionForm key="archive" action={archive} confirmation={{ title: `ปิดใช้งาน${label}`, consequence: `${label} ${item.name} จะไม่แสดงในรายการสําหรับกําหนดให้ผู้ใช้`, label: "ปิดใช้งาน" }}>
          <input type="hidden" name={field} value={item.id} />
          <Button type="submit" variant="secondary" disabled={busy || hasMembers}>{hasMembers ? "ย้ายสมาชิกก่อน" : "ปิดใช้งาน"}</Button>
        </AdminActionForm> : <AdminActionForm key="restore" action={restore}>
          <input type="hidden" name={field} value={item.id} />
          {position && <>
            <label>เหตุผลเมื่อเปิดตําแหน่งผู้ดูแลระบบ<input name="reason" maxLength={500} /></label>
            <label>ยืนยันรหัสตําแหน่งเมื่อเป็นผู้ดูแลระบบ<input name="confirmEmail" /></label>
          </>}
          <Button type="submit" variant="secondary" disabled={busy}>เปิดใช้งานอีกครั้ง</Button>
        </AdminActionForm>}
        <Result state={archiveState} /><Result state={restoreState} />
      </section>}
      {open && <AdminPermanentDelete action={deletion.action} pending={busy} field={field} targetId={item.id}
        confirmValue={item.code} title={position ? "ลบตำแหน่งถาวร" : "ลบทีมถาวร"}
        consequence={`ข้อมูล ${item.name} จะถูกลบเมื่อไม่มีรายการอ้างอิง และกู้คืนไม่ได้`}>
        <Result state={deletion.state} />
      </AdminPermanentDelete>}
    </div>
    <footer className="admin-drawer-footer admin-organization-footer">
      <Button type="button" variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>ปิด</Button>
      {item.isActive && <Button type="submit" form={formId} disabled={busy}>บันทึก</Button>}
    </footer>
  </Dialog>;
}

export function AdminPositionsTeams({ section, positions, roles, teams, positionTeams }: Props) {
  const isPosition = section === "positions";
  const label = isPosition ? "ตําแหน่ง" : "ทีม";
  const items: Organization[] = isPosition ? positions : teams;
  const active = items.filter((item) => item.isActive);
  const archived = items.filter((item) => !item.isActive);
  const [selection, setSelection] = useState<{ section: Props["section"]; id: string } | null>(null);
  const [open, setOpen] = useState(false);
  const selected = selection?.section === section ? items.find((item) => item.id === selection.id) : undefined;
  const [createPositionState, createPosition, creatingPosition] = useActionState(createPositionAction, initial);
  const [createTeamState, createTeam, creatingTeam] = useActionState(createTeamAction, initial);
  const [deletePositionState, deletePosition, deletingPosition] = useActionState<DeleteState, FormData>(
    async (state, data) => ({ ...await deletePositionPermanentlyAction(state, data), targetId: data.get("positionId") }), initial,
  );
  const [deleteTeamState, deleteTeam, deletingTeam] = useActionState<DeleteState, FormData>(
    async (state, data) => ({ ...await deleteTeamPermanentlyAction(state, data), targetId: data.get("teamId") }), initial,
  );
  const createState = isPosition ? createPositionState : createTeamState;
  const deleteState = isPosition ? deletePositionState : deleteTeamState;
  const manage = (id: string) => { setSelection({ section, id }); setOpen(true); };

  return <section data-admin-surface={section} className="admin-panel admin-organization-panel">
    <header><div><h2>{label}</h2><p>{isPosition ? "กําหนดบทบาทและขอบเขตเริ่มต้นของผู้ใช้" : "จัดทีมสําหรับมอบหมายงานและกําหนดขอบเขตข้อมูล"}</p></div><strong>{active.length} {label}</strong></header>
    <details className="admin-create-disclosure"><summary>+ เพิ่ม</summary>
      <AdminActionForm action={isPosition ? createPosition : createTeam} resetOnSuccess={createState.ok} className="admin-form admin-create-row">
        <label>รหัส{label}<input name="code" minLength={isPosition ? undefined : 2} maxLength={isPosition ? undefined : 64} required /></label>
        <label>ชื่อ{label}<input name="name" minLength={isPosition ? undefined : 2} maxLength={isPosition ? undefined : 120} required /></label>
        {isPosition && <>
          <label>บทบาท<select name="roleId" required>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
          <ScopeFields teams={teams} positionTeams={positionTeams} />
        </>}
        <Button type="submit" disabled={isPosition ? creatingPosition : creatingTeam}>เพิ่ม{label}</Button>
        <Result state={createState} />
      </AdminActionForm>
    </details>
    <OrganizationTable items={active} position={isPosition} label={`${label}ที่ใช้งาน`} onManage={manage} />
    <details className="admin-archived-list"><summary>ปิดใช้งานแล้ว ({archived.length})</summary>
      <OrganizationTable items={archived} position={isPosition} label={`${label}ที่ปิดใช้งานแล้ว`} onManage={manage} />
    </details>
    {(!open || !selected) && <Result state={deleteState} />}
    {selected && <OrganizationDrawer key={`${section}-${selected.id}`} item={selected}
      roles={roles} teams={teams} positionTeams={positionTeams} open={open} onOpenChange={setOpen}
      deletion={{ action: isPosition ? deletePosition : deleteTeam, pending: isPosition ? deletingPosition : deletingTeam,
        state: deleteState.targetId === selected.id ? deleteState : initial }} />}
  </section>;
}
