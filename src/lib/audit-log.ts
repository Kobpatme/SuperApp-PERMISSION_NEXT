import { getDb } from "@/db";
import { auditLogs, pendingAuditLogs } from "@/db/schema";
import { createAuditHash, type AuditHashEvent } from "@/lib/audit-hash";

export type AuditEvent = {
  actorId?: string;
  moduleId: string;
  action: string;
  entityType: string;
  entityId?: string;
  requestId?: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  metadata?: Record<string, unknown>;
};

function normalizeAuditEvent(event: AuditEvent): AuditHashEvent {
  const isDevelopmentActor = event.actorId === "development-session";
  return {
    actorId: isDevelopmentActor ? null : event.actorId || null,
    moduleId: event.moduleId,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId || null,
    requestId: event.requestId || crypto.randomUUID(),
    before: event.before ?? null,
    after: event.after ?? null,
    metadata: isDevelopmentActor ? { ...event.metadata, actorType: "development-session" } : event.metadata || {},
  };
}

export async function writeAuditLog(event: AuditEvent) {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for audit logging");
  const values = normalizeAuditEvent(event);
  await getDb().insert(auditLogs).values({ ...values, hash: createAuditHash(values) });
}

export async function writeAuditLogDurably(event: AuditEvent): Promise<"written" | "pending"> {
  try {
    await writeAuditLog(event);
    return "written";
  } catch (error) {
    await queuePendingAuditLog(event, error);
    return "pending";
  }
}

/** Persist an external-side-effect audit intent when the primary audit insert cannot complete. */
export async function queuePendingAuditLog(event: AuditEvent, error: unknown) {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for pending audit logging");
  const values = normalizeAuditEvent(event);
  await getDb().insert(pendingAuditLogs).values({
    ...values,
    lastError: error instanceof Error ? error.message.slice(0, 1000) : String(error).slice(0, 1000),
  }).onConflictDoNothing();
}
