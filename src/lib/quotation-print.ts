// css-quality: allow-literal-colors — standalone print document, no external stylesheet
import type { readQuotation } from "./quotation-server";
const escape = (value: unknown) => String(value ?? "—").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
/** Standalone, escaped print projection of an authorized immutable snapshot. */
export function renderQuotationPrint(data: NonNullable<Awaited<ReturnType<typeof readQuotation>>>) {
  const { estimate, version, calculation } = data;
  const historical = version.version !== estimate.currentVersion;
  const status = historical ? data.approvals[0]?.decision ?? "superseded" : estimate.status;
  const labels: Record<string, string> = { draft: "ร่าง", submitted: "รออนุมัติ", approved: "อนุมัติแล้ว", revision_requested: "ส่งกลับแก้ไข", cancelled: "ยกเลิก", superseded: "เวอร์ชันก่อนหน้า" };
  const building = version.conditionSnapshot.building as { nameTh?: string } | undefined;
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(estimate.estimateNumber)} v${version.version}</title><style>body{font:14px sans-serif;color:#17212b;max-width:1000px;margin:32px auto;padding:0 20px;line-height:1.6}table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{padding:8px;border:1px solid #aab2ba;text-align:left;overflow-wrap:anywhere}th:first-child{width:35%}thead{display:table-header-group}tr{break-inside:avoid}h1{font-size:23px}footer{margin-top:24px;font-size:12px} @page{size:A4;margin:15mm}@media print{body{margin:0;padding:0;font-size:10pt}a{display:none}}</style></head><body>
  <h1>ใบประเมินราคาเบื้องต้น</h1><p>${escape(estimate.estimateNumber)} · เวอร์ชัน ${version.version} · ${escape(labels[status] || status)}</p>
  <p>อาคาร: ${escape(building?.nameTh || data.building.nameTh)}<br>ลูกค้า: ${escape(calculation?.input.customer)}<br>ชั้น WM: ${escape(calculation?.input.wmFloor)} · ชั้นลูกค้า: ${escape(calculation?.input.customerFloor)} · ระยะสายรวม: ${escape(calculation?.distance)} เมตร</p>
  <table><caption>ต้นทุนตามเงื่อนไขที่บันทึกไว้กับเวอร์ชันนี้</caption><thead><tr><th scope="col">รายการ</th><th scope="col">ประเภท / รอบ</th><th scope="col">จำนวน × อัตรา</th><th scope="col">จำนวนเงินก่อนภาษี</th></tr></thead><tbody>${(calculation?.lines ?? []).map(line => `<tr><td>${escape(line.description)}${line.payable ? "" : " (ไม่ต้องชำระ)"}</td><td>${escape(line.costType)} / ${line.period === "initial" ? "เริ่มต้น" : line.period === "monthly" ? "รายเดือน" : "รายปี"}</td><td>${escape(line.quantity)} × ${escape(line.unitPrice)}</td><td>${escape(line.amount ?? line.rawAmount)}${line.amount === null ? " (ยังไม่ปัดเศษ)" : ""}</td></tr>`).join("")}</tbody></table>
  <p>ค่าใช้จ่ายเริ่มต้น: ${escape(version.subtotal ?? "ยังไม่คำนวณ")}<br>ภาษี: ${escape(version.tax ?? "ยังไม่มีค่าตั้งที่อนุมัติ")}<br><strong>รวมสุทธิ: ${escape(version.total ?? "ยังไม่มีค่าตั้งที่อนุมัติ")}</strong></p>
  <p>ยอดเริ่มต้นไม่รวมค่าใช้จ่ายต่อเนื่องรายเดือน/รายปีและรายการที่ไม่ต้องชำระ ค่าใช้จ่ายต่อเนื่องแสดงก่อนภาษี</p>
  ${(calculation?.issues ?? []).concat(calculation?.warnings ?? []).map(issue => `<p>${escape(issue)}</p>`).join("")}<p>หมายเหตุ: ${escape(calculation?.input.notes)}</p>
  <footer>เอกสารอ้างอิงเวอร์ชันที่บันทึกไว้ · จัดทำ ${escape(version.createdAt.toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }))}<br>ใบประเมินราคาเบื้องต้น ไม่ใช่ใบเสนอราคาสุดท้าย</footer><p><a href="?version=${version.version}">ดาวน์โหลดข้อมูล JSON</a> · ใช้คำสั่งพิมพ์ของเบราว์เซอร์เพื่อบันทึก PDF</p></body></html>`;
}
