"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SavedViews } from "@/components/ui/saved-views";
import { BulkBar } from "@/components/ui/bulk-bar";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { MetricGrid } from "@/components/ui/metric-grid";
import { Panel } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { TableRegion } from "@/components/ui/table-region";
import { FilterBar } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import {
  formatAmount, formatIsoDate, formatQty, poDeliveryLabels, poOriginLabels, poStatusLabels, poUnitLabels,
  type PoDeliveryState, type PoLineViewDto, type PoListQuery, type PoStatus, type PoSummary, type PoUnit,
} from "@/modules/po-tracking/domain";
import type { PoReport } from "@/modules/po-tracking/service";

const deliveryTone: Record<PoDeliveryState, StatusTone> = { incomplete: "neutral", pending: "info", partial: "warning", received: "success" };
const statusTone: Record<PoStatus, StatusTone> = { open: "info", on_hold: "warning", closed: "neutral" };
type PoSavedSettings = { q: string; unit: string; status: string; delivery: string; order: string };
const isPoSavedSettings = (value: unknown): value is PoSavedSettings => {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<PoSavedSettings>;
  return [candidate.q, candidate.unit, candidate.status, candidate.delivery, candidate.order].every((item) => typeof item === "string");
};

function pageHref(query: PoListQuery, page: number, cursor?: {after?:string;before?:string}) {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.unit) params.set("unit", query.unit);
  if (query.status) params.set("status", query.status);
  if (query.delivery) params.set("delivery", query.delivery);
  if (query.order) params.set("order", query.order);
  if (page > 1) params.set("page", String(page));
  if(cursor?.after)params.set("after",cursor.after);
  if(cursor?.before)params.set("before",cursor.before);
  return `/po-tracking${params.size ? `?${params.toString()}` : ""}`;
}

function PoToolbar({ view, query = "", canManage = false }: { view: "list" | "report"; query?: string; canManage?: boolean }) {
  return <div className="po-toolbar">
    <nav className="po-tabs" aria-label="มุมมองติดตามใบสั่งซื้อ">
      <Link href="/po-tracking" aria-current={view === "list" ? "page" : undefined}>รายการ PO</Link>
      <Link href="/po-tracking?view=report" aria-current={view === "report" ? "page" : undefined}>รายงานและกระทบยอด</Link>
    </nav>
    <FilterBar method="get" action="/po-tracking" className="po-toolbar-search" role="search" aria-label="ค้นหา PO">
      <input className="ui-field-control ui-building-field" type="search" aria-label="คำค้นหา PO" name="q" defaultValue={query} placeholder="ค้นหา PO / วัสดุ / ผู้ขาย" />
      <Button type="submit" variant="secondary">ค้นหา</Button>
    </FilterBar>
    {canManage && <Link className="po-create-link" href="/po-tracking/new">สร้าง PO ใหม่</Link>}
  </div>;
}

