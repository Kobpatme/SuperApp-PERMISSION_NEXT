// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CarBookingTabs } from "./car-booking-workspace";

const reactTestEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
reactTestEnvironment.IS_REACT_ACT_ENVIRONMENT = true;

const items = [
  { id: "book", label: "จองรถ" },
  { id: "mine", label: "รายการของฉัน" },
  { id: "return", label: "คืนรถ" },
] as const;

let container: HTMLDivElement | undefined;

afterEach(() => {
  container?.remove();
  container = undefined;
});

async function renderTabs(onSelect = vi.fn()) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<CarBookingTabs items={[...items]} selected="book" disabled={false} onSelect={onSelect} />));
  return { root, onSelect, tabs: Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]')) };
}

describe("CarBookingTabs", () => {
  it("renders the tablist relationship and a roving tabindex", async () => {
    const { root, tabs } = await renderTabs();
    expect(container?.querySelector('[role="tablist"]')?.getAttribute("aria-label")).toBe("เมนูระบบจองรถ");
    expect(tabs.map(tab => tab.tabIndex)).toEqual([0, -1, -1]);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    expect(tabs[0].getAttribute("aria-controls")).toBe("car-booking-panel-book");
    await act(async () => root.unmount());
  });

  it.each([
    ["ArrowRight", 1, "mine"],
    ["ArrowLeft", 2, "return"],
    ["ArrowDown", 1, "mine"],
    ["End", 2, "return"],
    ["Home", 0, "book"],
  ])("uses PhaseTabs-style automatic activation when %s moves focus", async (key, targetIndex, targetId) => {
    const { root, onSelect, tabs } = await renderTabs();
    tabs[0].focus();
    await act(async () => tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
    expect(document.activeElement).toBe(tabs[targetIndex]);
    expect(onSelect).toHaveBeenCalledWith(targetId);
    await act(async () => root.unmount());
  });
});
