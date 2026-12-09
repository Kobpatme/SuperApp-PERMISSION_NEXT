"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition, type ComponentProps } from "react";
import { ConfirmDialog } from "@/components/ui/dialog";

type Props = Omit<ComponentProps<"form">, "action" | "onSubmit"> & {
  action: (data: FormData) => void;
  confirmation?: { title: string; consequence: string; label: string };
  skipReview?: boolean;
  resetOnSuccess?: boolean;
};

type SnapshotField = { name: string; label: string; value: string; sensitive: boolean };
export type AdminFormDiff = { name: string; label: string; before: string; after: string };
const SECRET_VALUE = "••••••••";
const EMPTY_VALUE = "ยังไม่ได้กำหนด";

function cleanLabelText(element: Element) {
  const clone = element.cloneNode(true) as Element;
  clone.querySelectorAll("input,select,textarea,button,small").forEach((child) => child.remove());
  return clone.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

function fieldLabel(control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) {
  const explicit = control.getAttribute("aria-label");
  if (explicit) return explicit.trim();
  const labelledBy = control.getAttribute("aria-labelledby");
  if (labelledBy) {
    const text = labelledBy.split(/\s+/).map((id) => document.getElementById(id)?.textContent?.trim()).filter(Boolean).join(" ");
    if (text) return text;
  }
  const fieldset = control.closest("fieldset");
  const legend = fieldset?.querySelector(":scope > legend");
  if ((control.type === "checkbox" || control.type === "radio") && legend?.textContent?.trim()) return legend.textContent.trim();
  const label = control.labels?.[0] ?? control.closest("label");
  return (label ? cleanLabelText(label) : "") || control.name;
}

function optionLabel(control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) {
  if (control instanceof HTMLSelectElement) {
    const selected = control.multiple ? [...control.options].filter((option) => option.selected) : [...control.options].filter((option) => option.value === control.value);
    return selected.map((option) => option.text.trim()).filter(Boolean).join(", ");
  }
  if (control instanceof HTMLInputElement && (control.type === "checkbox" || control.type === "radio")) {
    const label = control.labels?.[0] ?? control.closest("label");
    return (label ? cleanLabelText(label) : "") || control.value;
  }
  return control.value;
}

function isSensitive(control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) {
  return control instanceof HTMLInputElement && (control.type === "password" || /password|secret|token/i.test(control.name));
}

/** Captures user-facing values only; identifiers and submit controls are intentionally omitted. */
export function captureAdminFormSnapshot(form: HTMLFormElement): SnapshotField[] {
  const groups = new Map<string, SnapshotField>();
  for (const element of [...form.elements]) {
    if (!(element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement)) continue;
    if (!element.name || element.disabled) continue;
    if (element instanceof HTMLInputElement && ["hidden", "submit", "button", "reset", "file", "image"].includes(element.type)) continue;
    const sensitive = isSensitive(element);
    const current = groups.get(element.name);
    if (element instanceof HTMLInputElement && (element.type === "checkbox" || element.type === "radio")) {
      const selected = element.checked ? optionLabel(element) : "";
      groups.set(element.name, { name: element.name, label: current?.label ?? fieldLabel(element), value: [current?.value, selected].filter(Boolean).join(", "), sensitive });
    } else {
      groups.set(element.name, { name: element.name, label: fieldLabel(element), value: optionLabel(element), sensitive });
    }
  }
  return [...groups.values()];
}

export function diffAdminFormSnapshots(before: SnapshotField[], after: SnapshotField[]): AdminFormDiff[] {
  const previous = new Map(before.map((field) => [field.name, field]));
  const current = new Map(after.map((field) => [field.name, field]));
  const names = [...after.map((field) => field.name), ...before.map((field) => field.name).filter((name) => !current.has(name))];
  return names.flatMap((name) => {
    const old = previous.get(name);
    const field = current.get(name);
    if ((old?.value ?? "") === (field?.value ?? "")) return [];
    const sensitive = field?.sensitive ?? old?.sensitive ?? false;
    const format = (value: string) => sensitive && value ? SECRET_VALUE : value || EMPTY_VALUE;
    return [{ name, label: field?.label ?? old?.label ?? name, before: format(old?.value ?? ""), after: format(field?.value ?? "") }];
  });
}

/** Client-owned drafts survive rejected actions; server validation remains authoritative. */
export function AdminActionForm({ action, confirmation, skipReview = false, resetOnSuccess = false, children, ...props }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const baseline = useRef<SnapshotField[]>([]);
  const stagedData = useRef<FormData | null>(null);
  const acknowledgement = useRef<HTMLInputElement>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [review, setReview] = useState<AdminFormDiff[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  useLayoutEffect(() => { if (form.current) baseline.current = captureAdminFormSnapshot(form.current); }, []);
  useEffect(() => {
    if (resetOnSuccess && !pending && form.current) {
      form.current.reset();
      baseline.current = captureAdminFormSnapshot(form.current);
    }
  }, [resetOnSuccess, pending]);

  function execute() {
    if (pending) return;
    const data = stagedData.current ?? (form.current ? new FormData(form.current) : null);
    if (!data) return;
    setReview([]);
    setConfirming(false);
    setAcknowledged(false);
    startTransition(() => action(data));
  }
  function continueAfterReview() {
    setReview([]);
    if (confirmation) setConfirming(true); else execute();
  }
  function beginSubmit() {
    if (pending || !form.current?.reportValidity()) return;
    stagedData.current = new FormData(form.current);
    const changes = diffAdminFormSnapshots(baseline.current, captureAdminFormSnapshot(form.current));
    if (skipReview && confirmation) setConfirming(true);
    else if (changes.length) setReview(changes);
    else if (confirmation) setConfirming(true);
    else execute();
  }

  return <>
    <form {...props} ref={form} action={action} aria-busy={pending} onSubmit={event => { event.preventDefault(); beginSubmit(); }}>
      <fieldset className="admin-action-fields" disabled={pending}>{children}</fieldset>
    </form>
    <ConfirmDialog open={review.length > 0} size="wide" intent="primary" title="ตรวจสอบการเปลี่ยนแปลงก่อนบันทึก" consequence={`มี ${review.length} รายการที่กำลังจะเปลี่ยนแปลง`} confirmLabel="ยืนยันและบันทึก" onCancel={() => { setReview([]); stagedData.current = null; }} onConfirm={continueAfterReview}>
      <div className="admin-diff-preview" role="region" aria-label="รายการเปลี่ยนแปลง"><table><thead><tr><th>ข้อมูล</th><th>ค่าปัจจุบัน</th><th>ค่าหลังบันทึก</th></tr></thead><tbody>{review.map((change) => <tr key={change.name}><th scope="row">{change.label}</th><td>{change.before}</td><td>{change.after}</td></tr>)}</tbody></table></div>
    </ConfirmDialog>
    {confirmation && <div {...{ onCancel: (event: React.SyntheticEvent) => event.stopPropagation(), onClose: (event: React.SyntheticEvent) => event.stopPropagation() }}><ConfirmDialog open={confirming} size="compact" intent="danger" title={confirmation.title} consequence={confirmation.consequence} confirmLabel={confirmation.label} confirmDisabled={skipReview && !acknowledged} initialFocusRef={skipReview ? acknowledgement : undefined} onCancel={() => { setConfirming(false); setAcknowledged(false); stagedData.current = null; }} onConfirm={execute}>{skipReview && <label className="admin-delete-ack"><input ref={acknowledgement} type="checkbox" checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} />ตรวจสอบเป้าหมายและผลกระทบของการลบแล้ว</label>}</ConfirmDialog></div>}
  </>;
}
