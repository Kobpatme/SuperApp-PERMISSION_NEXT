"use client";

import { useActionState, useState } from "react";
import {
  archivePositionAction,
  createPositionAction,
  createTeamAction,
  deleteTeamAction,
  restorePositionAction,
  restoreTeamAction,
  updatePositionAction,
  updateTeamAction,
  type AdminActionState,
} from "@/app/(platform)/admin/actions";
import { AdminActionForm } from "@/components/admin-action-form";
import { Button } from "@/components/ui/button";

type Position = { id: string; code: string; name: string; scopeType: string; roleId: string; roleName: string | null; isActive: boolean; userCount: number };
type Role = { id: string; name: string };
type Team = { id: string; code: string; name: string; isActive: boolean; memberCount: number };
type PositionTeam = { positionId: string; teamId: string };
type Props = { section: "positions" | "teams"; positions: Position[]; roles: Role[]; teams: Team[]; positionTeams: PositionTeam[] };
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

export function AdminPositionsTeams({ section, positions, roles, teams, positionTeams }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [createPositionState, createPosition, creatingPosition] = useActionState(createPositionAction, initial);
  const [createTeamState, createTeam, creatingTeam] = useActionState(createTeamAction, initial);
  const [updatePositionState, updatePosition, updatingPosition] = useActionState(updatePositionAction, initial);
  const [archivePositionState, archivePosition, archivingPosition] = useActionState(archivePositionAction, initial);
  const [restorePositionState, restorePosition, restoringPosition] = useActionState(restorePositionAction, initial);
  const [updateTeamState, updateTeam, updatingTeam] = useActionState(updateTeamAction, initial);
  const [archiveTeamState, archiveTeam, archivingTeam] = useActionState(deleteTeamAction, initial);
  const [restoreTeamState, restoreTeam, restoringTeam] = useActionState(restoreTeamAction, initial);
  const activePositions = positions.filter((item) => item.isActive);
  const archivedPositions = positions.filter((item) => !item.isActive);
  const activeTeams = teams.filter((item) => item.isActive);
  const archivedTeams = teams.filter((item) => !item.isActive);

  if (section === "positions") return <section data-admin-surface="positions" className="admin-panel admin-organization-panel">
    <header><div><h2>ตําแหน่ง</h2><p>กําหนดบทบาทและขอบเขตเริ่มต้นของผู้ใช้</p></div><strong>{activePositions.length} ตําแหน่ง</strong></header>
    <details className="admin-create-disclosure"><summary>+ เพิ่ม</summary><AdminActionForm action={createPosition} resetOnSuccess={createPositionState.ok} className="admin-form admin-create-row"><label>รหัสตําแหน่ง<input name="code" required /></label><label>ชื่อตําแหน่ง<input name="name" required /></label><label>บทบาท<select name="roleId" required>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label><ScopeFields teams={teams} positionTeams={positionTeams} /><Button type="submit" disabled={creatingPosition}>เพิ่มตําแหน่ง</Button><Result state={createPositionState} /></AdminActionForm></details>
    <div className="admin-organization-cards">{activePositions.map((position) => <article className="admin-organization-card" key={position.id}><div><h3>{position.name}</h3><p>{position.code}</p><dl><div><dt>บทบาท</dt><dd>{position.roleName ?? "ไม่กําหนด"}</dd></div><div><dt>ขอบเขตเริ่มต้น</dt><dd>{scopeLabel(position.scopeType)}</dd></div><div><dt>ผู้ใช้</dt><dd>{position.userCount} คน</dd></div></dl></div><div className="admin-card-actions"><Button type="button" variant="secondary" onClick={() => setEditing(editing === position.id ? null : position.id)}>แก้</Button><AdminActionForm action={archivePosition} confirmation={{ title: "ปิดใช้งานตําแหน่ง", consequence: `ตําแหน่ง ${position.name} จะไม่แสดงในรายการสําหรับกําหนดให้ผู้ใช้`, label: "ปิดใช้งาน" }}><input type="hidden" name="positionId" value={position.id} /><Button type="submit" variant="danger" disabled={archivingPosition}>ปิดใช้งาน</Button></AdminActionForm></div>{editing === position.id && <AdminActionForm action={updatePosition} className="admin-card-edit-form"><input type="hidden" name="positionId" value={position.id} /><label>ชื่อ<input name="name" defaultValue={position.name} required /></label><label>บทบาท<select name="roleId" defaultValue={position.roleId}>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label><ScopeFields position={position} teams={teams} positionTeams={positionTeams} /><label>เหตุผลเมื่อเปลี่ยนบทบาทผู้ดูแลระบบ<input name="reason" maxLength={500} /></label><label>ยืนยันรหัสตําแหน่งเมื่อเปลี่ยนบทบาทผู้ดูแลระบบ<input name="confirmEmail" defaultValue={position.code} /></label><div className="admin-card-edit-actions"><Button type="button" variant="secondary" onClick={() => setEditing(null)}>ยกเลิก</Button><Button type="submit" disabled={updatingPosition}>บันทึก</Button></div></AdminActionForm>}</article>)}</div>
    <Result state={updatePositionState} /><Result state={archivePositionState} />
    <details className="admin-archived-list"><summary>ปิดใช้งานแล้ว ({archivedPositions.length})</summary>{archivedPositions.map((position) => <div key={position.id}><span><strong>{position.name}</strong><small>{position.code}</small></span><AdminActionForm action={restorePosition}><input type="hidden" name="positionId" value={position.id} /><label>เหตุผลเมื่อเปิดตําแหน่งผู้ดูแลระบบ<input name="reason" maxLength={500} /></label><label>ยืนยันรหัสตําแหน่งเมื่อเป็นผู้ดูแลระบบ<input name="confirmEmail" /></label><Button type="submit" variant="secondary" disabled={restoringPosition}>เปิดใช้งานอีกครั้ง</Button></AdminActionForm></div>)}<Result state={restorePositionState} /></details>
  </section>;

  return <section data-admin-surface="teams" className="admin-panel admin-organization-panel"><header><div><h2>ทีม</h2><p>จัดทีมสําหรับมอบหมายงานและกําหนดขอบเขตข้อมูล</p></div><strong>{activeTeams.length} ทีม</strong></header>
    <details className="admin-create-disclosure"><summary>+ เพิ่ม</summary><AdminActionForm action={createTeam} resetOnSuccess={createTeamState.ok} className="admin-form admin-create-row"><label>รหัสทีม<input name="code" minLength={2} maxLength={64} required /></label><label>ชื่อทีม<input name="name" minLength={2} maxLength={120} required /></label><Button type="submit" disabled={creatingTeam}>เพิ่มทีม</Button><Result state={createTeamState} /></AdminActionForm></details>
    <div className="admin-organization-cards">{activeTeams.map((team) => <article className="admin-organization-card" key={team.id}><div><h3>{team.name}</h3><p>{team.code}</p><dl><div><dt>สมาชิก</dt><dd>{team.memberCount} คน</dd></div></dl></div><div className="admin-card-actions"><Button type="button" variant="secondary" onClick={() => setEditing(editing === team.id ? null : team.id)}>แก้</Button><AdminActionForm action={archiveTeam} confirmation={{ title: "ปิดใช้งานทีม", consequence: `ทีม ${team.name} จะไม่แสดงในรายการสําหรับกําหนดให้ผู้ใช้`, label: "ปิดใช้งาน" }}><input type="hidden" name="teamId" value={team.id} /><Button type="submit" variant="danger" disabled={archivingTeam || team.memberCount > 0}>{team.memberCount > 0 ? "ย้ายสมาชิกก่อน" : "ปิดใช้งาน"}</Button></AdminActionForm></div>{editing === team.id && <AdminActionForm action={updateTeam} className="admin-card-edit-form"><input type="hidden" name="teamId" value={team.id} /><label>ชื่อทีม<input name="name" defaultValue={team.name} minLength={2} maxLength={120} required /></label><div className="admin-card-edit-actions"><Button type="button" variant="secondary" onClick={() => setEditing(null)}>ยกเลิก</Button><Button type="submit" disabled={updatingTeam}>บันทึก</Button></div></AdminActionForm>}</article>)}</div>
    <Result state={updateTeamState} /><Result state={archiveTeamState} />
    <details className="admin-archived-list"><summary>ปิดใช้งานแล้ว ({archivedTeams.length})</summary>{archivedTeams.map((team) => <div key={team.id}><span><strong>{team.name}</strong><small>{team.code}</small></span><AdminActionForm action={restoreTeam}><input type="hidden" name="teamId" value={team.id} /><Button type="submit" variant="secondary" disabled={restoringTeam}>เปิดใช้งานอีกครั้ง</Button></AdminActionForm></div>)}<Result state={restoreTeamState} /></details>
  </section>;
}
