// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BulkBar, runBoundedBatch } from "./bulk-bar";

afterEach(() => { document.body.innerHTML = ""; vi.restoreAllMocks(); });

describe("runBoundedBatch", () => {
  it("runs rows in order and names every failed key", async () => {
    const active: string[] = [];
    const result = await runBoundedBatch(["A", "B", "C"], value => value, async value => {
      expect(active).toHaveLength(0);
      active.push(value);
      try { if (value !== "B") return; throw new Error("failed"); } finally { active.pop(); }
    });
    expect(result).toEqual({ successful: 2, failedKeys: ["B"] });
  });
});

describe("BulkBar", () => {
  it("dismisses confirmation before a separate Escape clears selection", async () => {
    const clear = vi.fn();
    const run = vi.fn();
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    const escape = () => new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    try {
      act(() => root.render(<BulkBar selectedCount={2} onClear={clear} actions={[{ id: "delete", label: "ลบ", destructive: true, run }]} />));
      const trigger = document.querySelector<HTMLButtonElement>("[data-bulk-action]")!;
      act(() => trigger.click());
      const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
      await act(async () => { dialog.querySelector("button")!.dispatchEvent(escape()); });
      expect(dialog.open).toBe(false);
      expect(run).not.toHaveBeenCalled();
      expect(clear).not.toHaveBeenCalled();
      const consumed = escape();
      consumed.preventDefault();
      act(() => { trigger.dispatchEvent(consumed); });
      expect(clear).not.toHaveBeenCalled();
      act(() => { trigger.dispatchEvent(escape()); });
      expect(clear).toHaveBeenCalledOnce();
    } finally { act(() => root.unmount()); }
  });

  it("announces results, retains focus, and clears selection with Escape", async () => {
    const clear = vi.fn();
    const run = vi.fn().mockResolvedValue({ successful: 1, failedKeys: ["PO-2"] });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => root.render(<BulkBar selectedCount={2} onClear={clear} actions={[{ id: "copy", label: "คัดลอกรหัส", run }]} />));
    const action = container.querySelector<HTMLButtonElement>('button[data-bulk-action="copy"]')!;
    action.focus();
    await act(async () => { action.click(); });
    expect(container.querySelector('[role="status"]')?.textContent).toContain("1 สำเร็จ, 1 ไม่สำเร็จ: PO-2");
    expect(document.activeElement).toBe(action);
    act(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(clear).toHaveBeenCalledOnce();
  });

  it("requires confirmation with a consequence before a destructive action", async () => {
    const run = vi.fn().mockResolvedValue({ successful: 2, failedKeys: [] });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => root.render(<BulkBar selectedCount={2} onClear={() => undefined} actions={[{ id: "delete", label: "ลบ", destructive: true, consequence: "รายการที่ลบจะกู้คืนไม่ได้", run }]} />));
    act(() => container.querySelector<HTMLButtonElement>('button[data-bulk-action="delete"]')!.click());
    expect(run).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("รายการที่ลบจะกู้คืนไม่ได้");
  });
});
