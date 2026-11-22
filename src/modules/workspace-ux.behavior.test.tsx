// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PermissionOutWorkspace } from "@/modules/permission-out/workspace";
import { SiteFacilityWorkspace } from "@/modules/site-facility/workspace";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/page-header", () => ({ PageHeader: ({ title }: { title: string }) => <header>{title}</header> }));
vi.mock("@/components/map-workspace/network-map", () => ({
  NetworkMap: ({ filterOverlay }: { filterOverlay?: React.ReactNode }) => <div>{filterOverlay}</div>,
}));
vi.mock("@/components/map-workspace/dataset-workspace", () => ({ DatasetWorkspace: () => <div /> }));
vi.mock("@/components/ui/dialog", () => ({ ConfirmDialog: () => null }));

function jsonResponse(value: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } }));
}

function change(input: HTMLInputElement, value: string) {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function flush() {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("workspace search UX", () => {
  it("debounces five permission project keystrokes into one request and keeps prior results while searching", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("projects?")) return jsonResponse([{ id: "p1", title: "โครงการเดิม", createdAt: "2026-01-01T00:00:00Z", total: 1 }]);
      return jsonResponse([]);
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(<PermissionOutWorkspace view="projects" permissions={["*"]} />));
    await flush();
    fetchMock.mockClear();

    const input = container.querySelector("input") as HTMLInputElement;
    for (const value of ["ก", "กร", "กรุ", "กรุง", "กรุงเ"]) change(input, value);
    expect(container.textContent).toContain("โครงการเดิม");
    expect(container.textContent).toContain("กำลังค้นหา");
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => { await vi.advanceTimersByTimeAsync(275); });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    root.unmount();
  });

  it("debounces five site filter keystrokes into one list/map request batch", async () => {
    const empty = { rows: [], total: 0, withoutCoordinates: 0, yearly: null, monthly: null, groups: [], page: 1, mapLimited: false };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("site-options")) return jsonResponse({});
      if (url.includes("notifications")) return jsonResponse([]);
      return jsonResponse(empty);
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(<SiteFacilityWorkspace permissions={["*"]} />));
    await flush();
    fetchMock.mockClear();

    const input = container.querySelector("input") as HTMLInputElement;
    for (const value of ["S", "SI", "SIT", "SITE", "SITE-"]) change(input, value);
    expect(container.textContent).toContain("กำลังค้นหา");
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => { await vi.advanceTimersByTimeAsync(275); });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/sites?"))).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/sites/map?"))).toHaveLength(1);
    root.unmount();
  });

  it("shows a coded Thai error with request id and retries without exposing the upstream message", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockImplementationOnce(() => jsonResponse({ code: "FORBIDDEN", error: "sensitive upstream", requestId: "req-123" }, 403))
      .mockImplementation(() => jsonResponse([]));
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(<PermissionOutWorkspace view="projects" permissions={["*"]} />));
    await flush();

    expect(container.textContent).toContain("ยังไม่มีสิทธิ์");
    expect(container.textContent).toContain("req-123");
    expect(container.textContent).not.toContain("sensitive upstream");
    const retry = [...container.querySelectorAll("button")].find((button) => button.textContent?.includes("ลองอีกครั้ง"));
    expect(retry).toBeTruthy();
    await act(async () => retry?.click());
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    root.unmount();
  });
});
