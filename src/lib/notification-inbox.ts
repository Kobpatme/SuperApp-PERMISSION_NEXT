import "server-only";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { notifications } from "@/db/schema";
import { getIdentityAccessContext } from "@/lib/access";
import type { AccessContext } from "@/lib/access";
import { isAuthorized } from "@/lib/authorization";
import { safeNotificationHref } from "@/lib/notification-policy";

export function canReadNotificationInbox(access: Pick<AccessContext, "userId" | "subject">) {
  return Boolean(access.userId && isAuthorized(access.subject, "notification.inbox.read", { ownerId: access.userId }));
}
export function canUpdateNotificationInbox(access: Pick<AccessContext, "userId" | "subject">) {
  return Boolean(access.userId && isAuthorized(access.subject, "notification.inbox.update", { ownerId: access.userId }));
}

export async function getNotificationInbox({ limit = 30 }: { limit?: number } = {}) {
  const access = await getIdentityAccessContext();
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 100);
  const empty = { items: [], unread: 0, state: "denied" as "ready" | "denied" | "unavailable", canUpdate: false, hasMore: false };
  if (!access.userId || !canReadNotificationInbox(access)) return empty;
  // Notifications are recipient-owned rows, but the inbox still requires the
  // explicit module capability before any recipient-filtered query is executed.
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
      canUpdate: canUpdateNotificationInbox(access), hasMore };
  } catch {
    return { ...empty, state: "unavailable" as const };
  }
}
export type NotificationInbox = Awaited<ReturnType<typeof getNotificationInbox>>;
