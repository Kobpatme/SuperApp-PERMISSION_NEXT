// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlatformRenderWatchdog, platformRenderWatchdogTimeout } from "./platform-render-watchdog";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
  history.replaceState(null, "", "/");
});

describe("PlatformRenderWatchdog", () => {
  it("alerts with reload and login options when a Work page remains on its skeleton", async () => {
    vi.useFakeTimers();
    history.replaceState(null, "", "/work/mine?page=2");
    const main = document.createElement("main");
    main.innerHTML = '<div class="loading-workspace">skeleton</div>';
    const host = document.createElement("div");
    document.body.append(main, host);
    const root = createRoot(host);
    await act(async () => root.render(<PlatformRenderWatchdog/>));
    await act(async () => vi.advanceTimersByTime(platformRenderWatchdogTimeout));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("ใช้เวลาโหลดนาน");
    expect(host.querySelector("button")?.textContent).toBe("ลองใหม่");
    expect(host.querySelector("a")?.getAttribute("href")).toBe("/login?next=%2Fwork%2Fmine%3Fpage%3D2");
    await act(async () => root.unmount());
  });
});
