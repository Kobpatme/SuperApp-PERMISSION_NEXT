import type { DataScopeType } from "@/lib/authorization";
import { findJobTemplatePreset, jobTemplateScopes, type JobTemplateKey } from "@/lib/job-template-presets";

/**
 * Server-side containment rules for Core administration.
 *
 * The RBAC model deliberately lets `platform_admin` bypass capability checks.
 * Everything else must stay inside the actor's own effective capabilities and
 * data scopes: an administrator may hand out only what they already hold, and may
 * never widen their own access. These predicates are pure so the policy can be
 * tested without a database; the server actions load the rows and call them.
 */

export const PLATFORM_ADMIN_ROLE_CODE = "platform_admin";

export type PrivilegeActor = {
  userId: string;
  isPlatformAdmin: boolean;
  /** Capability codes the actor holds through active role assignments. */
  capabilities: readonly string[];
  /** Widest data scope the actor holds for each capability. */
  scopesByCapability?: Readonly<Record<string, DataScopeType>>;
  /** Resolved SELECTED_TEAMS membership per capability from active grants. */
  selectedTeamIdsByCapability?: Readonly<Record<string, readonly string[]>>;
  /** Teams in the actor's current identity context (primary and delegated memberships). */
  teamIds?: readonly string[];
};

export type PrivilegeTarget = {
  userId: string;
  email: string;
  isPlatformAdmin: boolean;
  capabilities: readonly string[];
};

export type GuardFailure = { code: string; message: string };

const scopeRanks: Record<DataScopeType, number> = { OWN: 0, TEAM: 1, SELECTED_TEAMS: 2, ALL: 3 };
const scopeLabelsTh: Record<DataScopeType, string> = {
  OWN: "เฉพาะของตนเอง (OWN)",
  TEAM: "ทีมหลัก (TEAM)",
  SELECTED_TEAMS: "หลายทีมที่เลือก (SELECTED_TEAMS)",
  ALL: "ทุกข้อมูล (ALL)",
};

export function scopeRank(scope: DataScopeType) {
  return scopeRanks[scope];
}

export function scopeLabelTh(scope: DataScopeType) {
  return scopeLabelsTh[scope];
}

/** Collapses raw grants into the widest scope held per capability. */
export function scopesByCapability(grants: ReadonlyArray<{ permission: string; scope: DataScopeType }>) {
  const result: Record<string, DataScopeType> = {};
  for (const grant of grants) {
    const current = result[grant.permission];
    if (!current || scopeRank(grant.scope) > scopeRank(current)) result[grant.permission] = grant.scope;
  }
  return result;
}

export function selectedTeamIdsByCapability(
  grants: ReadonlyArray<{ permission: string; scope: DataScopeType; selectedTeamId?: string }>,
) {
  const result: Record<string, string[]> = {};
  for (const grant of grants) {
    if (grant.scope !== "SELECTED_TEAMS" || !grant.selectedTeamId) continue;
    const ids = result[grant.permission] ?? (result[grant.permission] = []);
    if (!ids.includes(grant.selectedTeamId)) ids.push(grant.selectedTeamId);
  }
  for (const ids of Object.values(result)) ids.sort();
  return result;
}

export function capabilityCodes(grants: ReadonlyArray<{ permission: string }>) {
  return [...new Set(grants.map((grant) => grant.permission))];
}

export function missingCapabilities(held: readonly string[], required: readonly string[]) {
  const owned = new Set(held);
  return [...new Set(required)].filter((code) => !owned.has(code));
}

function formatCodes(codes: readonly string[]) {
  const shown = codes.slice(0, 3).join(", ");
  return codes.length > 3 ? `${shown} และอีก ${codes.length - 3} รายการ` : shown;
}

/**
 * An actor may assign only a role whose capability set is a subset of their own,
 * and only a platform_admin may hand out the platform_admin role.
 */
