"use client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cloneElement, createContext, isValidElement, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { requestPhases, type RequestPhase } from "../domain/source-policy";
import styles from "../ui-shared/ui-shared.module.css";
export const phaseLabels: Record<RequestPhase, string> = { DESIGN: "ออกแบบ", DRAFTSMAN: "เขียนแบบ", PERMISSION_1: "ขออนุญาต 1", INSTALL: "ติดตั้ง", DRAFTSMAN_2: "แบบหลังติดตั้ง", PERMISSION_2: "ขออนุญาต 2", "3RD_PARTY_1": "แจ้งอัตรา", PERMISSION_3: "ชำระเงิน", "3RD_PARTY_2": "สัญญา", COMPLETE: "เสร็จสมบูรณ์" };
export const phaseViews: Record<RequestPhase, string> = { DESIGN: "design", DRAFTSMAN: "draftsman", PERMISSION_1: "permission", INSTALL: "install", DRAFTSMAN_2: "draftsman2", PERMISSION_2: "permission2", "3RD_PARTY_1": "3rdparty", PERMISSION_3: "permission3", "3RD_PARTY_2": "contract", COMPLETE: "design" };

/**
 * DuctSyncUtility — compact failure-state utility row with refresh action.
 * Healthy/loading states render nothing; offline, error, and edit-paused states
 * remain visible and keep status + button together.
 *
 * - aria-busy="true" on the container while a visible failure state is busy
 * - single aria-live="polite" status region for visible failure states
 * - refresh button: secondary, compact, min-height 44px, disabled while loading/paused
 */
export function DuctSyncUtility({
  online,
  error,
  at,
  refresh,
  paused = false,
  changed = false,
  realtime,
  busy = false,
}: {
  online: boolean;
  error: string;
  at?: string;
  refresh: () => unknown;
  paused?: boolean;
  changed?: boolean;
  realtime?: string;
  busy?: boolean;
}) {
  const announcedAtRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (online && !error && !paused && at && at !== announcedAtRef.current) {
      announcedAtRef.current = at;
    }
  }, [online, error, paused, at]);

  if (online && !error && !paused) return null;

  const statusText = !online
    ? "ออฟไลน์ — ข้อมูลอาจยังไม่ล่าสุด"
    : error
      ? "เชื่อมต่อข้อมูลไม่สำเร็จ"
      : paused
        ? "พักการอัปเดตระหว่างแก้ไข"
        : at
          ? `อัปเดตล่าสุด ${new Date(at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}`
          : "กำลังโหลดข้อมูล…";
  const liveSuffix = online && !error && realtime === "connected" ? " · เชื่อมต่อสดแล้ว" : online && !error && realtime ? " · กำลังเชื่อมต่อสดใหม่" : "";
  const changedSuffix = changed ? " · มีข้อมูลใหม่" : "";

  const isBusy = busy || paused;
  return (
    <div className={styles.ductSyncUtility} aria-busy={isBusy} role="status" aria-live="polite">
      <span className={styles.ductSyncStatus}>{statusText}{liveSuffix}{changedSuffix}</span>
      <Button variant="ghost" type="button"
        disabled={isBusy || !online}
        onClick={() => void refresh()}
        aria-busy={isBusy || false}
      >
        {isBusy ? "กำลังอัปเดต…" : "↻ อัปเดตข้อมูล"}
      </Button>
    </div>
  );
}

/** RefreshBar kept as a dedicated component alias (business/workflow change preserved).
 *  Delegates to DuctSyncUtility so there is one implementation of the utility row. */
export function RefreshBar({
  online,
  error,
  at,
  refresh,
  paused = false,
  changed = false,
  realtime,
  busy = false,
}: {
  online: boolean;
  error: string;
  at?: string;
  refresh: () => unknown;
  paused?: boolean;
  changed?: boolean;
  realtime?: string;
  busy?: boolean;
}) {
  return <DuctSyncUtility online={online} error={error} at={at} refresh={refresh} paused={paused} changed={changed} realtime={realtime} busy={busy || paused} />;
}

