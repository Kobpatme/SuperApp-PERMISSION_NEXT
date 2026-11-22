"use client";
import Link from "next/link";
import { copy } from "@/lib/copy";
export type ErrorInfo = { code?: string; status?: number; requestId?: string };

// Thai message chosen by the error code/status the APIs actually return.
// The raw upstream message is never rendered to the user.
function thaiMessage(error?: ErrorInfo): { title: string; description: string } {
  const code = typeof error?.code === "string" ? error.code.toUpperCase() : "";
  const status = error?.status;
  const forbidden = code === "FORBIDDEN" || status === 403;
  const grantsUnavailable = code === "AUTHORIZATION_GRANTS_UNAVAILABLE";
  const unavailable = /_UNAVAILABLE$/.test(code) || status === 503;
  const network = !code && (status === undefined || status >= 500);

  if (forbidden) {
    return { title: copy.feedback.errorTitle, description: "บัญชีนี้ยังไม่มีสิทธิ์ทำรายการนี้ค่ะ ขอสิทธิ์จากผู้ดูแลได้เลย" };
  }
  if (grantsUnavailable) {
    return { title: copy.feedback.errorTitle, description: "โหลดสิทธิ์ไม่สำเร็จ กรุณาลองอีกครั้งค่ะ" };
  }
  if (unavailable) {
    return { title: copy.feedback.errorTitle, description: "ส่วนนี้ยังไม่พร้อมใช้งานค่ะ ลองอีกครั้งภายหลังค่ะ" };
  }
  if (network) {
    return { title: copy.feedback.errorTitle, description: "ไม่สามารถเชื่อมต่อเครือข่ายได้ โปรดตรวจสอบการเชื่อมต่อแล้วลองอีกครั้งค่ะ" };
  }
  return { title: copy.feedback.errorTitle, description: copy.feedback.errorDescription };
}

export function ErrorState({ digest, error, reset, embedded = false }: { digest?: string; error?: ErrorInfo; reset: () => void; embedded?: boolean }) {
  const Heading = embedded ? "h2" : "h1";
  const { title, description } = thaiMessage(error);
  return <section className="queue-empty error-state core-utility-state" role="alert"><Heading>{title}</Heading><p>{description}</p>{digest && <p>{copy.feedback.reference}: <code>{digest}</code></p>}<div className="error-state-actions"><button type="button" className="primary" onClick={reset}>{copy.feedback.retry}</button><Link className="secondary-action" href="/">{copy.feedback.home}</Link></div></section>;
}
