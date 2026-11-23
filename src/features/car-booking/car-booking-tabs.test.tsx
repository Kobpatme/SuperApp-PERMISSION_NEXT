// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CarBookingNavigation, CarBookingTabs } from "./car-booking-workspace";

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

describe("CarBookingNavigation", () => {
  it("shows five primary tabs and discloses five admin tabs without duplicate ids", async () => {
    container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(
      <CarBookingNavigation admin selected="book" disabled={false} onSelect={() => undefined} />,
    ));

    expect(container.querySelectorAll('[aria-label="เมนูระบบจองรถ"] [role="tab"]')).toHaveLength(5);
    const adminRegion = container.querySelector<HTMLElement>('#car-booking-admin-tabs');
    expect(adminRegion).not.toBeNull();
    expect(adminRegion?.hidden).toBe(true);
    const disclosure = container.querySelector<HTMLButtonElement>('[aria-controls="car-booking-admin-tabs"]');
    expect(disclosure?.textContent).toContain("งานผู้ดูแล");
    expect(disclosure?.getAttribute("aria-expanded")).toBe("false");

    await act(async () => disclosure?.click());
    expect(container.querySelectorAll('#car-booking-admin-tabs [role="tab"]')).toHaveLength(5);
    const ids = Array.from(container.querySelectorAll<HTMLElement>("[id]")).map(node => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    await act(async () => root.unmount());
  });

  it("never exposes the admin disclosure or tabs to a regular user", async () => {
    container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(
      <CarBookingNavigation admin={false} selected="book" disabled={false} onSelect={() => undefined} />,
    ));
    expect(container.textContent).not.toContain("งานผู้ดูแล");
    expect(container.querySelectorAll('[role="tab"]')).toHaveLength(5);
    await act(async () => root.unmount());
  });

  it("keeps an active admin tab visible and associated with the shared panel id", async () => {
    container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(
      <CarBookingNavigation admin selected="reports" disabled={false} onSelect={() => undefined} />,
    ));
    const active = container.querySelector<HTMLElement>("#car-booking-tab-reports");
    expect(active?.getAttribute("aria-selected")).toBe("true");
    expect(active?.getAttribute("aria-controls")).toBe("car-booking-panel-reports");
    expect(container.querySelector('[aria-controls="car-booking-admin-tabs"]')?.getAttribute("aria-expanded")).toBe("true");
    await act(async () => root.unmount());
  });
});
