"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, type DatabaseTransaction } from "@/db";
import { auditLogs, guaranteeWorkEvents, guaranteeWorkItems } from "@/db/schema";
import { getAccessContext } from "@/lib/access";
import { createAuditHash, type AuditHashEvent } from "@/lib/audit-hash";
import { writeAuditLogDurably } from "@/lib/audit-log";
import { addSkippedDuplicateSummary, BULK_OPERATION_LIMIT, normalizeBulkInputs, runPerRowBulk, type BulkOperationInput, type BulkOperationResult } from "@/lib/bulk-operations";
import { canBulkTransitionDepositRow } from "@/lib/deposit-bulk-operations";
import { depositRowToRecord } from "@/lib/deposit-v2-server";
import { validateDepositTransition } from "@/lib/deposit-v2-workflow";

const TARGET_STATUS = "fin" as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function auditValues(event: Omit<AuditHashEvent, "requestId"> & { requestId?: string }) {
  const values: AuditHashEvent = { ...event, requestId: event.requestId ?? crypto.randomUUID() };
  return { ...values, hash: createAuditHash(values) };
}

async function auditFailure(actorId: string, id: string, key: string, reason: string) {
  await writeAuditLogDurably({ actorId, moduleId: "guarantees", action: "guarantee.status.bulk_transition.failed", entityType: "guarantee_work_item", entityId: id,
    metadata: { outcome: "failed", key, reason, targetStatus: TARGET_STATUS } });
}

async function transitionRow(tx: DatabaseTransaction, actorId: string, row: typeof guaranteeWorkItems.$inferSelect) {
  validateDepositTransition(depositRowToRecord(row), TARGET_STATUS);
  const now = new Date();
  const updated = await tx.update(guaranteeWorkItems).set({ status: TARGET_STATUS,
    data: { ...row.data, status: undefined }, version: sql`${guaranteeWorkItems.version} + 1`, updatedAt: now })
    .where(and(eq(guaranteeWorkItems.id, row.id), eq(guaranteeWorkItems.version, row.version))).returning({ id: guaranteeWorkItems.id });
  if (!updated.length) throw new Error("ข้อมูลมีการเปลี่ยนแปลง กรุณาโหลดใหม่");
  await tx.insert(guaranteeWorkEvents).values({ itemId: row.id, actorId, action: "bulk_transition", fromStatus: row.status, toStatus: TARGET_STATUS, occurredAt: now });
  await tx.insert(auditLogs).values(auditValues({ actorId, moduleId: "guarantees", action: "guarantee.status.bulk_transition", entityType: "guarantee_work_item", entityId: row.id,
    before: { status: row.status, version: row.version }, after: { status: TARGET_STATUS, version: row.version + 1 }, metadata: { outcome: "succeeded" } }));
}

export async function sendGuaranteesToFinance(inputs: BulkOperationInput[]): Promise<BulkOperationResult> {
  const access = await getAccessContext("guarantees");
  const { rows: normalized, duplicatesSkipped } = normalizeBulkInputs(inputs);
  if (!access.allowed || !access.userId || access.isDevelopmentSession || !process.env.DATABASE_URL) {
    if (access.userId && process.env.DATABASE_URL) for (const row of normalized) await auditFailure(access.userId, row.id, row.key, "ไม่มีสิทธิ์ดำเนินการ");
    return addSkippedDuplicateSummary({ successful: 0, failedKeys: normalized.map((row) => row.key), rows: normalized.map((row) => ({ ...row, outcome: "failed", reason: "ไม่มีสิทธิ์ดำเนินการ" })), message: "ไม่มีสิทธิ์ดำเนินการ" }, duplicatesSkipped);
  }
  if (normalized.length > BULK_OPERATION_LIMIT) {
    for (const row of normalized) await auditFailure(access.userId, row.id, row.key, `เลือกได้ไม่เกิน ${BULK_OPERATION_LIMIT} รายการต่อครั้ง`);
  }

  // Each row owns a transaction: committed successes remain committed when another row fails.
  const result = await runPerRowBulk(normalized, async (input) => {
    if (!UUID.test(input.id)) {
      await auditFailure(access.userId, input.id, input.key, "รหัสรายการไม่ถูกต้อง");
      return { ok: false, reason: "รหัสรายการไม่ถูกต้อง" };
    }
    const [row] = await getDb().select().from(guaranteeWorkItems).where(eq(guaranteeWorkItems.id, input.id)).limit(1);
    const key = String(row?.data.cid || row?.data.no || input.key);
    if (!row) {
      await auditFailure(access.userId, input.id, key, "ไม่พบรายการ");
      return { ok: false, reason: "ไม่พบรายการ" };
    }
    if (!canBulkTransitionDepositRow(access.subject, row)) {
      await auditFailure(access.userId, row.id, key, "ไม่มีสิทธิ์แก้ไขรายการนี้");
      return { ok: false, reason: "ไม่มีสิทธิ์แก้ไขรายการนี้" };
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
  if (result.successful) revalidatePath("/guarantees");
  return addSkippedDuplicateSummary(result, duplicatesSkipped);
}
