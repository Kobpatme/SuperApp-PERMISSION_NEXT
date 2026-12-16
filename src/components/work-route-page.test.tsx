import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const mocks = vi.hoisted(() => ({ access: vi.fn(), model: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/access", () => ({ getAccessContext: mocks.access }));
vi.mock("@/lib/work-read-model", () => ({ getWorkReadModel: mocks.model }));
vi.mock("@/features/work/screens/my-work", () => ({ MyWorkDashboard: () => null, MyTasksScreen: () => null }));
vi.mock("@/features/work/screens/team-command", () => ({ TeamCommandScreen: () => null }));
vi.mock("@/features/work/screens/assignment-center", () => ({ AssignmentCenterScreen: () => null }));
vi.mock("@/features/work/screens/people-overview", () => ({ PeopleOverviewScreen: () => null }));
vi.mock("@/features/work/screens/job-tracker", () => ({ JobTrackerScreen: () => null }));
vi.mock("@/features/work/screens/kpi-workspace", () => ({ KpiWorkspaceScreen: () => null }));
vi.mock("@/features/work/screens/reports", () => ({ WorkReportsScreen: () => null }));
vi.mock("@/features/work/components/work-screen-shell", () => ({
  WorkScreenShell: ({ title, children }: { title: string; children?: React.ReactNode }) => <section><h1>{title}</h1>{children}</section>,
  WorkEmpty: () => <p>empty</p>,
  WorkUnavailable: () => <p>unavailable</p>,
}));
vi.mock("@/components/ui/truncated-text", () => ({ TruncatedText: ({ text }: { text: string }) => <span>{text}</span> }));
import { WorkRoutePage } from "@/components/work-route-page";
const render = renderToStaticMarkup;
const userId = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.access.mockResolvedValue({ allowed: true, userId, permissions: ["work.task.manage"] });
  mocks.model.mockResolvedValue({ generatedAt: "2026-10-08T00:00:00Z", tasks: [], source: { status: "ready" }, activities: [] });
});
it.each(["mine", "mine-list", "due"])("scopes %s to the current owner before fetching a limited task set", async (view) => {
  await WorkRoutePage({ view });
  expect(mocks.model).toHaveBeenCalledWith(expect.anything(), { owner: userId }, undefined);
});
it("retains the authorized team scope for team views", async () => {
  await WorkRoutePage({ view: "team" });
  expect(mocks.model).toHaveBeenCalledWith(expect.anything(), {}, undefined);
});
it("enforces the report-specific scope on the legacy report URL too", async () => {
  mocks.access.mockResolvedValue({ allowed: true, userId, permissions: ["work.task.read", "work.report.read"] });
  await WorkRoutePage({ view: "reports" });
  expect(mocks.model).toHaveBeenCalledWith(expect.anything(), {}, "work.report.read");
});
it("does not load report data before checking permission", async () => {
  await WorkRoutePage({ view: "reports" });
  expect(mocks.model).not.toHaveBeenCalled();
});

it("renders the activity screen for the activity query view", async () => {
  mocks.access.mockResolvedValue({ allowed: true, userId, permissions: ["activity.event.read"] });

  const html = render(await WorkRoutePage({ view: "activity" }));

  expect(html).toContain("กิจกรรมงาน");
  expect(html).not.toContain("ภาพรวมองค์กร");
});

it("renders only the human label and an authorized source link", async () => {
  mocks.access.mockResolvedValue({ allowed: true, userId, permissions: ["activity.event.read"] });
  mocks.model.mockResolvedValue({ generatedAt: "2026-10-08T00:00:00Z", source: { status: "ready" }, assignmentOptions: [], activities: [{ id: "event-1", eventLabel: "เพิ่มงาน", ownerName: "ผู้ใช้งาน", entityId: "task-1", occurredAt: "2026-10-08T00:00:00Z", sourceHref: "/work?record=task-1" }] });
  const html = render(await WorkRoutePage({ view: "activity", activityFilters: { owner: userId, from: "2026-10-01", to: "2026-10-08" } }));
  expect(html).toContain("เพิ่มงาน");
  expect(html).toContain("เปิดรายการต้นทาง");
  expect(html).toContain("/work?record=task-1");
  expect(html).not.toContain("work.task.created.v1");
  expect(mocks.model).toHaveBeenCalledWith(expect.anything(), {}, undefined, undefined, { owner: userId, from: "2026-10-01", to: "2026-10-08" });
});

it("does not render a link when the source is outside the user's authorization", async () => {
  mocks.access.mockResolvedValue({ allowed: true, userId, permissions: ["activity.event.read"] });
  mocks.model.mockResolvedValue({ generatedAt: "2026-10-08T00:00:00Z", source: { status: "ready" }, assignmentOptions: [], activities: [{ id: "event-2", eventLabel: "อัปเดตงาน", ownerName: "ผู้ใช้งาน", entityId: "task-2", occurredAt: "2026-10-08T00:00:00Z" }] });
  const html = render(await WorkRoutePage({ view: "activity" }));
  expect(html).not.toContain("เปิดรายการต้นทาง");
  expect(html).toContain("รายการที่อยู่ในขอบเขตสิทธิ์");
});
