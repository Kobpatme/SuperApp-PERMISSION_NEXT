import type { StatusTone } from "@/components/ui/status-badge";

const statusPresentation: Record<string, { label: string; tone: StatusTone }> = {
  active: { label: "ใช้งานอยู่", tone: "success" },
  "Permission Confirmed": { label: "ยืนยันแล้ว", tone: "success" },
  MOU: { label: "MOU", tone: "neutral" },
  "Check Permission": { label: "รอตรวจสอบ", tone: "warning" },
  "อาคารปิดถาวร": { label: "ปิดถาวร", tone: "danger" },
};

const unknownStatusLabel = "ไม่ทราบสถานะ";

export function statusLabel(status: string | null | undefined): string {
  return statusPresentation[status ?? ""]?.label ?? unknownStatusLabel;
}

export function statusTone(status: string | null | undefined): StatusTone {
  if (!status) return "neutral";
  return statusPresentation[status]?.tone ?? "neutral";
}
