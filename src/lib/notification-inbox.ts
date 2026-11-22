import "server-only";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { notifications } from "@/db/schema";
import { getIdentityAccessContext } from "@/lib/access";
import { safeNotificationHref } from "@/lib/notification-policy";

export async function getNotificationInbox({ limit = 30 }: { limit?: number } = {}) {
  const access = await getIdentityAccessContext();
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 100);
  const empty = { items: [], unread: 0, state: "denied" as "ready" | "denied" | "unavailable", canUpdate: false, hasMore: false };
  if (!access.userId) return empty;
  // A notification is addressed to one person (recipient_id = the signed-in user), so
  // reading it is ownership, not a grantable capability. Gating it on
  // "notification.inbox.read" hid the inbox from module-only roles such as
  // "เช่าท่อ · ทีมเขียนแบบ" and from anyone the admin approved by access request.
  try {
    const scope = eq(notifications.recipientId, access.userId);
    const [rows, tally] = await Promise.all([
      getDb().select({ id: notifications.id, title: notifications.title, body: notifications.body, href: notifications.href,
        priority: notifications.priority, readAt: notifications.readAt, createdAt: notifications.createdAt })
        .from(notifications).where(scope).orderBy(desc(notifications.createdAt), desc(notifications.id)).limit(safeLimit + 1),
      getDb().select({ value: count() }).from(notifications).where(and(scope, isNull(notifications.readAt))),
    ]);
    const hasMore = rows.length > safeLimit;
    return { items: rows.slice(0, safeLimit).map(row => ({ ...row, href: safeNotificationHref(row.href), readAt: row.readAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString() })),
      unread: tally[0]?.value ?? 0, state: "ready" as const,
      canUpdate: true, hasMore };
  } catch {
    return { ...empty, state: "unavailable" as const };
  }
}
export type NotificationInbox = Awaited<ReturnType<typeof getNotificationInbox>>;