export function roleAssignmentDenial(input: {
  actor: PrivilegeActor;
  roleCode: string;
  roleCapabilities: readonly string[];
}): GuardFailure | null {
  const { actor, roleCode, roleCapabilities } = input;
  if (roleCode === PLATFORM_ADMIN_ROLE_CODE && !actor.isPlatformAdmin) {
    return { code: "PLATFORM_ADMIN_ROLE_FORBIDDEN", message: "มอบบทบาทผู้ดูแลระบบสูงสุด (platform_admin) ได้เฉพาะผู้ดูแลระบบสูงสุดเท่านั้น" };
  }
  if (actor.isPlatformAdmin) return null;
  const missing = missingCapabilities(actor.capabilities, roleCapabilities);
  if (missing.length) {
    return { code: "ROLE_NOT_CONTAINED", message: `มอบบทบาทนี้ไม่ได้ เพราะบทบาทมีความสามารถที่คุณไม่มี: ${formatCodes(missing)}` };
  }
  return null;
}

export type NextAccess = {
  isPlatformAdmin: boolean;
  capabilities: readonly string[];
  /** Scope requested per capability; omitted capabilities use `defaultScope`. */
  scopesByCapability?: Readonly<Record<string, DataScopeType>>;
  selectedTeamIdsByCapability?: Readonly<Record<string, readonly string[]>>;
  teamIdsByCapability?: Readonly<Record<string, readonly string[]>>;
  defaultScope?: DataScopeType;
};

/**
 * Self-service change of one's own access may only shrink it. Widening a single
 * capability's scope is an escalation even when the capability itself is already
 * held, so scopes are compared per capability rather than at their widest value.
 */
export function selfAccessChangeDenial(input: { actor: PrivilegeActor; next: NextAccess }): GuardFailure | null {
  const { actor, next } = input;
  if (actor.isPlatformAdmin) return null;
  if (next.isPlatformAdmin) {
    return { code: "SELF_PLATFORM_ADMIN", message: "ยกระดับสิทธิ์ของตนเองเป็นผู้ดูแลระบบสูงสุด (platform_admin) ไม่ได้" };
  }
  const added = missingCapabilities(actor.capabilities, next.capabilities);
  if (added.length) {
    return { code: "SELF_CAPABILITY_ESCALATION", message: `เปลี่ยนสิทธิ์ของตนเองให้สูงขึ้นไม่ได้ (เพิ่มความสามารถ: ${formatCodes(added)})` };
  }
  const widened = scopeEscalations(actor, { capabilities: next.capabilities, scopesByCapability: next.scopesByCapability,
    selectedTeamIdsByCapability: next.selectedTeamIdsByCapability, teamIdsByCapability: next.teamIdsByCapability,
    defaultScope: next.defaultScope });
  if (widened.length) {
    return { code: "SELF_SCOPE_ESCALATION", message: `ขยายขอบเขตข้อมูลของตนเองเกินกว่าที่มีอยู่ไม่ได้: ${formatCodes(widened)}` };
  }
  return null;
}

/** Capability codes whose requested scope rank exceeds the actor's own scope for that capability. */
export function scopeEscalations(
  actor: PrivilegeActor,
  requested: { capabilities: readonly string[]; scopesByCapability?: Readonly<Record<string, DataScopeType>>;
    selectedTeamIdsByCapability?: Readonly<Record<string, readonly string[]>>;
    teamIdsByCapability?: Readonly<Record<string, readonly string[]>>; defaultScope?: DataScopeType },
) {
  if (actor.isPlatformAdmin) return [];
  const actorScopes = actor.scopesByCapability ?? {};
  return requested.capabilities.filter((code) => {
    const requestedScope = requested.scopesByCapability?.[code] ?? requested.defaultScope;
    if (!requestedScope) return false;
    const actorScope = actorScopes[code];
    if (!actorScope) return scopeRank(requestedScope) > scopeRank("OWN");
    if (scopeRank(requestedScope) > scopeRank(actorScope)) return true;
    if (requestedScope === "TEAM") {
      const requestedIds = requested.teamIdsByCapability?.[code];
      if (!requestedIds?.length) return true;
      if (actorScope === "ALL") return false;
      const actorIds = new Set(actorScope === "SELECTED_TEAMS"
        ? actor.selectedTeamIdsByCapability?.[code] ?? []
        : actor.teamIds ?? []);
      return requestedIds.some((id) => !actorIds.has(id));
    }
    if (requestedScope !== "SELECTED_TEAMS" || actorScope === "ALL") return false;
    const requestedIds = requested.selectedTeamIdsByCapability?.[code] ?? [];
    const actorIds = new Set(actor.selectedTeamIdsByCapability?.[code] ?? []);
    return requestedIds.length === 0 || requestedIds.some((id) => !actorIds.has(id));
  });
}

