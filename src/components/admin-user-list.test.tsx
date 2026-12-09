// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import postcss from "postcss";
import { describe, expect, it, vi } from "vitest";

const actionMocks = vi.hoisted(() => ({
  updateUserAccessAction: vi.fn(async (_state: unknown, _data: FormData) => ({ ok: false, message: "บันทึกผู้ใช้ไม่สำเร็จ" })),
  grantManualAccess: vi.fn(async (_state: unknown, _data: FormData) => ({ ok: true, message: "บันทึกแล้ว" })),
  revokeManualAccess: vi.fn(async (_state: unknown, _data: FormData) => ({ ok: true, message: "บันทึกแล้ว" })),
  setUserStatus: vi.fn(async (_state: unknown, _data: FormData) => ({ ok: true, message: "เปลี่ยนสถานะแล้ว" })),
  deleteUser: vi.fn(async (_state: unknown, _data: FormData) => ({ ok: false, message: "มีข้อมูลอ้างอิง" })),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/(platform)/admin/actions", () => ({
  createUserAction: () => null,
  deleteUserPermanentlyAction: actionMocks.deleteUser,
  grantManualAccess: actionMocks.grantManualAccess,
  resetPasswordAction: () => null,
  revokeManualAccess: actionMocks.revokeManualAccess,
  revokeUserSessionsAction: () => null,
  setUserStatusAction: actionMocks.setUserStatus,
  unlockUserLockoutAction: () => null,
  updateUserAccessAction: actionMocks.updateUserAccessAction,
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
    { id: "p1", code: "platform_admin", name: "ผู้ดูแลระบบ", scopeType: "ALL", roleId: "r1", roleName: "ผู้ดูแล" },
    { id: "p2", code: "guarantee_officer", name: "เจ้าหน้าที่", scopeType: "OWN", roleId: "r2", roleName: "เจ้าหน้าที่" },
  ],
  teams: [{ id: "t1", code: "ops", name: "ปฏิบัติการ" }],
  rolePermissions: [
    { roleId: "r1", code: "core.user.manage", description: "จัดการผู้ใช้" },
    { roleId: "r2", code: "guarantee.case.read", description: "ดูเงินประกัน" },
  ],
  manualRoles: [
    { id: "r2", code: "staff_role", name: "เจ้าหน้าที่เงินประกัน", description: "อ่านรายการเงินประกัน", capabilityCodes: ["guarantee.case.read"] },
  ],
  userScopes: [
    { userId: "u1", permissionCode: null, scopeType: "ALL", selectedTeamId: null },
    { userId: "u2", permissionCode: null, scopeType: "OWN", selectedTeamId: null },
  ],
  positionTeams: [],
  capabilities: [
    { moduleId: "core", moduleName: "ระบบกลาง", code: "core.user.manage", labelTh: "จัดการผู้ใช้", descriptionTh: "จัดการบัญชีผู้ใช้", allowedScopes: ["OWN", "TEAM", "SELECTED_TEAMS", "ALL"], risk: "administrative" },
    { moduleId: "guarantees", moduleName: "เงินประกัน", code: "guarantee.case.read", labelTh: "ดูเงินประกัน", descriptionTh: "ดูรายการเงินประกัน", allowedScopes: ["OWN", "TEAM", "SELECTED_TEAMS", "ALL"], risk: "normal" },
    { moduleId: "buildings", moduleName: "ข้อมูลอาคาร", code: "building.record.read", labelTh: "ดูข้อมูลอาคาร", descriptionTh: "ดูรายการอาคาร", allowedScopes: ["TEAM", "SELECTED_TEAMS", "ALL"], risk: "normal" },
    { moduleId: "work", moduleName: "งานและ KPI", code: "work.task.read", labelTh: "ดูงาน", descriptionTh: "ดูรายการงาน", allowedScopes: ["OWN", "TEAM", "SELECTED_TEAMS", "ALL"], risk: "normal" },
  ],
  selectedUserId: "u2",
  effectiveAccessByUser: {
    u1: [{ permission: "core.user.manage", grants: [{ scope: "ALL", selectedTeamId: null, provenance: [{ assignmentId: "p1", source: "position", roleId: "r1", roleCode: "platform_admin", roleName: "ผู้ดูแล" }] }] }],
    u2: [
      { permission: "guarantee.case.read", grants: [{ scope: "OWN", selectedTeamId: null, provenance: [{ assignmentId: "a1", source: "access_request", roleId: "r2", roleCode: "staff_role", roleName: "เจ้าหน้าที่" }, { assignmentId: "m1", source: "manual", roleId: "r2", roleCode: "staff_role", roleName: "เจ้าหน้าที่" }] }] },
      { permission: "work.task.read", grants: [{ scope: "OWN", selectedTeamId: null, provenance: [{ assignmentId: "m2", source: "manual", roleId: "r-work", roleCode: "work_viewer", roleName: "ผู้ดูงาน" }] }] },
    ],
  },
  effectiveAccessErrorsByUser: {},
  platformAdminUserIds: ["u1"],
  sessions: [{ userId: "u1", count: 2 }, { userId: "u2", count: 1 }],
  auditActorCountByUser: { u1: 4, u2: 0 },
  canManageUsers: true,
};

describe("user-centric admin", () => {
  it("keeps exactly one named manage button and no forms in each user row", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(<AdminUserList {...base} selectedUserId={undefined} />);
    const rows = [...host.querySelectorAll(".admin-table-wrap > table > tbody > tr")];
    expect(rows).toHaveLength(2);
    for (const [index, row] of rows.entries()) {
      expect(row.querySelector("input, form")).toBeNull();
      const buttons = row.querySelectorAll("button");
      expect(buttons).toHaveLength(1);
      expect(buttons[0].textContent).toBe("จัดการ");
      expect(buttons[0].getAttribute("aria-label")).toBe(`จัดการสิทธิ์ ${base.users[index].displayName}`);
    }
  });
  it("renders the searchable user list with a status filter", () => {
    const html = renderToStaticMarkup(<AdminUserList {...base} />);
    expect(html).toContain("ค้นหาผู้ใช้");
    expect(html).toContain("สถานะบัญชี");
    expect(html).toContain('value="inactive"');
    expect(html).toContain("จัดการสิทธิ์");
    expect(html).toContain("เพิ่มผู้ใช้");
    expect(html).toContain("ลบถาวร");
    expect(html).toContain("ประวัติ audit 0 รายการจะไม่ระบุชื่อผู้ทำ");
    expect(html).toContain('name="confirmEmail"');
    expect(html).toContain('name="reason"');
    expect(html).toContain('href="/admin"');
  });

  it.each([["ผู้ดูแล", "u1", "inactive", "ปิดใช้งานบัญชี"], ["พนักงาน", "u2", "active", "เปิดใช้งานอีกครั้ง"]])(
    "submits the unchanged account status action for %s from the security tab", async (name, id, status, buttonLabel) => {
      actionMocks.setUserStatus.mockClear();
      const host = document.body.appendChild(document.createElement("div"));
      const root = createRoot(host);
      try {
        await act(async () => root.render(<AdminUserList {...base} selectedUserId={undefined} />));
        await act(async () => host.querySelector<HTMLButtonElement>(`button[aria-label="จัดการสิทธิ์ ${name}"]`)!.click());
        const drawer = host.querySelector<HTMLDialogElement>(".admin-user-drawer[open]")!;
        await act(async () => drawer.querySelector<HTMLButtonElement>('[data-tab="security"]')!.click());
        const statusForm = drawer.querySelector<HTMLFormElement>(".admin-drawer-section form")!;
        expect(statusForm.querySelector('button[type="submit"]')?.textContent).toBe(buttonLabel);
        await act(async () => statusForm.requestSubmit());
        if (status === "inactive") {
          expect(actionMocks.setUserStatus).not.toHaveBeenCalled();
          const confirm = drawer.querySelector<HTMLButtonElement>('dialog[open] .ui-dialog-actions .ui-button-danger')!;
          await act(async () => confirm.click());
        }
        expect(actionMocks.setUserStatus).toHaveBeenCalledTimes(1);
        expect(Object.fromEntries(actionMocks.setUserStatus.mock.calls[0][1])).toEqual({ userId: id, status });
      } finally {
        act(() => root.unmount());
        host.remove();
      }
    },
  );

  it("keeps deletion isolated in the drawer with audit impact, review, and confirmation", async () => {
    actionMocks.deleteUser.mockClear();
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    try {
      await act(async () => root.render(<AdminUserList {...base} selectedUserId="u1" />));
      const drawer = host.querySelector<HTMLDialogElement>(".admin-user-drawer[open]")!;
      const danger = drawer.querySelector<HTMLElement>(".admin-drawer-danger")!;
      expect(danger.textContent).toContain("ประวัติ audit 4 รายการจะไม่ระบุชื่อผู้ทำ");
      const form = danger.querySelector("form")!;
      const email = form.querySelector<HTMLInputElement>('[name="confirmEmail"]')!;
      const reason = form.querySelector<HTMLInputElement>('[name="reason"]')!;
      expect(email.closest("label")?.textContent?.trim()).toBe("พิมพ์อีเมลยืนยัน");
      expect(email.required).toBe(true);
      expect(reason.required).toBe(true);
      await act(async () => form.requestSubmit());
      expect(danger.querySelector("dialog[open]")).toBeNull();
      email.value = "admin@example.invalid";
      reason.value = "ทดสอบโดยไม่แก้ข้อมูลจริง";
      await act(async () => form.requestSubmit());
      expect(danger.querySelector('dialog[open]')?.textContent).toContain("ลบบัญชีถาวร");
      expect(actionMocks.deleteUser).not.toHaveBeenCalled();
      await act(async () => danger.querySelector<HTMLInputElement>('dialog[open] .admin-delete-ack input')!.click());
      await act(async () => danger.querySelector<HTMLButtonElement>('dialog[open] .ui-dialog-actions .ui-button-danger')!.click());
      expect(actionMocks.deleteUser).toHaveBeenCalledTimes(1);
      expect(Object.fromEntries(actionMocks.deleteUser.mock.calls[0][1])).toEqual({ userId: "u1", confirmEmail: email.value, reason: reason.value });
      expect(danger.querySelector('[role="alert"]')?.textContent).toBe("มีข้อมูลอ้างอิง");
      expect(drawer.open).toBe(true);
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });

  it("searches name, email, employee id, position, and team and filters by status", () => {
    expect(filterAdminUsers(base.users, base.teams, "staff@example.invalid", "all").map((user) => user.id)).toEqual(["u2"]);
    expect(filterAdminUsers(base.users, base.teams, "S-2", "inactive").map((user) => user.id)).toEqual(["u2"]);
    expect(filterAdminUsers(base.users, base.teams, "ปฏิบัติการ", "active").map((user) => user.id)).toEqual(["u1"]);
    expect(filterAdminUsers(base.users, base.teams, "", "active").map((user) => user.id)).toEqual(["u1"]);
  });

  it("renders inherited modules checked and disabled with their source badge", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const editButtons = [...host.querySelectorAll<HTMLButtonElement>("button")].filter((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์"));
    expect(editButtons).toHaveLength(2);
    await act(async () => editButtons[1].click());
    const drawer = host.querySelector<HTMLDialogElement>("dialog[open]");
    const inherited = drawer?.querySelector<HTMLInputElement>('input[name="moduleAccess"][value="guarantees"]');
    const manual = drawer?.querySelector<HTMLInputElement>('input[name="moduleAccess"][value="work"]');
    const available = drawer?.querySelector<HTMLInputElement>('input[name="moduleAccess"][value="buildings"]');
    expect(inherited?.checked).toBe(true);
    expect(inherited?.disabled).toBe(true);
    expect(inherited?.closest("label")?.textContent).toContain("คำขอที่อนุมัติ");
    expect(inherited?.closest("label")?.textContent).toContain("แก้ที่นี่ไม่ได้ (มาจากชุดงาน/คำขอที่อนุมัติ)");
    expect(manual?.checked).toBe(true);
    expect(manual?.disabled).toBe(false);
    expect(available?.checked).toBe(false);
    expect(available?.disabled).toBe(false);
    expect(drawer?.textContent).not.toContain("เพิ่มสิทธิ์โมดูล");
    act(() => root.unmount());
    host.remove();
  });

  it("keeps module ticks client-side and reviews real added and removed module names", async () => {
    actionMocks.grantManualAccess.mockClear();
    actionMocks.revokeManualAccess.mockClear();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    const building = host.querySelector<HTMLInputElement>('input[name="moduleAccess"][value="buildings"]')!;
    const work = host.querySelector<HTMLInputElement>('input[name="moduleAccess"][value="work"]')!;
    await act(async () => building.click());
    await act(async () => work.click());
    expect(building.checked).toBe(true);
    expect(work.checked).toBe(false);
    expect(actionMocks.grantManualAccess).not.toHaveBeenCalled();
    expect(actionMocks.revokeManualAccess).not.toHaveBeenCalled();

    const reviewButton = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "ทบทวนก่อนบันทึก");
    expect(reviewButton?.disabled).toBe(false);
    await act(async () => reviewButton?.click());
    const review = [...host.querySelectorAll<HTMLDialogElement>("dialog[open]")].find((dialog) => dialog.textContent?.includes("ทบทวนการเปลี่ยนแปลง"));
    expect(review?.textContent).toContain("ข้อมูลอาคาร");
    expect(review?.textContent).toContain("ไม่ได้รับสิทธิ์เฉพาะบุคคล");
    expect(review?.textContent).toContain("เพิ่มสิทธิ์เฉพาะบุคคล");
    expect(review?.textContent).toContain("งานและ KPI");
    expect(review?.textContent).toContain("ถอดสิทธิ์เฉพาะบุคคล");
    expect(actionMocks.grantManualAccess).not.toHaveBeenCalled();
    expect(actionMocks.revokeManualAccess).not.toHaveBeenCalled();
    act(() => root.unmount());
    host.remove();
  });

  it("keeps the drawer open and focuses the active review error when save fails", async () => {
    actionMocks.updateUserAccessAction.mockClear();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    const drawer = host.querySelector<HTMLDialogElement>("dialog.ui-dialog.admin-user-drawer[open]")!;
    const name = drawer.querySelector<HTMLInputElement>('input[name="displayName"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(name, "พนักงานแก้ไข");
    await act(async () => {
      name.dispatchEvent(new Event("input", { bubbles: true }));
      name.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "ทบทวนก่อนบันทึก")?.click());
    const review = [...host.querySelectorAll<HTMLDialogElement>("dialog[open]")].find((dialog) => dialog.textContent?.includes("ทบทวนการเปลี่ยนแปลง"))!;
    await act(async () => {
      review.querySelector<HTMLInputElement>('.admin-review-check input[type="checkbox"]')?.click();
    });
    await act(async () => review.querySelector<HTMLButtonElement>("button.ui-button-primary")?.click());
    expect(actionMocks.updateUserAccessAction).toHaveBeenCalledOnce();
    const activeReview = [...host.querySelectorAll<HTMLDialogElement>("dialog[open]")].find((dialog) => dialog.textContent?.includes("ทบทวนการเปลี่ยนแปลง"));
    expect(activeReview?.textContent).toContain("บันทึกผู้ใช้ไม่สำเร็จ");
    expect(activeReview?.contains(document.activeElement)).toBe(true);
    expect(host.querySelector("dialog.ui-dialog.admin-user-drawer[open]")).not.toBeNull();
    expect(drawer.querySelector<HTMLInputElement>('input[name="displayName"]')?.value).toBe("พนักงานแก้ไข");
    act(() => root.unmount());
    host.remove();
  });

  it("confirming once grants and revokes exactly the changed modules with one reason", async () => {
    actionMocks.grantManualAccess.mockClear();
    actionMocks.revokeManualAccess.mockClear();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    await act(async () => host.querySelector<HTMLInputElement>('input[name="moduleAccess"][value="buildings"]')?.click());
    await act(async () => host.querySelector<HTMLInputElement>('input[name="moduleAccess"][value="work"]')?.click());
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "ทบทวนก่อนบันทึก")?.click());
    const review = [...host.querySelectorAll<HTMLDialogElement>("dialog[open]")].find((dialog) => dialog.textContent?.includes("ทบทวนการเปลี่ยนแปลง"))!;
    const reason = review.querySelector<HTMLTextAreaElement>('textarea[name="reason"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(reason, "ปรับสิทธิ์ตามหน้าที่รับผิดชอบล่าสุด");
      reason.dispatchEvent(new Event("input", { bubbles: true }));
      review.querySelector<HTMLInputElement>('.admin-review-check input[type="checkbox"]')?.click();
    });
    const confirm = [...review.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "ยืนยันและบันทึก");
    expect(confirm?.disabled).toBe(false);
    await act(async () => confirm?.click());
    expect(actionMocks.grantManualAccess).toHaveBeenCalledTimes(1);
    expect(actionMocks.revokeManualAccess).toHaveBeenCalledTimes(1);
    const grantData = actionMocks.grantManualAccess.mock.calls[0][1] as FormData;
    const revokeData = actionMocks.revokeManualAccess.mock.calls[0][1] as FormData;
    expect(Object.fromEntries(grantData.entries())).toMatchObject({ moduleId: "buildings", reason: "ปรับสิทธิ์ตามหน้าที่รับผิดชอบล่าสุด" });
    expect(grantData.has("roleId")).toBe(false);
    expect(Object.fromEntries(revokeData.entries())).toMatchObject({ assignmentId: "m2", reason: "ปรับสิทธิ์ตามหน้าที่รับผิดชอบล่าสุด" });
    act(() => root.unmount());
    host.remove();
  });

  it("renders Staff, Section, Manager, and custom in the owner's order without a silent selection", async () => {
    const props: AdminUserListProps = {
      ...base,
      positions: [
        ...base.positions,
        { id: "p-staff", code: "staff", name: "Staff", scopeType: "OWN", roleId: "r-staff", roleCode: "work_staff", roleName: "พนักงาน" },
        { id: "p-section", code: "section", name: "Section", scopeType: "TEAM", roleId: "r-section", roleCode: "work_section", roleName: "หัวหน้าส่วน" },
        { id: "p-manager", code: "manager", name: "Manager", scopeType: "SELECTED_TEAMS", roleId: "r-manager", roleCode: "work_manager", roleName: "ผู้จัดการ" },
      ],
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...props} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    const choices = [...host.querySelectorAll<HTMLInputElement>('input[name="positionChoice"]')];
    expect(choices.map((choice) => choice.parentElement?.querySelector("strong")?.textContent)).toEqual(["Staff", "Section", "Manager", "กำหนดเอง"]);
    expect(choices.map((choice) => choice.parentElement?.querySelector("small")?.textContent)).toEqual(["เห็นงานของตัวเอง", "เห็นงานของคนในทีม", "เห็นงานของทุกทีมที่ได้รับมอบหมาย", "เลือกตำแหน่งเดิมที่มีอยู่"]);
    expect(choices.every((choice) => choice.parentElement?.querySelector('.admin-position-choice-check[aria-hidden="true"]')?.textContent === "✓")).toBe(true);
    expect(choices.every((choice) => !choice.checked)).toBe(true);
    act(() => root.unmount());
    host.remove();
  });

  it.each([
    ["staff", "p-staff", "OWN"],
    ["section", "p-section", "TEAM"],
    ["manager", "p-manager", "SELECTED_TEAMS"],
  ])("selecting %s binds its position and expected scope", async (choice, positionId, scopeType) => {
    const props: AdminUserListProps = {
      ...base,
      positions: [
        ...base.positions,
        { id: "p-staff", code: "staff", name: "Staff", scopeType: "OWN", roleId: "r-staff", roleCode: "work_staff", roleName: "พนักงาน" },
        { id: "p-section", code: "section", name: "Section", scopeType: "TEAM", roleId: "r-section", roleCode: "work_section", roleName: "หัวหน้าส่วน" },
        { id: "p-manager", code: "manager", name: "Manager", scopeType: "SELECTED_TEAMS", roleId: "r-manager", roleCode: "work_manager", roleName: "ผู้จัดการ" },
      ],
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...props} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    await act(async () => host.querySelector<HTMLInputElement>(`input[name="positionChoice"][value="${choice}"]`)?.click());
    expect(host.querySelector<HTMLInputElement>('input[name="positionId"]')?.value).toBe(positionId);
    expect(host.querySelector<HTMLSelectElement>('select[name="scopeType"]')?.value).toBe(scopeType);
    act(() => root.unmount());
    host.remove();
  });

  it("custom lists only legacy positions, preserves the current legacy binding, and never shows the unbound warning", async () => {
    const props: AdminUserListProps = {
      ...base,
      positions: [
        ...base.positions,
        { id: "p-staff", code: "staff", name: "Staff", scopeType: "OWN", roleId: "r-staff", roleCode: "work_staff", roleName: "พนักงาน" },
      ],
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...props} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    expect(host.querySelector("dialog[open]")?.textContent).toContain("ตำแหน่งปัจจุบัน: เจ้าหน้าที่");
    await act(async () => host.querySelector<HTMLInputElement>('input[name="positionChoice"][value="custom"]')?.click());
    const custom = host.querySelector<HTMLSelectElement>('select[aria-label="ตำแหน่งกำหนดเองหรือเดิม"]');
    expect([...custom!.options].map((option) => option.textContent)).toEqual(["ผู้ดูแลระบบ", "เจ้าหน้าที่"]);
    expect(custom?.value).toBe("p2");
    const customRow = host.querySelector<HTMLInputElement>('input[value="custom"]')?.closest("label");
    expect(customRow?.nextElementSibling).toBe(custom?.closest("label"));
    expect(customRow?.parentElement?.className).toBe("admin-position-choice-list");
    await act(async () => host.querySelector<HTMLInputElement>('input[name="positionChoice"][value="staff"]')?.click());
    expect(host.querySelector('.admin-custom-position')).toBeNull();
    expect(host.querySelector("dialog[open]")?.textContent).not.toContain("ยังไม่มีตำแหน่งที่ผูกกับตัวเลือกนี้");
    act(() => root.unmount());
    host.remove();
  });

  it("keeps a standard binding and scope unchanged until a custom legacy position is selected", async () => {
    const props: AdminUserListProps = {
      ...base,
      users: base.users.map((user) => user.id === "u1" ? { ...user, positionId: "p-staff", positionName: "ผู้ดูแลระบบ" } : user),
      positions: [
        ...base.positions,
        { id: "p-staff", code: "staff", name: "Staff", scopeType: "OWN", roleId: "r-staff", roleCode: "work_staff", roleName: "พนักงาน" },
      ],
      selectedUserId: "u1",
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...props} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ ผู้ดูแล"));
    await act(async () => edit?.click());
    await act(async () => host.querySelector<HTMLInputElement>('input[name="positionChoice"][value="custom"]')?.click());

    const drawer = host.querySelector<HTMLDialogElement>("dialog[open]")!;
    const review = [...drawer.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "ทบทวนก่อนบันทึก");
    expect(drawer.textContent).toContain("เลือกตําแหน่งเดิมก่อนจึงจะบันทึกได้");
    expect(drawer.querySelector<HTMLInputElement>('input[name="positionId"]')?.value).toBe("p-staff");
    expect(drawer.querySelector<HTMLSelectElement>('select[name="scopeType"]')?.value).toBe("ALL");
    expect(review?.disabled).toBe(true);
    await act(async () => drawer.querySelector<HTMLFormElement>("form")?.requestSubmit());
    expect([...host.querySelectorAll<HTMLDialogElement>("dialog[open]")].some((dialog) => dialog.textContent?.includes("ทบทวนการเปลี่ยนแปลง"))).toBe(false);
    act(() => root.unmount());
    host.remove();
  });

  it("applies a selected legacy position's own scope and reviews the real before and after", async () => {
    const props: AdminUserListProps = {
      ...base,
      users: base.users.map((user) => user.id === "u1" ? { ...user, positionId: "p-staff", positionName: "ผู้ดูแลระบบ" } : user),
      positions: [
        ...base.positions,
        { id: "p-staff", code: "staff", name: "Staff", scopeType: "OWN", roleId: "r-staff", roleCode: "work_staff", roleName: "พนักงาน" },
      ],
      selectedUserId: "u1",
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...props} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ ผู้ดูแล"));
    await act(async () => edit?.click());
    await act(async () => host.querySelector<HTMLInputElement>('input[name="positionChoice"][value="custom"]')?.click());
    const custom = host.querySelector<HTMLSelectElement>('select[aria-label="ตำแหน่งกำหนดเองหรือเดิม"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(custom, "p2");
      custom.dispatchEvent(new Event("change", { bubbles: true }));
    });

    const drawer = host.querySelector<HTMLDialogElement>("dialog[open]")!;
    expect(drawer.querySelector<HTMLInputElement>('input[name="positionId"]')?.value).toBe("p2");
    expect(drawer.querySelector<HTMLSelectElement>('select[name="scopeType"]')?.value).toBe("OWN");
    await act(async () => drawer.querySelector<HTMLFormElement>("form")?.requestSubmit());
    const review = [...host.querySelectorAll<HTMLDialogElement>("dialog[open]")].find((dialog) => dialog.textContent?.includes("ทบทวนการเปลี่ยนแปลง"))!;
    const positionRow = [...review.querySelectorAll<HTMLTableRowElement>("tbody tr")].find((row) => row.querySelector("th")?.textContent === "ชุดงาน");
    const scopeRow = [...review.querySelectorAll<HTMLTableRowElement>("tbody tr")].find((row) => row.querySelector("th")?.textContent === "ขอบเขตข้อมูล");
    expect(positionRow?.textContent).toContain("ผู้ดูแลระบบ");
    expect(positionRow?.textContent).toContain("เจ้าหน้าที่");
    expect(scopeRow?.textContent).toContain("ทุกข้อมูลในระบบ");
    expect(scopeRow?.textContent).toContain("เฉพาะงานของผู้ใช้");
    act(() => root.unmount());
    host.remove();
  });

  it("warns for an unbound standard choice and scope mismatch without exposing a role code", async () => {
    const props: AdminUserListProps = {
      ...base,
      positions: [
        ...base.positions,
        { id: "p-staff", code: "staff", name: "Staff", scopeType: "TEAM", roleId: "r-staff", roleCode: "work_staff", roleName: "พนักงาน" },
      ],
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...props} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    await act(async () => host.querySelector<HTMLInputElement>('input[name="positionChoice"][value="section"]')?.click());
    const dialog = host.querySelector<HTMLDialogElement>("dialog[open]")!;
    expect(dialog.textContent).toContain("ยังไม่มีตำแหน่งที่ผูกกับตัวเลือกนี้");
    expect(dialog.textContent).not.toContain("work_section");
    await act(async () => host.querySelector<HTMLInputElement>('input[name="positionChoice"][value="staff"]')?.click());
    expect(dialog.textContent).toContain("ตำแหน่งนี้มีขอบเขตต่างจากค่าเริ่มต้นของตัวเลือก");
    expect(dialog.querySelector<HTMLSelectElement>('select[name="scopeType"]')?.value).toBe("TEAM");
    expect(dialog.textContent).not.toContain("work_staff");
    act(() => root.unmount());
    host.remove();
  });

  it("requires the review checkbox before a non-sensitive change can be saved", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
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
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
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
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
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

  it("keeps position and capability codes only inside the closed advanced disclosure", async () => {
    const props: AdminUserListProps = {
      ...base,
      positions: base.positions.map((position) => position.id === "p2" ? { ...position, code: "legacy_position_code_123" } : position),
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...props} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    const drawer = host.querySelector<HTMLDialogElement>("dialog[open]")!;
    const advanced = [...drawer.querySelectorAll<HTMLDetailsElement>("details")].find((item) => item.textContent?.includes("ขั้นสูง · บทบาทและรหัสสิทธิ์"));
    expect(advanced?.open).toBe(false);
    expect(advanced?.textContent).toContain("legacy_position_code_123");
    expect(advanced?.textContent).toContain("guarantee.case.read");
    const normalFlow = drawer.cloneNode(true) as HTMLDialogElement;
    normalFlow.querySelector(".admin-user-advanced")?.remove();
    expect(normalFlow.textContent).not.toContain("legacy_position_code_123");
    act(() => root.unmount());
    host.remove();
  });

  it("does not misreport implicit platform-admin access as no rights", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ ผู้ดูแล"));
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
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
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

  it("grants module with scope OWN by default and no selectedTeamIds", async () => {
    actionMocks.grantManualAccess.mockClear();
    actionMocks.revokeManualAccess.mockClear();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    await act(async () => host.querySelector<HTMLInputElement>('input[name="moduleAccess"][value="buildings"]')?.click());
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "ทบทวนก่อนบันทึก")?.click());
    const review = [...host.querySelectorAll<HTMLDialogElement>("dialog[open]")].find((dialog) => dialog.textContent?.includes("ทบทวนการเปลี่ยนแปลง"))!;
    const reason = review.querySelector<HTMLTextAreaElement>('textarea[name="reason"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(reason, "เหตุผลทดสอบการยืนยัน");
      reason.dispatchEvent(new Event("input", { bubbles: true }));
      review.querySelector<HTMLInputElement>('.admin-review-check input[type="checkbox"]')?.click();
    });
    const confirm = [...review.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "ยืนยันและบันทึก");
    expect(confirm?.disabled).toBe(false);
    await act(async () => confirm?.click());
    expect(actionMocks.grantManualAccess).toHaveBeenCalledTimes(1);
    const grantData = actionMocks.grantManualAccess.mock.calls[0][1] as FormData;
    expect(grantData.get("scopeType")).toBe("OWN");
    expect(grantData.getAll("selectedTeamIds")).toEqual([]);
    act(() => root.unmount());
    host.remove();
  });

  it("disables confirm when TEAM scope chosen without a team", async () => {
    const props: AdminUserListProps = {
      ...base,
      selectedUserId: "u2",
      positionTeams: [{ positionId: "p2", teamId: "t1" }],
      users: base.users.map((u) => u.id === "u2" ? { ...u, teamId: null } : u),
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...props} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    const drawer = host.querySelector<HTMLDialogElement>("dialog[open]")!;
    await act(async () => {
      const scopeSelect = drawer.querySelector<HTMLSelectElement>('select[name="scopeType"]')!;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(scopeSelect, "TEAM");
      scopeSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const reviewButton = [...drawer.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "ทบทวนก่อนบันทึก");
    expect(reviewButton?.disabled).toBe(true);
    act(() => root.unmount());
    host.remove();
  });

  it("disables confirm when SELECTED_TEAMS chosen without teams", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    const drawer = host.querySelector<HTMLDialogElement>("dialog[open]")!;
    await act(async () => {
      const scopeSelect = drawer.querySelector<HTMLSelectElement>('select[name="scopeType"]')!;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(scopeSelect, "SELECTED_TEAMS");
      scopeSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const reviewButton = [...drawer.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "ทบทวนก่อนบันทึก");
    expect(reviewButton?.disabled).toBe(true);
    act(() => root.unmount());
    host.remove();
  });

  it("keeps review open on failed grant and renders role=alert", async () => {
    actionMocks.grantManualAccess.mockImplementation(async () => ({
      ok: false,
      message: "ต้องเลือกทีมหนึ่งทีม",
    }));
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdminUserList {...base} />));
    const edit = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("จัดการสิทธิ์ พนักงาน"));
    await act(async () => edit?.click());
    await act(async () => host.querySelector<HTMLInputElement>('input[name="moduleAccess"][value="buildings"]')?.click());
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "ทบทวนก่อนบันทึก")?.click());
    const review = [...host.querySelectorAll<HTMLDialogElement>("dialog[open]")].find((dialog) => dialog.textContent?.includes("ทบทวนการเปลี่ยนแปลง"))!;
    const reason = review.querySelector<HTMLTextAreaElement>('textarea[name="reason"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(reason, "เหตุผลทดสอบการยืนยันที่ล้มเหลว");
      reason.dispatchEvent(new Event("input", { bubbles: true }));
      review.querySelector<HTMLInputElement>('.admin-review-check input[type="checkbox"]')?.click();
    });
    const confirm = [...review.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "ยืนยันและบันทึก");
    expect(confirm?.disabled).toBe(false);
    await act(async () => confirm?.click());
    expect(actionMocks.grantManualAccess).toHaveBeenCalledTimes(1);
    await act(async () => {});
    await new Promise((r) => setTimeout(r, 200));
    await act(async () => {});
    const reviewStillOpen = [...host.querySelectorAll<HTMLDialogElement>("dialog[open]")].some((dialog) => dialog.textContent?.includes("ทบทวนการเปลี่ยนแปลง"));
    const alert = host.querySelector('[role="alert"]');
    expect(reviewStillOpen).toBe(true);
    expect(alert?.textContent).toContain("ต้องเลือกทีมหนึ่งทีม");
    act(() => root.unmount());
    host.remove();
  });

  it("shows live reason character counter and blocking reason when confirm disabled", () => {
    const source = readFileSync(resolve("src/components/admin-user-list.tsx"), "utf8");
    expect(source).toContain("ตอนนี้ ${reason.trim().length})");
    expect(source).toContain("admin-review-block-reason");
    expect(source).toContain("aria-live=\"polite\"");
  });

  it("review diff shows capability Thai labels not raw codes", () => {
    const source = readFileSync(resolve("src/components/admin-user-list.tsx"), "utf8");
    expect(source).toContain("catalog.get(code)?.labelTh ?? code");
  });
});
