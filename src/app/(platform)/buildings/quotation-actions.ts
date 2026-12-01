"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { approvePricingPolicy, saveQuotation, transitionQuotation } from "@/lib/quotation-server";
import { parseFloorInput } from "@/lib/permission-quotation";
import { quotationInputSchema } from "@/lib/permission-pricing";
export type QuotationActionState = { ok: boolean; message: string; id?: string; fieldErrors?: Record<string, string> };
function failed(error: unknown, input?: Record<string, string>): QuotationActionState {
  if (error instanceof z.ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of error.issues) { const field = issue.path[0]; if (typeof field === "string" && !fieldErrors[field]) fieldErrors[field] = "ข้อมูลไม่ครบหรือรูปแบบไม่ถูกต้อง"; }
    return { ok: false, message: "ข้อมูลไม่ครบหรือรูปแบบไม่ถูกต้อง กรุณาตรวจช่องที่กรอก", fieldErrors };
  }
  if (error instanceof Error && error.message === "ชั้นอาคารไม่ถูกต้อง" && input) {
    const fieldErrors: Record<string, string> = {};
    if (!parseFloorInput(input.wmFloor)) fieldErrors.wmFloor = error.message;
    if (!parseFloorInput(input.customerFloor)) fieldErrors.customerFloor = error.message;
    return { ok: false, message: error.message, fieldErrors };
  }
  // Only authored Thai validation errors are shown; driver messages/SQL never reach clients.
  return { ok: false, message: error instanceof Error && /^[ก-๙]/.test(error.message) ? error.message : "ดำเนินการไม่สำเร็จ กรุณาลองใหม่" };
}
export async function saveQuotationAction(_previous: QuotationActionState, form: FormData): Promise<QuotationActionState> {
  try {
    const input = Object.fromEntries(Object.keys(quotationInputSchema.shape).map(key => [key, String(form.get(key) ?? "")]));
    const id = await saveQuotation({ id: String(form.get("id") || "") || undefined, requestId: String(form.get("requestId")), buildingId: String(form.get("buildingId")),
      expectedVersion: form.get("version") ? z.coerce.number().int().positive().parse(form.get("version")) : undefined,
      policyId: String(form.get("policyId") || "") || undefined, input });
    revalidatePath(`/buildings/${String(form.get("buildingId"))}`);
    return { ok: true, message: "บันทึกเวอร์ชันใบเสนอราคาแล้ว", id };
  } catch (error) {
    return failed(error, Object.fromEntries(Object.keys(quotationInputSchema.shape).map(key => [key, String(form.get(key) ?? "")] )));
  }
}
export async function transitionQuotationAction(_previous: QuotationActionState, form: FormData): Promise<QuotationActionState> {
  try {
    await transitionQuotation({ id: z.string().uuid().parse(form.get("id")), expectedVersion: z.coerce.number().int().positive().parse(form.get("version")),
      target: z.enum(["submitted", "approved", "revision_requested", "cancelled"]).parse(form.get("target")), reason: z.string().max(500).parse(form.get("reason") || "") });
    revalidatePath("/buildings"); return { ok: true, message: "บันทึกสถานะใบเสนอราคาแล้ว" };
  } catch (error) { return failed(error); }
}
export async function approvePricingPolicyAction(_previous: QuotationActionState, form: FormData): Promise<QuotationActionState> {
  try {
    const id = await approvePricingPolicy({ taxRate: String(form.get("taxRate")), lineScale: form.get("lineScale"), taxScale: form.get("taxScale"),
      lineRounding: form.get("lineRounding"), taxRounding: form.get("taxRounding"), taxableCostTypes: form.getAll("taxableCostTypes"), reason: String(form.get("reason") || "") });
    revalidatePath("/buildings/quotation-settings"); return { ok: true, message: "อนุมัติค่าตั้งเวอร์ชันใหม่แล้ว", id };
  } catch (error) { return failed(error); }
}
