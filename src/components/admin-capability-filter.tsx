"use client";

import { useMemo, useState } from "react";
import { summarizeAdminFormDiff, type AdminFieldDiff, type CapabilityGrantDiff } from "@/lib/admin-form-diff";

export type CapabilityFilterItem = {
  code: string;
  labelTh: string;
  descriptionTh: string;
  moduleId: string;
  moduleName: string;
  risk?: string;
};
export type CapabilityFilters = { query: string; moduleId: string; selection: "all" | "selected" | "unselected" };

const normalize = (value: string) => value.trim().normalize("NFC").toLocaleLowerCase("th-TH");
export function capabilityMatches(item: CapabilityFilterItem, filters: CapabilityFilters, selected: ReadonlySet<string>) {
  const query = normalize(filters.query);
  const matchesText = !query || [item.code, item.labelTh, item.descriptionTh, item.moduleName].some((value) => normalize(value).includes(query));
  const matchesModule = !filters.moduleId || item.moduleId === filters.moduleId;
  const isSelected = selected.has(item.code);
  const matchesSelection = filters.selection === "all" || (filters.selection === "selected" ? isSelected : !isSelected);
  return matchesText && matchesModule && matchesSelection;
}

/** Existing grants are pinned into the result so filtering can never hide a permission that will be submitted. */
export function filterCapabilities<T extends CapabilityFilterItem>(items: readonly T[], filters: CapabilityFilters, selected: ReadonlySet<string>): T[] {
  return items.filter((item) => selected.has(item.code) || capabilityMatches(item, filters, selected));
}

export function AdminCapabilityFilter({ capabilities, initiallySelected, selected: controlledSelected, onSelectionChange, disabled, entryCodes }: {
  capabilities: CapabilityFilterItem[];
  initiallySelected: string[];
  selected?: readonly string[];
  onSelectionChange?: (selected: string[]) => void;
  disabled: boolean;
  entryCodes: ReadonlySet<string>;
}) {
  const [query, setQuery] = useState("");
  const [moduleId, setModuleId] = useState("");
  const [selection, setSelection] = useState<CapabilityFilters["selection"]>("all");
  const [internalSelected, setInternalSelected] = useState(() => new Set(initiallySelected));
  const selected = useMemo(() => controlledSelected ? new Set(controlledSelected) : internalSelected, [controlledSelected, internalSelected]);
  const filters = { query, moduleId, selection };
  const visible = useMemo(() => filterCapabilities(capabilities, { query, moduleId, selection }, selected), [capabilities, moduleId, query, selected, selection]);
  const matchedCount = capabilities.filter((item) => capabilityMatches(item, filters, selected)).length;
  const modules = [...new Map(capabilities.map((item) => [item.moduleId, item.moduleName])).entries()];
  const visibleModules = modules.filter(([id]) => visible.some((item) => item.moduleId === id));

  return <section className="admin-capability-picker" aria-label="ค้นหาและกรองสิทธิ์">
    <div className="admin-capability-toolbar">
      <label>ค้นหาสิทธิ์<input className="ui-building-field" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ชื่อสิทธิ์ รหัส หรือคำอธิบาย"/></label>
      <label>กลุ่มสิทธิ์<select className="ui-building-field" value={moduleId} onChange={(event) => setModuleId(event.target.value)}><option value="">ทุกกลุ่ม</option>{modules.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>สถานะการเลือก<select className="ui-building-field" value={selection} onChange={(event) => setSelection(event.target.value as CapabilityFilters["selection"])}><option value="all">ทั้งหมด</option><option value="selected">เลือกแล้ว</option><option value="unselected">ยังไม่เลือก</option></select></label>
      <p role="status">ตรงกับตัวกรอง {matchedCount} จาก {capabilities.length} สิทธิ์ · แสดง {visible.length}{visible.length > matchedCount ? ` (รวมสิทธิ์ที่เลือกแล้ว ${visible.length - matchedCount})` : ""}</p>
    </div>
    <div className="admin-capability-matrix">{visibleModules.map(([id, name]) => <fieldset key={id}><legend>{name}</legend>{visible.filter((item) => item.moduleId === id).map((capability) => <label key={capability.code} className={!capabilityMatches(capability, filters, selected) ? "is-pinned" : undefined}><input type="checkbox" name="permissionCode" value={capability.code} checked={selected.has(capability.code)} disabled={disabled} onChange={(event) => { const next = new Set(selected); if (event.target.checked) next.add(capability.code); else next.delete(capability.code); if (!controlledSelected) setInternalSelected(next); onSelectionChange?.([...next]); }}/><span><strong>{capability.labelTh}</strong>{entryCodes.has(capability.code) && <small className="admin-cap-entry">ทางเข้าสู่โมดูล</small>}{capability.risk && capability.risk !== "normal" && <small>{capability.risk}</small>}<details><summary>รายละเอียดเพิ่มเติม</summary><code>{capability.code}</code></details></span></label>)}</fieldset>)}</div>
    {!visible.length && <p className="admin-empty">ไม่พบสิทธิ์ที่ตรงกับตัวกรอง</p>}
  </section>;
}

const displayReviewValue = (value: string) => value || "ไม่ได้ระบุ";

export function AdminChangeReview({ capabilityDiff, capabilityLabels, fields, warning = capabilityDiff.added.length > 0 || capabilityDiff.removed.length > 0 }: {
  capabilityDiff: CapabilityGrantDiff;
  capabilityLabels: ReadonlyMap<string, string>;
  fields: AdminFieldDiff[];
  warning?: boolean;
}) {
  const review = summarizeAdminFormDiff({ ...capabilityDiff, fields });
  return <section className={`admin-change-review${warning && review.hasChanges ? " is-warning" : ""}`} aria-live="polite" aria-label="ตรวจสอบการเปลี่ยนแปลงก่อนบันทึก">
    <strong>ตรวจสอบก่อนบันทึก</strong>
    <p className="admin-change-summary">{review.summary}</p>
    {!review.hasChanges && <p className="admin-change-empty">ยังไม่มีข้อมูลหรือสิทธิ์ที่เปลี่ยนแปลง</p>}
    {warning && review.hasChanges && <p className="admin-change-warning">โปรดตรวจสอบอย่างรอบคอบ การเปลี่ยนแปลงนี้มีผลต่อสิทธิ์การเข้าถึง</p>}
    {capabilityDiff.added.length > 0 && <div><b>สิทธิ์ที่จะเพิ่ม</b><ul>{capabilityDiff.added.map((code) => <li key={`add-${code}`}>+ {capabilityLabels.get(code) ?? code}</li>)}</ul></div>}
    {capabilityDiff.removed.length > 0 && <div><b>สิทธิ์ที่จะนำออก</b><ul>{capabilityDiff.removed.map((code) => <li key={`remove-${code}`}>− {capabilityLabels.get(code) ?? code}</li>)}</ul></div>}
    {fields.length > 0 && <ul className="admin-field-change-list">{fields.map((field) => <li key={field.key}><strong>{field.label}:</strong> {displayReviewValue(field.before)} → {displayReviewValue(field.after)}</li>)}</ul>}
  </section>;
}
