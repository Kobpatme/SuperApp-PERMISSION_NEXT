export const guaranteeStatusKeys = ["draft", "evidence_pending", "submitted", "finance_review", "transfer_pending", "partially_refunded", "refunded", "cancelled"] as const;
export const workStatusKeys = ["queued", "in_progress", "blocked", "completed", "cancelled"] as const;
export const poStatusKeys = ["open", "on_hold", "closed"] as const;
export const poDeliveryStates = ["incomplete", "pending", "partial", "received"] as const;
export const quotationStatusKeys = ["draft", "submitted", "revision_requested", "approved", "cancelled"] as const;
/** Persisted workflow projections used by the guarantees register and exports. */
export const workflowStatusKeys = ["new", "fin", "att", "tl_wait", "tl_process", "ret", "clo", "refund_process", "on_service", "off_service_pending", "done", "cancel"] as const;
export const ductStatusKeys = ["pending", "accepted", "done", "active", "cancelled", "draft", "sent_to_3rdparty", "memo_preparing", "provider_confirmed", "contracted", "cancel_initiated", "in_progress", "tracking", "completed", "rejected"] as const;

export type GuaranteeStatusKey = (typeof guaranteeStatusKeys)[number];
export type WorkStatusKey = (typeof workStatusKeys)[number];
export type PoStatusKey = (typeof poStatusKeys)[number];
export type PoDeliveryState = (typeof poDeliveryStates)[number];
export type QuotationStatusKey = (typeof quotationStatusKeys)[number];
export type WorkflowStatusKey = (typeof workflowStatusKeys)[number];
export type DuctStatusKey = (typeof ductStatusKeys)[number];

export const statusLabels = {
  guarantee: {
    draft: "ร่าง", evidence_pending: "รอหลักฐาน", submitted: "ส่งตรวจแล้ว", finance_review: "การเงินตรวจสอบ",
    transfer_pending: "รอโอนคืน", partially_refunded: "คืนบางส่วน", refunded: "คืนครบแล้ว", cancelled: "ยกเลิก",
  } satisfies Record<GuaranteeStatusKey, string>,
  guaranteeWorkflow: {
    new: "ข้อมูลทั่วไป", fin: "การเงิน", att: "แนบหลักฐาน", tl_wait: "รอทีมติดตั้งรับงาน",
    tl_process: "ทีมติดตั้งดำเนินการ", ret: "ขอคืนเงิน", clo: "ปิดงาน", refund_process: "ดำเนินการคืนเงิน",
    on_service: "อยู่ระหว่างให้บริการ", off_service_pending: "รอสิ้นสุดบริการ", done: "เสร็จแล้ว", cancel: "ยกเลิก",
  } satisfies Record<WorkflowStatusKey, string>,
  work: {
    queued: "รอเริ่ม", in_progress: "กำลังดำเนินการ", blocked: "พักงาน", completed: "เสร็จสิ้น", cancelled: "ยกเลิก",
  } satisfies Record<WorkStatusKey, string>,
  po: { open: "ติดตามอยู่", on_hold: "พักรายการ", closed: "ปิดรายการ" } satisfies Record<PoStatusKey, string>,
  quotation: {
    draft: "ร่าง", submitted: "รออนุมัติ", revision_requested: "ส่งกลับแก้ไข", approved: "อนุมัติแล้ว", cancelled: "ยกเลิก",
  } satisfies Record<QuotationStatusKey, string>,
  duct: {
    pending: "รอรับงาน", accepted: "รับงานแล้ว", done: "เสร็จขั้นตอน", active: "ใช้งานอยู่", cancelled: "ยกเลิก",
    draft: "ตรวจเส้นทาง", sent_to_3rdparty: "แจ้งผู้ให้บริการ", memo_preparing: "จัดทำบันทึกข้อความ",
    provider_confirmed: "ผู้ให้บริการยืนยัน", contracted: "ลงนามสัญญาแล้ว", cancel_initiated: "เริ่มขอยกเลิก",
    in_progress: "ดำเนินการยกเลิก", tracking: "ติดตามผู้ให้บริการ", completed: "เสร็จสมบูรณ์", rejected: "ปฏิเสธคำขอ",
  } satisfies Record<DuctStatusKey, string>,
} as const;

/** Shared presentation formatters for guarantees and quotations. */
export function formatThaiMoney(value: unknown): string {
  const text = String(value ?? "").trim().replace(/,/g, "");
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return "—";
  const [integer, fraction = ""] = text.replace(/^\+/, "").split(".");
  const sign = text.startsWith("-") ? "-" : "";
  const grouped = integer.replace(/^-/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `฿${sign}${grouped}.${(fraction + "00").slice(0, 2)}`;
}

export function formatThaiDate(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value ?? ""));
  if (Number.isNaN(date.getTime())) return "—";
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear() + 543}`;
}

export function formatThaiDateTime(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value ?? ""));
  if (Number.isNaN(date.getTime())) return "—";
  const day = String(date.getDate()).padStart(2, "0"), month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getFullYear() + 543} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export const poStatusLabels: Record<PoStatusKey, string> = statusLabels.po;

/** Compatibility lookup only. Callers keep persisted legacy values unchanged. */
export const legacyStatusAliases = {
  guarantee: {
    new: "draft", fin: "evidence_pending", att: "evidence_pending", tl: "finance_review", "On Process": "finance_review",
    ret: "transfer_pending", clo: "transfer_pending", done: "refunded", Cancel: "cancelled",
  } satisfies Record<string, GuaranteeStatusKey>,
  work: {
    Pending: "queued", "On Process": "in_progress", "On Hold": "blocked", Completed: "completed", Cancelled: "cancelled",
  } satisfies Record<string, WorkStatusKey>,
  po: { Open: "open", "On Hold": "on_hold", Closed: "closed" } satisfies Record<string, PoStatusKey>,
  quotation: {
    Draft: "draft", Submitted: "submitted", "Revision Requested": "revision_requested", Approved: "approved", Cancelled: "cancelled",
  } satisfies Record<string, QuotationStatusKey>,
  duct: {
    PENDING: "pending", ACCEPTED: "accepted", DONE: "done", ACTIVE: "active", CANCELLED: "cancelled", Cancel: "cancelled",
  } satisfies Record<string, DuctStatusKey>,
} as const;
