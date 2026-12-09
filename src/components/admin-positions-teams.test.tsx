// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  archivePosition: vi.fn(),
  archiveTeam: vi.fn(),
  deletePosition: vi.fn(),
  deleteTeam: vi.fn(),
  restorePosition: vi.fn(),
  restoreTeam: vi.fn(),
}));

vi.mock("@/app/(platform)/admin/actions", () => ({
  archivePositionAction: actions.archivePosition,
  createPositionAction: vi.fn(),
  createTeamAction: vi.fn(),
  deleteTeamAction: actions.archiveTeam,
  deletePositionPermanentlyAction: actions.deletePosition,
  deleteTeamPermanentlyAction: actions.deleteTeam,
  restorePositionAction: actions.restorePosition,
  restoreTeamAction: actions.restoreTeam,
  updatePositionAction: vi.fn(),
  updateTeamAction: vi.fn(),
}));

import { AdminPositionsTeams } from "./admin-positions-teams";

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const positions = [
  {
    id: "position-active",
    code: "active",
    name: "ตำแหน่งใช้งาน",
    scopeType: "OWN",
    roleId: "role-1",
    roleName: "ผู้ใช้",
    isActive: true,
    userCount: 0,
  },
  {
    id: "position-archived",
    code: "archived",
    name: "ตำแหน่งปิดแล้ว",
    scopeType: "OWN",
    roleId: "role-1",
    roleName: "ผู้ใช้",
    isActive: false,
    userCount: 0,
  },
];
const teams = [
  {
    id: "team-active",
    code: "active",
    name: "ทีมใช้งาน",
    isActive: true,
    memberCount: 0,
  },
  {
    id: "team-archived",
    code: "archived",
    name: "ทีมปิดแล้ว",
    isActive: false,
    memberCount: 0,
  },
];
const shared = {
  positions,
  teams,
  roles: [{ id: "role-1", name: "ผู้ใช้" }],
  positionTeams: [],
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  actions.archivePosition
    .mockReset()
    .mockResolvedValue({ ok: true, message: "" });
  actions.archiveTeam.mockReset().mockResolvedValue({ ok: true, message: "" });
  for (const action of [actions.deletePosition, actions.deleteTeam, actions.restorePosition, actions.restoreTeam]) {
    action.mockReset().mockResolvedValue({ ok: true, message: "บันทึกแล้ว" });
  }
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value() {
      this.setAttribute("open", "");
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value() {
      this.removeAttribute("open");
      this.dispatchEvent(new Event("close"));
    },
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.querySelectorAll("dialog").forEach((dialog) => dialog.remove());
});