export function jobTemplateAssignmentDenial(input: {
  actor: PrivilegeActor;
  templateKey: JobTemplateKey;
  teamId?: string;
  selectedTeamIds: readonly string[];
}): GuardFailure | null {
  const template = findJobTemplatePreset(input.templateKey);
  if (!template) return { code: "JOB_TEMPLATE_NOT_FOUND", message: "ไม่พบชุดงานมาตรฐานที่เลือก" };
  const capabilities = template.capabilities.map((grant) => grant.code);
  const capabilityDenial = roleAssignmentDenial({ actor: input.actor, roleCode: template.roleCode, roleCapabilities: capabilities });
  if (capabilityDenial) return capabilityDenial;
  const scopes = jobTemplateScopes(template);
  const selectedTeamIdsByCapability = Object.fromEntries(template.capabilities
    .filter((grant) => grant.scopeType === "SELECTED_TEAMS")
    .map((grant) => [grant.code, [...input.selectedTeamIds]]));
  const teamIdsByCapability = Object.fromEntries(template.capabilities
    .filter((grant) => grant.scopeType === "TEAM")
    .map((grant) => [grant.code, input.teamId ? [input.teamId] : []]));
  return scopeContainmentDenial({
    actor: input.actor,
    capabilities,
    scopesByCapability: scopes,
    selectedTeamIdsByCapability,
    teamIdsByCapability,
    defaultScope: template.defaultScopeType,
  });
}

/** Containment for grants made to someone else, including selected-team sets. */
export function scopeContainmentDenial(input: {
  actor: PrivilegeActor;
  capabilities: readonly string[];
  scopesByCapability?: Readonly<Record<string, DataScopeType>>;
  selectedTeamIdsByCapability?: Readonly<Record<string, readonly string[]>>;
  teamIdsByCapability?: Readonly<Record<string, readonly string[]>>;
  defaultScope?: DataScopeType;
}): GuardFailure | null {
  const widened = scopeEscalations(input.actor, { capabilities: input.capabilities, scopesByCapability: input.scopesByCapability,
    selectedTeamIdsByCapability: input.selectedTeamIdsByCapability, teamIdsByCapability: input.teamIdsByCapability,
    defaultScope: input.defaultScope });
  if (!widened.length) return null;
  const first = widened[0];
  const requestedScope = input.scopesByCapability?.[first] ?? input.defaultScope ?? "OWN";
  if (requestedScope === "TEAM") {
    return { code: "TEAM_NOT_CONTAINED",
      message: "กำหนดทีมหลักนี้ไม่ได้ เพราะเป็นทีมนอกขอบเขตที่บัญชีของคุณได้รับอนุญาต" };
  }
  if (requestedScope === "SELECTED_TEAMS" && input.actor.scopesByCapability?.[first] === "SELECTED_TEAMS") {
    const actorIds = new Set(input.actor.selectedTeamIdsByCapability?.[first] ?? []);
    const extra = (input.selectedTeamIdsByCapability?.[first] ?? []).filter((id) => !actorIds.has(id));
    return { code: "SELECTED_TEAMS_NOT_CONTAINED",
      message: `ให้ขอบเขตทีมที่เลือกไม่ได้ เพราะมีทีมที่อยู่นอกสิทธิ์ของคุณ: ${formatCodes(extra.length ? extra : ["ไม่พบทีมที่อนุญาต"])}` };
  }
  return {
    code: "SCOPE_NOT_CONTAINED",
    message: `ให้ขอบเขตข้อมูล ${scopeLabelTh(requestedScope)} ไม่ได้ เพราะคุณเองไม่มีขอบเขตระดับนั้น`,
  };
}

