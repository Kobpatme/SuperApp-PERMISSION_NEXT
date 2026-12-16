"use client";

import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ui/dialog";

export type BatchResult = { successful: number; failedKeys: string[] };
export type BulkAction = {
  id: string;
  label: string;
  run: () => Promise<BatchResult>;
  formatResult?: (result: BatchResult) => string;
  destructive?: boolean;
  consequence?: string;
};

export async function runBoundedBatch<T>(rows: readonly T[], keyOf: (row: T) => string, work: (row: T) => Promise<void>): Promise<BatchResult> {
  let successful = 0;
  const failedKeys: string[] = [];
  for (const row of rows) {
    try {
      await work(row);
      successful += 1;
    } catch {
      failedKeys.push(keyOf(row));
    }
  }
  return { successful, failedKeys };
}

export function BulkBar({ selectedCount, actions, onClear }: { selectedCount: number; actions: BulkAction[]; onClear: () => void }) {
  const [message, setMessage] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<BulkAction | null>(null);
  const actionRefs = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    if (!selectedCount) return;
    const clearOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !event.repeat) onClear();
    };
    window.addEventListener("keydown", clearOnEscape);
    return () => window.removeEventListener("keydown", clearOnEscape);
  }, [onClear, selectedCount]);

  async function execute(action: BulkAction) {
    setConfirmAction(null);
    setPendingId(action.id);
    try {
      const result = await action.run();
      setMessage(action.formatResult ? action.formatResult(result) : `${result.successful} สำเร็จ, ${result.failedKeys.length} ไม่สำเร็จ${result.failedKeys.length ? `: ${result.failedKeys.join(", ")}` : ""}`);
    } catch {
      setMessage(`0 สำเร็จ, ${selectedCount} ไม่สำเร็จ`);
    } finally {
      setPendingId(null);
      window.requestAnimationFrame(() => actionRefs.current.get(action.id)?.focus());
    }
  }

  if (!selectedCount) return null;
  return <>
    <div className="batch-toolbar" role="status">
      <strong>เลือก {selectedCount} รายการ</strong>
      {actions.map((action) => <button key={action.id} ref={(node) => { if (node) actionRefs.current.set(action.id, node); else actionRefs.current.delete(action.id); }} data-bulk-action={action.id} type="button" className="secondary-action" disabled={pendingId !== null} onClick={() => action.destructive ? setConfirmAction(action) : void execute(action)}>{pendingId === action.id ? "กำลังดำเนินการ…" : action.label}</button>)}
      <button type="button" className="text-btn" disabled={pendingId !== null} onClick={onClear}>ยกเลิกการเลือก</button>
      <span className="inline-feedback">{message}</span>
    </div>
    <ConfirmDialog open={Boolean(confirmAction)} title={`ยืนยัน${confirmAction?.label ?? "การดำเนินการ"}`} consequence={confirmAction?.consequence} confirmLabel={confirmAction?.label} pending={pendingId !== null} onCancel={() => setConfirmAction(null)} onConfirm={() => { if (confirmAction) void execute(confirmAction); }} />
  </>;
}
