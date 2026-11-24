import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StockDetail, StockList, StockListControls } from "./stock-view";
import type { StockDetailDto, StockListDto } from "@/modules/po-tracking/stock/service";

const provenance = {
  businessSnapshotDate: "2026-11-23",
  sourceFilename: "Stock_23-11-26.xlsx",
  sourceSheet: "Data",
  fileHash: "abcdef0123456789",
  importedAt: "2026-11-23T08:00:00Z",
  sourceRows: 15_102,
  importedRows: 15_102,
  rejectedRows: 0,
};

const listData: StockListDto = {
  rows: [{ materialCode: "0001", description: "Cable", unit: "PC", quantity: "1.25", locationCount: 2, materialGroups: ["G"] }],
  total: 1,
  page: 1,
  pageSize: 50,
  query: { q: "", plant: "", sloc: "", materialGroup: "", unit: "", page: 1 },
  filters: { plants: ["P1"], slocs: ["S1"], materialGroups: ["G"], units: ["PC"] },
  provenance,
};

const detailData: StockDetailDto = {
  materialCode: "0001",
  description: "Cable",
  unit: "PC",
  materialGroups: ["G"],
  provenance,
  locations: [{ plant: "P1", sloc: "S1", locationDescription: "Original label", type: "INS", unrestrictedQty: "2" }],
  outstandingPo: [{ id: "p1", poNumber: "PO-1", outstandingQty: "3", unit: "PC", etaDate: null, etaText: "รอยืนยัน", status: "open" }],
};

