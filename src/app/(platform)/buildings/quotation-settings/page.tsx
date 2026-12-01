import Link from "next/link";
import { AccessDenied } from "@/components/access-denied";
import { PricingPolicyForm } from "@/components/quotation-form";
import { PageHeader } from "@/components/ui/page-header";
import { getAccessContext } from "@/lib/access";
import { listPricingPolicies } from "@/lib/quotation-server";
export const metadata = { title: "ค่าตั้งใบเสนอราคา" };
export default async function PricingSettingsPage() {
  const access = await getAccessContext("buildings");
  if (!access.allowed || !access.subject?.isPlatformAdmin) return <AccessDenied moduleName="ค่าตั้งใบเสนอราคา"/>;
  const policies = await listPricingPolicies(access).catch(() => null);
  return <div><PageHeader title="ค่าตั้งใบเสนอราคา" parent={{ href: "/buildings", label: "ข้อมูลอาคาร" }}/>{policies === null ? <p role="alert">โหลดค่าตั้งไม่ได้ กรุณาตรวจฐานข้อมูลและ migration</p> : <><section className="ui-panel"><PricingPolicyForm/></section><section className="ui-panel"><h2>ค่าตั้งที่อนุมัติแล้ว</h2>{!policies.length && <p>ยังไม่มีค่าตั้งที่อนุมัติ ใบเสนอราคาจะบันทึกได้เฉพาะร่าง</p>}<ol>{policies.map(row => <li key={row.id}>{row.approvedAt.toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })} · {String(row.config.reason)}<pre>{JSON.stringify(row.config, null, 2)}</pre></li>)}</ol></section></>}<Link href="/buildings">กลับข้อมูลอาคาร</Link></div>;
}
