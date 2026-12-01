import { getDb } from "@/db";
import { notifications, auditLogs, activityEvents } from "@/db/schema";
import { count, eq, desc, ilike } from "drizzle-orm";

const db = getDb();

async function main() {
  console.log("NOTIFICATIONS total:", (await db.select({ c: count() }).from(notifications)).at(0)!.c);
  console.log("NOTIFICATIONS by type:", JSON.stringify(await db.select({ type: notifications.type, c: count() }).from(notifications).groupBy(notifications.type)));
  const created = await db.select({ id: auditLogs.id, actorId: auditLogs.actorId, action: auditLogs.action, entityType: auditLogs.entityType, entityId: auditLogs.entityId, createdAt: auditLogs.createdAt })
    .from(auditLogs).where(ilike(auditLogs.entityId, "%")).orderBy(desc(auditLogs.createdAt)).limit(5);
  console.log("AUDIT_LOGS recent:", JSON.stringify(created));
  const qa = await db.select({ id: auditLogs.id, actorId: auditLogs.actorId, action: auditLogs.action, entityType: auditLogs.entityType, entityId: auditLogs.entityId, metadata: auditLogs.metadata })
    .from(auditLogs).where(ilike(auditLogs.metadata, "%QA-SCOPE-TEST%")).orderBy(desc(auditLogs.createdAt)).limit(10);
  console.log("AUDIT_LOGS QA-SCOPE-TEST metadata matches:", JSON.stringify(qa));
  const ae = await db.select({ id: activityEvents.id, actorId: activityEvents.actorId, eventType: activityEvents.eventType, entityType: activityEvents.entityType, entityId: activityEvents.entityId, createdAt: activityEvents.createdAt })
    .from(activityEvents).orderBy(desc(activityEvents.createdAt)).limit(8);
  console.log("ACTIVITY_EVENTS recent:", JSON.stringify(ae));
}

main().catch((e) => { console.error("FATAL", e); process.exit(1); });
