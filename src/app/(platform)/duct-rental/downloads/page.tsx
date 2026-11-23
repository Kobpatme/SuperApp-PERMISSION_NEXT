import type { Metadata } from "next";
import { AccessDenied } from "@/components/access-denied";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { getAccessContext } from "@/lib/access";
import styles from "@/modules/duct-rental/ui-shared/ui-shared.module.css";

export const metadata: Metadata = { title: "ศูนย์ดาวน์โหลด" };

export default async function DuctRentalDownloadsPage() {
  const access = await getAccessContext("duct-rental");
  if (!access.allowed) return <AccessDenied moduleName="ศูนย์ดาวน์โหลดเช่าท่อและพาดสาย" />;

  return (
    <div className={`${styles.workspace} ${styles.ductSurface}`} data-ui-screen="duct-rental-downloads">
      <PageHeader
        title="ศูนย์ดาวน์โหลด"
        description="ติดตามรายการดาวน์โหลดเอกสารเช่าท่อและพาดสายที่กำลังดำเนินการและเสร็จสิ้น"
        parent={{ label: "เช่าท่อร้อยสาย", href: "/duct-rental" }}
      />
      <Panel title="กำลังดำเนินการ" description="ความคืบหน้าของรายการดาวน์โหลดในเซสชันปัจจุบัน">
        <progress value={0} max={100} aria-label="ความคืบหน้าการดาวน์โหลด" />
        <EmptyState
          title="ไม่มีรายการกำลังดาวน์โหลด"
          description="เริ่มดาวน์โหลดจากเอกสารในรายการคำขอที่คุณมีสิทธิ์เข้าถึง"
        />
      </Panel>
      <Panel title="เสร็จสิ้น" description="รายการดาวน์โหลดที่ดำเนินการเสร็จแล้ว">
        <EmptyState
          title="ยังไม่มีรายการดาวน์โหลดที่เสร็จสิ้น"
          description="รายการที่ดาวน์โหลดสำเร็จจะแสดงในส่วนนี้"
        />
      </Panel>
    </div>
  );
}
