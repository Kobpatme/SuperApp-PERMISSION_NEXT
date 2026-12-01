// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  archivePosition: vi.fn(),
  archiveTeam: vi.fn(),
}));

vi.mock("@/app/(platform)/admin/actions", () => ({
  archivePositionAction: actions.archivePosition,
  createPositionAction: vi.fn(),
  createTeamAction: vi.fn(),
  deleteTeamAction: actions.archiveTeam,
  restorePositionAction: vi.fn(),
  restoreTeamAction: vi.fn(),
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
  it.each([
    ["positions" as const, "ตำแหน่งใช้งาน", "ตำแหน่งปิดแล้ว"],
    ["teams" as const, "ทีมใช้งาน", "ทีมปิดแล้ว"],
  ])(
    "keeps archived %s out of the active card list",
    async (section, activeName, archivedName) => {
      await act(async () =>
        root.render(<AdminPositionsTeams section={section} {...shared} />),
      );

      const activeList = host.querySelector(".admin-organization-cards");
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
      const archiveButton = [
        ...host.querySelectorAll<HTMLButtonElement>('button[type="submit"]'),
      ].find((button) => button.textContent === "ปิดใช้งาน")!;

      await act(async () => archiveButton.click());

      expect(action).not.toHaveBeenCalled();
      const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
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
});
