import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { deriveLineTotals, toPoLineViewDto, type PoLineView, type PoLineViewDto, type PoListQuery } from "@/modules/po-tracking/domain";
import type { PoReport } from "@/modules/po-tracking/service";
import { PoTrackingList, PoTrackingReport } from "./po-tracking-list";
import { PoLineDetail } from "./po-line-detail";

vi.mock("./po-forms", () => ({
  ReceiptForm: () => <p>receipt-form</p>,
  ReceiptCorrectionForm: () => <p>correction-form</p>,
  LineControlForm: () => <p>line-control-form</p>,
  ManualLineForm: () => <p>manual-line-form</p>,
}));

function line(overrides: Partial<PoLineView> & { id: string; poNumber: string; materialCode: string }): PoLineViewDto {
  const { id, poNumber, materialCode, ...rest } = overrides;
  const totals = deriveLineTotals({
    orderedQty: overrides.orderedQty !== undefined ? overrides.orderedQty : "10",
    initialReceivedQty: overrides.initialReceivedQty !== undefined ? overrides.initialReceivedQty : "4",
    receiptQty: overrides.receiptQty !== undefined ? overrides.receiptQty : "0",
  });
  return toPoLineViewDto({
    id, origin: "import", poNumber, materialCode, description: "Test material", unit: "PC", orderedQty: "10",
    initialReceivedQty: "4", receiptQty: "0", receiptCount: 0, unitPrice: "100", poAmount: "1000",
    sourceOutstandingQty: "6", poReleaseDate: "2026-10-01", lastGrDate: null, etaDate: null, etaText: null,
    orderCode: "HAM026", vendorCode: "999", vendorName: "ทดสอบผู้ขาย", status: "open", note: "", version: 1,
    sourceId: "PO 26-10-26!3", ...rest, totals,
  });
}

const query: PoListQuery = { q: "", unit: "", status: "", delivery: "", order: "", page: 1 };
const poTrackingCss = readFileSync(new URL("./po-tracking.css", import.meta.url), "utf8");
const rows = [
  line({ id: "line-1", poNumber: "4032500121", materialCode: "U02CFARSS-0012-BE0", etaDate: "2026-10-20" }),
  line({ id: "line-2", poNumber: "4032500179", materialCode: "U02LCULU-0003-DXS", orderedQty: null, initialReceivedQty: null, receiptQty: "0" }),
];

const report: PoReport = {
  priceVisible: true, canViewImport: true,
  counts: { lines: 237, incompleteLines: 125, pendingLines: 20, partialLines: 10, receivedLines: 82, overdueLines: 3, openLines: 230, onHoldLines: 5, closedLines: 2 },
  units: [
    { unit: "M", lines: 16, incompleteLines: 11, ordered: "1206000", initialReceived: "692000", receiptQty: "0", outstanding: "514000", amount: "15813300.00" },
    { unit: "PC", lines: 164, incompleteLines: 60, ordered: "1562", initialReceived: "744", receiptQty: "2", outstanding: "816", amount: "3829213.40" },
  ],
  importRun: { snapshot: "d4f9057e4ecbdbeaf7eb80fe8921c9f3", status: "reconciled", sourceCount: 237, importedCount: 237, anomalyCount: 208, finishedAt: "2026-11-10T05:00:00.000Z" },
};

