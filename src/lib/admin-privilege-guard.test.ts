import { describe, expect, it } from "vitest";
import {

  accessRequestApprovalDenial,
  jobTemplateAssignmentDenial,
  passwordResetDenial,
  privilegedOperationDenial,
  roleAssignmentDenial,
  scopeContainmentDenial,
  scopesByCapability,
  selfAccessChangeDenial,
  type PrivilegeActor,
} from "@/lib/admin-privilege-guard";

const thai = /[\u0E00-\u0E7F]/;

function actor(overrides: Partial<PrivilegeActor> = {}): PrivilegeActor {
  return { userId: "actor-1", isPlatformAdmin: false, capabilities: ["core.user.manage"], scopesByCapability: { "core.user.manage": "ALL" }, ...overrides };
}

const platformAdminActor = actor({ userId: "root-1", isPlatformAdmin: true, capabilities: [] });

describe("job template containment", () => {
  it("denies a team-KPI template when the actor lacks kpi.team.read", () => {
    const denial = jobTemplateAssignmentDenial({
      actor: actor({
        capabilities: ["work.task.read", "work.task.create", "work.task.update", "work.note.create", "work.task.assign", "work.report.read", "kpi.score.read"],
        scopesByCapability: {
          "work.task.read": "TEAM", "work.task.create": "TEAM", "work.task.update": "TEAM", "work.note.create": "TEAM",
          "work.task.assign": "TEAM", "work.report.read": "TEAM", "kpi.score.read": "OWN",
        },
        teamIds: ["team-1"],
      }),
      templateKey: "section",
      teamId: "team-1",
      selectedTeamIds: [],
    });
    expect(denial?.code).toBe("ROLE_NOT_CONTAINED");
    expect(denial?.message).toContain("kpi.team.read");
  });
});

describe("role containment", () => {
  it("rejects self-elevation to platform_admin for a non platform_admin actor", () => {
    const denial = roleAssignmentDenial({ actor: actor(), roleCode: "platform_admin", roleCapabilities: ["core.user.manage"] });
    expect(denial?.code).toBe("PLATFORM_ADMIN_ROLE_FORBIDDEN");
    expect(denial?.message).toMatch(thai);
    expect(denial?.message).toContain("platform_admin");
  });

  it("allows a platform_admin to assign the platform_admin role", () => {
    expect(roleAssignmentDenial({ actor: platformAdminActor, roleCode: "platform_admin", roleCapabilities: [] })).toBeNull();
  });

  it("rejects a role holding a capability the actor does not have, with the missing codes named", () => {
    const denial = roleAssignmentDenial({ actor: actor(), roleCode: "operations_manager", roleCapabilities: ["core.user.manage", "core.role.manage"] });
    expect(denial?.code).toBe("ROLE_NOT_CONTAINED");
    expect(denial?.message).toContain("core.role.manage");
    expect(denial?.message).toMatch(thai);
  });

  it("allows a role fully contained by the actor capabilities", () => {
    expect(roleAssignmentDenial({ actor: actor({ capabilities: ["core.user.manage", "work.task.read"] }), roleCode: "viewer", roleCapabilities: ["work.task.read"] })).toBeNull();
  });
});