describe("AdminPositionsTeams regressions", () => {
  it.each(["positions", "teams"] as const)("keeps %s rows free of forms", async (section) => {
    await act(async () => root.render(<AdminPositionsTeams section={section} {...shared} />));
    const rows = [...host.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.querySelector("input, form")).toBeNull();
      expect([...row.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["จัดการ"]);
    }
  });
  it.each([
    ["positions" as const, "ตำแหน่งใช้งาน", "ตำแหน่งปิดแล้ว"],
    ["teams" as const, "ทีมใช้งาน", "ทีมปิดแล้ว"],
  ])(
    "keeps archived %s out of the active table",
    async (section, activeName, archivedName) => {
      await act(async () =>
        root.render(<AdminPositionsTeams section={section} {...shared} />),
      );

      const activeList = host.querySelector(":scope > section > .admin-table-wrap");
      const archiveList = host.querySelector(".admin-archived-list");
      expect(activeList?.textContent).toContain(activeName);
      expect(activeList?.textContent).not.toContain(archivedName);
      expect(archiveList?.textContent).toContain(archivedName);
    },
  );

  it.each([
    [
      "positions" as const,
      "ปิดใช้งานตําแหน่ง",
      actions.archivePosition,
      "positionId",
      "position-active",
    ],
    [
      "teams" as const,
      "ปิดใช้งานทีม",
      actions.archiveTeam,
      "teamId",
      "team-active",
    ],
  ])(
    "requires confirmation before archiving %s",
    async (section, dialogTitle, action, field, id) => {
      await act(async () =>
        root.render(<AdminPositionsTeams section={section} {...shared} />),
      );
      await act(async () => host.querySelector<HTMLButtonElement>('tbody [aria-haspopup="dialog"]')!.click());
      const archiveButton = [
        ...host.querySelectorAll<HTMLButtonElement>('button[type="submit"]'),
      ].find((button) => button.textContent === "ปิดใช้งาน")!;

      await act(async () => archiveButton.click());

      expect(action).not.toHaveBeenCalled();
      const dialog = host.querySelector<HTMLDialogElement>(".admin-manage-drawer dialog[open]")!;
      expect(dialog.textContent).toContain(dialogTitle);

      await act(async () => {
        [...dialog.querySelectorAll("button")]
          .find((button) => button.textContent === "ปิดใช้งาน")!
          .click();
      });
      expect(action).toHaveBeenCalledTimes(1);
      expect(action.mock.calls[0][1]).toBeInstanceOf(FormData);
      expect((action.mock.calls[0][1] as FormData).get(field)).toBe(id);
    },
  );
  it.each([["positions", "positionId", actions.deletePosition, "position"], ["teams", "teamId", actions.deleteTeam, "team"]] as const)(
    "submits typed confirmation and reason from the %s drawer for both statuses",
    async (section, field, action, prefix) => {
      await act(async () => root.render(<AdminPositionsTeams section={section} {...shared} />));
      host.querySelector<HTMLDetailsElement>(".admin-archived-list")!.open = true;
      const triggers = [...host.querySelectorAll<HTMLButtonElement>('tbody [aria-haspopup="dialog"]')];
      for (const [index, status] of ["active", "archived"].entries()) {
        await act(async () => triggers[index].click());
        const danger = host.querySelector<HTMLElement>(".admin-manage-drawer[open] .admin-drawer-danger")!;
        const form = danger.querySelector("form")!;
        const code = form.querySelector<HTMLInputElement>('[name="confirmEmail"]')!;
        const reason = form.querySelector<HTMLInputElement>('[name="reason"]')!;
        expect(code.closest("label")?.textContent?.trim()).toBe(section === "teams" ? "พิมพ์รหัสทีมยืนยัน" : "พิมพ์รหัสตำแหน่งยืนยัน");
        expect(code.required).toBe(true);
        expect(reason.required).toBe(true);
        expect(form.textContent).toContain("ลบถาวร");
        await act(async () => form.requestSubmit());
        expect(danger.querySelector("dialog[open]")).toBeNull();
        code.value = status;
        reason.value = "ทดสอบโดยไม่แก้ข้อมูลจริง";
        await act(async () => form.requestSubmit());
        expect(danger.querySelector('dialog[open]')?.textContent).toContain("ลบถาวร");
        expect(action).toHaveBeenCalledTimes(index);
        await act(async () => danger.querySelector<HTMLInputElement>('dialog[open] .admin-delete-ack input')!.click());
        await act(async () => danger.querySelector<HTMLButtonElement>('dialog[open] .ui-dialog-actions .ui-button-danger')!.click());
        expect(action).toHaveBeenCalledTimes(index + 1);
        expect(Object.fromEntries(action.mock.calls[index][1])).toEqual({ [field]: `${prefix}-${status}`, confirmEmail: status, reason: reason.value });
        await act(async () => host.querySelector<HTMLButtonElement>(".admin-manage-drawer [data-dialog-close]")!.click());
      }
    },
  );
  it.each([["positions", "positionId", actions.restorePosition, "position-archived"], ["teams", "teamId", actions.restoreTeam, "team-archived"]] as const)(
    "restores archived %s from the drawer", async (section, field, action, id) => {
      await act(async () => root.render(<AdminPositionsTeams section={section} {...shared} />));
      host.querySelector<HTMLDetailsElement>(".admin-archived-list")!.open = true;
      await act(async () => host.querySelector<HTMLButtonElement>('.admin-archived-list tbody button')!.click());
      const form = host.querySelector<HTMLFormElement>(".admin-manage-drawer[open] .admin-drawer-section form")!;
      expect(form.textContent).toContain("เปิดใช้งานอีกครั้ง");
      await act(async () => form.requestSubmit());
      expect(action).toHaveBeenCalledTimes(1);
      expect((action.mock.calls[0][1] as FormData).get(field)).toBe(id);
    },
  );
});
