import { sql } from "drizzle-orm";
import type { DatabaseTransaction } from "@/db";
import { countAuditActorReferences, getDeletionBlockingReferences, type DeletionReference } from "@/lib/deletion-reference-guard";

export type PermanentDeleteResult = { blockers: DeletionReference[]; auditActorReferences?: number };

async function prepare(tx: DatabaseTransaction, actorId: string, id: string, lockSeed: 0 | 1) {
  await tx.execute(sql`select set_config('app.user_id', ${actorId}, true)`);
  if (lockSeed === 0) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('permanent-delete:platform-admin', 1))`);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${id}, ${lockSeed}))`);
}

async function rejectIfBlocked(tx: DatabaseTransaction, parent: "profiles" | "positions" | "teams", id: string) {
  const blockers = await getDeletionBlockingReferences(tx, parent, id);
  if (blockers.length) throw new Error("DELETE_REFERENCES_BLOCKED");
  return blockers;
}

export async function deleteUserPermanentlyInTransaction(input: {
  tx: DatabaseTransaction; actorId: string; userId: string;
  assertContainment: (tx: DatabaseTransaction) => Promise<void>;
  assertNotLastPlatformAdmin: (tx: DatabaseTransaction) => Promise<void>;
  deleteTarget: (tx: DatabaseTransaction) => Promise<void>;
}): Promise<PermanentDeleteResult> {
  const { tx, actorId, userId } = input;
  await prepare(tx, actorId, userId, 0);
  await input.assertContainment(tx);
  const blockers = await rejectIfBlocked(tx, "profiles", userId);
  const auditActorReferences = await countAuditActorReferences(tx, userId);
  await input.assertNotLastPlatformAdmin(tx);
  await input.deleteTarget(tx);
  return { blockers, auditActorReferences };
}

export async function deletePositionOrTeamPermanentlyInTransaction(input: {
  tx: DatabaseTransaction; actorId: string; id: string; entity: "position" | "team";
  assertContainment: (tx: DatabaseTransaction) => Promise<void>;
  deleteTarget: (tx: DatabaseTransaction) => Promise<void>;
}): Promise<PermanentDeleteResult> {
  const { tx, actorId, id, entity } = input;
  await prepare(tx, actorId, id, 1);
  await input.assertContainment(tx);
  const blockers = await rejectIfBlocked(tx, entity === "position" ? "positions" : "teams", id);
  await input.deleteTarget(tx);
  return { blockers };
}