export type PrivilegedOperation =
  | "grant_platform_admin"
  | "revoke_platform_admin"
  | "admin_access_change"
  | "admin_password_reset"
  | "admin_session_revoke";

export type PrivilegedOperationInput = {
  operation: PrivilegedOperation;
  actorUserId: string;
  actorIsPlatformAdmin: boolean;
  targetUserId: string;
  targetEmail: string;
  targetIsPlatformAdmin: boolean;
  /**
   * Typed confirmation from the form. It must equal `targetEmail`; there is no
   * checkbox shortcut, because a single click is not a deliberate act.
   */
  confirmEmail?: string | null;
  /**
   * What `targetEmail`/`confirmEmail` hold. Position-level changes have no
   * account to name, so the operator retypes the position code instead.
   */
  confirmationTarget?: "email" | "position_code";
  /** Mandatory free-text justification, recorded in audit metadata. */
  reason?: string | null;
};

export const PRIVILEGED_REASON_MIN_LENGTH = 10;

/** Operations that act on administrators always need an explicit, confirmed, explained intent. */
export function isPrivilegedOperation(input: { operation: PrivilegedOperation; targetIsPlatformAdmin: boolean }) {
  return input.operation === "grant_platform_admin" || input.operation === "revoke_platform_admin" || input.targetIsPlatformAdmin;
}

function normalizedEmail(value: string | null | undefined) {
  return String(value ?? "").trim().toLocaleLowerCase("en-US");
}

function normalizedReason(value: string | null | undefined) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

export function privilegedReason(value: string | null | undefined) {
  return normalizedReason(value).slice(0, 500);
}

export function privilegedOperationDenial(input: PrivilegedOperationInput): GuardFailure | null {
  if (!isPrivilegedOperation(input)) return null;
  if (!input.actorIsPlatformAdmin) {
    return { code: "PRIVILEGED_ACTOR_REQUIRED", message: "การเปลี่ยนแปลงบัญชีผู้ดูแลระบบสูงสุดต้องดำเนินการโดยผู้ดูแลระบบสูงสุดเท่านั้น" };
  }
  if (input.targetUserId === input.actorUserId) {
    return { code: "PRIVILEGED_SELF_TARGET", message: "ดำเนินการนี้กับบัญชีของตนเองไม่ได้ กรุณาใช้หน้าตั้งค่าบัญชีของตนเอง" };
  }
  const expected = normalizedEmail(input.targetEmail);
  const typed = normalizedEmail(input.confirmEmail);
  if (expected === "" || typed !== expected) {
    return {
      code: "PRIVILEGED_CONFIRM_REQUIRED",
      message: input.confirmationTarget === "position_code"
        ? "ต้องยืนยันการเปลี่ยนตำแหน่งระดับผู้ดูแลระบบ โดยพิมพ์รหัสตำแหน่งให้ตรงกันทุกตัวอักษร"
        : "ต้องยืนยันการจัดการบัญชีผู้ดูแลระบบ โดยพิมพ์อีเมลของบัญชีเป้าหมายให้ตรงกัน",
    };
  }
  if (normalizedReason(input.reason).length < PRIVILEGED_REASON_MIN_LENGTH) {
    return { code: "PRIVILEGED_REASON_REQUIRED", message: `ต้องระบุเหตุผลอย่างน้อย ${PRIVILEGED_REASON_MIN_LENGTH} ตัวอักษรสำหรับการจัดการบัญชีผู้ดูแลระบบ` };
  }
  return null;
}

