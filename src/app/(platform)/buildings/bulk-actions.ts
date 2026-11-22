"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, type DatabaseTransaction } from "@/db";
import { auditLogs, buildings } from "@/db/schema";
import { getAccessContext } from "@/lib/access";
import { createAuditHash, type AuditHashEvent } from "@/lib/audit-hash";
import { writeAuditLogDurably } from "@/lib/audit-log";
import { addSkippedDuplicateSummary, BULK_OPERATION_LIMIT, normalizeBulkInputs, runPerRowBulk, type BulkOperationInput, type BulkOperationResult } from "@/lib/bulk-operations";
import { canBulkTransitionBuildingRow } from "@/lib/deposit-bulk-operations";

const TARGET_STATUS = "Check Permission";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function auditValues(event: Omit<AuditHashEvent, "requestId"> & { requestId?: string }) {
  const values: AuditHashEvent = { ...event, requestId: event.requestId ?? crypto.randomUUID() };
  return { ...values, hash: createAuditHash(values) };
}

async function auditFailure(actorId: string, id: string, key: string, reason: string) {
  await writeAuditLogDurably({ actorId, moduleId: "buildings", action: "building.status.bulk_transition.failed", entityType: "building", entityId: id,
    metadata: { outcome: "failed", key, reason, targetStatus: TARGET_STATUS } });
}

async function transitionRow(tx: DatabaseTransaction, actorId: string, row: typeof buildings.$inferSelect) {
  const now = new Date();
  const before = { status: row.status, version: row.version };
  const after = { status: TARGET_STATUS, version: row.version + (row.status === TARGET_STATUS ? 0 : 1) };
  if (row.status !== TARGET_STATUS) {
    const updated = await tx.update(buildings).set({ status: TARGET_STATUS, version: sql`${buildings.version} + 1`, updatedAt: now })
      .where(and(eq(buildings.id, row.id), eq(buildings.version, row.version))).returning({ id: buildings.id });
    if (!updated.length) throw new Error("ข้อมูลมีการเปลี่ยนแปลง กรุณาโหลดใหม่");
  }
  await tx.insert(auditLogs).values(auditValues({ actorId, moduleId: "buildings", action: "building.status.bulk_transition", entityType: "building", entityId: row.id,
    before, after, metadata: { outcome: "succeeded", targetStatus: TARGET_STATUS, noChange: row.status === TARGET_STATUS } }));
}

export async function markBuildingsForPermissionCheck(inputs: BulkOperationInput[]): Promise<BulkOperationResult> {
  const access = await getAccessContext("buildings");
  const { rows: normalized, duplicatesSkipped } = normalizeBulkInputs(inputs);
  if (!access.allowed || !access.userId || !process.env.DATABASE_URL) {
    if (access.userId && process.env.DATABASE_URL) for (const row of normalized) await auditFailure(access.userId, row.id, row.key, "ไม่มีสิทธิ์ดำเนินการ");
    return addSkippedDuplicateSummary({ successful: 0, failedKeys: normalized.map((row) => row.key), rows: normalized.map((row) => ({ ...row, outcome: "failed", reason: "ไม่มีสิทธิ์ดำเนินการ" })), message: "ไม่มีสิทธิ์ดำเนินการ" }, duplicatesSkipped);
  }
  if (normalized.length > BULK_OPERATION_LIMIT) {
    for (const row of normalized) await auditFailure(access.userId, row.id, row.key, `เลือกได้ไม่เกิน ${BULK_OPERATION_LIMIT} รายการต่อครั้ง`);
  }

  // Each row owns a transaction: committed successes remain committed when another row fails.
  const result = await runPerRowBulk(normalized, async (input) => {
    if (!UUID.test(input.id)) {
      await auditFailure(access.userId, input.id, input.key, "รหัสอาคารไม่ถูกต้อง");
      return { ok: false, reason: "รหัสอาคารไม่ถูกต้อง" };
    }
    const [row] = await getDb().select().from(buildings).where(eq(buildings.id, input.id)).limit(1);
    const key = row?.code || input.key;
    if (!row) {
      await auditFailure(access.userId, input.id, key, "ไม่พบอาคาร");
      return { ok: false, reason: "ไม่พบอาคาร" };
    }
    if (!canBulkTransitionBuildingRow(access.subject, { teamId: row.ownerTeamId })) {
      await auditFailure(access.userId, row.id, key, "ไม่มีสิทธิ์แก้ไขอาคารนี้");
      return { ok: false, reason: "ไม่มีสิทธิ์แก้ไขอาคารนี้" };
    }
    try {
      await getDb().transaction((tx) => transitionRow(tx, access.userId, row));
      return { ok: true };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "ดำเนินการไม่สำเร็จ";
      await auditFailure(access.userId, row.id, key, reason);
      return { ok: false, reason };
    }
  });
  if (result.successful) revalidatePath("/buildings");
  return addSkippedDuplicateSummary(result, duplicatesSkipped);
}
