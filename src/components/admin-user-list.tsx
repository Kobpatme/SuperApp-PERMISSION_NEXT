"use client";
import Link from "next/link";
import {
  useActionState,
  useMemo,
  useRef,
  useState,
  useTransition,
  useEffect,
  type KeyboardEvent,
} from "react";
import {
  createUserAction,
  deleteUserPermanentlyAction,
  grantManualAccess,
  revokeManualAccess,
  revokeUserSessionsAction,
  setUserStatusAction,
  updateUserAccessAction,
  type AdminActionState,
} from "@/app/(platform)/admin/actions";
import { AdminActionForm } from "@/components/admin-action-form";
import { AdminPermanentDelete } from "@/components/admin-permanent-delete";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { diffFields, type AdminFieldDiff } from "@/lib/admin-form-diff";
import type { EffectiveGrantSummary, EffectiveGrantSource } from "@/lib/access";
import type { ModuleCapability } from "@/lib/module-contract";
import { PRIVILEGED_REASON_MIN_LENGTH } from "@/lib/admin-privilege-guard";
import {
  jobTemplatePresets,
  type JobTemplateKey,
} from "@/lib/job-template-presets";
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
type Position = {
  id: string;
  code: string;
  name: string;
  scopeType: string;
  roleId: string;
  roleCode?: string | null;
  roleName: string | null;
};
type Team = { id: string; code: string; name: string };
type Permission = { roleId: string; code: string; description: string | null };
type ManualRole = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  capabilityCodes: string[];
};
type Capability = ModuleCapability & { moduleId: string; moduleName: string };
type Scope = {
  userId: string;
  permissionCode: string | null;
  scopeType: string;
  selectedTeamId: string | null;
};
type PositionTeam = { positionId: string; teamId: string };
export type AdminUserListProps = {
  users: AdminUser[];
  positions: Position[];
  teams: Team[];
  rolePermissions: Permission[];
  manualRoles: ManualRole[];
  userScopes: Scope[];
  capabilities: Capability[];
  positionTeams: PositionTeam[];
  selectedUserId?: string;
  effectiveAccessByUser: Record<string, EffectiveGrantSummary[] | null>;
  effectiveAccessErrorsByUser: Record<string, string | undefined>;
  platformAdminUserIds: string[];
  sessions: { userId: string; count: number }[];
  auditActorCountByUser: Record<string, number>;
  canManageUsers: boolean;
};
const initial: AdminActionState = { ok: false, message: "" };
const positionChoices: {
  value: JobTemplateKey | "custom";
  label: string;
  description: string;
}[] = [
  { value: "staff", label: "Staff", description: "เห็นงานของตัวเอง" },
  { value: "section", label: "Section", description: "เห็นงานของคนในทีม" },
  {
    value: "manager",
    label: "Manager",
    description: "เห็นงานของทุกทีมที่ได้รับมอบหมาย",
  },
  { value: "custom", label: "กำหนดเอง", description: "เลือกตำแหน่งเดิมที่มีอยู่" },
];
function scopeLabel(v: string) {
  return v === "ALL"
    ? "ทุกข้อมูลในระบบ"
    : v === "TEAM"
      ? "ทีมหลักของผู้ใช้"
      : v === "SELECTED_TEAMS"
        ? "เฉพาะทีมที่เลือก"
        : "เฉพาะงานของผู้ใช้";
}
function sourceLabel(v: EffectiveGrantSource) {
  return v === "position"
    ? "มาจากชุดงาน"
    : v === "manual"
      ? "เพิ่มเฉพาะบุคคล"
      : "คำขอที่อนุมัติ";
}
function Result({ state }: { state: AdminActionState }) {
  if (!state) return null;
  return state.message ? (
    <p className={state.ok ? "admin-success" : "admin-error"} role={state.ok ? "status" : "alert"}>
      {state.message}
    </p>
  ) : null;
}
export function filterAdminUsers(
  users: AdminUser[],
  teams: Team[],
  query: string,
  status = "all",
) {
  const q = query.trim().toLocaleLowerCase("th-TH");
  return users.filter(
    (u) =>
      (status === "all" || u.status === status) &&
      [
        u.displayName,
        u.email,
        u.employeeCode,
        u.positionName,
        teams.find((t) => t.id === u.teamId)?.name,
      ].some((v) => v?.toLocaleLowerCase("th-TH").includes(q)),
  );
}
function Effective({
  access,
  error,
  admin,
  capabilities,
  teams,
}: {
  access: EffectiveGrantSummary[] | null | undefined;
  error?: string;
  admin: boolean;
  capabilities: Capability[];
  teams: Team[];
}) {
  const catalog = new Map(capabilities.map((c) => [c.code, c]));
  if (error || access === null)
    return (
      <p className="admin-error" role="alert">
        โหลดสิทธิ์ที่มีผลจริงไม่สำเร็จ กรุณาลองอีกครั้ง · รหัสอ้างอิง {error}
      </p>
    );
  return (
    <section className="admin-user-effective">
      <div className="admin-user-section-title">
        <b>3</b>
        <div>
          <h3>สิทธิ์ที่มีผลทั้งหมด</h3>
          <p>โมดูล การกระทำ ขอบเขตข้อมูล และแหล่งที่มาทุกรายการ</p>
        </div>
      </div>
      {admin && (
        <p className="admin-user-note admin-user-note-warning">
          บัญชีนี้เป็นผู้ดูแลระบบสูงสุด จึงเข้าถึงทุกโมดูลตามนโยบายระบบ
        </p>
      )}
      {!admin && access?.length === 0 && (
        <p className="admin-empty">บัญชีนี้ยังไม่มีสิทธิ์ที่มีผลในขณะนี้</p>
      )}
      <div className="admin-effective-list">
        {access?.flatMap((item) =>
          item.grants.map((grant) => {
            const c = catalog.get(item.permission),
              team = teams.find((t) => t.id === grant.selectedTeamId)?.name;
            return (
              <article
                className="admin-effective-row"
                key={`${item.permission}-${grant.scope}-${grant.selectedTeamId}`}
              >
                <div>
                  <strong>{c?.moduleName ?? item.permission}</strong>
                  <span>{c?.labelTh ?? item.permission}</span>
                </div>
                <div>
                  <small>ขอบเขตข้อมูล</small>
                  <strong>
                    {scopeLabel(grant.scope)}
                    {team ? ` · ${team}` : ""}
                  </strong>
                </div>
                <div>
                  <small>แหล่งสิทธิ์</small>
                  <span className="admin-source-list">
                    {grant.provenance.map((p) => (
                      <span
                        className={`admin-source admin-source-${p.source}`}
                        key={p.assignmentId}
                      >
                        {sourceLabel(p.source)} · {p.roleName}
                      </span>
                    ))}
                  </span>
                </div>
              </article>
            );
          }),
        )}
      </div>
    </section>
  );
}
function DiffGroup({
  title,
  items,
}: {
  title: string;
  items: AdminFieldDiff[];
}) {
  return (
    <>
      <tr className="admin-review-group">
        <th colSpan={3}>{title}</th>
      </tr>
      {items.length ? (
        items.map((i) => (
          <tr key={i.key}>
            <th>{i.label}</th>
            <td>{i.before || "ไม่ได้กำหนด"}</td>
            <td>
              → {i.after || "ไม่ได้กำหนด"}
              <small>
                {i.key === "status" && i.after === "ระงับ"
                  ? "− ผู้ใช้จะเข้าใช้งานไม่ได้"
                  : "ตรวจสิทธิ์ใหม่จากเซิร์ฟเวอร์"}
              </small>
            </td>
          </tr>
        ))
      ) : (
        <tr>
          <td colSpan={3}>ไม่มีการเปลี่ยนแปลงในกลุ่มนี้</td>
        </tr>
      )}
    </>
  );
}
type ModuleAccessDiff = AdminFieldDiff & {
  assignmentIds?: string[];
  moduleId: string;
};
function Review({
  open,
  user,
  changes,
  moduleChanges,
  sensitive,
  pending,
  back,
  confirm,
  scope,
  teamId,
  selected,
  error,
}: {
  open: boolean;
  user: AdminUser;
  changes: AdminFieldDiff[];
  moduleChanges: ModuleAccessDiff[];
  sensitive: boolean;
  pending: boolean;
  back: () => void;
  confirm: (r: string, e: string) => void;
  scope: string;
  teamId: string;
  selected: string[];
  error?: string;
}) {
  const [checked, setChecked] = useState(false),
    [reason, setReason] = useState(""),
    [email, setEmail] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  const job = changes.filter(
      (i) =>
        ["positionId", "scopeType", "selectedTeamId"].includes(i.key) ||
        i.key.startsWith("capScope."),
    ),
    account = changes.filter((i) => !job.includes(i)),
    needsReason = sensitive || moduleChanges.length > 0,
    scopeNeedsTeam =
      scope === "TEAM" && !teamId || scope === "SELECTED_TEAMS" && !selected.length,
    valid =
      checked &&
      !scopeNeedsTeam &&
      (!needsReason || reason.trim().length >= PRIVILEGED_REASON_MIN_LENGTH) &&
      (!sensitive || email.trim() === user.email);
  return (
    <Dialog
      open={open}
      onOpenChange={(n) => {
        if (!n) back();
      }}
      busy={pending}
      title="ทบทวนการเปลี่ยนแปลง"
      description={`${user.displayName ?? user.email} · ${user.email}`}
      size="wide"
      className="admin-review-dialog"
    >
      <div className="admin-review-body">
        {error && <p ref={errorRef} className="admin-error" role="alert" tabIndex={-1}>{error}</p>}
        <div
          className="admin-review-table"
          role="region"
          aria-label="เปรียบเทียบก่อนและหลัง"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th>สิ่งที่เปลี่ยน</th>
                <th>ก่อน</th>
                <th>→ หลัง / ผลกระทบ</th>
              </tr>
            </thead>
            <tbody>
              <DiffGroup title="เปลี่ยนจากชุดงาน" items={job} />
              <DiffGroup title="สิทธิ์โมดูล" items={moduleChanges} />
              <DiffGroup title="บัญชีและสังกัด" items={account} />
            </tbody>
          </table>
        </div>
        {needsReason && (
          <div className="admin-review-sensitive">
            <label>
              เหตุผลการเปลี่ยนสิทธิ์
              <textarea
                name="reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
              />
              <small>
                {reason.trim().length < PRIVILEGED_REASON_MIN_LENGTH
                  ? `ระบุเหตุผลอย่างน้อย ${PRIVILEGED_REASON_MIN_LENGTH} ตัวอักษร (ตอนนี้ ${reason.trim().length})`
                  : `อย่างน้อย ${PRIVILEGED_REASON_MIN_LENGTH} ตัวอักษร`}
              </small>
            </label>
            {sensitive && (
              <label>
                พิมพ์ {user.email} เพื่อยืนยัน
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            )}
          </div>
        )}
        <label className="admin-review-check">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
          />
          ตรวจสอบผู้ใช้และผลกระทบแล้ว
        </label>
        {!valid && !pending && (
          <p className="admin-review-block-reason" role="status" aria-live="polite">
            {scopeNeedsTeam && "กรุณาเลือกทีมสำหรับขอบเขตที่เลือก"}
            {!scopeNeedsTeam && !checked && "กรุณายืนยันว่าตรวจสอบผู้ใช้และผลกระทบแล้ว"}
            {!scopeNeedsTeam && checked && needsReason && reason.trim().length < PRIVILEGED_REASON_MIN_LENGTH && `เหตุผลสั้นเกินไป — ต้องมีอย่างน้อย ${PRIVILEGED_REASON_MIN_LENGTH} ตัวอักษร (ตอนนี้ ${reason.trim().length})`}
            {!scopeNeedsTeam && checked && sensitive && email.trim() !== user.email && `กรุณาพิมพ์ ${user.email} ให้ตรงกัน`}
          </p>
        )}
      </div>
      <footer className="admin-review-actions">
        <Button type="button" variant="secondary" onClick={back}>
          กลับไปแก้ไข
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!valid || pending}
          onClick={() => confirm(reason.trim(), email)}
        >
          ยืนยันและบันทึก
        </Button>
      </footer>
    </Dialog>
  );
}
type ManualAssignment = {
  assignmentId: string;
  roleId: string;
  roleCode: string;
  roleName: string;
  capabilityCodes: string[];
};
function manualAssignmentsFrom(
  access: EffectiveGrantSummary[] | null | undefined,
) {
  const found = new Map<string, ManualAssignment>();
  for (const item of access ?? [])
    for (const grant of item.grants)
      for (const source of grant.provenance)
        if (source.source === "manual") {
          const assignment = found.get(source.assignmentId) ?? {
            assignmentId: source.assignmentId,
            roleId: source.roleId,
            roleCode: source.roleCode,
            roleName: source.roleName,
            capabilityCodes: [],
          };
          if (!assignment.capabilityCodes.includes(item.permission))
            assignment.capabilityCodes.push(item.permission);
          found.set(source.assignmentId, assignment);
        }
  return [...found.values()].map((item) => ({
    ...item,
    capabilityCodes: item.capabilityCodes.sort(),
  }));
}
function Drawer({
  user,
  p,
  open,
  setOpen,
  deletion,
}: {
  user: AdminUser;
  p: AdminUserListProps;
  open: boolean;
  setOpen: (v: boolean) => void;
  deletion: { action: (data: FormData) => void; state: AdminActionState; pending: boolean };
}) {
  const {
      positions,
      teams,
      rolePermissions,
      userScopes,
      capabilities,
      positionTeams,
      effectiveAccessByUser,
      effectiveAccessErrorsByUser,
      platformAdminUserIds,
      sessions,
    } = p,
    scopes = userScopes.filter((s) => s.userId === user.id),
    teamsFor = (id: string) =>
      positionTeams.filter((x) => x.positionId === id).map((x) => x.teamId),
    initialScope =
      scopes.find((s) => !s.permissionCode)?.scopeType ??
      positions.find((x) => x.id === user.positionId)?.scopeType ??
      "OWN",
    initialTeams = scopes
      .map((s) => s.selectedTeamId)
      .filter(Boolean) as string[],
    initialOverrides = Object.fromEntries(
      scopes
        .filter((s) => s.permissionCode)
        .map((s) => [s.permissionCode as string, s.scopeType]),
    );
  const [name, setName] = useState(user.displayName ?? ""),
    [email, setEmail] = useState(user.email),
    [employee, setEmployee] = useState(user.employeeCode ?? ""),
    [draftStatus, setStatus] = useState<string | null>(null),
    [positionId, setPosition] = useState(user.positionId ?? ""),
    [teamId, setTeam] = useState(user.teamId ?? ""),
    [scope, setScope] = useState(initialScope),
    [selected, setSelected] = useState(
      initialTeams.length ? initialTeams : teamsFor(user.positionId ?? ""),
    ),
    [overrides, setOverrides] =
      useState<Record<string, string>>(initialOverrides),
    [positionChoice, setPositionChoice] = useState<
      JobTemplateKey | "custom" | ""
    >(""),
    [tab, setTab] = useState("access"),
    [review, setReview] = useState(false),
    [revokeOpen, setRevokeOpen] = useState(false),
    [reason, setReason] = useState(""),
    [confirmEmail, setConfirmEmail] = useState(""),
    [pendingModuleGrants, setPendingModuleGrants] = useState<string[]>([]),
    [pendingModuleRevokes, setPendingModuleRevokes] = useState<
      Record<string, string[]>
    >({});
  const status = draftStatus ?? user.status;
  const [statusState, setUserStatus, changingStatus] = useActionState(setUserStatusAction, initial);
  const [state, save, saving] = useActionState(updateUserAccessAction, initial),
    [transitioning, startTransition] = useTransition(),
    [revokeState, revoke, revoking] = useActionState(
      revokeUserSessionsAction,
      initial,
    ),
    [manualGrantState, grantManual, grantingManual] = useActionState(
      grantManualAccess,
      initial,
    ),
    [manualRevokeState, revokeManual, revokingManual] = useActionState(
      revokeManualAccess,
      initial,
    ),
    [awaitingReviewClose, setAwaitingReviewClose] = useState(false),
    form = useRef<HTMLFormElement>(null),
    position = positions.find((x) => x.id === positionId),
    codes = rolePermissions
      .filter((x) => x.roleId === position?.roleId)
      .map((x) => x.code),
    catalog = new Map(capabilities.map((c) => [c.code, c])),
    access = effectiveAccessByUser[user.id],
    admin = platformAdminUserIds.includes(user.id),
    sessionCount = sessions.find((s) => s.userId === user.id)?.count ?? 0,
    templateForChoice =
      positionChoice && positionChoice !== "custom"
        ? jobTemplatePresets.find((t) => t.key === positionChoice)
        : undefined,
    positionForTemplate = templateForChoice
      ? positions.find((x) => x.code === templateForChoice.key)
      : undefined,
    workPositionCodes = new Set(
      jobTemplatePresets.map((template) => template.key),
    ),
    legacyPositions = positions.filter(
      (item) => !workPositionCodes.has(item.code as JobTemplateKey),
    ),
    currentLegacyPosition = legacyPositions.find(
      (item) => item.id === user.positionId,
    ),
    customNeedsPosition =
      positionChoice === "custom" &&
      !legacyPositions.some((item) => item.id === positionId);
  const values = (saved: boolean) => ({
    displayName: saved ? (user.displayName ?? "") : name,
    email: saved ? user.email : email,
    employeeCode: saved ? (user.employeeCode ?? "") : employee,
    status: (saved ? user.status : status) === "active" ? "เปิดใช้งาน" : "ระงับ",
    positionId: saved ? (user.positionName ?? "") : (position?.name ?? ""),
    teamId: saved
      ? (teams.find((t) => t.id === user.teamId)?.name ?? "")
      : (teams.find((t) => t.id === teamId)?.name ?? ""),
    scopeType: scopeLabel(saved ? initialScope : scope),
    selectedTeamId:
      (saved ? initialScope : scope) === "SELECTED_TEAMS"
        ? teams
            .filter((t) => (saved ? initialTeams : selected).includes(t.id))
            .map((t) => t.name)
        : [],
    ...Object.fromEntries(
      (saved
        ? rolePermissions
            .filter(
              (item) =>
                item.roleId ===
                positions.find((row) => row.id === user.positionId)?.roleId,
            )
            .map((item) => item.code)
        : codes
      ).map((code) => [
        `capScope.${code}`,
        scopeLabel(
          (saved ? initialOverrides : overrides)[code] ??
            (saved ? initialScope : scope),
        ),
      ]),
    ),
  });
  const changes = diffFields(values(true), values(false), {
      displayName: "ชื่อที่แสดง",
      email: "อีเมล",
      employeeCode: "รหัสพนักงาน",
      status: "สถานะบัญชี",
      positionId: "ชุดงาน",
      teamId: "ทีมหลัก",
      scopeType: "ขอบเขตข้อมูล",
      selectedTeamId: "ทีมที่เข้าถึงได้",
      ...Object.fromEntries(
        codes.map((code) => [
          `capScope.${code}`,
          `${catalog.get(code)?.labelTh ?? code} — ขอบเขตข้อมูล`,
        ]),
      ),
    }),
    sensitive =
      admin ||
      position?.code === "platform_admin" ||
      (user.status === "active" && status === "inactive"),
    approved = new Set(
      access
        ?.filter((i) =>
          i.grants.some((g) =>
            g.provenance.some((s) => s.source === "access_request"),
          ),
        )
        .map((i) => i.permission),
    ),
    inherited = new Set(codes),
    modules = Object.entries(
      capabilities.reduce<
        Record<string, { name: string; items: Capability[] }>
      >((a, c) => {
        const g = a[c.moduleId] ?? { name: c.moduleName, items: [] };
        g.items.push(c);
        a[c.moduleId] = g;
        return a;
      }, {}),
    ),
    manualAssignments = manualAssignmentsFrom(access),
    moduleRows = modules.map(([moduleId, group]): {
      moduleId: string; name: string; items: Capability[]; assignments: ManualAssignment[]; fromPosition: boolean; fromRequest: boolean; disabled: boolean; checked: boolean; pendingGrant: boolean; pendingRemoval: boolean
    } => {
      const permissionCodes = group.items.map((item) => item.code),
        assignments = manualAssignments.filter((assignment) =>
          assignment.capabilityCodes.some((code) =>
            permissionCodes.includes(code),
          ),
        ),
        fromPosition = permissionCodes.some((code) => inherited.has(code)),
        fromRequest = permissionCodes.some((code) => approved.has(code)),
        pendingRemoval = Boolean(pendingModuleRevokes[moduleId]),
        manuallyGranted = assignments.length > 0 && !pendingRemoval,
        pendingGrant = pendingModuleGrants.includes(moduleId);
      return {
        moduleId,
        name: group.name,
        items: group.items,
        assignments,
        fromPosition,
        fromRequest,
        disabled: access == null || fromPosition || fromRequest,
        checked: fromPosition || fromRequest || manuallyGranted || pendingGrant,
        pendingGrant,
        pendingRemoval,
      };
    }),
    moduleChanges: ModuleAccessDiff[] = [
      ...pendingModuleGrants.map((moduleId) => ({
        key: `module.grant.${moduleId}`,
        moduleId,
        label:
          moduleRows.find((item) => item.moduleId === moduleId)?.name ??
          moduleId,
        before: "ไม่ได้รับสิทธิ์เฉพาะบุคคล",
        after: "เพิ่มสิทธิ์เฉพาะบุคคล",
      })),
      ...Object.entries(pendingModuleRevokes).map(
        ([moduleId, assignmentIds]) => ({
          key: `module.revoke.${moduleId}`,
          moduleId,
          assignmentIds,
          label:
            moduleRows.find((item) => item.moduleId === moduleId)?.name ??
            moduleId,
          before: "ได้รับสิทธิ์เฉพาะบุคคล",
          after: "ถอดสิทธิ์เฉพาะบุคคล",
        }),
      ),
    ],
    profileDirty = changes.length > 0,
    dirty = profileDirty || moduleChanges.length > 0;
  const actionError = [state, manualGrantState, manualRevokeState]
    .find((result) => result.message && !result.ok)?.message;
  function reset() {
    setName(user.displayName ?? "");
    setEmail(user.email);
    setEmployee(user.employeeCode ?? "");
    setStatus(null);
    setPosition(user.positionId ?? "");
    setTeam(user.teamId ?? "");
    setScope(initialScope);
    setSelected(
      initialTeams.length ? initialTeams : teamsFor(user.positionId ?? ""),
    );
    setOverrides(initialOverrides);
    setPositionChoice("");
    setPendingModuleGrants([]);
    setPendingModuleRevokes({});
  }
  function choosePosition(id: string) {
    const next = positions.find((item) => item.id === id);
    if (!next) return;
    setPosition(id);
    setScope(next.scopeType);
    setSelected(teamsFor(id));
    setOverrides({});
  }
  function choosePositionChoice(choice: JobTemplateKey | "custom") {
    setPositionChoice(choice);
    if (choice === "custom") return;
    const template = jobTemplatePresets.find((item) => item.key === choice),
      next = template
        ? positions.find((item) => item.code === template.key)
        : undefined;
    if (next) choosePosition(next.id);
  }
  function submit(r: string, e: string) {
    startTransition(() => {
      if (profileDirty && form.current) {
        const data = new FormData(form.current);
        data.set("reason", r);
        data.set("confirmEmail", e);
        save(data);
      }
      for (const change of moduleChanges) {
        if (change.assignmentIds) {
          for (const assignmentId of change.assignmentIds) {
            const data = new FormData();
            data.set("assignmentId", assignmentId);
            data.set("reason", r);
            revokeManual(data);
          }
          continue;
        }
        const data = new FormData();
        data.set("userId", user.id);
        data.set("moduleId", change.moduleId);
        data.set("scopeType", "OWN");
        data.set("reason", r);
        grantManual(data);
      }
    });
    setAwaitingReviewClose(true);
  }
  function toggleModule(moduleId: string, checked: boolean) {
    const targetModule = moduleRows.find((item) => item.moduleId === moduleId);
    if (!targetModule || targetModule.disabled) return;
    if (checked) {
      setPendingModuleRevokes((current) => {
        const next = { ...current };
        delete next[moduleId];
        return next;
      });
      if (!targetModule.assignments.length)
        setPendingModuleGrants((current) =>
          current.includes(moduleId) ? current : [...current, moduleId],
        );
      return;
    }
    setPendingModuleGrants((current) =>
      current.filter((id) => id !== moduleId),
    );
    if (targetModule.assignments.length)
      setPendingModuleRevokes((current) => ({
        ...current,
        [moduleId]: targetModule.assignments.map(
          (assignment) => assignment.assignmentId,
        ),
      }));
  }
  function tabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const tabs = Array.from(
        event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
          ':scope > [role="tab"]',
        ) ?? [],
      ),
      current = tabs.indexOf(event.currentTarget);
    let next = current;
    if (event.key === "ArrowRight") next = (current + 1) % tabs.length;
    else if (event.key === "ArrowLeft")
      next = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    const target = tabs[next];
    if (!target) return;
    setTab(target.dataset.tab ?? "access");
    target.focus();
  }

  // Close review dialog only when all actions succeed; keep open on any failure
  useEffect(() => {
    if (!awaitingReviewClose) return;
    // Still in flight — wait for the next tick when actions complete
    if (grantingManual || revokingManual || saving) return;
    const anyFailed =
      (manualGrantState.message && !manualGrantState.ok) ||
      (manualRevokeState.message && !manualRevokeState.ok) ||
      (state?.message && !state.ok);
    if (!anyFailed) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReview(false);
      setPendingModuleGrants([]);
      setPendingModuleRevokes({});
    }
    setAwaitingReviewClose(false);
  }, [
    awaitingReviewClose,
    grantingManual,
    revokingManual,
    saving,
    manualGrantState,
    manualRevokeState,
    state,
  ]);

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) reset();
          setOpen(next);
        }}
        beforeClose={() =>
          !dirty || window.confirm("ข้อมูลยังไม่บันทึก ต้องการละทิ้งหรือไม่")
        }
        busy={saving || transitioning || changingStatus || deletion.pending}
        title={user.displayName ?? user.email}
        description={`${user.email} · ${user.employeeCode ?? "ไม่ระบุรหัสพนักงาน"}`}
        className="admin-user-drawer admin-manage-drawer"
      >
        <div className="admin-user-drawer-status">
          <span
            className={`ui-status ${user.status === "active" ? "ui-status-success" : "ui-status-neutral"}`}
          >
            {user.status === "active" ? "ใช้งาน" : "ระงับ"}
          </span>
          {admin && (
            <span className="ui-status ui-status-warning">ผู้ดูแลระบบสูงสุด</span>
          )}
        </div>
        <div
          className="admin-user-tabs"
          role="tablist"
          aria-label="ส่วนจัดการผู้ใช้"
        >
          <button
            type="button"
            role="tab"
            id={`admin-user-${user.id}-access-tab`}
            aria-controls={`admin-user-${user.id}-access-panel`}
            aria-selected={tab === "access"}
            data-tab="access"
            tabIndex={tab === "access" ? 0 : -1}
            onKeyDown={tabKeyDown}
            onClick={() => setTab("access")}
          >
            ชุดงานและสิทธิ์
          </button>
          <button
            type="button"
            role="tab"
            id={`admin-user-${user.id}-security-tab`}
            aria-controls={`admin-user-${user.id}-security-panel`}
            aria-selected={tab === "security"}
            data-tab="security"
            tabIndex={tab === "security" ? 0 : -1}
            onKeyDown={tabKeyDown}
            onClick={() => setTab("security")}
          >
            บัญชีและเซสชัน
          </button>
        </div>
        <div className="admin-drawer-scroll" {...{
          onCancel: (event: React.SyntheticEvent) => event.stopPropagation(),
          onClose: (event: React.SyntheticEvent) => event.stopPropagation(),
        }}>
        <form
          ref={form}
          id={`admin-user-edit-${user.id}`}
          className="admin-user-drawer-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (
              !customNeedsPosition &&
              dirty &&
              e.currentTarget.reportValidity()
            )
              setReview(true);
          }}
        >
          <input type="hidden" name="userId" value={user.id} />
          <section
            role="tabpanel"
            id={`admin-user-${user.id}-access-panel`}
            aria-labelledby={`admin-user-${user.id}-access-tab`}
            hidden={tab !== "access"}
            className="admin-user-drawer-body"
          >
            <div className="admin-user-section-title">
              <b>1</b>
              <div>
                <h3>เลือกตำแหน่งที่ตรงกับหน้าที่</h3>
                <p>ตำแหน่ง = สิทธิ์ตามหน้าที่ · ทีมหลัก = ขอบเขตข้อมูล</p>
              </div>
            </div>
            <div className="admin-user-form-grid">
              <fieldset className="admin-position-choice">
                <legend>ตำแหน่ง</legend>
                <div className="admin-position-choice-list">
                  {positionChoices.map((choice) => (
                    <label key={choice.value}>
                      <input
                        type="radio"
                        name="positionChoice"
                        value={choice.value}
                        checked={positionChoice === choice.value}
                        onChange={() => choosePositionChoice(choice.value)}
                        aria-label={choice.label}
                      />
                      <span className="admin-position-choice-copy">
                        <strong>{choice.label}</strong>
                        <small>{choice.description}</small>
                      </span>
                      <span
                        className="admin-position-choice-check"
                        aria-hidden="true"
                      >
                        ✓
                      </span>
                    </label>
                  ))}
                  {positionChoice === "custom" && (
                    <label className="admin-custom-position">
                      ตำแหน่งกำหนดเอง / ตำแหน่งเดิม
                      <select
                        aria-label="ตำแหน่งกำหนดเองหรือเดิม"
                        value={
                          legacyPositions.some((item) => item.id === positionId)
                            ? positionId
                            : ""
                        }
                        onChange={(event) => choosePosition(event.target.value)}
                      >
                        {!legacyPositions.some(
                          (item) => item.id === positionId,
                        ) && <option value="">เลือกตำแหน่งกำหนดเอง</option>}
                        {legacyPositions.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                      <small>รายการเดิมสำหรับกรณีพิเศษเท่านั้น</small>
                      {customNeedsPosition && (
                        <p
                          className="admin-user-note admin-user-note-warning"
                          role="status"
                        >
                          เลือกตําแหน่งเดิมก่อนจึงจะบันทึกได้
                        </p>
                      )}
                    </label>
                  )}
                </div>
                {currentLegacyPosition && positionChoice === "" && (
                  <p className="admin-current-position">
                    ตำแหน่งปัจจุบัน: <strong>{currentLegacyPosition.name}</strong> ·
                    เลือก “กำหนดเอง” หากต้องการใช้ตำแหน่งเดิมต่อ
                  </p>
                )}
                {templateForChoice ? (
                  !positionForTemplate ? (
                    <p
                      className="admin-user-note admin-user-note-warning"
                      role="status"
                    >
                      ยังไม่มีตำแหน่งที่ผูกกับตัวเลือกนี้ —
                      กรุณาให้ผู้ดูแลระบบติดตั้งตำแหน่งก่อนกำหนดให้ผู้ใช้
                    </p>
                  ) : positionForTemplate.scopeType !==
                    templateForChoice.defaultScopeType ? (
                    <p
                      className="admin-user-note admin-user-note-warning"
                      role="status"
                    >
                      ตำแหน่งนี้มีขอบเขตต่างจากค่าเริ่มต้นของตัวเลือก —
                      ระบบจะใช้ขอบเขตของตำแหน่งที่เลือก
                    </p>
                  ) : null
                ) : null}
              </fieldset>
              <input type="hidden" name="positionId" value={positionId} />
              <label>
                ทีมหลัก
                <select
                  name="teamId"
                  value={teamId}
                  onChange={(e) => setTeam(e.target.value)}
                >
                  <option value="">ไม่กำหนดทีม</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="admin-user-section-title">
              <b>2</b>
              <div>
                <h3>เข้าถึงโมดูลใดได้บ้าง</h3>
                <p>
                  สิทธิ์จากตำแหน่งและคำขออนุมัติอ่านอย่างเดียว
                  ส่วนสิทธิ์เฉพาะบุคคลเพิ่มหรือถอดได้หลังทบทวน
                </p>
              </div>
            </div>
            <div className="admin-module-access-list">
              {moduleRows.map((module) => (
                <label
                  className="admin-module-access-item"
                  key={module.moduleId}
                  data-pending={
                    module.pendingGrant || module.pendingRemoval || undefined
                  }
                >
                  <input
                    type="checkbox"
                    name="moduleAccess"
                    value={module.moduleId}
                    checked={module.checked}
                    disabled={module.disabled}
                    onChange={(event) =>
                      toggleModule(module.moduleId, event.target.checked)
                    }
                  />
                  <span className="admin-module-access-detail">
                    <strong>{module.name}</strong>
                    <small>
                      {module.items.map((item) => item.labelTh).join(", ")}
                    </small>
                    <span className="admin-source-list">
                      {module.fromPosition && (
                        <span className="admin-source admin-source-position">
                          มาจากชุดงาน
                        </span>
                      )}
                      {module.assignments.length > 0 &&
                        !module.pendingRemoval && (
                          <span className="admin-source admin-source-manual">
                            เพิ่มเฉพาะบุคคล
                          </span>
                        )}
                      {module.fromRequest && (
                        <span className="admin-source admin-source-access_request">
                          คำขอที่อนุมัติ
                        </span>
                      )}
                      {module.pendingGrant && (
                        <span className="admin-source admin-source-manual">
                          รอเพิ่มเมื่อบันทึก
                        </span>
                      )}
                      {module.pendingRemoval && (
                        <span className="admin-source">รอถอดเมื่อบันทึก</span>
                      )}
                    </span>
                    {(module.fromPosition || module.fromRequest) && (
                      <small className="admin-module-access-locked">
                        แก้ที่นี่ไม่ได้ (
                        {[
                          module.fromPosition ? "มาจากชุดงาน" : "",
                          module.fromRequest ? "คำขอที่อนุมัติ" : "",
                        ]
                          .filter(Boolean)
                          .join("/")}
                        )
                      </small>
                    )}
                  </span>
                </label>
              ))}
            </div>
            <Result state={manualGrantState} />
            <Result state={manualRevokeState} />
            <div className="admin-user-scope">
              <label>
                ขอบเขตข้อมูล
                <select
                  name="scopeType"
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                >
                  <option value="OWN">เฉพาะงานของผู้ใช้</option>
                  <option value="TEAM">ทีมหลักของผู้ใช้</option>
                  <option value="SELECTED_TEAMS">เฉพาะทีมที่เลือก</option>
                  <option value="ALL">ทุกข้อมูลในระบบ</option>
                </select>
              </label>
              {scope === "SELECTED_TEAMS" && (
                <fieldset className="admin-team-picker">
                  <legend>ทีมที่เข้าถึงได้</legend>
                  {teams.map((t) => (
                    <label key={t.id}>
                      <input
                        type="checkbox"
                        name="selectedTeamId"
                        value={t.id}
                        checked={selected.includes(t.id)}
                        onChange={(e) =>
                          setSelected((v) =>
                            e.target.checked
                              ? [...v, t.id]
                              : v.filter((x) => x !== t.id),
                          )
                        }
                      />
                      {t.name}
                    </label>
                  ))}
                </fieldset>
              )}
            </div>
            {codes.length > 0 && (
              <details className="admin-capability-scopes">
                <summary>ปรับขอบเขตเฉพาะสิทธิ์</summary>
                <div className="admin-scope-list">
                  {codes.map((code) => (
                    <label key={code}>
                      {catalog.get(code)?.labelTh ?? code}
                      <select
                        name={`capScope.${code}`}
                        value={overrides[code] ?? "DEFAULT"}
                        onChange={(e) =>
                          setOverrides((v) => ({
                            ...v,
                            [code]: e.target.value,
                          }))
                        }
                      >
                        <option value="DEFAULT">ใช้ขอบเขตชุดงาน</option>
                        {(
                          catalog.get(code)?.allowedScopes ?? [
                            "OWN",
                            "TEAM",
                            "SELECTED_TEAMS",
                            "ALL",
                          ]
                        ).map((s) => (
                          <option key={s} value={s}>
                            {scopeLabel(s)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </details>
            )}
            <Effective
              access={access}
              error={effectiveAccessErrorsByUser[user.id]}
              admin={admin}
              capabilities={capabilities}
              teams={teams}
            />
            <details className="admin-user-advanced">
              <summary>ขั้นสูง · บทบาทและรหัสสิทธิ์</summary>
              <p>
                <code>{position?.code}</code> ·{" "}
                <code>{position?.roleName}</code>
              </p>
              <ul>
                {codes.map((c) => (
                  <li key={c}>
                    <code>{c}</code>
                  </li>
                ))}
              </ul>
            </details>
            <fieldset className="admin-account-fields">
              <legend>บัญชีและสังกัด</legend>
              <label>
                ชื่อที่แสดง
                <input
                  name="displayName"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </label>
              <label>
                อีเมล
                <input
                  name="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </label>
              <label>
                รหัสพนักงาน
                <input
                  name="employeeCode"
                  value={employee}
                  onChange={(e) => setEmployee(e.target.value)}
                />
              </label>
              <label>
                สถานะบัญชี
                <select
                  name="status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="active">เปิดใช้งาน</option>
                  <option value="inactive">ระงับการใช้งาน</option>
                </select>
              </label>
            </fieldset>
          </section>
          <section
            role="tabpanel"
            id={`admin-user-${user.id}-security-panel`}
            aria-labelledby={`admin-user-${user.id}-security-tab`}
            hidden={tab !== "security"}
            className="admin-user-drawer-body"
          >
            <div className="admin-security-summary">
              <h3>เซสชันที่กำลังใช้งาน</h3>
              <span className="ui-status ui-status-neutral">
                {sessionCount} เซสชัน
              </span>
            </div>
            <p>เพิกถอนแล้วผู้ใช้ต้องเข้าสู่ระบบใหม่ โดยสิทธิ์ไม่เปลี่ยน</p>
            <Button
              type="button"
              variant="danger"
              onClick={() => setRevokeOpen(true)}
              disabled={!sessionCount}
            >
              เพิกถอนทุกเซสชัน…
            </Button>
            <Result state={revokeState} />
          </section>
          <Result state={state} />
        </form>
        {open && p.canManageUsers && tab === "security" && (
          <section className="admin-drawer-section">
            <h3>จัดการสถานะบัญชี</h3>
            <AdminActionForm action={setUserStatus} confirmation={user.status === "active" ? {
              title: "ปิดใช้งานบัญชี",
              consequence: `บัญชี ${user.email} จะเข้าใช้งานไม่ได้และทุกเซสชันจะถูกยกเลิก`,
              label: "ปิดใช้งานบัญชี",
            } : undefined}>
              <input type="hidden" name="userId" value={user.id} />
              <input type="hidden" name="status" value={user.status === "active" ? "inactive" : "active"} />
              <Button type="submit" variant="secondary" disabled={changingStatus}>
                {user.status === "active" ? "ปิดใช้งานบัญชี" : "เปิดใช้งานอีกครั้ง"}
              </Button>
            </AdminActionForm>
            <Result state={statusState} />
          </section>
        )}
        {open && p.canManageUsers && (
          <AdminPermanentDelete action={deletion.action} pending={deletion.pending} field="userId" targetId={user.id}
            confirmValue={user.email} title="ลบบัญชีถาวร"
            consequence={`บัญชี ${user.email} จะถูกลบและกู้คืนไม่ได้ ประวัติ audit ${p.auditActorCountByUser[user.id] ?? 0} รายการจะไม่ระบุชื่อผู้ทำ หากมีประวัติงานอ้างอิง ระบบจะไม่ลบและแนะนำให้ปิดใช้งานแทน`}>
            <Result state={deletion.state} />
          </AdminPermanentDelete>
        )}
        </div>
          <footer className="admin-user-drawer-footer admin-drawer-footer">
            <span>
              {dirty ? "มีการเปลี่ยนแปลงที่ยังไม่บันทึก" : "ยังไม่มีการเปลี่ยนแปลง"}
            </span>
            <div>
              <Button
                type="button"
                variant="ghost"
                onClick={reset}
                disabled={!dirty}
              >
                คืนค่าเดิม
              </Button>
              <Button
                type="submit"
                form={`admin-user-edit-${user.id}`}
                variant="primary"
                disabled={
                  !dirty ||
                  customNeedsPosition ||
                  (scope === "TEAM" && !teamId) ||
                  (scope === "SELECTED_TEAMS" && !selected.length)
                }
              >
                ทบทวนก่อนบันทึก
              </Button>
            </div>
          </footer>
      </Dialog>
      <Review
        open={review}
        user={user}
        changes={changes}
        moduleChanges={moduleChanges}
        sensitive={sensitive}
        pending={saving || grantingManual || revokingManual || transitioning}
        back={() => setReview(false)}
        confirm={submit}
        scope={scope}
        teamId={teamId}
        selected={selected}
        error={actionError}
      />
      <Dialog
        open={revokeOpen}
        onOpenChange={setRevokeOpen}
        busy={revoking}
        title="เพิกถอนทุกเซสชัน?"
        description={user.email}
        size="compact"
      >
        <form action={revoke}>
          <input type="hidden" name="userId" value={user.id} />
          <label>
            เหตุผล
            <textarea
              name="reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-describedby={`revoke-reason-hint-${user.id}`}
            />
            <small id={`revoke-reason-hint-${user.id}`}>
              ระบุเหตุผลอย่างน้อย {PRIVILEGED_REASON_MIN_LENGTH} ตัวอักษร
            </small>
          </label>
          <label>
            พิมพ์ {user.email}
            <input
              name="confirmEmail"
              value={confirmEmail}
              onChange={(e) => setConfirmEmail(e.target.value)}
            />
          </label>
          <footer>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setRevokeOpen(false)}
            >
              ยกเลิก
            </Button>
            <Button
              type="submit"
              variant="danger"
              disabled={
                reason.trim().length < PRIVILEGED_REASON_MIN_LENGTH ||
                confirmEmail !== user.email
              }
            >
              ยืนยันเพิกถอน
            </Button>
          </footer>
        </form>
      </Dialog>
    </>
  );
}
export function AdminUserList(p: AdminUserListProps) {
  const pathname = typeof window === "undefined" ? "/admin/users" : window.location.pathname;
  const searchKey = typeof window === "undefined" ? "" : window.location.search.slice(1);
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState("all"),
    [selected, setSelected] = useState<string | null>(p.selectedUserId ?? null),
    [open, setOpen] = useState(Boolean(p.selectedUserId));
  const closeUser = () => {
    setOpen(false);
    const params = new URLSearchParams(searchKey);
    params.delete("userId");
    window.history.replaceState(null, "", `${pathname}${params.size ? `?${params}` : ""}`);
  };
  const [createState, createUser, creating] = useActionState(createUserAction, initial);
  const [permanentDeleteState, deleteUserPermanently, deletingUser] = useActionState<AdminActionState & { targetId?: FormDataEntryValue | null }, FormData>(
    async (previous, data) => ({
      ...await deleteUserPermanentlyAction(previous, data), targetId: data.get("userId"),
    }), initial,
  );
  const visible = useMemo(
      () => filterAdminUsers(p.users, p.teams, query, status),
      [p.users, p.teams, query, status],
    ),
    user = p.users.find((u) => u.id === selected);
  return (
    <div className="admin-workspace" data-admin-surface="users">
      <section className="admin-panel admin-users admin-user-list-panel">
        <header>
          <div className="admin-panel-title">
            <h2>ผู้ใช้ในระบบ</h2>
            <span className="admin-status-badge admin-status-neutral">
              {p.users.length} บัญชี
            </span>
            <p>เลือกคน กำหนดงานที่รับผิดชอบ แล้วทบทวนสิทธิ์ก่อนบันทึก</p>
          </div>
          {p.canManageUsers && <details className="admin-create-disclosure admin-user-create"><summary>เพิ่มผู้ใช้</summary><AdminActionForm action={createUser} resetOnSuccess={createState.ok} className="admin-form admin-create-row"><label>ชื่อที่แสดง<input name="displayName" required minLength={2} /></label><label>อีเมล<input name="email" type="email" required /></label><label>รหัสพนักงาน<input name="employeeCode" /></label><label>ตําแหน่ง<select name="positionId" required><option value="">เลือกตําแหน่ง</option>{p.positions.map((position) => <option key={position.id} value={position.id}>{position.name} · {position.roleName}</option>)}</select></label><label>ทีมหลัก<select name="teamId"><option value="">ไม่กําหนดทีม</option>{p.teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label><label>รหัสผ่านชั่วคราว<input name="password" type="password" minLength={12} autoComplete="new-password" required /></label><label>เหตุผล เมื่อเพิ่มผู้ดูแลระบบสูงสุด<input name="reason" maxLength={500} /></label><label>ยืนยันอีเมล เมื่อเพิ่มผู้ดูแลระบบสูงสุด<input name="confirmEmail" type="email" maxLength={254} /></label><Button type="submit" variant="primary" disabled={creating || !p.positions.length}>{creating ? "กําลังเพิ่ม…" : "เพิ่มผู้ใช้"}</Button><Result state={createState} /></AdminActionForm></details>}
        </header>
        <div className="admin-user-list-toolbar">
          <label>
            ค้นหาผู้ใช้
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ชื่อ อีเมล รหัสพนักงาน ตำแหน่ง หรือทีม"
            />
          </label>
          <label>
            สถานะบัญชี
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">ทุกสถานะ</option>
              <option value="active">ใช้งาน</option>
              <option value="inactive">ระงับ</option>
            </select>
          </label>
        </div>
        {visible.length ? (
          <div
            className="admin-table-wrap admin-compact-table-wrap"
            role="region"
            aria-label="รายชื่อผู้ใช้"
          >
            <table className="admin-compact-table">
              <colgroup><col /><col /><col /><col /></colgroup>
              <thead>
                <tr>
                  <th scope="col">ผู้ใช้</th>
                  <th scope="col">ชุดงาน / ทีมหลัก</th>
                  <th scope="col">สถานะ</th>
                  <th scope="col">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <strong className="admin-table-text" title={u.displayName ?? undefined}>{u.displayName ?? "ไม่ระบุชื่อ"}</strong>
                      <small className="admin-table-text" title={u.email}>{u.email}</small>
                      <small className="admin-table-text" title={u.employeeCode ?? undefined}>{u.employeeCode ?? "—"}</small>
                    </td>
                    <td>
                      <strong className="admin-table-text" title={u.positionName ?? undefined}>{u.positionName ?? "ยังไม่กำหนด"}</strong>
                      <small className="admin-table-text" title={p.teams.find((t) => t.id === u.teamId)?.name}>
                        {p.teams.find((t) => t.id === u.teamId)?.name ??
                          "ไม่กำหนดทีม"}
                      </small>
                    </td>
                    <td>
                      <span
                        className={`ui-status ${u.status === "active" ? "ui-status-success" : "ui-status-neutral"}`}
                      >
                        {u.status === "active" ? "ใช้งาน" : "ระงับ"}
                      </span>
                    </td>
                    <td>
                      {p.canManageUsers ? (
                        <Button
                          type="button"
                          variant="secondary"
                          aria-label={`จัดการสิทธิ์ ${u.displayName ?? u.email}`}
                          aria-haspopup="dialog"
                          onClick={() => {
                            setSelected(u.id);
                            const params = new URLSearchParams(searchKey);
                            params.set("userId", u.id);
                            window.history.pushState(null, "", `${pathname}?${params}`);
                            setOpen(true);
                          }}
                        >
                          จัดการ
                        </Button>
                      ) : (
                        "ดูข้อมูลเท่านั้น"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-user-empty">
            <h3>ไม่พบผู้ใช้ที่ตรงกับการค้นหา</h3>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setQuery("");
                setStatus("all");
              }}
            >
              ล้างตัวกรอง
            </Button>
          </div>
        )}
        {(!open || !user) && <Result state={permanentDeleteState} />}
        <footer className="admin-user-list-footer">
          <span>
            แสดง {visible.length} จาก {p.users.length} บัญชี
          </span>
          <Link href="/admin">เปิดการตั้งค่าขั้นสูง</Link>
        </footer>
      </section>
      {user && (
        <Drawer key={user.id} user={user} p={p} open={open} setOpen={(next) => { if (!next) closeUser(); else setOpen(true); }}
          deletion={{ action: deleteUserPermanently, state: permanentDeleteState.targetId === user.id ? permanentDeleteState : initial, pending: deletingUser }} />
      )}
    </div>
  );
}
