// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const liveRefresh = vi.hoisted(() => ({
  create: vi.fn(),
  request: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/work",
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/lib/live-refresh", () => ({
  liveRefreshTiming: { requestTimeout: 30_000 },
  createLiveRefreshLoop: liveRefresh.create,
}));

import { WorkLiveRefresh } from "./work-live-refresh";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.clearAllMocks();
  document.body.replaceChildren();
});

describe("WorkLiveRefresh", () => {
  it("mounts the live-refresh loop without rendering a utility row", async () => {
    liveRefresh.create.mockReturnValue({
      request: liveRefresh.request,
      resume: liveRefresh.resume,
      stop: liveRefresh.stop,
    });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(<WorkLiveRefresh initialUpdatedAt="2026-11-23T00:00:00.000Z" />);
    });

    expect(liveRefresh.create).toHaveBeenCalledOnce();
    expect(host.innerHTML).toBe("");
    expect(document.querySelector(".work-live-refresh")).toBeNull();
    expect(document.body.textContent).not.toContain("อัปเดตล่าสุด");
    expect(document.body.textContent).not.toContain("อัปเดตข้อมูล");

    await act(async () => root.unmount());
    expect(liveRefresh.stop).toHaveBeenCalledOnce();
  });
});
