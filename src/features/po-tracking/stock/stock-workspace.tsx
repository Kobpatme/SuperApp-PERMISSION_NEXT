"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { StockDetailDto, StockListDto } from "@/modules/po-tracking/stock/service";
import { StockDetail, StockList } from "./stock-view";

type SelectedStock = { materialCode: string; unit: string };
type DetailState =
  | { status: "idle" }
  | { status: "ready"; key: string; data: StockDetailDto }
  | { status: "error"; key: string; message: string };

function selectedFromParams(params: URLSearchParams | Readonly<URLSearchParams>): SelectedStock | null {
  const materialCode = params.get("detail")?.trim();
  const unit = params.get("detailUnit")?.trim();
  return materialCode && unit ? { materialCode, unit } : null;
}

export function StockWorkspace({ data, controlsInHeader = false }: { data: StockListDto; controlsInHeader?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();
  const urlSelected = useMemo(() => selectedFromParams(new URLSearchParams(searchKey)), [searchKey]);
  const [pendingSelection, setPendingSelection] = useState<SelectedStock | null | undefined>(undefined);
  const selected = pendingSelection === undefined ? urlSelected : pendingSelection;
  const [detail, setDetail] = useState<DetailState>({ status: "idle" });
  const [retry, setRetry] = useState(0);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const openedLocallyRef = useRef(false);
  const previousSearchKeyRef = useRef(searchKey);
  const pendingSyncOperationRef = useRef(0);

  useEffect(() => {
    if (previousSearchKeyRef.current === searchKey) return;
    previousSearchKeyRef.current = searchKey;
    const operation = ++pendingSyncOperationRef.current;
    const task = window.setTimeout(() => {
      if (pendingSyncOperationRef.current === operation) setPendingSelection(undefined);
    }, 0);
    return () => window.clearTimeout(task);
  }, [searchKey]);

  const selectedMaterial = selected?.materialCode ?? "";
  const selectedUnit = selected?.unit ?? "";
  const selectedKey = selected ? `${selectedMaterial}\u0000${selectedUnit}` : "";
  useEffect(() => {
    if (!selectedMaterial || !selectedUnit) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ material: selectedMaterial, unit: selectedUnit });
    fetch(`/api/po-tracking/stock/detail?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          const body = await response.json().catch(() => null) as { message?: string } | null;
          throw new Error(body?.message || (response.status === 404 ? "ไม่พบรายละเอียดวัสดุรายการนี้" : "โหลดรายละเอียดไม่สำเร็จ"));
        }
        return response.json() as Promise<StockDetailDto>;
      })
      .then((value) => setDetail({ status: "ready", key: selectedKey, data: value }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setDetail({ status: "error", key: selectedKey, message: error instanceof Error ? error.message : "โหลดรายละเอียดไม่สำเร็จ" });
      });
    return () => controller.abort();
  }, [retry, selectedKey, selectedMaterial, selectedUnit]);

  const fullPageHref = useMemo(() => selected
    ? `/po-tracking/stock/${encodeURIComponent(selected.materialCode)}?unit=${encodeURIComponent(selected.unit)}`
    : "/po-tracking/stock", [selected]);

  function openDetail(row: StockListDto["rows"][number], opener: HTMLAnchorElement) {
    returnFocusRef.current = opener;
    const nextKey = `${row.materialCode}\u0000${row.unit}`;
    if (selectedKey === nextKey) return;
    pendingSyncOperationRef.current += 1;
    openedLocallyRef.current = true;
    setPendingSelection({ materialCode: row.materialCode, unit: row.unit });
    setDetail({ status: "idle" });
    const params = new URLSearchParams(searchKey);
    params.set("detail", row.materialCode);
    params.set("detailUnit", row.unit);
    router.push(`${pathname}?${params}`, { scroll: false });
  }

  function closeDetail() {
    pendingSyncOperationRef.current += 1;
    setPendingSelection(null);
    setDetail({ status: "idle" });
    if (openedLocallyRef.current) {
      openedLocallyRef.current = false;
      router.back();
      return;
    }
    const params = new URLSearchParams(searchKey);
    params.delete("detail");
    params.delete("detailUnit");
    router.replace(`${pathname}${params.size ? `?${params}` : ""}`, { scroll: false });
  }

  return <>
    <StockList data={data} onOpenDetail={openDetail} showControls={!controlsInHeader} />
    <Dialog
      open={Boolean(selected)}
      title="รายละเอียดวัสดุ"
      description={selected ? `${selected.materialCode} · หน่วย ${selected.unit}` : undefined}
      className="stock-detail-sheet"
      size="wide"
      returnFocusRef={returnFocusRef}
      onOpenChange={(open) => { if (!open) closeDetail(); }}
    >
      {selected && <div className="stock-detail-sheet-content">
        <div className="stock-detail-sheet-actions"><ButtonLink href={fullPageHref} variant="ghost">เปิดหน้ารายละเอียดเต็ม</ButtonLink></div>
        {detail.status === "idle" || detail.key !== selectedKey ? <div className="stock-detail-feedback" role="status" aria-live="polite">กำลังโหลดรายละเอียด…</div> : null}
        {detail.status === "error" && detail.key === selectedKey ? <div className="stock-detail-feedback" role="alert"><strong>โหลดรายละเอียดไม่สำเร็จ</strong><span>{detail.message}</span><button type="button" className="ui-button ui-button-secondary" onClick={() => { setDetail({ status: "idle" }); setRetry((value) => value + 1); }}>ลองอีกครั้ง</button></div> : null}
        {detail.status === "ready" && detail.key === selectedKey ? <StockDetail data={detail.data} variant="sheet" /> : null}
      </div>}
    </Dialog>
  </>;
}
