// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SavedViews } from "./saved-views";

type Settings = { query: string; status: string };
const valid = (value: unknown): value is Settings => Boolean(value && typeof value === "object" && "query" in value && "status" in value && typeof value.query === "string" && typeof value.status === "string");

afterEach(() => { document.body.innerHTML = ""; localStorage.clear(); vi.restoreAllMocks(); });

function render(settings: Settings = { query: "ด่วน", status: "เปิด" }) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const apply = vi.fn();
  const root = createRoot(container);
  act(() => root.render(<SavedViews storageKey="test:views" settings={settings} isValidSettings={valid} apply={apply} inputId="test-view-name" />));
  return { container, apply, root };
}

describe("SavedViews", () => {
  it("keeps valid stored ordering and caps loaded views at eight", () => {
    localStorage.setItem("test:views", JSON.stringify(Array.from({ length: 10 }, (_, index) => ({ id: String(index), name: `มุมมอง ${index}`, settings: { query: String(index), status: "" } }))));
    const { container } = render();
    const details = container.querySelector("details")!;
    act(() => { details.open = true; details.dispatchEvent(new Event("toggle")); });
    expect(container.querySelector(".saved-view-link [tabindex]")).toBeNull();
    expect([...container.querySelectorAll(".saved-view-link")].map(node => node.textContent)).toEqual(Array.from({ length: 8 }, (_, index) => `มุมมอง ${index}`));
  });

  it("saves the current settings and announces success", async () => {
    vi.stubGlobal("crypto", { randomUUID: () => "view-1" });
    const { container } = render();
    const details = container.querySelector("details")!;
    act(() => { details.open = true; details.dispatchEvent(new Event("toggle")); });
    const input = container.querySelector("input")!;
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => { valueSetter?.call(input, "งานของฉัน"); input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "งานของฉัน" })); });
    await act(async () => { container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(JSON.parse(localStorage.getItem("test:views") ?? "[]")).toEqual([{ id: "view-1", name: "งานของฉัน", settings: { query: "ด่วน", status: "เปิด" } }]);
    expect(container.querySelector('[role="status"]')?.textContent).toContain("บันทึกมุมมองแล้ว");
  });
});