describe("self access changes", () => {
  it("rejects granting yourself platform_admin", () => {
    const denial = selfAccessChangeDenial({ actor: actor(), next: { isPlatformAdmin: true, capabilities: ["core.user.manage"] } });
    expect(denial?.code).toBe("SELF_PLATFORM_ADMIN");
    expect(denial?.message).toMatch(thai);
  });

  it("rejects adding a capability you do not hold", () => {
    const denial = selfAccessChangeDenial({ actor: actor(), next: { isPlatformAdmin: false, capabilities: ["core.user.manage", "core.role.manage"] } });
    expect(denial?.code).toBe("SELF_CAPABILITY_ESCALATION");
    expect(denial?.message).toContain("core.role.manage");
  });

  it("rejects widening the data scope of a capability you already hold", () => {
    const denial = selfAccessChangeDenial({
      actor: actor({ capabilities: ["building.record.read"], scopesByCapability: { "building.record.read": "TEAM" } }),
      next: { isPlatformAdmin: false, capabilities: ["building.record.read"], scopesByCapability: { "building.record.read": "ALL" } },
    });
    expect(denial?.code).toBe("SELF_SCOPE_ESCALATION");
    expect(denial?.message).toContain("building.record.read");
  });

  it("still allows reducing your own access", () => {
    expect(selfAccessChangeDenial({
      actor: actor({ capabilities: ["core.user.manage", "core.role.manage"], scopesByCapability: { "core.user.manage": "ALL", "core.role.manage": "ALL" } }),
      next: { isPlatformAdmin: false, capabilities: ["core.user.manage"], scopesByCapability: { "core.user.manage": "OWN" } },
    })).toBeNull();
    expect(selfAccessChangeDenial({ actor: actor(), next: { isPlatformAdmin: false, capabilities: [] } })).toBeNull();
  });
});

describe("password reset guard", () => {
  const target = (overrides: Partial<{ userId: string; email: string; isPlatformAdmin: boolean; capabilities: string[] }> = {}) => ({
    userId: "target-1", email: "target@example.com", isPlatformAdmin: false, capabilities: ["work.task.read"], ...overrides,
  });

  it("rejects resetting a platform_admin password as a non platform_admin and states why", () => {
    const denial = passwordResetDenial({ actor: actor(), target: target({ userId: "root-2", isPlatformAdmin: true }) });
    expect(denial?.code).toBe("PASSWORD_RESET_ADMIN_TARGET");
    expect(denial?.message).toMatch(thai);
  });

  it("rejects resetting your own password through the admin action", () => {
    const denial = passwordResetDenial({ actor: actor(), target: target({ userId: "actor-1", capabilities: ["core.user.manage"] }) });
    expect(denial?.code).toBe("PASSWORD_RESET_SELF");
    expect(denial?.message).toContain("หน้าตั้งค่าบัญชี");
  });

  it("rejects resetting an account holding a capability the actor lacks", () => {
    const denial = passwordResetDenial({ actor: actor(), target: target({ capabilities: ["core.role.manage"] }) });
    expect(denial?.code).toBe("PASSWORD_RESET_NOT_CONTAINED");
    expect(denial?.message).toContain("core.role.manage");
  });

  it("allows a contained reset and requires confirmation + reason between administrators", () => {
    const containedActor = actor({ capabilities: ["core.user.manage", "work.task.read"] });
    expect(passwordResetDenial({ actor: containedActor, target: target() })).toBeNull();
    const adminTarget = target({ userId: "root-2", email: "Root@Example.com", isPlatformAdmin: true });
    expect(passwordResetDenial({ actor: platformAdminActor, target: adminTarget })?.code).toBe("PRIVILEGED_CONFIRM_REQUIRED");
    expect(passwordResetDenial({ actor: platformAdminActor, target: adminTarget, confirmEmail: "root@example.com", reason: "short" })?.code).toBe("PRIVILEGED_REASON_REQUIRED");
    expect(passwordResetDenial({ actor: platformAdminActor, target: adminTarget, confirmEmail: "root@example.com", reason: "ปลดล็อกบัญชีผู้ดูแลระบบ" })).toBeNull();
  });
});

