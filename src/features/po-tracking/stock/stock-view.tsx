import Link from "next/link";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterBar, FormField } from "@/components/ui/form";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { TableRegion } from "@/components/ui/table-region";
import { formatIsoDate, formatQty, poStatusLabels, type PoStatus } from "@/modules/po-tracking/domain";
import { formatStockQty, type StockListQuery } from "@/modules/po-tracking/stock/domain";
import type { StockDetailDto, StockListDto, StockProvenance } from "@/modules/po-tracking/stock/service";
import "./stock.css";

const statusTone: Record<PoStatus, StatusTone> = {
  open: "info",
  on_hold: "warning",
  closed: "neutral",
};

function snapshotDate(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("th-TH", { timeZone: "UTC" });
}

function SnapshotDate({ value }: { value: StockProvenance }) {
  return <p className="stock-snapshot"><strong>วันที่ข้อมูล</strong> {snapshotDate(value.businessSnapshotDate)}</p>;
}

function pageHref(query: StockListQuery, page: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...query, page })) {
    if (value && !(key === "page" && value === 1)) params.set(key, String(value));
  }
  return `/po-tracking/stock${params.size ? `?${params}` : ""}`;
}

function StockFilterSelect({ name, label, value, options }: {
  name: string;
  label: string;
  value: string;
  options: string[];
}) {
  return <FormField label={label} controlId={`stock-${name}`}>
    <select id={`stock-${name}`} className="ui-field-control" name={name} defaultValue={value}>
      <option value="">ทั้งหมด</option>
      {options.map((option) => <option key={option}>{option}</option>)}
    </select>
  </FormField>;
}

type StockListRow = StockListDto["rows"][number];

function isPlainPrimaryClick(event: React.MouseEvent) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function StockListControls({ data }: { data: StockListDto }) {
  return <div className="stock-header-controls">
    <SnapshotDate value={data.provenance} />
    <FilterBar className="stock-search" method="get" role="search" aria-label="ค้นหาสต็อกวัสดุ">
      <FormField label="ค้นหาสต็อกวัสดุ" controlId="stock-search-query" className="stock-query">
        <input id="stock-search-query" className="ui-field-control" name="q" type="search" defaultValue={data.query.q} placeholder="รหัสหรือชื่อวัสดุ" />
      </FormField>
      <Button type="submit" variant="secondary">ค้นหา</Button>
      <details className="stock-filter-details">
        <summary>ตัวกรองเพิ่มเติม</summary>
        <div className="stock-filters">
          <StockFilterSelect name="plant" label="โรงงาน" value={data.query.plant} options={data.filters.plants} />
          <StockFilterSelect name="sloc" label="สถานที่จัดเก็บ" value={data.query.sloc} options={data.filters.slocs} />
          <StockFilterSelect name="materialGroup" label="กลุ่มวัสดุ" value={data.query.materialGroup} options={data.filters.materialGroups} />
          <StockFilterSelect name="unit" label="หน่วย" value={data.query.unit} options={data.filters.units} />
        </div>
      </details>
    </FilterBar>
  </div>;
}

