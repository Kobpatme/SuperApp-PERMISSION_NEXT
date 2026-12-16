"use client";

import { useRef, useState } from "react";
import { TruncatedText } from "@/components/ui/truncated-text";
import { WorkspaceIcon } from "@/components/workspace-icon";

type SavedView<T> = { id: string; name: string; settings: T };

export function SavedViews<T>({ storageKey, settings, isValidSettings, apply, inputId = "saved-view-name", limit = 8 }: {
  storageKey: string;
  settings: T;
  isValidSettings: (value: unknown) => value is T;
  apply: (settings: T) => void;
  inputId?: string;
  limit?: number;
}) {
  const [views, setViews] = useState<Array<SavedView<T>>>([]);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const ref = useRef<HTMLDetailsElement>(null);

  function isSavedView(value: unknown): value is SavedView<T> {
    if (!value || typeof value !== "object") return false;
    const candidate = value as { id?: unknown; name?: unknown; settings?: unknown };
    return typeof candidate.id === "string" && typeof candidate.name === "string" && isValidSettings(candidate.settings);
  }
  function loadViews() {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(storageKey) || "[]");
      setViews(Array.isArray(raw) ? raw.filter(isSavedView).slice(0, limit) : []);
    } catch {
      setMessage("อ่านมุมมองที่บันทึกไว้ไม่สำเร็จ");
    }
  }
  function save(next: Array<SavedView<T>>, feedback: string) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setViews(next);
      setMessage(feedback);
      return true;
    } catch {
      setMessage("บันทึกไม่สำเร็จ โปรดตรวจสอบการอนุญาตพื้นที่จัดเก็บของเบราว์เซอร์");
      return false;
    }
  }

  return <details className="saved-views" ref={ref} onToggle={(event) => { if (event.currentTarget.open) loadViews(); }} onKeyDown={(event) => {
    if (event.key === "Escape" && ref.current) {
      ref.current.open = false;
      ref.current.querySelector<HTMLElement>("summary")?.focus();
    }
  }}>
    <summary className="secondary-action"><WorkspaceIcon name="save" size={18}/>มุมมองที่บันทึกไว้<WorkspaceIcon name="chevron" size={16}/></summary>
    <div className="saved-views-popover">
      <strong>มุมมองของฉัน</strong><p>เก็บตัวกรองและการเรียงลำดับในเบราว์เซอร์นี้</p>
      {views.length ? <ul>{views.map((view) => <li key={view.id}><button type="button" className="saved-view-link" onClick={() => { apply(view.settings); if (ref.current) ref.current.open = false; }}><TruncatedText embedded text={view.name} lines={1}/></button><button type="button" className="round-btn" aria-label={`ลบมุมมอง ${view.name}`} onClick={() => save(views.filter((item) => item.id !== view.id), "ลบมุมมองแล้ว")}><WorkspaceIcon name="close" size={16}/></button></li>)}</ul> : <p className="muted">ยังไม่มีมุมมองที่บันทึกไว้</p>}
      <form onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim() || views.length >= limit) return;
        if (save([...views, { id: crypto.randomUUID(), name: name.trim(), settings }], "บันทึกมุมมองแล้ว")) setName("");
      }}>
        <label htmlFor={inputId}>ชื่อมุมมอง</label><input className="ui-building-field" id={inputId} value={name} onChange={(event) => setName(event.target.value)} maxLength={60} placeholder="เช่น งานเร่งด่วนของฉัน" required/>
        <button className="primary" type="submit" disabled={views.length >= limit}>บันทึกมุมมองปัจจุบัน</button>{views.length >= limit && <p>บันทึกได้สูงสุด {limit} มุมมอง</p>}
      </form><p role="status" className="inline-feedback">{message}</p>
    </div>
  </details>;
}
