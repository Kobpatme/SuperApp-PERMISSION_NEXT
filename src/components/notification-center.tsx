"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { markNotificationsRead } from "@/app/(platform)/notification-actions";
import type { NotificationInbox } from "@/lib/notification-inbox";
import { StatusBadge } from "@/components/ui/status-badge";
import { TruncatedText } from "@/components/ui/truncated-text";
import { WorkspaceIcon } from "@/components/workspace-icon";
import { Dialog } from "@/components/ui/dialog";

const dateFormatter = new Intl.DateTimeFormat("th-TH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Bangkok",
});

export function NotificationList({ inbox, compact = false }: { inbox: NotificationInbox; compact?: boolean }) {
  const [state, action, pending] = useActionState(markNotificationsRead, { message: "" });

  if (inbox.state === "unavailable") return <div className="notification-state" role="alert">โหลดการแจ้งเตือนไม่สำเร็จ กรุณารีเฟรชหน้าเพื่อลองอีกครั้ง</div>;
  if (inbox.state === "denied") return <div className="notification-state" role="alert">ไม่มีสิทธิ์ดูการแจ้งเตือน</div>;

  return <div className={compact ? "notification-content is-compact" : "notification-content"}>
    <div className="notification-toolbar">
      <p className="notification-summary" aria-live="polite">ยังไม่อ่าน <strong>{inbox.unread}</strong> รายการ</p>
      {inbox.canUpdate && inbox.unread > 0 && <form action={action}>
        <input type="hidden" name="id" value="all"/>
        <button className="secondary-action" disabled={pending}>{pending ? "กำลังบันทึก…" : "อ่านทั้งหมด"}</button>
      </form>}
    </div>
    {state.message && <p className="notification-action-status" role="status">{state.message}</p>}
    {!inbox.items.length && <div className="notification-state"><WorkspaceIcon name="bell" size={24}/><p>ยังไม่มีการแจ้งเตือน</p></div>}
    <ul className="notification-list">{inbox.items.map(item => <li key={item.id} data-read-state={item.readAt ? "read" : "unread"}>
      <div className="notification-item-heading">
        <div className="notification-badges">
          <StatusBadge label={item.readAt ? "อ่านแล้ว" : "ยังไม่อ่าน"} tone={item.readAt ? "neutral" : "info"}/>
          {["high", "urgent"].includes(item.priority) && <StatusBadge label="ต้องให้ความสนใจ" tone="warning"/>}
        </div>
        <time dateTime={item.createdAt}>{dateFormatter.format(new Date(item.createdAt))}</time>
      </div>
      <h3>{item.href ? <Link href={item.href}><TruncatedText embedded text={item.title} lines={2}/></Link> : <TruncatedText text={item.title} lines={2}/>}</h3>
      {item.body && <TruncatedText text={item.body} lines={compact ? 2 : 3}/>}
      {!item.readAt && inbox.canUpdate && <form action={action}>
        <input type="hidden" name="id" value={item.id}/>
        <button className="text-btn" disabled={pending}>ทำเครื่องหมายว่าอ่านแล้ว</button>
      </form>}
    </li>)}</ul>
    {inbox.hasMore && <p className="sub">แสดง {compact ? 30 : 100} รายการล่าสุด</p>}
  </div>;
}

export function NotificationCenter({ inbox }: { inbox: NotificationInbox }) {
  const [open, setOpen] = useState(false);
  if (inbox.state === "denied") return null;

  return <>
    <button className="round-btn notification-trigger" type="button" aria-haspopup="dialog" aria-label={`การแจ้งเตือน ยังไม่อ่าน ${inbox.unread} รายการ`} onClick={() => setOpen(true)}>
      <WorkspaceIcon name="bell" size={20}/>
      {inbox.unread > 0 && <span className="notification-count" aria-hidden="true">{inbox.unread > 99 ? "99+" : inbox.unread}</span>}
    </button>
    <Dialog open={open} title="การแจ้งเตือน" description="รายการล่าสุดของคุณ" className="notification-dialog core-utility-dialog" onOpenChange={setOpen}>
      <NotificationList inbox={inbox} compact/>
      {inbox.state === "ready" && <Link className="notification-all-link secondary-action" href="/notifications" onClick={() => setOpen(false)}>ดูการแจ้งเตือนทั้งหมด</Link>}
    </Dialog>
  </>;
}
