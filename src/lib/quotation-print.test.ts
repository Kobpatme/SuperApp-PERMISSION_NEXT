import { expect, it } from "vitest";
import { renderQuotationPrint } from "./quotation-print";
type PrintData = Parameters<typeof renderQuotationPrint>[0];
function fixture(): PrintData {
  return { estimate: { estimateNumber: "PN-TEST", currentVersion: 2, status: "approved" }, version: { version: 1, createdAt: new Date("2026-01-01T00:00:00Z"), total: null, subtotal: null, tax: null, conditionSnapshot: { building: { nameTh: '<script>alert("x")</script>' } } },
    building: { nameTh: "อาคารจำลอง" }, approvals: [], calculation: { input: { customer: "ลูกค้าจำลอง", customerFloor: "2", wmFloor: "G", notes: '<img src=x onerror="x">' }, distance: "20", lines: [{ key: "x", description: "ค่าต้นทุน", quantity: "1", unitPrice: "1", rawAmount: "1", amount: null, costType: "CAPEX", period: "initial", payable: true }], issues: [], warnings: [] } } as unknown as PrintData;
}
it("escapes untrusted customer/notes/building text and prints only the saved projection", () => {
  const html = renderQuotationPrint(fixture());
  expect(html).not.toContain("<script>"); expect(html).not.toContain("<img"); expect(html).toContain("&lt;script&gt;");
  expect(html).toContain('lang="th"'); expect(html).toContain("table-header-group"); expect(html).toContain("ยังไม่มีค่าตั้งที่อนุมัติ");
});
it("never labels an older unapproved version with the current header's approval", () => {
  const html = renderQuotationPrint(fixture()); expect(html).toContain("เวอร์ชันก่อนหน้า"); expect(html).not.toContain("อนุมัติแล้ว");
});