export function Field({ label, children, error, full }: { label: string; children: ReactNode; error?: string; full?: boolean }) {
  const id = useId(), controlId = `${id}-control`;
  const control = isValidElement<Record<string, unknown>>(children) ? cloneElement(children, { id: controlId, "aria-invalid": !!error, "aria-describedby": error ? id : undefined }) : children;
  return <div className={`${styles.field} ${full ? styles.full : ""}`}><label htmlFor={controlId}>{label}</label>{control}{error && <small id={id} className={styles.error}>{error}</small>}</div>;
}
export function Notice({ text, error = false }: { text?: string; error?: boolean }) { return text ? <div className={`${styles.notice} ${error ? styles.alert : ""}`} role={error ? "alert" : "status"}>{text}</div> : null; }
const ModalState = createContext<((state: { busy: boolean; dirty: boolean }) => void) | null>(null);
/** Child editors retain ownership of their draft and pending state; no API contracts change. */
export function useDuctModalState(busy: boolean, dirty: boolean) {
  const update = useContext(ModalState);
  useEffect(() => { update?.({ busy, dirty }); return () => update?.({ busy: false, dirty: false }); }, [update, busy, dirty]);
}
/** Compatibility adapter for all existing Duct popup callers. Native top-layer/focus is Core-owned. */
export function Modal({ title, close, children, busy = false }: { title: string; close: () => void; children: ReactNode; busy?: boolean }) {
  const [editor, setEditor] = useState({ busy: false, dirty: false });
  const [discard, setDiscard] = useState(false);
  const answer = useRef<((value: boolean) => void) | null>(null);
  const pending = busy || editor.busy;
  useEffect(() => () => { answer.current?.(false); }, []);
  const finish = (value: boolean) => { setDiscard(false); answer.current?.(value); answer.current = null; };
  return <ModalState.Provider value={setEditor}>
    <Dialog open title={title} busy={pending} className={styles.modal} onOpenChange={open => { if (!open) close(); }} beforeClose={() => {
      if (!editor.dirty) return true;
      setDiscard(true);
      return new Promise<boolean>(resolve => { answer.current = resolve; });
    }}><fieldset className={styles.modalFieldset} disabled={pending}>{children}</fieldset></Dialog>
    <ConfirmDialog open={discard} title="ทิ้งข้อมูลที่ยังไม่ได้บันทึกหรือไม่" consequence="ข้อมูลในหน้าต่างนี้จะไม่ถูกบันทึก" confirmLabel="ทิ้งข้อมูล" pending={pending} onCancel={() => finish(false)} onConfirm={() => finish(true)} />
  </ModalState.Provider>;
}
export function PhaseTabs({ id, phase, statuses }: { id: string; phase: RequestPhase; statuses: Record<string, string> }) {
  return <nav className={styles.steps} aria-label="ขั้นตอนคำขอ">{requestPhases.filter(item => item !== "COMPLETE").map(item => <Link key={item} className={`${styles.step} ${phase === item ? styles.current : ""}`} href={`/duct-rental/${id}/${phaseViews[item]}`} aria-current={phase === item ? "page" : undefined}>{phaseLabels[item]} · {statuses[item] === "done" ? "เสร็จ" : statuses[item] === "accepted" ? "รับแล้ว" : "รอรับ"}</Link>)}</nav>;
}

/**
 * DuctTaskToolbar — single bordered task surface for NT Form / process pages.
 * Desktop: sync utility | vertical divider | search (minmax 280–520) | manager action.
 * justify-content: flex-start; never space-between.
 */
export function DuctTaskToolbar({ sync, search, actions }: { sync: ReactNode; search: ReactNode; actions?: ReactNode }) {
  return (
    <section className={styles.ductTaskToolbar}>
      <div className={styles.ductTaskSync}>{sync}</div>
      <span className={styles.ductTaskDivider} aria-hidden="true" />
      <div className={styles.ductTaskSearch}>{search}</div>
      {actions && <div className={styles.ductTaskActions}>{actions}</div>}
    </section>
  );
}
