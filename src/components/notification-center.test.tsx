import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NotificationCenter, NotificationList } from "./notification-center";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a>,
}));
vi.mock("@/app/(platform)/notification-actions", () => ({ markNotificationsRead: vi.fn() }));

const inbox = {
  state: "ready" as const,
  unread: 1,
  canUpdate: true,
  hasMore: false,
  items: [
    { id: "11111111-1111-4111-8111-111111111111", title: "งานใหม่", body: "มีงานที่ต้องตรวจสอบ", href: "/work/mine", priority: "high", readAt: null, createdAt: "2026-11-22T02:00:00.000Z" },
    { id: "22222222-2222-4222-8222-222222222222", title: "งานเดิม", body: null, href: null, priority: "normal", readAt: "2026-11-22T03:00:00.000Z", createdAt: "2026-11-22T01:00:00.000Z" },
  ],
};

describe("notification center", () => {
  it("connects the header bell to the full notification center", () => {
    const html = renderToStaticMarkup(<NotificationCenter inbox={{ ...inbox, unread: 125 }}/>);

    expect(html).toContain("99+");
    expect(html).toContain('href="/notifications"');
    expect(html).toContain("ดูการแจ้งเตือนทั้งหมด");
  });

  it("renders readable unread and read states with scoped mark-as-read controls", () => {
    const html = renderToStaticMarkup(<NotificationList inbox={inbox}/>);
    const linkedTitle = html.match(/<a [^>]*href="\/work\/mine"[^>]*>(.*?)<\/a>/)?.[1];
    expect(linkedTitle).toContain("งานใหม่");
    expect(linkedTitle).not.toMatch(/tabindex=/i);

    expect(html).toContain('data-read-state="unread"');
    expect(html).toContain('data-read-state="read"');
    expect(html).toContain('value="all"');
    expect(html).toContain('value="11111111-1111-4111-8111-111111111111"');
    expect(html).toContain("ทำเครื่องหมายว่าอ่านแล้ว");
    expect(html).not.toContain('value="22222222-2222-4222-8222-222222222222"');
  });

  it("reports when a full list is truncated", () => {
    const html = renderToStaticMarkup(<NotificationList inbox={{ ...inbox, hasMore: true }}/>);

    expect(html).toContain("แสดง 100 รายการล่าสุด");
  });
});
