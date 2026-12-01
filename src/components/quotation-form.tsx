"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveQuotationAction, transitionQuotationAction, approvePricingPolicyAction, type QuotationActionState } from "@/app/(platform)/buildings/quotation-actions";
import type { QuotationInput } from "@/lib/permission-pricing";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { FormField, FormGrid } from "@/components/ui/form";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";
import { copy } from "@/lib/copy";

const initial: QuotationActionState = { ok: false, message: "" };
const fields: Array<[keyof QuotationInput, string, string]> = [["customer", "ชื่อลูกค้า", "text"], ["customerFloor", "ชั้นลูกค้า เช่น B1, G, 20", "text"], ["wmFloor", "ชั้น WM", "text"],
  ["horizontal", "ระยะสายแนวนอน (เมตร)", "number"], ["shaftTimes", "จำนวนครั้งใช้ Shaft", "number"], ["circuitCount", "จำนวนวงจร / Core", "number"], ["otNights", "จำนวนคืนทำงานนอกเวลา", "number"],
  ["contractYears", "อายุสัญญา (ปี)", "number"], ["monthlyRevenue", "รายได้ประมาณการต่อเดือน", "number"], ["annualRevenue", "รายได้ประมาณการต่อปี", "number"]];
export function QuotationForm({ buildingId, id, version, requestId, values, policyId, policies }: { buildingId: string; id?: string; version?: number; requestId: string; values?: QuotationInput; policyId?: string | null; policies: Array<{ id: string; label: string }> }) {
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  const initialDraft = Object.fromEntries(fields.map(([name]) => [name, String(values?.[name] ?? (["shaftTimes", "circuitCount", "contractYears"].includes(name) ? "1" : ["horizontal", "otNights", "monthlyRevenue", "annualRevenue"].includes(name) ? "0" : ""))])) as Record<string, string>;
  const [draft, setDraft] = useState<Record<string, string>>({ ...initialDraft, policyId: policyId || "", notes: values?.notes || "" });
  const [state, action, pending] = useActionState(async (previous: QuotationActionState, data: FormData) => {
    const result = await saveQuotationAction(previous, data);
    if (result.ok) setDirty(false);
    return result;
  }, initial);
  const busy = pending;
  const guard = useUnsavedGuard({ dirty, busy, onConfirm: (_intent, target) => {
    setDirty(false);
    if (target) { const url = new URL(target, window.location.href); router.push(`${url.pathname}${url.search}${url.hash}`); }
  } });
  const { reset } = guard;
  useEffect(() => { if (state.ok && state.id) { reset(); router.push(`/buildings/${buildingId}/quotations/${state.id}`); router.refresh(); } }, [state, router, buildingId, reset]);
  return <form action={action} onChange={() => setDirty(true)}><fieldset disabled={pending}><legend>ข้อมูลใบเสนอราคา</legend>
    <input type="hidden" name="buildingId" value={buildingId}/><input type="hidden" name="requestId" value={requestId}/>
    {id && <><input type="hidden" name="id" value={id}/><input type="hidden" name="version" value={version}/></>}
    <FormGrid>{fields.map(([name, label, type]) => <FormField key={name} label={label} controlId={`quote-${name}`} required error={state.fieldErrors?.[name]}><input id={`quote-${name}`} name={name} type={type} required
      value={draft[name] ?? ""} onChange={event => { setDraft(current => ({ ...current, [name]: event.target.value })); setDirty(true); }}
      aria-invalid={state.fieldErrors?.[name] ? true : undefined} aria-describedby={state.fieldErrors?.[name] ? `quote-${name}-error` : undefined}
      min={type === "number" ? ["circuitCount", "contractYears"].includes(name) ? 1 : 0 : undefined} step={type === "number" ? ["horizontal", "monthlyRevenue", "annualRevenue"].includes(name) ? ".0001" : "1" : undefined} maxLength={name === "customer" ? 240 : 20}/></FormField>)}</FormGrid>
    <FormField label="ค่าตั้งภาษีและการปัดเศษที่อนุมัติ" controlId="quote-policy" hint="หากยังไม่เลือก บันทึกร่างได้ แต่จะไม่มีผลรวมสุทธิและส่งอนุมัติไม่ได้"><select id="quote-policy" name="policyId" value={draft.policyId} onChange={event => { setDraft(current => ({ ...current, policyId: event.target.value })); setDirty(true); }}><option value="">ยังไม่ใช้ค่าตั้ง — ร่างเท่านั้น</option>{policies.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}</select></FormField>
    <FormField label="หมายเหตุ" controlId="quote-notes" error={state.fieldErrors?.notes}><textarea id="quote-notes" name="notes" maxLength={5000} value={draft.notes} onChange={event => { setDraft(current => ({ ...current, notes: event.target.value })); setDirty(true); }}/></FormField>
    <Button type="submit" disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึกเวอร์ชันร่าง"}</Button>
  </fieldset>{state.message && <p role={state.ok ? "status" : "alert"}>{state.message}</p>}{guard.leaveIntent !== null && <ConfirmDialog open title="ทิ้งใบเสนอราคาที่ยังไม่ได้บันทึกหรือไม่" consequence={copy.unsaved.consequence} confirmLabel={copy.unsaved.confirm} pending={busy} onCancel={guard.cancelLeave} onConfirm={guard.confirmLeave} />}</form>;
}
export function QuotationTransition({ id, version, canSubmit, canApprove, canEdit }: { id: string; version: number; canSubmit: boolean; canApprove: boolean; canEdit: boolean }) {
  const [state, action, pending] = useActionState(transitionQuotationAction, initial), router = useRouter();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const cancelSubmit = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (state.ok) router.refresh(); }, [state, router]);
  return <form action={action}><fieldset disabled={pending}><legend>ดำเนินการใบเสนอราคา</legend><input type="hidden" name="id" value={id}/><input type="hidden" name="version" value={version}/>
    {canApprove && <FormField label="เหตุผลส่งกลับแก้ไข" controlId="quote-reason"><textarea id="quote-reason" name="reason" maxLength={500}/></FormField>}
    {canSubmit && <Button name="target" value="submitted" type="submit">ส่งตรวจอนุมัติ</Button>}
    {canApprove && <><Button name="target" value="approved" type="submit">อนุมัติใบเสนอราคา</Button><Button name="target" value="revision_requested" type="submit">ส่งกลับแก้ไข</Button></>}
    {canEdit && <><Button variant="danger" type="button" onClick={() => setConfirmCancel(true)}>ยกเลิกใบเสนอราคา</Button><button ref={cancelSubmit} name="target" value="cancelled" type="submit" hidden aria-hidden="true" tabIndex={-1}/></>}
  </fieldset>{state.message && <p role={state.ok ? "status" : "alert"}>{state.message}</p>}
    <ConfirmDialog open={confirmCancel} intent="danger" title="ยกเลิกใบเสนอราคาหรือไม่" consequence="การยกเลิกกู้คืนไม่ได้ และหากต้องการดำเนินการต่อจะต้องสร้างใบเสนอราคาใหม่" confirmLabel="ยืนยันยกเลิกใบเสนอราคา" pending={pending} onCancel={() => setConfirmCancel(false)} onConfirm={() => { setConfirmCancel(false); cancelSubmit.current?.click(); }} />
  </form>;
}
export function PricingPolicyForm() {
  const [state, action, pending] = useActionState(approvePricingPolicyAction, initial), router = useRouter();
  useEffect(() => { if (state.ok) router.refresh(); }, [state, router]);
  return <form action={action}><fieldset disabled={pending}><legend>อนุมัติค่าตั้งเวอร์ชันใหม่</legend><p>ไม่มีอัตราภาษีเริ่มต้น โปรดระบุค่าที่ผู้รับผิดชอบอนุมัติ การบันทึกจะเก็บค่าตั้งถาวรและใช้ได้กับเวอร์ชันใบเสนอราคาใหม่</p>
    <FormField label="อัตราภาษีในรูปทศนิยม" controlId="policy-tax" required hint="ระบุค่าระหว่าง 0 ถึง 1"><input id="policy-tax" name="taxRate" required inputMode="decimal"/></FormField>
    {(["line", "tax"] as const).map(key => <div key={key}><FormField label={`ตำแหน่งทศนิยม${key === "line" ? "ต่อรายการ" : "ภาษี"}`} controlId={`policy-${key}-scale`} required><select id={`policy-${key}-scale`} name={`${key}Scale`} required defaultValue=""><option value="">เลือก</option>{[0, 1, 2].map(n => <option key={n} value={n}>{n}</option>)}</select></FormField>
      <FormField label={`วิธีปัดเศษ${key === "line" ? "ต่อรายการ" : "ภาษี"}`} controlId={`policy-${key}-round`} required><select id={`policy-${key}-round`} name={`${key}Rounding`} required defaultValue=""><option value="">เลือก</option><option value="HALF_UP">ครึ่งหนึ่งปัดขึ้น</option><option value="HALF_EVEN">ครึ่งหนึ่งปัดเข้าจำนวนคู่</option><option value="DOWN">ตัดเศษลง</option><option value="UP">มีเศษปัดขึ้น</option></select></FormField></div>)}
    <fieldset><legend>ประเภทค่าใช้จ่ายเริ่มต้นที่รวมในฐานภาษี</legend>{["CAPEX", "OPEX", "DEPOSIT", "UNCLASSIFIED"].map(type => <label key={type}><input type="checkbox" name="taxableCostTypes" value={type}/>{type}</label>)}</fieldset>
    <p>ค่าใช้จ่ายต่อเนื่องรายเดือน/รายปีแสดงแยกก่อนภาษี และไม่รวมยอดเริ่มต้น</p>
    <FormField label="เหตุผลและหลักฐานการอนุมัติ" controlId="policy-reason" required><textarea id="policy-reason" name="reason" required minLength={5} maxLength={500}/></FormField>
    <Button type="submit" disabled={pending}>อนุมัติและบันทึกค่าตั้ง</Button></fieldset>{state.message && <p role={state.ok ? "status" : "alert"}>{state.message}</p>}</form>;
}