export function StockList({ data, onOpenDetail, showControls = true }: { data: StockListDto; onOpenDetail?: (row: StockListRow, opener: HTMLAnchorElement) => void; showControls?: boolean }) {
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  let pointerGesture: { x: number; y: number; moved: boolean } | null = null;
  const openFromLink = (event: React.MouseEvent<HTMLAnchorElement>, row: StockListRow) => {
    if (!onOpenDetail || !isPlainPrimaryClick(event)) return;
    event.preventDefault();
    onOpenDetail(row, event.currentTarget);
  };
  return <div className="stock-workspace">
    {showControls ? <StockListControls data={data} /> : null}

    <section className="stock-results" aria-label="รายการสต็อกวัสดุ">
      <div className="stock-results-head">
        <h2>สต็อกวัสดุ</h2>
        <p>{data.total.toLocaleString("th-TH")} รายการ · หน้า {data.page} / {pages}</p>
      </div>
      <TableRegion label="ตารางสต็อกวัสดุ">
        <table className="ui-table stock-table">
          <caption className="sr-only">สต็อกวัสดุแยกตามรหัสวัสดุและหน่วย</caption>
          <thead><tr>
            <th scope="col">รหัสวัสดุ</th>
            <th scope="col">รายละเอียดวัสดุ</th>
            <th scope="col">หน่วย</th>
            <th scope="col" className="stock-num">จำนวน</th>
            <th scope="col" className="stock-num">จำนวนสถานที่</th>
            <th scope="col"><span className="sr-only">การทำงาน</span></th>
          </tr></thead>
          <tbody>{data.rows.length ? data.rows.map((row) => {
            const href = `/po-tracking/stock/${encodeURIComponent(row.materialCode)}?unit=${encodeURIComponent(row.unit)}`;
            return <tr key={`${row.materialCode}:${row.unit}`} className={onOpenDetail ? "stock-clickable-row" : undefined}
              onPointerDown={(event) => { pointerGesture = { x: event.clientX, y: event.clientY, moved: false }; }}
              onPointerMove={(event) => { if (pointerGesture && Math.hypot(event.clientX - pointerGesture.x, event.clientY - pointerGesture.y) > 8) pointerGesture.moved = true; }}
              onPointerCancel={() => { pointerGesture = null; }}
              onClick={(event) => {
                if (!onOpenDetail || !isPlainPrimaryClick(event)) return;
                if ((event.target as HTMLElement).closest("a, button, input, select, textarea, summary, [data-stock-interactive]")) return;
                const moved = pointerGesture?.moved ?? false;
                pointerGesture = null;
                if (moved || window.getSelection()?.toString()) return;
                const opener = event.currentTarget.querySelector<HTMLAnchorElement>("[data-stock-detail-link]");
                if (opener) onOpenDetail(row, opener);
              }}>
            <td><Link href={href} onClick={(event) => openFromLink(event, row)}>{row.materialCode}</Link></td>
            <td>{row.description}</td>
            <td>{row.unit}</td>
            <td className="stock-num">{formatStockQty(row.quantity)}</td>
            <td className="stock-num">{row.locationCount}</td>
            <td className="stock-row-action"><Link data-stock-detail-link href={href} aria-label={`ดูรายละเอียดวัสดุ ${row.materialCode} หน่วย ${row.unit}`} onClick={(event) => openFromLink(event, row)}>ดูรายละเอียด</Link></td>
          </tr>}) : <tr><td colSpan={6} className="stock-table-empty"><EmptyState title="ไม่พบข้อมูลสต็อกวัสดุ" description="ลองปรับคำค้นหาหรือตัวกรอง แล้วค้นหาอีกครั้ง" /></td></tr>}</tbody>
        </table>
      </TableRegion>
      {pages > 1 && <nav className="stock-pagination" aria-label="หน้ารายการสต็อกวัสดุ">
        {data.page > 1 && <ButtonLink href={pageHref(data.query, data.page - 1)}>ก่อนหน้า</ButtonLink>}
        <span>หน้า {data.page} จาก {pages}</span>
        {data.page < pages && <ButtonLink href={pageHref(data.query, data.page + 1)}>ถัดไป</ButtonLink>}
      </nav>}
    </section>
  </div>;
}

