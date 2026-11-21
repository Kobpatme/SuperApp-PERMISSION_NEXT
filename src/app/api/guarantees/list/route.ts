import { requireApiIdentity } from "@/lib/request-context";
import { depositListQuery } from "@/lib/deposit-list-query";
import { readDepositListPage } from "@/lib/deposit-list-server";
export async function GET(request: Request) {
  const identity = await requireApiIdentity(); if (!identity.ok) return identity.response;
  const query = depositListQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) return Response.json({ message: "ตัวกรองไม่ถูกต้อง" }, { status: 400 });
  try { return Response.json(await readDepositListPage(query.data), { headers: { "Cache-Control": "private, no-store" } }); }
  catch (error) {
    const forbidden = error instanceof Error && (error.message === "DEPOSIT_FORBIDDEN" || error.name === "AuthorizationError");
    const grantsUnavailable = error instanceof Error && error.name === "AuthorizationGrantLoadError";
    return Response.json(forbidden
      ? { code: "DEPOSIT_FORBIDDEN", message: "คุณไม่มีสิทธิ์เข้าถึงข้อมูลเงินประกัน" }
      : grantsUnavailable ? { code: "AUTHORIZATION_GRANTS_UNAVAILABLE", message: "โหลดสิทธิ์ไม่สำเร็จ กรุณาลองอีกครั้ง" }
      : { code: "DEPOSIT_UNAVAILABLE", message: "โหลดรายการไม่สำเร็จ กรุณาลองใหม่" }, { status: forbidden ? 403 : 503 });
  }
}