export function PoTrackingList({ data, report, today, canManage }: {
  data: { rows: PoLineViewDto[]; total: number; page: number; pageSize: number; priceVisible: boolean; query: PoListQuery; orders: string[]; nextCursor?:string|null; previousCursor?:string|null };
  report: PoReport | null;
  today: string;
  canManage?: boolean;
}) {
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const selectAllRef = useRef<HTMLInputElement>(null);
  const selectedRows = data.rows.filter((row) => selection.has(row.id));
  const savedSettings: PoSavedSettings = { q: data.query.q ?? "", unit: data.query.unit ?? "", status: data.query.status ?? "", delivery: data.query.delivery ?? "", order: data.query.order ?? "" };
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = selectedRows.length > 0 && selectedRows.length < data.rows.length;
  }, [data.rows.length, selectedRows.length]);
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  return <div className="po-workspace">
    <PoToolbar view="list" query={data.query.q} canManage={canManage} />

    {report && <section aria-label="สรุปภาพรวม PO" className="po-summary">
      <MetricGrid label="สรุปภาพรวม PO" metrics={[
        { label: "รายการทั้งหมด", value: report.counts.lines, detail: `${report.counts.receivedLines} รับครบ · ${report.counts.partialLines} รับบางส่วน` },
        { label: "คงค้าง", value: report.counts.pendingLines + report.counts.partialLines, detail: `ยังไม่รับ ${report.counts.pendingLines} รายการ` },
        { label: "เลย ETA", value: report.counts.overdueLines, tone: report.counts.overdueLines > 0 ? "danger" : "neutral", detail: "นับเฉพาะรายการที่ยังมียอดคงค้าง" },
        { label: "ข้อมูลจำนวนไม่ครบ", value: report.counts.incompleteLines, tone: report.counts.incompleteLines > 0 ? "warning" : "neutral", detail: "ไม่ตีความเป็นศูนย์" },
      ]} />
    </section>}

    <section className="po-results" aria-label="รายการ PO">
      <div className="po-results-head">
        <h2>รายการ PO</h2>
        <p>{data.total.toLocaleString("th-TH")} รายการ · หน้า {data.page} / {pages}</p>
        <SavedViews storageKey="permission-next:views:po-tracking:live" settings={savedSettings} isValidSettings={isPoSavedSettings} inputId="po-saved-view-name" apply={(next) => { const params = new URLSearchParams(next); window.history.pushState(null, "", `/po-tracking?${params.toString()}`); window.dispatchEvent(new PopStateEvent("popstate")); }}/>
      </div>
      <BulkBar selectedCount={selectedRows.length} onClear={() => setSelection(new Set())} actions={canManage ? [{ id: "copy", label: "คัดลอกรหัส PO", run: async () => { await navigator.clipboard.writeText(selectedRows.map((row) => `${row.poNumber} ${row.materialCode}`).join("\n")); return { successful: selectedRows.length, failedKeys: [] }; } }] : []}/>
      <TableRegion label="ตารางรายการ PO">
        <table className={`ui-table po-table${data.priceVisible ? " po-table-with-price" : ""}`}>
          <caption className="po-sr-only">รายการใบสั่งซื้อ พร้อมจำนวนสั่ง รับแล้ว ยอดคงค้าง และสถานะติดตาม</caption>
          <colgroup>
            <col className="po-col-select" />
            <col className="po-col-po" />
            <col className="po-col-material-code" />
            <col className="po-col-material-detail" />
            <col className="po-col-unit" />
            <col className="po-col-ordered" />
            <col className="po-col-received" />
            <col className="po-col-outstanding" />
            <col className="po-col-eta" />
            <col className="po-col-status" />
            <col className="po-col-project" />
            {data.priceVisible && <col className="po-col-unit-price" />}
            {data.priceVisible && <col className="po-col-amount" />}
            <col className="po-col-action" />
          </colgroup>
            <thead><tr>
              <th scope="col"><input ref={selectAllRef} type="checkbox" aria-label="เลือก PO ทุกแถวในหน้านี้" checked={data.rows.length > 0 && selectedRows.length === data.rows.length} onChange={(event) => setSelection(event.target.checked ? new Set(data.rows.map((row) => row.id)) : new Set())}/></th>
              <th scope="col">เลขที่ใบสั่งซื้อ</th>
              <th scope="col">รหัสวัสดุ</th>
              <th scope="col">รายละเอียดวัสดุ</th>
              <th scope="col">หน่วย</th>
              <th scope="col" className="po-num">สั่ง</th>
              <th scope="col" className="po-num">รับแล้ว</th>
              <th scope="col" className="po-num">คงค้าง</th>
              <th scope="col">กำหนดรับ (ETA)</th>
              <th scope="col">สถานะ</th>
              <th scope="col">Project code</th>
              {data.priceVisible && <th scope="col" className="po-num">ราคาต่อหน่วย</th>}
              {data.priceVisible && <th scope="col" className="po-num">มูลค่า PO</th>}
              <th scope="col"><span className="po-sr-only">เปิดรายละเอียด</span></th>
            </tr></thead>
            <tbody>
              {data.rows.length === 0 ? <tr><td colSpan={data.priceVisible ? 14 : 12} className="po-table-empty"><EmptyState title="ไม่พบรายการ PO" description="ลองปรับคำค้นหาหรือตัวกรอง แล้วค้นหาอีกครั้ง" /></td></tr> : data.rows.map((line) => {
                const overdue = Boolean(line.etaDate && line.etaDate < today && line.totals.outstanding && Number(line.totals.outstanding) > 0);
                return <tr key={line.id}>
                  <td><input type="checkbox" aria-label={`เลือก PO ${line.poNumber} ${line.materialCode}`} checked={selection.has(line.id)} onChange={() => setSelection((current) => { const next = new Set(current); if (next.has(line.id)) next.delete(line.id); else next.add(line.id); return next; })}/></td>
                  <td><Link className="po-link po-mono" href={`/po-tracking/${line.id}`}>{line.poNumber}</Link><small className="po-sub">{line.origin === "manual" ? poOriginLabels.manual : `แถวต้นทาง ${line.sourceId?.split("!").at(-1) ?? "—"}`}</small></td>
                  <td className="po-material-code" title={line.materialCode}>{line.materialCode}</td>
                  <td className="po-material-detail" title={line.description}>{line.description}</td>
                  <td><span className="po-unit">{line.unit}</span></td>
                  <td className="po-num">{formatQty(line.orderedQty)}</td>
                  <td className="po-num">{formatQty(line.totals.received)}{line.receiptCount > 0 && <small className="po-sub">นำเข้า {formatQty(line.initialReceivedQty)} + รับใหม่ {formatQty(line.receiptQty)}</small>}</td>
                  <td className="po-num">{line.totals.outstanding ? <strong className={Number(line.totals.outstanding) > 0 ? "po-outstanding" : undefined}>{formatQty(line.totals.outstanding)}</strong> : <span className="po-muted">ไม่ทราบ</span>}</td>
                  <td className="po-eta">{line.etaDate ? <>{formatIsoDate(line.etaDate)}{overdue && <StatusBadge label="เลยกำหนดรับของ" tone="danger" />}</> : line.etaText || <span className="po-muted">—</span>}</td>
                  <td><StatusBadge label={poDeliveryLabels[line.totals.delivery]} tone={deliveryTone[line.totals.delivery]} />{line.status !== "open" && <small className="po-sub">{poStatusLabels[line.status]}</small>}</td>
                  <td>{line.orderCode || <span className="po-muted">—</span>}</td>
                  {data.priceVisible && <td className="po-num">{formatAmount(line.unitPrice)}</td>}
                  {data.priceVisible && <td className="po-num">{formatAmount(line.poAmount)}</td>}
                  <td><Link className="po-link" href={`/po-tracking/${line.id}`} aria-label={`เปิดรายละเอียด ${line.poNumber} ${line.materialCode}`}>เปิด</Link></td>
                </tr>;
              })}
            </tbody>
          </table>
        </TableRegion>
      {pages > 1 && <nav className="po-pagination" aria-label="หน้ารายการ PO">
        {data.page > 1 && <Link href={pageHref(data.query, data.page - 1,data.previousCursor?{before:data.previousCursor}:undefined)}>ก่อนหน้า</Link>}
        <span>หน้า {data.page} จาก {pages}</span>
        {data.page < pages && <Link href={pageHref(data.query, data.page + 1,data.nextCursor?{after:data.nextCursor}:undefined)}>ถัดไป</Link>}
      </nav>}
      {!data.priceVisible && <p className="po-hint">ราคาและมูลค่า PO ถูกซ่อนตามสิทธิ์ <code>po_tracking.price.read</code></p>}
    </section>
  </div>;
}