describe("PO tracking presentation", () => {
  it("renders the PO list with outstanding, incomplete labels and no price column without the price grant", () => {
    const html = renderToStaticMarkup(<PoTrackingList data={{ rows, total: 237, page: 1, pageSize: 50, priceVisible: false, query, orders: ["HAM026"] }} report={report} today="2026-11-10" />);
    expect(html).toContain("4032500121");
    expect(html).toContain("U02CFARSS-0012-BE0");
    expect(html).toContain("ข้อมูลจำนวนไม่ครบ");
    expect(html).toContain("ไม่ทราบ");
    expect(html).not.toContain('<th scope="col" class="po-num">มูลค่า PO</th>');
    expect(html).not.toContain("1,000.00");
    expect(html).toContain("ถัดไป");
    expect(html).toContain("เลย ETA");
    expect(html).toContain("HAM026");
  });

  it("keeps text and empty ETA cells on one token-sized line", () => {
    const etaRows = [
      line({ id: "line-eta-text", poNumber: "PO-ETA-TEXT", materialCode: "ETA-TEXT", etaText: "ส่งแล้วรอทำรับ" }),
      line({ id: "line-eta-empty", poNumber: "PO-ETA-EMPTY", materialCode: "ETA-EMPTY", etaText: null }),
    ];
    const html = renderToStaticMarkup(<PoTrackingList data={{ rows: etaRows, total: 2, page: 1, pageSize: 50, priceVisible: false, query, orders: [] }} report={null} today="2026-11-10" />);

    expect(html).toContain('<td class="po-eta">ส่งแล้วรอทำรับ</td>');
    expect(html).toContain('<td class="po-eta"><span class="po-muted">—</span></td>');
    expect(poTrackingCss).toMatch(/\.po-eta\s*\{[^}]*white-space:\s*nowrap;[^}]*\}/);
  });

  it("maps each PO line to separate material code and detail columns", () => {
    const materialRows = [
      line({ id: "line-material-1", poNumber: "PO-MATERIAL-1", materialCode: "U02CFARSS-0012-BE0", description: "First material description" }),
      line({ id: "line-material-2", poNumber: "PO-MATERIAL-2", materialCode: "UBAT-OUTDO12-40A", description: "Battery OUTDO 12V 40A" }),
    ];
    const html = renderToStaticMarkup(<PoTrackingList data={{ rows: materialRows, total: 2, page: 1, pageSize: 50, priceVisible: true, query, orders: [] }} report={null} today="2026-11-10" />);
    const body = html.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] ?? "";

    expect(html).toContain('<colgroup><col class="po-col-select"/><col class="po-col-po"/><col class="po-col-material-code"/><col class="po-col-material-detail"/>');
    expect(html.match(/<col class=/g)).toHaveLength(14);
    expect(html).toContain('<th scope="col">รหัสวัสดุ</th><th scope="col">รายละเอียดวัสดุ</th>');
    expect(body.match(/<tr/g)).toHaveLength(materialRows.length);
    expect(body).toContain('<td class="po-material-code" title="UBAT-OUTDO12-40A">UBAT-OUTDO12-40A</td><td class="po-material-detail" title="Battery OUTDO 12V 40A">Battery OUTDO 12V 40A</td>');
    expect(html).toContain('<table class="ui-table po-table po-table-with-price">');
    expect(poTrackingCss).toMatch(/\.po-table\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*1284px;[^}]*table-layout:\s*fixed;[^}]*\}/);
    expect(poTrackingCss).toMatch(/\.po-table-with-price\s*\{[^}]*min-width:\s*1508px;[^}]*\}/);
    expect(poTrackingCss).toMatch(/\.po-col-select\s*\{[^}]*width:\s*48px;[^}]*\}/);
    expect(poTrackingCss).toMatch(/\.po-col-po\s*\{[^}]*width:\s*132px;[^}]*\}/);
    expect(poTrackingCss).toMatch(/\.po-col-material-code\s*\{[^}]*width:\s*150px;[^}]*\}/);
    expect(poTrackingCss).toMatch(/\.po-col-material-detail\s*\{[^}]*width:\s*220px;[^}]*\}/);
    expect(poTrackingCss).toMatch(/\.po-col-ordered,\s*\.po-col-received,\s*\.po-col-outstanding\s*\{[^}]*width:\s*82px;[^}]*\}/);
    expect(poTrackingCss).toMatch(/\.po-col-unit-price\s*\{[^}]*width:\s*108px;[^}]*\}/);
    expect(poTrackingCss).toMatch(/\.po-col-amount\s*\{[^}]*width:\s*116px;[^}]*\}/);
    expect(poTrackingCss).toMatch(/\.po-col-action\s*\{[^}]*width:\s*64px;[^}]*\}/);
    expect(poTrackingCss).toMatch(/\.po-table td:last-child \.po-link\s*\{[^}]*min-height:\s*var\(--size-control-touch\);[^}]*\}/);
    expect(poTrackingCss).not.toMatch(/\.po-table td:first-child\s*\{[^}]*min-width:\s*140px/);
    expect(poTrackingCss).toMatch(/\.po-material-detail\s*\{[^}]*overflow-wrap:\s*break-word;[^}]*\}/);
    expect(poTrackingCss).toMatch(/\.po-results \.po-table \.po-num\s*\{[^}]*padding-inline:\s*var\(--space-2\);[^}]*\}/);
  });

  it("spans every visible PO list column in the empty state", () => {
    const withoutPrice = renderToStaticMarkup(<PoTrackingList data={{ rows: [], total: 0, page: 1, pageSize: 50, priceVisible: false, query, orders: [] }} report={null} today="2026-11-10" />);
    const withPrice = renderToStaticMarkup(<PoTrackingList data={{ rows: [], total: 0, page: 1, pageSize: 50, priceVisible: true, query, orders: [] }} report={null} today="2026-11-10" />);

    expect(withoutPrice).toContain('<td colSpan="12" class="po-table-empty">');
    expect(withPrice).toContain('<td colSpan="14" class="po-table-empty">');
  });

  it("shows exact unit prices and amounts only when price is visible", () => {
    const pricedRows = [
      line({ id: "line-priced", poNumber: "PO-PRICED", materialCode: "MAT-PRICED", unitPrice: "35.9800", poAmount: "359.80" }),
      line({ id: "line-zero", poNumber: "PO-ZERO", materialCode: "MAT-ZERO", unitPrice: "0.0000", poAmount: "0.00" }),
      line({ id: "line-missing", poNumber: "PO-MISSING", materialCode: "MAT-MISSING", unitPrice: null, poAmount: null }),
    ];
    const authorized = renderToStaticMarkup(<PoTrackingList data={{ rows: pricedRows, total: 3, page: 1, pageSize: 50, priceVisible: true, query, orders: [] }} report={null} today="2026-11-10" />);
    expect(authorized).toContain('<th scope="col" class="po-num">ราคาต่อหน่วย</th>');
    expect(authorized).toContain('<th scope="col" class="po-num">มูลค่า PO</th>');
    expect(authorized).toContain('<td class="po-num">35.98</td><td class="po-num">359.80</td>');
    expect(authorized).toContain('<td class="po-num">0.00</td><td class="po-num">0.00</td>');
    expect(authorized).toContain('<td class="po-num">—</td><td class="po-num">—</td>');

    const unauthorized = renderToStaticMarkup(<PoTrackingList data={{ rows: pricedRows, total: 3, page: 1, pageSize: 50, priceVisible: false, query, orders: [] }} report={null} today="2026-11-10" />);
    expect(unauthorized).not.toContain("ราคาต่อหน่วย");
    expect(unauthorized).not.toContain('<th scope="col" class="po-num">มูลค่า PO</th>');
    expect(unauthorized).not.toContain("35.98");
    expect(unauthorized).not.toContain("359.80");
  });

  it("offers manual PO creation only when the manager has the price grant", () => {
    const withCreate = renderToStaticMarkup(<PoTrackingList data={{ rows, total: 2, page: 1, pageSize: 50, priceVisible: true, query, orders: [] }} report={null} today="2026-11-10" canManage />);
    expect(withCreate).toContain("สร้าง PO ใหม่");
    expect(withCreate).toContain('href="/po-tracking/new"');
    const withoutCreate = renderToStaticMarkup(<PoTrackingList data={{ rows, total: 2, page: 1, pageSize: 50, priceVisible: true, query, orders: [] }} report={null} today="2026-11-10" canManage={false} />);
    expect(withoutCreate).not.toContain("สร้าง PO ใหม่");
    const manual = line({ id: "line-3", poNumber: "PO-MANUAL-1", materialCode: "MANUAL-1", origin: "manual", sourceId: null });
    const manualHtml = renderToStaticMarkup(<PoTrackingList data={{ rows: [manual], total: 1, page: 1, pageSize: 50, priceVisible: true, query, orders: [] }} report={null} today="2026-11-10" />);
    expect(manualHtml).toContain("สร้างใหม่ในระบบ");
  });

  it("renders the report per unit and the reconciliation import summary", () => {
    const html = renderToStaticMarkup(<PoTrackingReport report={report} />);
    expect(html).toContain("ยอดตามหน่วยนับ");
    expect(html).toContain("1,206,000");
    expect(html).toContain("reconciled");
    expect(html).toContain("237");
    expect(html).toContain("แยกยอดตามหน่วย");
    const withoutImport = renderToStaticMarkup(<PoTrackingReport report={{ ...report, canViewImport: false, importRun: null }} />);
    expect(withoutImport).not.toContain("สถานะการนำเข้า");
    expect(withoutImport).toContain("ยอดตามหน่วยนับ");
  });

  it("renders detail facts and receipt history including voided corrections", () => {
    const html = renderToStaticMarkup(<PoLineDetail
      line={{ ...rows[0], importSnapshot: "d4f9057e4ecbdbeaf7eb80fe8921c9f3" }}
      importRun={{ snapshot: "d4f9057e4ecbdbeaf7eb80fe8921c9f3", finishedAt: "2026-11-10T05:00:00.000Z", sourceCount: 237, importedCount: 237 }}
      priceVisible={false} canRecord canCorrect canManage
      receipts={[
        { id: "r1", receivedOn: "2026-11-01", quantity: "3", reference: "GR-1", note: "", recordedByName: "ผู้บันทึก", replacesReceiptId: null, voidedAt: "2026-11-02T00:00:00.000Z", voidedByName: "ผู้ตรวจ", voidReason: "นับผิด" },
        { id: "r2", receivedOn: "2026-11-01", quantity: "2", reference: "GR-1FIX", note: "แก้ยอด", recordedByName: "ผู้บันทึก", replacesReceiptId: "r1", voidedAt: null, voidedByName: null, voidReason: null },
      ]} />);
    expect(html).toContain("ประวัติการรับของ");
    expect(html).toContain("ยกเลิกแล้ว");
    expect(html).toContain("นับผิด");
    expect(html).toContain("แทนรายการก่อนหน้า");
    expect(html).not.toContain("ราคาต่อหน่วย");
    expect(html).toContain("คงค้าง");
  });
});
