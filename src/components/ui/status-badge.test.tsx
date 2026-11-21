// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { StatusBadge } from "./status-badge";

const reactTestEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
reactTestEnvironment.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;
let root: ReturnType<typeof createRoot> | undefined;

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  container?.remove();
  container = undefined;
  root = undefined;
});

async function renderBadge(description?: string) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<StatusBadge label="ยืนยันแล้ว" tone="success" description={description} />));
  return {
    badge: container.querySelector<HTMLElement>(".ui-status")!,
    tooltip: container.querySelector<HTMLElement>('[role="tooltip"]'),
  };
}

describe("StatusBadge", () => {
  it("keeps the screen-reader description wired separately from the visual tooltip", async () => {
    const { badge, tooltip } = await renderBadge("ตรวจสอบสิทธิ์เรียบร้อยแล้ว");
    const descriptionId = badge.getAttribute("aria-describedby");

    expect(badge.textContent).toContain("ยืนยันแล้ว");
    expect(descriptionId).toBeTruthy();
    expect(container?.querySelector(`#${CSS.escape(descriptionId!)}`)?.classList.contains("sr-only")).toBe(true);
    expect(tooltip?.textContent).toBe("ตรวจสอบสิทธิ์เรียบร้อยแล้ว");
    expect(tooltip?.hidden).toBe(true);
    expect(badge.title).toBe("");
  });

  it("shows the tooltip on hover and hides it after hover ends", async () => {
    const { badge, tooltip } = await renderBadge("ตรวจสอบสิทธิ์เรียบร้อยแล้ว");

    await act(async () => badge.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })));
    expect(tooltip?.hidden).toBe(false);

    await act(async () => badge.dispatchEvent(new MouseEvent("mouseout", { bubbles: true })));
    expect(tooltip?.hidden).toBe(true);
  });

  it("shows the tooltip on keyboard focus and hides it on blur", async () => {
    const { badge, tooltip } = await renderBadge("ตรวจสอบสิทธิ์เรียบร้อยแล้ว");

    await act(async () => badge.focus());
    expect(document.activeElement).toBe(badge);
    expect(tooltip?.hidden).toBe(false);

    await act(async () => badge.blur());
    expect(tooltip?.hidden).toBe(true);
  });

  it("keeps the tooltip open when pointer leave occurs while focus remains", async () => {
    const { badge, tooltip } = await renderBadge("ตรวจสอบสิทธิ์เรียบร้อยแล้ว");

    await act(async () => badge.focus());
    await act(async () => badge.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })));
    await act(async () => badge.dispatchEvent(new MouseEvent("mouseout", { bubbles: true })));

    expect(document.activeElement).toBe(badge);
    expect(tooltip?.hidden).toBe(false);
  });

  it("does not add description or focus behavior without an explanation", async () => {
    const { badge, tooltip } = await renderBadge();
    expect(badge.hasAttribute("aria-describedby")).toBe(false);
    expect(badge.tabIndex).toBe(-1);
    expect(tooltip).toBeNull();
  });
});
