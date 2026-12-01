import { requireApiIdentity } from "@/lib/request-context";
import { parseBuildingQuery } from "@/lib/building-query";
import { BuildingScopeError, listPermissionBuildings } from "@/lib/permission-building-server";
export function GET(request: Request) {
  return getBuildings(request);
}

async function getBuildings(request: Request) {
  const identity = await requireApiIdentity();
  if (!identity.ok) return identity.response;

  let query: ReturnType<typeof parseBuildingQuery>;
  try {
    query = parseBuildingQuery(Object.fromEntries(new URL(request.url).searchParams));
  } catch {
    return Response.json(
      { code: "INVALID_BUILDING_FILTERS", message: "ตัวกรองไม่ถูกต้อง" },
      { status: 400 },
    );
  }

  try {
    const page = await listPermissionBuildings({ ...query, limit: Math.min(query.limit, 500) });
    return Response.json(page, {
      status: page.state === "ready" ? 200 : 503,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof BuildingScopeError) {
      return Response.json(
        { code: error.code, message: "ไม่รองรับขอบเขต OWN สำหรับข้อมูลอาคาร" },
        { status: error.status },
      );
    }
    const errorName = error instanceof Error ? error.name : "";
    const forbidden = errorName === "AuthorizationError"
      || (error instanceof Error && error.message === "BUILDING_FORBIDDEN");
    const grantsUnavailable = errorName === "AuthorizationGrantLoadError";
    const body = forbidden
      ? { code: "BUILDING_FORBIDDEN", message: "ไม่มีสิทธิ์เข้าถึงโมดูลอาคาร" }
      : grantsUnavailable
        ? { code: "AUTHORIZATION_GRANTS_UNAVAILABLE", message: "โหลดสิทธิ์ไม่สำเร็จ กรุณาลองอีกครั้ง" }
        : { code: "BUILDINGS_UNAVAILABLE", message: "โหลดรายการอาคารไม่สำเร็จ กรุณาลองใหม่" };
    return Response.json(body, { status: forbidden ? 403 : 503 });
  }
}