describe("privileged operations on administrators", () => {
  const base = {
    operation: "admin_password_reset" as const,
    actorUserId: "root-1",
    actorIsPlatformAdmin: true,
    targetUserId: "root-2",
    targetEmail: "root2@example.com",
    targetIsPlatformAdmin: true,
  };

  it("requires the actor to be a platform_admin", () => {
    expect(privilegedOperationDenial({ ...base, actorIsPlatformAdmin: false })?.code).toBe("PRIVILEGED_ACTOR_REQUIRED");
  });

  it("refuses the operation on the actor's own account", () => {
    expect(privilegedOperationDenial({ ...base, targetUserId: "root-1", confirmEmail: "root2@example.com", reason: "long enough reason" })?.code).toBe("PRIVILEGED_SELF_TARGET");
  });

  it("requires the target email to be typed: no checkbox shortcut exists", () => {
    expect(privilegedOperationDenial({ ...base, reason: "long enough reason" })?.code).toBe("PRIVILEGED_CONFIRM_REQUIRED");
    expect(privilegedOperationDenial({ ...base, confirmEmail: "someone@else.com", reason: "long enough reason" })?.code).toBe("PRIVILEGED_CONFIRM_REQUIRED");
    expect(privilegedOperationDenial({ ...base, confirmEmail: "" })?.code).toBe("PRIVILEGED_CONFIRM_REQUIRED");
    expect(privilegedOperationDenial({ ...base, confirmEmail: "root2@example.com" })?.code).toBe("PRIVILEGED_REASON_REQUIRED");
    expect(privilegedOperationDenial({ ...base, confirmEmail: " ROOT2@example.com ", reason: "ตรวจสอบตามคำขอของผู้บริหาร" })).toBeNull();
  });

  it("accepts a typed position code instead of an email for position-level changes", () => {
    const position = { ...base, targetUserId: "position-1", targetEmail: "head_of_ops", confirmationTarget: "position_code" as const, targetIsPlatformAdmin: false, operation: "grant_platform_admin" as const };
    expect(privilegedOperationDenial({ ...position, confirmEmail: "other_position", reason: "ยาวพอสำหรับเหตุผล" })?.code).toBe("PRIVILEGED_CONFIRM_REQUIRED");
    expect(privilegedOperationDenial({ ...position, confirmEmail: "head_of_ops", reason: "ยาวพอสำหรับเหตุผล" })).toBeNull();
  });

  it("does not gate ordinary accounts", () => {
    expect(privilegedOperationDenial({ ...base, operation: "admin_session_revoke", targetIsPlatformAdmin: false })).toBeNull();
  });

  it("treats granting platform_admin as privileged even when the target is not one yet", () => {
    expect(privilegedOperationDenial({ ...base, operation: "grant_platform_admin", targetIsPlatformAdmin: false, reason: "long enough reason" })?.code)
      .toBe("PRIVILEGED_CONFIRM_REQUIRED");
  });
});

describe("access request approval", () => {
  const approver = actor({ capabilities: ["core.role.manage", "core.access_request.approve", "work.task.read"], scopesByCapability: { "core.role.manage": "ALL", "work.task.read": "ALL" } });

  it("forbids self-approval", () => {
    const denial = accessRequestApprovalDenial({ actor: approver, requesterId: "actor-1", roleCode: "viewer", roleCapabilities: ["work.task.read"], defaultScope: "OWN" });
    expect(denial?.code).toBe("ACCESS_REQUEST_SELF_APPROVAL");
    expect(denial?.message).toMatch(thai);
  });

  it("never approves a platform_admin grant", () => {
    const denial = accessRequestApprovalDenial({ actor: platformAdminActor, requesterId: "u-2", roleCode: "platform_admin", roleCapabilities: [], defaultScope: "ALL" });
    expect(denial?.code).toBe("ACCESS_REQUEST_PLATFORM_ADMIN");
  });

  it("rejects a role with capabilities the approver does not hold", () => {
    const denial = accessRequestApprovalDenial({ actor: approver, requesterId: "u-2", roleCode: "role_x", roleCapabilities: ["guarantee.refund.approve"], defaultScope: "OWN" });
    expect(denial?.code).toBe("ACCESS_REQUEST_NOT_CONTAINED");
    expect(denial?.message).toContain("guarantee.refund.approve");
  });

  it("enforces scope ALL containment: a TEAM-only approver cannot grant ALL", () => {
    const teamApprover = actor({ capabilities: ["core.access_request.approve", "work.task.read"], scopesByCapability: { "work.task.read": "TEAM" } });
    const denial = accessRequestApprovalDenial({ actor: teamApprover, requesterId: "u-2", roleCode: "viewer", roleCapabilities: ["work.task.read"], defaultScope: "ALL" });
    expect(denial?.code).toBe("ACCESS_REQUEST_SCOPE_NOT_CONTAINED");
    expect(denial?.message).toContain("ALL");
    expect(accessRequestApprovalDenial({ actor: approver, requesterId: "u-2", roleCode: "viewer", roleCapabilities: ["work.task.read"], defaultScope: "ALL" })).toBeNull();
  });

  it("enforces containment for per-capability scope overrides", () => {
    const denial = accessRequestApprovalDenial({ actor: approver, requesterId: "u-2", roleCode: "viewer", roleCapabilities: ["work.task.read"],
      defaultScope: "OWN", scopesByCapability: { "work.task.read": "ALL" } });
    expect(denial).toBeNull();
    const narrow = actor({ capabilities: ["core.access_request.approve", "work.task.read"], scopesByCapability: { "work.task.read": "OWN" } });
    expect(accessRequestApprovalDenial({ actor: narrow, requesterId: "u-2", roleCode: "viewer", roleCapabilities: ["work.task.read"],
      defaultScope: "OWN", scopesByCapability: { "work.task.read": "ALL" } })?.code).toBe("ACCESS_REQUEST_SCOPE_NOT_CONTAINED");
  });

  it("fails closed when TEAM identity is omitted", () => {
    const teamApprover = actor({ capabilities: ["core.access_request.approve", "work.task.read"],
      scopesByCapability: { "work.task.read": "TEAM" }, teamIds: ["team-a"] });
    const denial = accessRequestApprovalDenial({ actor: teamApprover, requesterId: "u-2", roleCode: "viewer",
      roleCapabilities: ["work.task.read"], defaultScope: "TEAM" });
    expect(denial?.code).toBe("ACCESS_REQUEST_SCOPE_NOT_CONTAINED");
    expect(denial?.message).toContain("ทีมนอกขอบเขต");
  });
});