export function PoTrackingReport({ report, canManage }: { report: PoReport; canManage?: boolean }) {
  const { counts, units } = report;
  return <div className="po-workspace">
    <PoToolbar view="report" canManage={canManage} />
    <MetricGrid label="สรุปสถานะ PO" metrics={[
      { label: "รายการทั้งหมด", value: counts.lines },
      { label: "รับครบแล้ว", value: counts.receivedLines, tone: "success" },
      { label: "รับบางส่วน", value: counts.partialLines, tone: "warning" },
      { label: "ยังไม่รับ", value: counts.pendingLines, tone: "info" },
      { label: "เลย ETA", value: counts.overdueLines, tone: counts.overdueLines ? "danger" : "neutral" },
      { label: "จำนวนไม่ครบ", value: counts.incompleteLines, tone: "neutral" },
    ]} />
    <Panel title="ยอดตามหน่วยนับ" description="แยกยอดตามหน่วย เพราะการรวมข้ามหน่วย (M / PC / SET / EA) ไม่มีความหมาย">
      <TableRegion label="ตารางยอด PO ตามหน่วยนับ">
        <table className="ui-table po-table">
          <thead><tr><th scope="col">หน่วย</th><th scope="col" className="po-num">รายการ</th><th scope="col" className="po-num">จำนวนไม่ครบ</th><th scope="col" className="po-num">สั่ง</th><th scope="col" className="po-num">รับนำเข้า</th><th scope="col" className="po-num">รับใหม่</th><th scope="col" className="po-num">คงค้าง</th>{report.priceVisible && <th scope="col" className="po-num">มูลค่า PO</th>}</tr></thead>
          <tbody>{units.map((unit: PoSummary) => <tr key={unit.unit}>
            <td><strong>{unit.unit}</strong> <small className="po-sub">{poUnitLabels[unit.unit as PoUnit]}</small></td>
            <td className="po-num">{unit.lines}</td>
            <td className="po-num">{unit.incompleteLines}</td>
            <td className="po-num">{formatQty(unit.ordered)}</td>
            <td className="po-num">{formatQty(unit.initialReceived)}</td>
            <td className="po-num">{formatQty(unit.receiptQty)}</td>
            <td className="po-num">{formatQty(unit.outstanding)}</td>
            {report.priceVisible && <td className="po-num">{formatAmount(unit.amount)}{Boolean(unit.unknownAmountLines) && <small className="po-sub">ยอดเฉพาะที่ทราบ · ยังไม่ทราบมูลค่า {unit.unknownAmountLines} รายการ</small>}</td>}
          </tr>)}</tbody>
        </table>
      </TableRegion>
      <p className="po-hint">ยอดรวมคำนวณจากรายการที่มีจำนวนสั่งและรับนำเข้าครบเท่านั้น รายการที่ข้อมูลไม่ครบถูกนับแยกและไม่ถูกตีความเป็นศูนย์</p>
    </Panel>
    {report.canViewImport && <Panel title="สถานะการนำเข้า" description={report.importRun ? `ชุดข้อมูล ${report.importRun.snapshot.slice(0, 12)}…` : "ยังไม่มีประวัติการนำเข้า"}>
      {report.importRun ? <dl className="po-import">
        <div><dt>สถานะ</dt><dd>{report.importRun.status}</dd></div>
        <div><dt>แถวต้นทาง</dt><dd>{report.importRun.sourceCount.toLocaleString("th-TH")}</dd></div>
        <div><dt>นำเข้าแล้ว</dt><dd>{report.importRun.importedCount.toLocaleString("th-TH")}</dd></div>
        <div><dt>ข้อสังเกต</dt><dd>{report.importRun.anomalyCount.toLocaleString("th-TH")}</dd></div>
        <div><dt>เสร็จเมื่อ</dt><dd>{report.importRun.finishedAt ? new Date(report.importRun.finishedAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }) : "—"}</dd></div>
      </dl> : <EmptyState title="ยังไม่มีข้อมูลนำเข้า" description="นำเข้าไฟล์ PO Pending เพื่อเริ่มติดตาม" />}
      <p className="po-hint">ยอดคงค้างคำนวณสดจาก จำนวนสั่ง − (ยอดรับนำเข้า + รายการรับของที่ยังไม่ถูกยกเลิก)</p>
    </Panel>}
  </div>;
}