export function StockDetail({ data, variant = "page" }: { data: StockDetailDto; variant?: "page" | "sheet" }) {
  const inSheet = variant === "sheet";
  return <div className={`stock-workspace${inSheet ? " stock-detail-compact" : ""}`}>
    <SnapshotDate value={data.provenance} />
    <dl className="stock-facts">
      {!inSheet && <div><dt>รหัสวัสดุ</dt><dd>{data.materialCode}</dd></div>}
      <div><dt>รายละเอียด</dt><dd>{data.description}</dd></div>
      {!inSheet && <div><dt>หน่วย</dt><dd>{data.unit}</dd></div>}
      <div><dt>กลุ่มวัสดุ</dt><dd>{data.materialGroups.join(", ") || "—"}</dd></div>
    </dl>

    <section className="stock-results">
      <div className="stock-section-head"><h2>สต็อก</h2>{!inSheet && <p>จำนวนแยกตามโรงงานและสถานที่จัดเก็บ</p>}</div>
      {inSheet ? <ul className="stock-detail-cards stock-location-cards" aria-label="สต็อกตามโรงงานและสถานที่จัดเก็บ">
        {data.locations.map((row, index) => <li key={`${row.plant}:${row.sloc}:${index}`}>
          <dl>
            <div><dt>โรงงาน</dt><dd>{row.plant}</dd></div>
            <div><dt>สถานที่จัดเก็บ</dt><dd>{row.sloc}</dd></div>
            <div><dt>รายละเอียดสถานที่</dt><dd>{row.locationDescription ?? "—"}</dd></div>
            <div><dt>ประเภท</dt><dd>{row.type ?? "—"}</dd></div>
            <div><dt>จำนวน</dt><dd className="stock-num">{formatStockQty(row.unrestrictedQty)} {data.unit}</dd></div>
          </dl>
        </li>)}
      </ul> : <TableRegion label="สต็อกตามโรงงานและสถานที่จัดเก็บ">
        <table className="ui-table stock-location-table">
          <thead><tr>
            <th scope="col">โรงงาน</th>
            <th scope="col">สถานที่จัดเก็บ</th>
            <th scope="col">รายละเอียดสถานที่</th>
            <th scope="col">ประเภท</th>
            <th scope="col" className="stock-num">จำนวน</th>
          </tr></thead>
          <tbody>{data.locations.map((row, index) => <tr key={`${row.plant}:${row.sloc}:${index}`}>
            <td>{row.plant}</td>
            <td>{row.sloc}</td>
            <td>{row.locationDescription ?? "—"}</td>
            <td>{row.type ?? "—"}</td>
            <td className="stock-num">{formatStockQty(row.unrestrictedQty)}</td>
          </tr>)}</tbody>
        </table>
      </TableRegion>}
    </section>

    <section className="stock-results">
      <div className="stock-section-head"><h2>PO ค้างรับ</h2>{!inSheet && <p>แสดงแยกจากสต็อก โดยจับคู่รหัสวัสดุและหน่วยที่ตรงกัน</p>}</div>
      {data.outstandingPo.length ? inSheet ? <ul className="stock-detail-cards stock-po-cards" aria-label="PO ค้างรับ">
        {data.outstandingPo.map((row) => <li key={row.id}>
          <dl>
            <div><dt>PO</dt><dd><Link href={`/po-tracking/${row.id}`}>{row.poNumber}</Link></dd></div>
            <div><dt>จำนวนค้างรับ</dt><dd className="stock-num">{formatQty(row.outstandingQty)} {row.unit}</dd></div>
            <div><dt>ETA</dt><dd>{row.etaDate ? formatIsoDate(row.etaDate) : row.etaText || "—"}</dd></div>
            <div><dt>สถานะ</dt><dd><StatusBadge label={poStatusLabels[row.status as PoStatus] ?? row.status} tone={statusTone[row.status as PoStatus] ?? "neutral"} /></dd></div>
          </dl>
        </li>)}
      </ul> : <TableRegion label="PO ค้างรับ">
        <table className="ui-table stock-po-table">
          <thead><tr>
            <th scope="col">PO</th>
            <th scope="col" className="stock-num">จำนวนค้างรับ</th>
            <th scope="col">หน่วย</th>
            <th scope="col">ETA</th>
            <th scope="col">สถานะ</th>
          </tr></thead>
          <tbody>{data.outstandingPo.map((row) => <tr key={row.id}>
            <td><Link href={`/po-tracking/${row.id}`}>{row.poNumber}</Link></td>
            <td className="stock-num">{formatQty(row.outstandingQty)}</td>
            <td>{row.unit}</td>
            <td>{row.etaDate ? formatIsoDate(row.etaDate) : row.etaText || "—"}</td>
            <td><StatusBadge label={poStatusLabels[row.status as PoStatus] ?? row.status} tone={statusTone[row.status as PoStatus] ?? "neutral"} /></td>
          </tr>)}</tbody>
        </table>
      </TableRegion> : <EmptyState title="ไม่พบ PO ค้างรับ" description="ไม่มี PO ค้างรับที่มีรหัสวัสดุและหน่วยตรงกับรายการนี้" />}
    </section>
  </div>;
}
