// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StockListDto } from "@/modules/po-tracking/stock/service";

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  search: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigation.push, replace: navigation.replace, back: navigation.back }),
  usePathname: () => "/po-tracking/stock",
  useSearchParams: () => navigation.search,
}));

import { StockWorkspace } from "./stock-workspace";

const provenance = { businessSnapshotDate: "2026-11-23", sourceFilename: "stock.xlsx", sourceSheet: "Data", fileHash: "hash", importedAt: "2026-11-23T08:00:00Z", sourceRows: 1, importedRows: 1, rejectedRows: 0 };
const data: StockListDto = {
  rows: [{ materialCode: "0001", description: "Cable", unit: "PC", quantity: "1.25", locationCount: 1, materialGroups: ["G"] }],
  total: 1, page: 1, pageSize: 50,
  query: { q: "cable", plant: "P1", sloc: "", materialGroup: "", unit: "", page: 1 },
  filters: { plants: ["P1"], slocs: [], materialGroups: ["G"], units: ["PC"] },
  provenance,
};
const detail = { materialCode: "0001", description: "Cable", unit: "PC", materialGroups: ["G"], provenance, locations: [{ plant: "P1", sloc: "S1", locationDescription: null, type: null, unrestrictedQty: "1.25" }], outstandingPo: [] };

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  navigation.search = new URLSearchParams("q=cable&plant=P1");
  history.replaceState({}, "", "/po-tracking/stock?q=cable&plant=P1");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value() { this.setAttribute("open", ""); } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value() { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); } });
  vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(detail), { status: 200, headers: { "Content-Type": "application/json" } }))));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function renderWorkspace() {
  await act(async () => root.render(<StockWorkspace data={data} />));
}

describe("StockWorkspace row detail", () => {
  it("opens an authorized fetched detail from blank row space and preserves list URL state", async () => {
    await renderWorkspace();
    const row = host.querySelector<HTMLTableRowElement>("tbody tr")!;
    await act(async () => row.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 })));

    expect(navigation.push).toHaveBeenCalledWith("/po-tracking/stock?q=cable&plant=P1&detail=0001&detailUnit=PC", { scroll: false });
    expect(fetch).toHaveBeenCalledWith("/api/po-tracking/stock/detail?material=0001&unit=PC", expect.objectContaining({ cache: "no-store" }));
    expect(document.querySelector("dialog[open]")?.textContent).toContain("รายละเอียดวัสดุ");
    expect(document.querySelector("dialog[open]")?.textContent).toContain("Cable");
  });

  it("keeps genuine full-page links and does not hijack modified activation", async () => {
    await renderWorkspace();
    const link = host.querySelector<HTMLAnchorElement>('a[href="/po-tracking/stock/0001?unit=PC"]')!;
    expect(link.textContent).toContain("0001");
    expect(host.textContent).toContain("ดูรายละเอียด");

    await act(async () => link.dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true, button: 0 })));
    expect(navigation.push).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("opens from a plain genuine link but ignores middle-click and modified blank-row clicks", async () => {
    await renderWorkspace();
    const materialLink = host.querySelector<HTMLAnchorElement>('a[href="/po-tracking/stock/0001?unit=PC"]')!;
    const row = host.querySelector<HTMLTableRowElement>("tbody tr")!;

    await act(async () => materialLink.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 1 })));
    await act(async () => row.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0, shiftKey: true })));
    expect(fetch).not.toHaveBeenCalled();

    await act(async () => materialLink.click());
    expect(fetch).toHaveBeenCalledOnce();
    expect(document.querySelector("dialog[open]")?.textContent).toContain("Cable");
  });

  it("keeps loaded detail when the same material and unit are selected repeatedly", async () => {
    await renderWorkspace();
    const materialLink = host.querySelector<HTMLAnchorElement>('a[href="/po-tracking/stock/0001?unit=PC"]')!;
    await act(async () => materialLink.click());
    expect(document.querySelector("dialog[open]")?.textContent).toContain("Cable");

    await act(async () => materialLink.click());

    expect(fetch).toHaveBeenCalledOnce();
    expect(document.querySelector("dialog[open]")?.textContent).toContain("Cable");
    expect(document.querySelector("dialog[open]")?.textContent).not.toContain("กำลังโหลดรายละเอียด");
  });

  it("does not open when text is selected or a nested link is clicked", async () => {
    await renderWorkspace();
    vi.spyOn(window, "getSelection").mockReturnValue({ toString: () => "Cable" } as Selection);
    const row = host.querySelector<HTMLTableRowElement>("tbody tr")!;
    await act(async () => row.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 })));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not open after a touch-style pointer movement", async () => {
    await renderWorkspace();
    const row = host.querySelector<HTMLTableRowElement>("tbody tr")!;
    await act(async () => {
      row.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 10, clientY: 10, pointerType: "touch" }));
      row.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 10, clientY: 40, pointerType: "touch" }));
      row.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("closes with Escape through history and returns focus to the genuine opener link", async () => {
    await renderWorkspace();
    const link = host.querySelector<HTMLAnchorElement>('[data-stock-detail-link]')!;
    link.focus();
    await act(async () => link.click());
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;

    await act(async () => dialog.dispatchEvent(new Event("cancel", { bubbles: true, cancelable: true })));

    expect(navigation.back).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(link);
  });

  it("fetches again after close, navigation restoration, and reopening the same row", async () => {
    await renderWorkspace();
    let link = host.querySelector<HTMLAnchorElement>('[data-stock-detail-link]')!;
    await act(async () => link.click());
    expect(fetch).toHaveBeenCalledOnce();

    navigation.search = new URLSearchParams("q=cable&plant=P1&detail=0001&detailUnit=PC");
    await act(async () => {
      root.render(<StockWorkspace data={data} />);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(fetch).toHaveBeenCalledOnce();
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    await act(async () => dialog.dispatchEvent(new Event("cancel", { bubbles: true, cancelable: true })));

    navigation.search = new URLSearchParams("q=cable&plant=P1");
    await act(async () => {
      root.render(<StockWorkspace data={data} />);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(fetch).toHaveBeenCalledOnce();

    link = host.querySelector<HTMLAnchorElement>('[data-stock-detail-link]')!;
    await act(async () => link.click());
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(document.querySelector("dialog[open]")?.textContent).toContain("Cable");
  });
});
