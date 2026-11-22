// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { WorkReadModel, WorkTaskRecord } from "@/lib/work-read-model";
import type { AuthorizationSubject } from "@/lib/authorization";
import { MyTasksWorkspace } from "./my-tasks-workspace";

const replaced: string[] = [];
const searchParamsState = vi.hoisted(() => ({ current: new URLSearchParams("") }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: (url: string) => { replaced.push(url); } }),
  usePathname: () => "/work/mine",
  useSearchParams: () => searchParamsState.current,
}));

vi.mock("@/features/work/components/task-actions", () => ({
  TaskActionControls: () => null,
  TaskNoteForm: () => null,
}));

const subject: AuthorizationSubject = { userId: "u-1", teamIds: [], grants: [{ permission: "work.task.read", scope: "OWN" as const }] };

const task = (overrides: Partial<WorkReadModel["tasks"][number]> = {}): WorkReadModel["tasks"][number] => ({
  id: "task-1", title: "ตรวจสอบคำขอ", description: null, status: "in_progress", statusLabel: "กำลังทำ",
  priority: "normal", dueAt: null, completedAt: null, updatedAt: "2026-10-25T00:00:00Z", ownerId: "u-1",
  ownerName: "ผู้ใช้หนึ่ง", teamId: "team-1", teamName: "ทีมอาคาร", jobCode: "JOB-001", mainKpi: null,
  subKpi: null, note: null, kpiWeight: "1", version: 1, ...overrides,
});

const model = (overrides: Partial<WorkReadModel> = {}): WorkReadModel => ({
  creationKey: "k", generatedAt: "2026-10-25T00:00:00Z",
  source: { moduleId: "work", status: "ready", itemCount: 0, message: "" },
  tasks: [], activities: [], items: [], statusCounts: {}, people: [], jobGroups: [], assignmentOptions: [],
  kpiOptions: [], personalAssignments: [], kpiCards: [], scores: [], facts: [], weightedReport: { totalWeight: "0" },
  ...overrides,
}) as unknown as WorkReadModel;

type ExtraProps = { savedViewsEnabled?: boolean; bulkCapabilities?: { copy: boolean } };

function renderWorkspace(overrides: Partial<WorkReadModel> = {}, extra: ExtraProps = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(<MyTasksWorkspace model={model(overrides)} subject={subject} userId="u-1" {...extra} />));
  return container;
}

beforeEach(() => { replaced.length = 0; searchParamsState.current = new URLSearchParams(""); });
afterEach(() => { document.body.innerHTML = ""; localStorage.clear(); vi.restoreAllMocks(); });

describe("MyTasksWorkspace", () => {
  it("renders a truthful x–y of N from the server total, not the loaded rows", () => {
    const container = renderWorkspace({ total: 137, page: 1, pageSize: 50, tasks: [task(), task()] });
    expect(container.textContent).toContain("แสดง 1–50 จาก 137 งานในรายการนี้");
  });

  it("shows the last partial page range", () => {
    const container = renderWorkspace({ total: 137, page: 3, pageSize: 50, tasks: [task(), task()] });
    expect(container.textContent).toContain("แสดง 101–137 จาก 137 งานในรายการนี้");
  });

  it("disables prev on page 1 and next on the last page", () => {
    const container = renderWorkspace({ total: 50, page: 1, pageSize: 50, tasks: [task()] });
    expect(container.querySelector('button[aria-label="หน้าก่อนหน้า"]')!.getAttribute("disabled")).toBe("");
    expect(container.querySelector('button[aria-label="หน้าถัดไป"]')!.getAttribute("disabled")).toBe("");
    expect(container.textContent).toContain("หน้า 1 / 1");
  });

  it("navigates to the next page while keeping the current sort", () => {
    searchParamsState.current = new URLSearchParams("sort=due");
    const container = renderWorkspace({ total: 137, page: 1, pageSize: 50 });
    act(() => { container.querySelector<HTMLButtonElement>('button[aria-label="หน้าถัดไป"]')!.click(); });
    expect(replaced).toHaveLength(1);
    expect(replaced[0]).toContain("page=2");
    expect(replaced[0]).toContain("sort=due");
  });

  it("changing the sort resets to page 1", () => {
    searchParamsState.current = new URLSearchParams("page=3&sort=recent");
    const container = renderWorkspace({ total: 137, page: 3, pageSize: 50 });
    const select = container.querySelector<HTMLSelectElement>("select")!;
    act(() => { select.value = "due"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(replaced.some((url) => { const p = new URLSearchParams(url.split("?")[1]); return p.get("sort") === "due" && p.get("page") === "1"; })).toBe(true);
  });

  it("shows an empty state when nothing matches", () => {
    const container = renderWorkspace({ total: 0, page: 1, pageSize: 50 });
    expect(container.textContent).toContain("ยังไม่มีงานที่ตรงกับเงื่อนไข");
    expect(container.textContent).toContain("ยังไม่มีงานในรายการนี้");
  });

  it("renders saved views only when the parent opts in", () => {
    expect(renderWorkspace().querySelector("details.saved-views")).toBeNull();
    expect(renderWorkspace({}, { savedViewsEnabled: true }).querySelector("details.saved-views")).not.toBeNull();
  });

  it("round-trips a saved view and resets to page 1", () => {
    localStorage.setItem("permission-next:views:work-mine:live", JSON.stringify([{
      id: "v1", name: "ทดสอบ",
      settings: { q: "ด่วน", status: "in_progress", year: "", month: "", team: "", source: "", sort: "due" },
    }]));
    const container = renderWorkspace({}, { savedViewsEnabled: true });
    const details = container.querySelector("details.saved-views") as HTMLDetailsElement;
    act(() => { details.open = true; details.dispatchEvent(new Event("toggle")); });
    act(() => { container.querySelector<HTMLButtonElement>(".saved-view-link")!.click(); });
    expect(replaced.some((url) => { const p = new URLSearchParams(url.split("?")[1]); return p.get("q") === "ด่วน" && p.get("status") === "in_progress" && p.get("sort") === "due" && p.get("page") === "1"; })).toBe(true);
  });

  it("hides bulk actions when the parent does not pass the capability flag", () => {
    const withCap = renderWorkspace({ tasks: [task()] }, { bulkCapabilities: { copy: true } });
    act(() => { withCap.querySelector<HTMLInputElement>('input[aria-label="เลือกงานทุกแถวในหน้านี้"]')!.click(); });
    expect(withCap.querySelector('button[data-bulk-action="copy"]')).not.toBeNull();

    const withoutCap = renderWorkspace({ tasks: [task()] });
    act(() => { withoutCap.querySelector<HTMLInputElement>('input[aria-label="เลือกงานทุกแถวในหน้านี้"]')!.click(); });
    expect(withoutCap.querySelector('button[data-bulk-action="copy"]')).toBeNull();
  });
});