const listPageSource = readFileSync(new URL("../../../app/(platform)/po-tracking/stock/page.tsx", import.meta.url), "utf8");
const detailPageSource = readFileSync(new URL("../../../app/(platform)/po-tracking/stock/[material]/page.tsx", import.meta.url), "utf8");
const errorSource = readFileSync(new URL("../../../app/(platform)/po-tracking/stock/error.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("./stock.css", import.meta.url), "utf8");
const centralCss = readFileSync(new URL("../../../styles/ui.css", import.meta.url), "utf8");

function expectNoTechnicalChatter(value: string) {
  for (const label of ["Checksum", "Stock_23-11-26.xlsx", "Data", "15,102", "ปฏิเสธ", "Unrestricted", "Matl Group", "Description (ต้นฉบับ)", "Type (ต้นฉบับ)", "migration", "dry-run"]) {
    expect(value).not.toContain(label);
  }
}

describe("stock presentation", () => {
  it("uses central form, button and table primitives while preserving the snapshot date and unit", () => {
    const html = renderToStaticMarkup(<StockList data={listData} />);

    expect(html).toContain("ui-filter");
    expect(html).toContain("ui-field-control");
    expect(html).toContain("ui-button ui-button-secondary");
    expect(html).toContain("ui-table stock-table");
    expect(html).toContain("<strong>วันที่ข้อมูล</strong> 23/11/2569");
    expect(html).toContain("จำนวน");
    expect(html).toContain("PC");
    expectNoTechnicalChatter(html);
  });

  it("keeps imported stock and PO outstanding distinct with plain Thai business labels", () => {
    const html = renderToStaticMarkup(<StockDetail data={detailData} />);

    expect(html).toContain("<h2");
    expect(html).toContain("สต็อก");
    expect(html).toContain("PO ค้างรับ");
    expect(html).toContain("กลุ่มวัสดุ");
    expect(html).toContain("รายละเอียดสถานที่");
    expect(html).toContain("ประเภท");
    expect(html).toContain("Original label");
    expect(html).toContain("INS");
    expect(html).toContain("PC");
    expect(html).not.toContain(">5<");
    expectNoTechnicalChatter(html);
  });

  it("renders every Stock detail field as accessible compact rows in the popup variant", () => {
    const html = renderToStaticMarkup(<StockDetail data={detailData} variant="sheet" />);

    expect(html).toContain('class="stock-detail-cards stock-location-cards"');
    expect(html).toContain('aria-label="สต็อกตามโรงงานและสถานที่จัดเก็บ"');
    expect(html).toContain('class="stock-detail-cards stock-po-cards"');
    for (const value of ["โรงงาน", "P1", "สถานที่จัดเก็บ", "S1", "รายละเอียดสถานที่", "Original label", "ประเภท", "INS", "จำนวน", "2 PC", "PO-1", "3 PC", "ETA", "รอยืนยัน", "สถานะ"]) {
      expect(html).toContain(value);
    }
    expect(html).not.toContain("stock-location-table");
    expect(html).not.toContain("stock-po-table");
  });

  it("provides one compact header control cluster without removing GET search and filters", () => {
    const html = renderToStaticMarkup(<StockListControls data={listData} />);

    expect(html).toContain('class="stock-header-controls"');
    expect(html).toContain("<strong>วันที่ข้อมูล</strong> 23/11/2569");
    expect(html).toContain('method="get"');
    for (const name of ["q", "plant", "sloc", "materialGroup", "unit"]) expect(html).toContain(`name="${name}"`);
    expect(html).toContain("ตัวกรองเพิ่มเติม");
  });

  it("removes system chatter from Stock shells without changing the access gate", () => {
    const shellCopy = `${listPageSource}\n${detailPageSource}\n${errorSource}`;

    expect(listPageSource).toContain('getAccessContext("po-tracking")');
    expect(detailPageSource).toContain('getAccessContext("po-tracking")');
    expect(listPageSource).toContain("<AccessDenied");
    expect(detailPageSource).toContain("<AccessDenied");
    expect(listPageSource).toContain('title="สต็อกวัสดุ"');
    expect(shellCopy).toContain("วันที่ข้อมูล");
    expectNoTechnicalChatter(shellCopy);
  });

  it("keeps only Stock-specific layout and column composition in local CSS", () => {
    for (const duplicate of [".stock-search input", ".stock-search select", ".stock-search button", "border:1px solid", "background:var(--color-surface)"]) {
      expect(css).not.toContain(duplicate);
    }
    expect(css).toContain(".stock-table");
    expect(css).toContain(".stock-num");
    expect(css).toContain("@media");
  });

  it("overrides central and native dialog width constraints for a true mobile fullscreen sheet", () => {
    expect(centralCss).toContain('.ui-dialog[data-dialog-size="wide"] { width: min(800px, calc(100vw - 32px)); }');
    expect(centralCss).toContain("margin: 0;");
    const mobileSheet = css.match(/@media \(max-width: 800px\)[\s\S]*?\.stock-detail-sheet\.ui-dialog\[data-dialog-size="wide"\]\s*\{([^}]*)\}/)?.[1] ?? "";

    for (const declaration of ["inset: 0;", "width: 100vw;", "max-width: 100vw;", "height: 100dvh;", "max-height: 100dvh;", "margin: 0;", "box-sizing: border-box;"]) {
      expect(mobileSheet).toContain(declaration);
    }
  });

  it("keeps popup content width fluid instead of inheriting a fixed table minimum", () => {
    expect(css).toContain(".stock-detail-sheet .stock-workspace");
    expect(css).toContain(".stock-detail-cards");
    expect(css).toMatch(/\.stock-detail-sheet \.stock-workspace\s*\{[^}]*min-width:\s*0;/);
    expect(css).not.toMatch(/\.stock-detail-sheet[^}]*min-width:\s*720px/);
  });

  it("composes list controls in the Stock page header and omits their old list rows", () => {
    expect(listPageSource).toContain("actions={data ? <StockListControls data={data} /> : undefined}");
    expect(listPageSource).toContain("<StockWorkspace data={data} controlsInHeader />");
    expect(css).toContain(".stock-page-header");
    expect(css).toContain(".stock-header-controls");
  });
});
