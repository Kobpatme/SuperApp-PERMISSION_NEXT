import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StockDetail, StockList } from "./stock-view";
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
});