describe("grant collapsing", () => {
  it("keeps the widest scope per capability", () => {
    const scopes = scopesByCapability([
      { permission: "work.task.read", scope: "OWN" },
      { permission: "work.task.read", scope: "ALL" },
      { permission: "work.task.update", scope: "TEAM" },
    ]);
    expect(scopes).toEqual({ "work.task.read": "ALL", "work.task.update": "TEAM" });
  });
});

describe("selected-team set containment", () => {
  const selectedTeamsActor = actor({ capabilities: ["work.task.read"], scopesByCapability: { "work.task.read": "SELECTED_TEAMS" },
    selectedTeamIdsByCapability: { "work.task.read": ["team-a", "team-b"] } });

  it("rejects a malicious direct request for a peer team", () => {
    const denial = scopeContainmentDenial({ actor: selectedTeamsActor, capabilities: ["work.task.read"],
      selectedTeamIdsByCapability: { "work.task.read": ["team-b", "team-c"] }, defaultScope: "SELECTED_TEAMS" });
    expect(denial?.code).toBe("SELECTED_TEAMS_NOT_CONTAINED");
    expect(denial?.message).toContain("team-c");
  });

  it("allows a subset and treats ALL as unbounded", () => {
    expect(scopeContainmentDenial({ actor: selectedTeamsActor, capabilities: ["work.task.read"],
      selectedTeamIdsByCapability: { "work.task.read": ["team-b"] }, defaultScope: "SELECTED_TEAMS" })).toBeNull();
    expect(scopeContainmentDenial({ actor: actor({ capabilities: ["work.task.read"], scopesByCapability: { "work.task.read": "ALL" } }),
      capabilities: ["work.task.read"], selectedTeamIdsByCapability: { "work.task.read": ["team-z"] }, defaultScope: "SELECTED_TEAMS" })).toBeNull();
  });

  it("fails closed when actor team rights are unresolved", () => {
    expect(scopeContainmentDenial({ actor: actor({ capabilities: ["work.task.read"], scopesByCapability: { "work.task.read": "SELECTED_TEAMS" } }),
      capabilities: ["work.task.read"], selectedTeamIdsByCapability: { "work.task.read": ["team-a"] }, defaultScope: "SELECTED_TEAMS" })?.code)
      .toBe("SELECTED_TEAMS_NOT_CONTAINED");
  });
});
