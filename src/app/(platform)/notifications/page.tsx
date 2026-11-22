import type { Metadata } from "next";
import { NotificationList } from "@/components/notification-center";
import { PageHeader } from "@/components/ui/page-header";
import { getNotificationInbox } from "@/lib/notification-inbox";

export const metadata: Metadata = { title: "การแจ้งเตือน" };

export default async function NotificationsPage() {
  const inbox = await getNotificationInbox({ limit: 100 });

  return <div className="notification-page" data-ui-screen="notifications">
    <PageHeader
      title="การแจ้งเตือน"
      description="ติดตามรายการที่เกี่ยวข้องกับคุณและจัดการสถานะการอ่าน"
      parent={{ label: "ภาพรวม", href: "/" }}
    />
    <section className="notification-page-panel" aria-label="รายการแจ้งเตือน">
      <NotificationList inbox={inbox}/>
    </section>
  </div>;
}
