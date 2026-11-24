// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import postcss from "postcss";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/app/(platform)/admin/actions", () => ({
  createUserAction: () => null,
  resetPasswordAction: () => null,
  revokeUserSessionsAction: () => null,
  unlockUserLockoutAction: () => null,
  updateUserAccessAction: () => null,
}));
vi.mock("@/lib/admin-access-contract", () => ({ effectiveCapabilityGroups: () => ({}) }));

import { AdminUserList, filterAdminUsers, type AdminUserListProps } from "@/components/admin-user-list";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const base: AdminUserListProps = {
  users: [
    { id: "u1", email: "admin@example.invalid", displayName: "ผู้ดูแล", employeeCode: "A-1", status: "active", positionId: "p1", positionName: "ผู้ดูแลระบบ", positionRoleCode: "platform_admin", teamId: "t1" },
    { id: "u2", email: "staff@example.invalid", displayName: "พนักงาน", employeeCode: "S-2", status: "inactive", positionId: "p2", positionName: "เจ้าหน้าที่", positionRoleCode: "staff_role", teamId: "t1" },
  ],
  positions: [
    { id: "p1", code: "admin", name: "ผู้ดูแลระบบ", scopeType: "ALL", roleId: "r1", roleName: "ผู้ดูแล" },
    { id: "p2", code: "staff", name: "เจ้าหน้าที่", scopeType: "OWN", roleId: "r2", roleName: "เจ้าหน้าที่" },
  ],
  teams: [{ id: "t1", code: "ops", name: "ปฏิบัติการ" }],
  rolePermissions: [
    { roleId: "r1", code: "core.user.manage", description: "จัดการผู้ใช้" },
    { roleId: "r2", code: "guarantee.case.read", description: "ดูเงินประกัน" },
  ],
  userScopes: [
    { userId: "u1", permissionCode: null, scopeType: "ALL", selectedTeamId: null },
    { userId: "u2", permissionCode: null, scopeType: "OWN", selectedTeamId: null },
  ],
  positionTeams: [],
  capabilities: [
    { moduleId: "core", moduleName: "ระบบกลาง", code: "core.user.manage", labelTh: "จัดการผู้ใช้", descriptionTh: "จัดการบัญชีผู้ใช้", allowedScopes: ["OWN", "TEAM", "SELECTED_TEAMS", "ALL"], risk: "administrative" },
    { moduleId: "guarantees", moduleName: "เงินประกัน", code: "guarantee.case.read", labelTh: "ดูเงินประกัน", descriptionTh: "ดูรายการเงินประกัน", allowedScopes: ["OWN", "TEAM", "SELECTED_TEAMS", "ALL"], risk: "normal" },
  ],
  selectedUserId: "u2",
  effectiveAccess: [
    { permission: "guarantee.case.read", grants: [{ scope: "OWN", selectedTeamId: null, provenance: [{ assignmentId: "a1", source: "access_request", roleId: "r2", roleCode: "staff_role", roleName: "เจ้าหน้าที่" }] }] },
  ],
  canManageUsers: true,
};

describe("user-centric admin", () => {
  it("renders the person workflow, real effective access, and advanced-admin link", () => {
    const html = renderToStaticMarkup(<AdminUserList {...base} />);
    expect(html).toContain("เลือกผู้ใช้");
    expect(html).toContain("สิทธิ์ที่มีผลจริง");
    expect(html).toContain("ดูเงินประกัน");
    expect(html).toContain("จากคำขอสิทธิ์");
    expect(html).toContain('href="/admin"');
    expect(html).toContain("การตั้งค่าขั้นสูง");
  });

  it("searches users and opens the selected account editor", async () => {
    expect(filterAdminUsers(base.users, base.teams, "staff@example.invalid").map((user) => user.id)).toEqual(["u2"]);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const editButtons = [...host.querySelectorAll<HTMLButtonElement>("button")].filter((button) => button.textContent?.includes("แก้ไขบัญชี"));
    expect(editButtons).toHaveLength(2);
    await act(async () => editButtons[1].click());
    expect(host.querySelector("dialog[open]")?.textContent).toContain("staff@example.invalid");
    expect(host.querySelector('select[name="userId"]')).not.toBeNull();
    act(() => root.unmount());
    host.remove();
  });

  it("does not misreport implicit platform-admin access as no rights", () => {
    const html = renderToStaticMarkup(<AdminUserList {...base} selectedUserId="u2" selectedIsPlatformAdmin effectiveAccess={[]} />);
    expect(html).toContain("เข้าถึงทุกโมดูลตามนโยบายระบบ");
    expect(html).not.toContain("บัญชีนี้ยังไม่มีสิทธิ์ที่มีผลในขณะนี้");
  });

  it("fails closed when effective grants cannot be loaded", () => {
    const html = renderToStaticMarkup(<AdminUserList {...base} effectiveAccess={null} effectiveAccessError="req-123" />);
    expect(html).toContain("โหลดสิทธิ์ที่มีผลจริงไม่สำเร็จ");
    expect(html).toContain("req-123");
    expect(html).not.toContain("บัญชีนี้ยังไม่มีสิทธิ์ที่มีผลในขณะนี้");
  });

  it("keeps capability-scope controls visible and includes them in the review model", () => {
    const source = readFileSync(resolve("src/components/admin-user-list.tsx"), "utf8");
    expect(source).toContain('name={`capScope.${code}`}');
    expect(source).toContain("capScope.${capability.code}");
    expect(source).not.toContain("capabilityDiff={{ added: [], removed: [] }}");
  });

  it("has an inbound entry and no dead or unrelated sections", () => {
    const adminPage = readFileSync(resolve("src/app/(platform)/admin/page.tsx"), "utf8");
    const usersPage = readFileSync(resolve("src/app/(platform)/admin/users/page.tsx"), "utf8");
    expect(adminPage).toContain('href="/admin/users"');
    for (const section of ["personal-kpi", "calendar", "recalculate", "systems", "announcement", "restore", "modules", "audit"]) expect(usersPage).not.toContain(`id: "${section}"`);
    expect(usersPage).not.toContain("getWorkAdminData");
    expect(usersPage).not.toContain("getWorkspaceData");
    expect(usersPage).not.toContain("readModuleSettings");
  });

  it("uses canonical admin CSS and that stylesheet parses successfully", () => {
    const usersPage = readFileSync(resolve("src/app/(platform)/admin/users/page.tsx"), "utf8");
    expect(usersPage).toContain('import "../admin.css"');
    expect(existsSync(resolve("src/app/(platform)/admin/users/users.css"))).toBe(false);
    expect(() => postcss.parse(readFileSync(resolve("src/app/(platform)/admin/admin.css"), "utf8"))).not.toThrow();
  });

  it("guards every user/access read behind user read authorization", () => {
    const usersPage = readFileSync(resolve("src/app/(platform)/admin/users/page.tsx"), "utf8");
    expect(usersPage).toContain("if (!canReadUsers) redirect(\"/admin\")");
    expect(usersPage).not.toContain("permissionsGranted.audit");
    expect(usersPage).not.toContain("permissionsGranted.roles");
    expect(usersPage).not.toContain("permissionsGranted.teams");
  });
});
