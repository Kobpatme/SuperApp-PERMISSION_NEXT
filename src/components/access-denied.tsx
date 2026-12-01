import Link from "next/link";
import { copy } from "@/lib/copy";
import { getServerEnv } from "@/lib/env";
import { RequestAccessForm } from "@/components/request-access-form";

export function ModuleUnavailable({ moduleName }: { moduleName: string }) {
  return <section className="access-denied core-utility-state ui-panel" role="status">
    <span className="access-denied-mark" aria-hidden="true">i</span>
    <div>
      <p className="eyebrow">สถานะโมดูล</p>
      <h1>{moduleName}</h1>
      <p><strong>ยังไม่เปิดใช้งาน</strong> โมดูลนี้ยังไม่เปิดให้ใช้งานในขณะนี้ ไม่ใช่สถานะ “ยังไม่มีสิทธิ์”</p>
      <p className="support-contact">กรุณาติดต่อผู้ดูแลระบบเพื่อขอเปิดใช้งาน และรอการแจ้งยืนยันก่อนเข้าใช้งาน</p>
      <Link className="primary" href="/">กลับหน้าภาพรวม</Link>
    </div>
  </section>;
}

export function DuctIdentityUnavailable({ moduleName }: { moduleName: string }) {
  return <section className="access-denied core-utility-state ui-panel" role="status">
    <span className="access-denied-mark" aria-hidden="true">i</span>
    <div>
      <p className="eyebrow">สถานะการเปิดใช้งาน</p>
      <h1>{moduleName}</h1>
      <p><strong>ยังไม่เปิดใช้งานสำหรับคุณ</strong> ไม่พบ identity ในระบบของโมดูลนี้</p>
      <p className="support-contact">กรุณาติดต่อผู้ดูแลระบบเพื่อเปิดใช้งาน</p>
      <Link className="primary" href="/">กลับหน้าภาพรวม</Link>
    </div>
  </section>;
}
export function AccessDenied({ moduleName }: { moduleName: string }) {
  return <section className="access-denied core-utility-state ui-panel" role="alert">
    <span className="access-denied-mark" aria-hidden="true">!</span>
    <div>
      <p className="eyebrow">สิทธิ์การใช้งาน</p>
      <h1>{moduleName}</h1>
      <p>{copy.feedback.denied}</p>
      <p className="support-contact"><strong>{copy.auth.contact}</strong>{getServerEnv().SUPPORT_CONTACT_TEXT && <> · {getServerEnv().SUPPORT_CONTACT_TEXT}</>}</p>
      <RequestAccessForm />
      <Link className="primary" href="/">{copy.feedback.home}</Link>
    </div>
  </section>;
}
