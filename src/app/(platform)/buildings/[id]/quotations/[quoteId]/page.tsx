import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { QuotationForm, QuotationTransition } from "@/components/quotation-form";
import { QuotationCopy } from "@/components/quotation-copy";
import { listPricingPolicies, readQuotation } from "@/lib/quotation-server";
import { buildCopySummaryText } from "@/lib/permission-quotation";
import { formatThaiDateTime, formatThaiMoney, statusLabels } from "@/lib/status-vocabulary";
export const metadata = { title: "ใบเสนอราคาอาคาร" };
const labels: Record<string, string> = statusLabels.quotation;
export default async function QuotationPage({ params, searchParams }: { params: Promise<{ id: string; quoteId: string }>; searchParams: Promise<{ version?: string }> }) {
  const [{ id, quoteId }, query] = await Promise.all([params, searchParams]);
  const data = await readQuotation(quoteId, query.version ? Number(query.version) : undefined).catch(() => null);
  if (!data || data.estimate.buildingId !== id) notFound();
  const { estimate, version, calculation } = data, current = version.version === estimate.currentVersion;
  const policies = current && data.canEdit ? await listPricingPolicies() : [];
  if (version.policyId && !policies.some(row => row.id === version.policyId) && calculation?.policy) policies.push({ id: version.policyId, config: calculation.policy, approvedBy: "", approvedAt: version.createdAt });
  const name = String((version.conditionSnapshot.building as { nameTh?: string } | undefined)?.nameTh || data.building.nameTh);
  const text = buildCopySummaryText({ quoteRef: `${estimate.estimateNumber} v${version.version}`, buildingName: name, customerName: calculation?.input.customer,
    wmFloorLabel: calculation?.input.wmFloor, custFloorLabel: calculation?.input.customerFloor, totalCostText: version.total ?? "ยังไม่มีค่าตั้งที่อนุมัติ", remark: calculation?.input.notes });
  return <div><PageHeader title={`${estimate.estimateNumber} · เวอร์ชัน ${version.version}`} description={`${name} · ${current ? labels[estimate.status] || estimate.status : "เวอร์ชันก่อนหน้า — สถานะปัจจุบันไม่ใช่ผลอนุมัติของเวอร์ชันนี้"}`} parent={{ href: `/buildings/${id}?tab=quotations`, label: "ข้อมูลอาคาร" }}/>
    <nav aria-label="เวอร์ชันใบเสนอราคา">{version.version > 1 && <Link href={`?version=${version.version - 1}`}>เวอร์ชันก่อนหน้า</Link>} {version.version < estimate.currentVersion && <Link href={`?version=${version.version + 1}`}>เวอร์ชันถัดไป</Link>} <Link href={`/buildings/${id}/quotations/${quoteId}`}>เวอร์ชันปัจจุบัน</Link></nav>
    <section className="ui-panel"><h2>ผลคำนวณที่บันทึกไว้</h2><p>ลูกค้า {calculation?.input.customer || "—"} · ระยะสายรวม {calculation?.distance || "—"} เมตร · นับรวม {calculation?.floorCount ?? "—"} ชั้น</p>
      <p>ค่าใช้จ่ายเริ่มต้น: {version.subtotal ? formatThaiMoney(version.subtotal) : "ยังไม่คำนวณ"} · ภาษี: {version.tax ? formatThaiMoney(version.tax) : "ยังไม่คำนวณ"} · รวมสุทธิ: {version.total ? formatThaiMoney(version.total) : "ยังไม่คำนวณ — ต้องเลือกค่าตั้งที่อนุมัติ"}</p>
      <p>ภาษีรวมเฉพาะฐานค่าใช้จ่ายเริ่มต้นตามค่าตั้งที่เลือก รายเดือน/รายปีและรายการที่ไม่ต้องชำระแสดงแยก ไม่รวมในยอดเริ่มต้น</p>
      <div className="ui-table-scroll" tabIndex={0} role="region" aria-label="รายการคำนวณใบเสนอราคา"><table><caption>รายละเอียดต้นทุนตามเงื่อนไขอาคารที่บันทึกไว้กับเวอร์ชันนี้</caption><thead><tr><th scope="col">รายการ</th><th scope="col">ประเภท / รอบ</th><th scope="col">ปริมาณ × อัตรา</th><th scope="col">จำนวนเงินก่อนภาษี</th></tr></thead><tbody>{calculation?.lines.map((line, index) => <tr key={`${line.key}-${index}`}><td>{line.description}{!line.payable && " (ไม่ต้องชำระ)"}</td><td>{line.costType} · {line.period === "initial" ? "เริ่มต้น" : line.period === "monthly" ? "รายเดือน" : "รายปี"}</td><td>{line.quantity} × {line.unitPrice}</td><td>{line.amount ?? `${line.rawAmount} (ยังไม่ปัดเศษ)`}</td></tr>)}</tbody></table></div>
      {[...(calculation?.issues ?? []), ...(calculation?.warnings ?? [])].map((issue, index) => <p role="status" key={index}>{issue}</p>)}
      <p>ค่าตั้งที่ใช้: {version.policyId || "ยังไม่เลือก"} · เงื่อนไขอาคาร: {version.conditionVersionId}</p>
      <QuotationCopy text={text}/><Link className="button" href={`/api/buildings/quotations/${quoteId}/export?version=${version.version}&format=html`} target="_blank" rel="noopener">เปิดฉบับพิมพ์ / บันทึก PDF</Link><Link className="button" href={`/api/buildings/quotations/${quoteId}/export?version=${version.version}`}>ดาวน์โหลดข้อมูลใบเสนอราคา</Link>
    </section>
    {current && <QuotationTransition id={quoteId} version={version.version} canSubmit={data.canSubmit} canApprove={data.canApprove} canEdit={data.canEdit}/>}
    {!!data.approvals.length && <section className="ui-panel"><h2>ผลการตรวจทานเวอร์ชันนี้</h2><ul>{data.approvals.map(row => <li key={row.id}>{labels[row.decision]} · {formatThaiDateTime(row.decidedAt)} · {row.reason || "—"}</li>)}</ul></section>}
    {current && data.canEdit && calculation && <section className="ui-panel"><h2>บันทึกเวอร์ชันใหม่</h2><QuotationForm key={version.id} buildingId={id} id={quoteId} requestId={crypto.randomUUID()} version={version.version} values={calculation.input} policyId={version.policyId}
      policies={policies.map(row => ({ id: row.id, label: `${formatThaiDateTime(row.approvedAt)} · ${String(row.config.reason)}` }))}/></section>}
  </div>;
}
