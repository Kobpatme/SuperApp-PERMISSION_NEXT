// @vitest-environment happy-dom
import { StrictMode, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useUnsavedGuard, type UseUnsavedGuardReturn } from "./use-unsaved-guard";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("useUnsavedGuard", () => {
  const mounted: Array<() => Promise<void>> = [];
  afterEach(async () => {
    while (mounted.length) await mounted.pop()?.();
    vi.restoreAllMocks();
  });

  async function renderGuard(dirty: boolean, onConfirm = vi.fn()) {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    let guard: UseUnsavedGuardReturn | undefined;
    function Fixture({ value }: { value: boolean }) {
      guard = useUnsavedGuard({ dirty: value, onConfirm });
      return null;
    }
    await act(async () => root.render(<StrictMode><Fixture value={dirty} /></StrictMode>));
    mounted.push(async () => { await act(async () => root.unmount()); host.remove(); });
    return {
      get guard() { if (!guard) throw new Error("guard not rendered"); return guard; },
      rerender: async (value: boolean) => act(async () => root.render(<StrictMode><Fixture value={value} /></StrictMode>)),
      onConfirm,
    };
  }

  it("blocks in-app navigation while dirty and opens one leave request", async () => {
    const view = await renderGuard(true);
    const anchor = document.createElement("a");
    anchor.href = "/next";
    document.body.append(anchor);
    try {
      const first = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
      const second = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
      await act(async () => { anchor.dispatchEvent(first); anchor.dispatchEvent(second); });
      expect(first.defaultPrevented).toBe(true);
      expect(second.defaultPrevented).toBe(true);
      expect(view.guard.leaveIntent).toBe("navigate");
      await act(async () => { view.guard.confirmLeave(); view.guard.confirmLeave(); });
      expect(view.onConfirm).toHaveBeenCalledOnce();
    } finally {
      anchor.remove();
    }
  });

  it("keeps one confirmation decision across rerenders", async () => {
    const view = await renderGuard(true);
    await act(async () => view.guard.requestLeave("cancel"));
    expect(view.guard.leaveIntent).toBe("cancel");
    await view.rerender(true);
    expect(view.guard.leaveIntent).toBe("cancel");
    await act(async () => view.guard.confirmLeave());
    expect(view.onConfirm).toHaveBeenCalledOnce();
    await view.rerender(true);
    expect(view.guard.mayLeave()).toBe(true);
  });

  it("allows navigation while clean", async () => {
    const view = await renderGuard(false);
    expect(view.guard.isDirty).toBe(false);
    expect(view.guard.mayLeave()).toBe(true);
    const anchor = document.createElement("a");
    anchor.href = "/clean-target";
    document.body.append(anchor);
    try {
      const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
      anchor.dispatchEvent(click);
      expect(click.defaultPrevented).toBe(false);
      expect(view.guard.leaveIntent).toBeNull();
    } finally {
      anchor.remove();
    }
  });

  it("registers beforeunload only while dirty and reset clears a pending leave", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const view = await renderGuard(false);
    expect(add.mock.calls.filter(([name]) => name === "beforeunload")).toHaveLength(0);
    await view.rerender(true);
    expect(add.mock.calls.filter(([name]) => name === "beforeunload")).toHaveLength(1);
    await act(async () => view.guard.requestLeave("cancel"));
    expect(view.guard.leaveIntent).toBe("cancel");
    await act(async () => view.guard.reset());
    expect(view.guard.leaveIntent).toBeNull();
    expect(view.guard.mayLeave()).toBe(false);
    await view.rerender(false);
    expect(remove.mock.calls.filter(([name]) => name === "beforeunload")).toHaveLength(1);
  });
});
