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
  effectiveAccessByUser: {
    u1: [{ permission: "core.user.manage", grants: [{ scope: "ALL", selectedTeamId: null, provenance: [{ assignmentId: "p1", source: "position", roleId: "r1", roleCode: "platform_admin", roleName: "ผู้ดูแล" }] }] }],
    u2: [{ permission: "guarantee.case.read", grants: [{ scope: "OWN", selectedTeamId: null, provenance: [{ assignmentId: "a1", source: "access_request", roleId: "r2", roleCode: "staff_role", roleName: "เจ้าหน้าที่" }, { assignmentId: "m1", source: "manual", roleId: "r2", roleCode: "staff_role", roleName: "เจ้าหน้าที่" }] }] }],
  },
  effectiveAccessErrorsByUser: {},
  platformAdminUserIds: ["u1"],
  sessions: [{ userId: "u1", count: 2 }, { userId: "u2", count: 1 }],
  canManageUsers: true,
};

describe("user-centric admin", () => {
  it("renders the searchable user list with a status filter", () => {
    const html = renderToStaticMarkup(<AdminUserList {...base} />);
    expect(html).toContain("ค้นหาผู้ใช้");
    expect(html).toContain("สถานะบัญชี");
    expect(html).toContain('value="inactive"');
    expect(html).toContain("จัดการสิทธิ์");
    expect(html).toContain('href="/admin"');
  });

  it("searches name, email, employee id, position, and team and filters by status", () => {
    expect(filterAdminUsers(base.users, base.teams, "staff@example.invalid", "all").map((user) => user.id)).toEqual(["u2"]);
    expect(filterAdminUsers(base.users, base.teams, "S-2", "inactive").map((user) => user.id)).toEqual(["u2"]);
    expect(filterAdminUsers(base.users, base.teams, "ปฏิบัติการ", "active").map((user) => user.id)).toEqual(["u1"]);
    expect(filterAdminUsers(base.users, base.teams, "", "active").map((user) => user.id)).toEqual(["u1"]);
  });

  it("opens a native labelled drawer with job-set guidance and every access source", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const editButtons = [...host.querySelectorAll<HTMLButtonElement>("button")].filter((button) => button.textContent?.includes("จัดการสิทธิ์"));
    expect(editButtons).toHaveLength(2);
    await act(async () => editButtons[1].click());
    const drawer = host.querySelector<HTMLDialogElement>("dialog[open]");
    expect(drawer?.getAttribute("aria-labelledby")).toBeTruthy();
    expect(drawer?.textContent).toContain("ชุดงาน = สิทธิ์ตามหน้าที่");
    expect(drawer?.textContent).toContain("ทีมหลัก = ขอบเขตข้อมูล");
    expect(drawer?.textContent).toContain("มาจากชุดงาน");
    expect(drawer?.textContent).toContain("เพิ่มเฉพาะบุคคล · แก้ไม่ได้");
    expect(drawer?.textContent).toContain("คำขอที่อนุมัติ");
    expect(drawer?.querySelector(".admin-module-access-item input[type=\"checkbox\"]")).toBeNull();
    expect(drawer?.querySelector(".admin-module-access-item")?.getAttribute("role")).toBe("status");
    expect(drawer?.textContent).toContain("ดูเงินประกัน");
    expect(drawer?.textContent).toContain("เฉพาะงานของผู้ใช้");
    expect(drawer?.textContent).toContain("1 เซสชัน");
    act(() => root.unmount());
    host.remove();
  });

  it("renders the three owner-defined job templates with visibility and KPI explanations", async () => {
    const props: AdminUserListProps = {
      ...base,
      positions: [
        ...base.positions,
        { id: "p-staff", code: "work-staff", name: "พนักงานงาน", scopeType: "OWN", roleId: "r-staff", roleCode: "work_staff", roleName: "พนักงาน" },
        { id: "p-section", code: "work-section", name: "หัวหน้าส่วนงาน", scopeType: "TEAM", roleId: "r-section", roleCode: "work_section", roleName: "หัวหน้าส่วน" },
        { id: "p-manager", code: "work-manager", name: "ผู้จัดการงาน", scopeType: "SELECTED_TEAMS", roleId: "r-manager", roleCode: "work_manager", roleName: "ผู้จัดการ" },
      ],
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...props} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    const drawer = host.querySelector<HTMLDialogElement>("dialog[open]");
    expect(drawer?.textContent).toContain("พนักงาน");
    expect(drawer?.textContent).toContain("หัวหน้าส่วน");
    expect(drawer?.textContent).toContain("ผู้จัดการ");
    expect(drawer?.textContent).toContain("เห็นงานใคร");
    expect(drawer?.textContent).toContain("เฉพาะงานของตนเอง");
    expect(drawer?.textContent).toContain("KPI ของตนเอง");
    expect(drawer?.textContent).toContain("KPI ทีม");
    const closeBtn = drawer?.querySelector("button[aria-label='ปิด']") ?? drawer?.querySelector("button");
    if (closeBtn) act(() => (closeBtn as HTMLElement).click());
    act(() => root.unmount());
    host.remove();
  });

  it("shows a status note and applies nothing when a job template has no bound position", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    const dialog = host.querySelector<HTMLDialogElement>("dialog[open]");
    expect(dialog).toBeTruthy();
    const templateSelect = dialog!.querySelector<HTMLSelectElement>('select[name="jobTemplate"]')!;
    await act(async () => {
      templateSelect.value = "staff";
      templateSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(dialog?.textContent).toContain("ยังไม่มีตําแหน่งที่ผูกกับชุดงานนี้");
    expect(dialog?.textContent).toContain("(role: work_staff)");
    expect(dialog?.querySelector<HTMLSelectElement>('select[name="positionId"]')?.value).toBe("p2");
    expect(dialog?.querySelector<HTMLSelectElement>('select[name="scopeType"]')?.value).toBe("OWN");
    act(() => root.unmount());
    host.remove();
  });

  it("applies the bound position and warns when its scope differs from the template default", async () => {
    const props: AdminUserListProps = {
      ...base,
      positions: [
        ...base.positions,
        { id: "p-staff", code: "work-staff", name: "พนักงานงาน", scopeType: "TEAM", roleId: "r-staff", roleCode: "work_staff", roleName: "พนักงาน" },
      ],
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...props} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    const dialog = host.querySelector<HTMLDialogElement>("dialog[open]");
    expect(dialog).toBeTruthy();
    const templateSelect = dialog!.querySelector<HTMLSelectElement>('select[name="jobTemplate"]')!;
    await act(async () => {
      templateSelect.value = "staff";
      templateSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(dialog?.textContent).toContain("ตําแหน่งนี้มีขอบเขตต่างจากค่าเริ่มต้นของชุดงาน");
    expect(dialog?.textContent).toContain("(role: work_staff)");
    expect(dialog?.querySelector<HTMLSelectElement>('select[name="positionId"]')?.value).toBe("p-staff");
    expect(dialog?.querySelector<HTMLSelectElement>('select[name="scopeType"]')?.value).toBe("TEAM");
    act(() => root.unmount());
    host.remove();
  });

  it("requires the review checkbox before a non-sensitive change can be saved", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    const name = host.querySelector<HTMLInputElement>('dialog[open] input[name="displayName"]');
    await act(async () => { if (name) { const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set; setter?.call(name, "พนักงานแก้ไข"); name.dispatchEvent(new Event("input", { bubbles: true })); } });
    const form = host.querySelector<HTMLFormElement>(".admin-user-drawer-form");
    await act(async () => form?.requestSubmit());
    const dialogs = [...host.querySelectorAll<HTMLDialogElement>("dialog[open]")];
    const review = dialogs.find((dialog) => dialog.textContent?.includes("ทบทวนการเปลี่ยนแปลง"));
    expect(review?.textContent).not.toContain("เฉพาะบุคคล");
    const confirm = [...(review?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((button) => button.textContent === "ยืนยันและบันทึก");
    expect(confirm?.disabled).toBe(true);
    const checkbox = review?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    await act(async () => checkbox?.click());
    expect(confirm?.disabled).toBe(false);
    act(() => root.unmount());
    host.remove();
  });

  it("keeps revoke submit disabled until the reason reaches 10 trimmed characters", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    const securityTab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((button) => button.textContent === "บัญชีและเซสชัน");
    await act(async () => securityTab?.click());
    const revokeButton = [...host.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent?.includes("เพิกถอนทุกเซสชัน"));
    await act(async () => revokeButton?.click());
    const dialog = [...host.querySelectorAll<HTMLDialogElement>("dialog[open]")]
      .find((item) => item.textContent?.includes("เพิกถอนทุกเซสชัน?"));
    expect(dialog?.textContent).toContain("อย่างน้อย 10 ตัวอักษร");
    const reason = dialog?.querySelector<HTMLTextAreaElement>('textarea[name="reason"]');
    const email = dialog?.querySelector<HTMLInputElement>('input[name="confirmEmail"]');
    const submit = [...(dialog?.querySelectorAll<HTMLButtonElement>("button") ?? [])]
      .find((button) => button.textContent === "ยืนยันเพิกถอน");
    await act(async () => {
      if (reason) {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(reason, "123456789");
        reason.dispatchEvent(new Event("input", { bubbles: true }));
      }
      if (email) {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(email, "staff@example.invalid");
        email.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    expect(submit?.disabled).toBe(true);
    await act(async () => {
      if (reason) {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(reason, "1234567890");
        reason.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    expect(submit?.disabled).toBe(false);
    act(() => root.unmount());
    host.remove();
  });

  it("supports roving tab focus with arrows, Home, and End", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    const tabs = [...host.querySelectorAll<HTMLButtonElement>('.admin-user-tabs [role="tab"]')];
    expect(tabs.map((tab) => tab.tabIndex)).toEqual([0, -1]);

    await act(async () => tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tabs[1]);
    expect(tabs.map((tab) => tab.tabIndex)).toEqual([-1, 0]);

    await act(async () => tabs[1].dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true })));
    expect(document.activeElement).toBe(tabs[0]);
    await act(async () => tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })));
    expect(document.activeElement).toBe(tabs[1]);
    await act(async () => tabs[1].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })));
    expect(document.activeElement).toBe(tabs[0]);
    act(() => root.unmount());
    host.remove();
  });

  it("keeps technical role and capability codes collapsed by default", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    const advanced = [...host.querySelectorAll<HTMLDetailsElement>("details")].find((item) => item.textContent?.includes("ขั้นสูง · บทบาทและรหัสสิทธิ์"));
    expect(advanced?.open).toBe(false);
    expect(advanced?.textContent).toContain("guarantee.case.read");
    act(() => root.unmount());
    host.remove();
  });

  it("does not misreport implicit platform-admin access as no rights", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("จัดการสิทธิ์ ผู้ดูแล"));
    await act(async () => edit?.click());
    expect(host.querySelector("dialog[open]")?.textContent).toContain("เข้าถึงทุกโมดูลตามนโยบายระบบ");
    expect(host.querySelector("dialog[open]")?.textContent).not.toContain("บัญชีนี้ยังไม่มีสิทธิ์ที่มีผลในขณะนี้");
    act(() => root.unmount());
    host.remove();
  });

  it("fails closed when effective grants cannot be loaded", async () => {
    const props = { ...base, effectiveAccessByUser: { ...base.effectiveAccessByUser, u2: null }, effectiveAccessErrorsByUser: { u2: "req-123" } };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...props} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    expect(host.querySelector("dialog[open]")?.textContent).toContain("โหลดสิทธิ์ที่มีผลจริงไม่สำเร็จ");
    expect(host.querySelector("dialog[open]")?.textContent).toContain("req-123");
    act(() => root.unmount());
    host.remove();
  });

  it("keeps capability-scope controls visible and includes them in the review model", () => {
    const source = readFileSync(resolve("src/components/admin-user-list.tsx"), "utf8");
    expect(source).toContain('name={`capScope.${code}`}');
    expect(source).toContain('key.startsWith("capScope.")');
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
