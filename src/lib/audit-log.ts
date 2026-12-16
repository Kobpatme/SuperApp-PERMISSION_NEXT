import { sql } from "drizzle-orm";
import { getDb, type DatabaseTransaction } from "@/db";
import { auditLogs, pendingAuditLogs } from "@/db/schema";
import { createAuditChainHash, type AuditHashEvent } from "@/lib/audit-hash";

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

export class AuditTransactionCapabilityError extends Error {
  readonly code = "AUDIT_TRANSACTION_REQUIRED";
  constructor() {
    super("Audit chain writes require a transaction with execute support");
    this.name = "AuditTransactionCapabilityError";
  }
}

export class AuditChainIntegrityError extends Error {
  readonly code = "AUDIT_CHAIN_INVALID";
  constructor() {
    super("Audit chain state is invalid");
    this.name = "AuditChainIntegrityError";
  }
}

export class AuditDevelopmentActorError extends Error {
  readonly code = "AUDIT_DEVELOPMENT_ACTOR_FORBIDDEN";
  constructor() {
    super("development-session audit actors are forbidden in production");
    this.name = "AuditDevelopmentActorError";
  }
}

function normalizeAuditEvent(event: AuditEvent): AuditHashEvent {
  const isDevelopmentActor = event.actorId === "development-session";
  if (isDevelopmentActor && process.env.NODE_ENV === "production") throw new AuditDevelopmentActorError();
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
  const values = normalizeAuditEvent(event);
  const db = getDb() as typeof getDb extends () => infer T ? T & { transaction?: unknown } : never;
  if (typeof db.transaction === "function") {
    await (db.transaction as (callback: (tx: DatabaseTransaction) => Promise<void>) => Promise<void>)((tx) => insertAuditLogInTransaction(tx, values));
  } else {
    // Never write a chain-less row. Adapters without transactions are unsupported.
    throw new AuditTransactionCapabilityError();
  }
}

/** Insert one audit row while holding the chain lock; callers must use the same transaction as the mutation. */
export async function insertAuditLogInTransaction(tx: DatabaseTransaction, event: AuditEvent | AuditHashEvent) {
  const values = "requestId" in event && event.requestId ? event as AuditHashEvent : normalizeAuditEvent(event as AuditEvent);
  if (typeof (tx as unknown as { execute?: unknown }).execute !== "function") {
    throw new AuditTransactionCapabilityError();
  }
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('permission-next:audit-chain', 0))`);
  const [previous] = await tx.execute<{ sequence: number | null; hash: string | null }>(sql`
    select sequence, hash from public.audit_logs order by sequence desc nulls last, created_at desc, id desc limit 1
  `);
  if (previous && (previous.sequence == null || !previous.hash || previous.sequence < 1)) {
    throw new AuditChainIntegrityError();
  }
  const sequence = Number(previous?.sequence ?? 0) + 1;
  const prevHash = previous?.hash ?? null;
  await tx.insert(auditLogs).values({ ...values, sequence, prevHash, hash: createAuditChainHash(values, sequence, prevHash) });
}

export async function writeAuditLogDurably(event: AuditEvent): Promise<"written" | "pending"> {
  // Required audit never falls back to a queue; callers must handle the failure.
  await writeAuditLog(event);
  return "written";
}

/** Use only after an external side effect; this queue is not a chain substitute. */
export async function writeExternalSideEffectAuditLogDurably(event: AuditEvent): Promise<"written" | "pending"> {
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
