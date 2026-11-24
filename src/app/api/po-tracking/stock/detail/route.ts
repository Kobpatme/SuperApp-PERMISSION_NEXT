import { getAccessContext } from "@/lib/access";
import { requireApiIdentity } from "@/lib/request-context";
import { getStockDetail, StockAccessError, StockUnavailableError } from "@/modules/po-tracking/stock/service";

const noStoreHeaders = { "Cache-Control": "private, no-store" };
function noStoreJson(body: Record<string, string>, status: number) {
  return Response.json(body, { status, headers: noStoreHeaders });
}

export async function GET(request: Request) {
  const identity = await requireApiIdentity();
  if (!identity.ok) return identity.response;

  const url = new URL(request.url);
  const materialCode = url.searchParams.get("material")?.trim() ?? "";
  const unit = url.searchParams.get("unit")?.trim() ?? "";
  if (!materialCode || !unit || materialCode.length > 120 || unit.length > 24) {
    return noStoreJson({ code: "INVALID_STOCK_KEY", message: "รหัสวัสดุหรือหน่วยไม่ถูกต้อง" }, 400);
  }

  const access = await getAccessContext("po-tracking");
  if (!access.allowed || access.passwordChangeRequired) {
    return noStoreJson({ code: "STOCK_FORBIDDEN", message: "คุณไม่มีสิทธิ์ดูข้อมูลสต็อกวัสดุ" }, 403);
  }

  try {
    const detail = await getStockDetail({ userId: access.userId, subject: access.subject }, materialCode, unit);
    if (!detail) return noStoreJson({ code: "STOCK_NOT_FOUND", message: "ไม่พบรายละเอียดวัสดุรายการนี้" }, 404);
    return Response.json(detail, { headers: noStoreHeaders });
  } catch (error) {
    if (error instanceof StockAccessError) {
      return noStoreJson({ code: "STOCK_FORBIDDEN", message: "คุณไม่มีสิทธิ์ดูข้อมูลสต็อกวัสดุ" }, 403);
    }
    if (error instanceof StockUnavailableError) {
      return noStoreJson({ code: "STOCK_UNAVAILABLE", message: "โหลดรายละเอียดสต็อกไม่สำเร็จ กรุณาลองใหม่" }, 503);
    }
    return noStoreJson({ code: "STOCK_UNAVAILABLE", message: "โหลดรายละเอียดสต็อกไม่สำเร็จ กรุณาลองใหม่" }, 503);
  }
}
