import postgres from "postgres";
import { createHmac } from "node:crypto";

function createAuditChainHash(event: Record<string, unknown>, sequence: number, prevHash: string | null): string {
  const canonical = JSON.stringify({ ...event, sequence, prevHash }, (_key, value) => value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : value);
  const secret = process.env.AUDIT_HASH_SECRET;
  if (!secret || secret.trim().length < 32) throw new Error("AUDIT_HASH_SECRET must be configured with at least 32 characters");
  return createHmac("sha256", secret).update(canonical, "utf8").digest("hex");
}

export function retentionDays(value = process.env.AUDIT_LOG_RETENTION_DAYS): number {
  if (value === undefined || !/^[0-9]+$/.test(value)) return 0;
  const days = Number(value);
  return Number.isSafeInteger(days) && days > 0 ? days : 0;
}

export async function purgeExpiredAuditLogs() {
  const days = retentionDays();
  if (!days) return { disabled: true, deletedCount: 0 };
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL runtime credential is required when retention is enabled");
  const sql = postgres(url, { max: 1, prepare: false });
  try {
    return await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtextextended('permission-next:audit-chain', 0))`;
      const cutoff = new Date(Date.now() - days * 86_400_000);
      const [result] = await tx`select * from public.purge_audit_logs_before(${cutoff}, 'operator-script')`;
      const count = Number(result.deleted_count);
      if (count > 0) {
        const event = { actorId: null, moduleId: "core", action: "audit.retention.purge", entityType: "audit_logs", entityId: null,
          requestId: crypto.randomUUID(), before: null, after: { deletedCount: count, purgeBefore: new Date(result.purge_before).toISOString() }, metadata: {} };
        const sequence = Number(result.tip_sequence ?? 0) + 1;
        const prevHash = result.tip_hash ?? null;
        const hash = createAuditChainHash(event, sequence, prevHash);
        await tx`select public.append_audit_retention_event(${count},${result.purge_before},${tx.json(event.after)},${event.requestId},${sequence - 1},${prevHash},${hash})`;
      }
      return { disabled: false, deletedCount: count, purgeBefore: result.purge_before };
    });
  } finally { await sql.end(); }
}
