import type { ErrorInfo } from "@/components/ui/error-state";

/** Display-only error mapping: never expose upstream messages or internal details. */
export function workspaceErrorCopy(error: unknown): string {
  const info = error && typeof error === "object" && "info" in error
    ? (error as { info: ErrorInfo }).info : (error ?? {}) as ErrorInfo;
  const code = typeof info.code === "string" ? info.code : "";
  let message: string;
  if (info.status === 401 || code === "UNAUTHENTICATED") message = "เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง แล้วกลับมาทำรายการเดิม";
  else if (code === "AUTHORIZATION_GRANTS_UNAVAILABLE") message = "โหลดสิทธิ์ไม่สำเร็จ กรุณาลองอีกครั้ง หากยังไม่ได้ให้แจ้งผู้ดูแลระบบ";
  else if (info.status === 403 || code === "FORBIDDEN") message = "บัญชีนี้ยังไม่มีสิทธิ์ทำรายการนี้ กรุณาขอสิทธิ์จากผู้ดูแลระบบผ่านหัวหน้าทีม";
  else if (info.status === 409 || /CONFLICT|VERSION/.test(code)) message = "ข้อมูลมีการเปลี่ยนแปลง กรุณาเก็บข้อความที่ยังไม่ได้บันทึก แล้วโหลดข้อมูลล่าสุดก่อนลองใหม่";
  else if (info.status === 400 || info.status === 422) message = "ข้อมูลไม่ครบหรือรูปแบบไม่ถูกต้อง กรุณาตรวจช่องที่กรอกก่อนลองอีกครั้ง";
  else if (info.status === 404) message = "ไม่พบรายการนี้ กรุณากลับไปค้นหาจากรายการล่าสุด";
  else message = "เชื่อมต่อข้อมูลไม่สำเร็จ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง หากยังไม่ได้ให้แจ้งผู้ดูแลระบบผ่านหัวหน้าทีม";
  // Only the opaque reference is displayed, never SQL/stack/upstream error text.
  return typeof info.requestId === "string" && /^[\w-]{1,100}$/.test(info.requestId)
    ? `${message} · รหัสอ้างอิง ${info.requestId}` : message;
}
