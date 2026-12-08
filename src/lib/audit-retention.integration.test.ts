import { describe, expect, it } from "vitest";
import postgres from "postgres";
import { createAuditChainHash, type AuditHashEvent } from "@/lib/audit-hash";
import { verifyAuditChain, type AuditChainRow } from "@/lib/audit-chain";
import { purgeExpiredAuditLogs } from "@/lib/audit-retention";

const enabled = process.env.AUDIT_RETENTION_INTEGRATION === "1";
describe.skipIf(!enabled)("audit retention disposable database", () => {
  it("purges expired prefix, preserves chain checkpoint, and records PII-free audit event", async () => {
    const admin = postgres(process.env.DATABASE_URL_MIGRATE!, { max: 1, prepare: false });
    const app = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
    const event = (action: string): AuditHashEvent => ({ actorId: null, moduleId: "core", action, entityType: "test", entityId: null, requestId: crypto.randomUUID(), before: null, after: null, metadata: {} });
    try {
      await admin`delete from public.audit_logs where action like 'retention-test:%'`;
      const [tip] = await admin`select coalesce(max(sequence),0)::int as seq, (select hash from public.audit_logs where sequence is not null order by sequence desc limit 1) as hash from public.audit_logs`;
      const old = new Date(Date.now() - 10 * 86_400_000);
      const fresh = new Date();
      let prev = tip.hash as string | null;
      const rows: AuditChainRow[] = [];
      for (const [i, at] of [old, old, fresh].entries()) {
        const values = event(`retention-test:${i}`);
        const sequence = Number(tip.seq) + i + 1;
        const hash = createAuditChainHash(values, sequence, prev)!;
        await admin`insert into public.audit_logs(actor_id,module_id,action,entity_type,entity_id,request_id,before,after,metadata,sequence,prev_hash,hash,created_at) values(${values.actorId},${values.moduleId},${values.action},${values.entityType},${values.entityId},${values.requestId},null,null,'{}'::jsonb,${sequence},${prev},${hash},${at})`;
        rows.push({ ...values, sequence, prevHash: prev, hash }); prev = hash;
      }
      process.env.AUDIT_LOG_RETENTION_DAYS = "0";
      expect(await purgeExpiredAuditLogs()).toMatchObject({ disabled: true, deletedCount: 0 });
      expect(Number((await admin`select count(*)::int as count from public.audit_logs where action like 'retention-test:%'`)[0].count)).toBe(3);
      process.env.AUDIT_LOG_RETENTION_DAYS = "5";
      const outcome = await purgeExpiredAuditLogs();
      expect(outcome).toMatchObject({ disabled: false, deletedCount: 2 });
      const [checkpoint] = await app`select * from public.read_audit_retention_anchor()`;
      expect(Number(checkpoint.deleted_count)).toBe(2);
      const remainingRaw = await admin`select actor_id as "actorId",module_id as "moduleId",action,entity_type as "entityType",entity_id as "entityId",request_id as "requestId",before,after,metadata,sequence,prev_hash as "prevHash",hash from public.audit_logs where sequence >= ${rows[2].sequence} order by sequence`;
      const remaining = remainingRaw as unknown as AuditChainRow[];
      const purgeRow = remaining[1];
      const recomputed = createAuditChainHash({ actorId: purgeRow.actorId, moduleId: purgeRow.moduleId, action: purgeRow.action, entityType: purgeRow.entityType, entityId: purgeRow.entityId, requestId: purgeRow.requestId, before: purgeRow.before, after: purgeRow.after, metadata: purgeRow.metadata }, purgeRow.sequence!, purgeRow.prevHash, process.env.AUDIT_HASH_SECRET!);
      expect(purgeRow.hash).toBe(recomputed);
      expect(verifyAuditChain(remaining, process.env.AUDIT_HASH_SECRET!, { sequence: Number(checkpoint.sequence), hash: checkpoint.hash as string })).toEqual({ valid: true, failures: [] });
      const [audit] = await admin`select action,after,metadata from public.audit_logs where action='audit.retention.purge' order by sequence desc limit 1`;
      expect(audit.action).toBe("audit.retention.purge");
      expect(audit.after).toMatchObject({ deletedCount: 2 });
      expect(JSON.stringify(audit)).not.toMatch(/email|name|entityId/i);
      const [anchor] = await app`select * from public.read_audit_retention_anchor()`;
      expect(Number(anchor.sequence)).toBe(Number(checkpoint.sequence));
      expect(anchor.hash).toBe(checkpoint.hash);
      expect(Number(anchor.deleted_count)).toBe(2);
      expect(anchor.purged_at).toBeTruthy();
      await expect(app`select * from public.audit_retention_checkpoint`).rejects.toMatchObject({ code: "42501" });
      await expect(app`insert into public.audit_retention_checkpoint(purge_upto_sequence,purge_upto_hash,purge_before,deleted_count,actor) values(1,'x',now(),1,'test')`).rejects.toMatchObject({ code: "42501" });
      await expect(app`delete from public.audit_retention_checkpoint`).rejects.toMatchObject({ code: "42501" });
      await admin`set role permission_audit_retention`;
      expect(Number((await admin`select count(*)::int as count from public.audit_retention_checkpoint`)[0].count)).toBeGreaterThan(0);
      await admin`reset role`;
      await expect(app`delete from public.audit_logs where action like 'retention-test:%'`).rejects.toThrow();
    } finally { await app.end(); await admin.end(); }
  });
});