/**
 * Resetting a password is the shortest path to becoming another account, so it
 * is limited to accounts the actor could already fully contain, never to
 * oneself, and to administrators only through the privileged-operation guard.
 */
export function passwordResetDenial(input: {
  actor: PrivilegeActor;
  target: PrivilegeTarget;
  confirmEmail?: string | null;
  reason?: string | null;
}): GuardFailure | null {
  const { actor, target } = input;
  if (target.userId === actor.userId) {
    return { code: "PASSWORD_RESET_SELF", message: "รีเซ็ตรหัสผ่านของตนเองผ่านหน้าผู้ดูแลไม่ได้ กรุณาเปลี่ยนรหัสผ่านที่หน้าตั้งค่าบัญชีของตนเอง" };
  }
  if (actor.isPlatformAdmin && target.isPlatformAdmin) {
    return privilegedOperationDenial({ operation: "admin_password_reset", actorUserId: actor.userId, actorIsPlatformAdmin: actor.isPlatformAdmin,
      targetUserId: target.userId, targetEmail: target.email, targetIsPlatformAdmin: true,
      confirmEmail: input.confirmEmail, reason: input.reason });
  }
  if (!actor.isPlatformAdmin) {
    if (target.isPlatformAdmin) {
      return { code: "PASSWORD_RESET_ADMIN_TARGET", message: "รีเซ็ตรหัสผ่านของบัญชีผู้ดูแลระบบสูงสุดไม่ได้" };
    }
    const missing = missingCapabilities(actor.capabilities, target.capabilities);
    if (missing.length) {
      return { code: "PASSWORD_RESET_NOT_CONTAINED", message: `รีเซ็ตรหัสผ่านของบัญชีที่มีสิทธิ์ที่คุณไม่มีไม่ได้: ${formatCodes(missing)}` };
    }
  }
  return null;
}

/** Approval of an access request must never exceed the approver's own access. */
export function accessRequestApprovalDenial(input: {
  actor: PrivilegeActor;
  requesterId: string;
  roleCode: string;
  roleCapabilities: readonly string[];
  scopesByCapability?: Readonly<Record<string, DataScopeType>>;
  selectedTeamIdsByCapability?: Readonly<Record<string, readonly string[]>>;
  teamIdsByCapability?: Readonly<Record<string, readonly string[]>>;
  defaultScope: DataScopeType;
}): GuardFailure | null {
  const { actor, requesterId, roleCode, roleCapabilities, defaultScope } = input;
  if (requesterId === actor.userId) {
    return { code: "ACCESS_REQUEST_SELF_APPROVAL", message: "อนุมัติคำขอของตนเองไม่ได้ เพราะเป็นการให้สิทธิ์แก่ตนเอง" };
  }
  if (roleCode === PLATFORM_ADMIN_ROLE_CODE) {
    return { code: "ACCESS_REQUEST_PLATFORM_ADMIN", message: "อนุมัติคำขอที่ให้บทบาทผู้ดูแลระบบสูงสุด (platform_admin) ไม่ได้" };
  }
  if (actor.isPlatformAdmin) return null;
  const missing = missingCapabilities(actor.capabilities, roleCapabilities);
  if (missing.length) {
    return { code: "ACCESS_REQUEST_NOT_CONTAINED", message: `อนุมัติไม่ได้ เพราะบทบาทที่ให้มีความสามารถที่คุณไม่มี: ${formatCodes(missing)}` };
  }
  const scopeDenial = scopeContainmentDenial({ actor, capabilities: roleCapabilities, scopesByCapability: input.scopesByCapability,
    selectedTeamIdsByCapability: input.selectedTeamIdsByCapability, teamIdsByCapability: input.teamIdsByCapability, defaultScope });
  if (scopeDenial) return { code: "ACCESS_REQUEST_SCOPE_NOT_CONTAINED", message: scopeDenial.message };
  return null;
}
