import { createAuditChainHash, type AuditHashEvent } from "@/lib/audit-hash";

export type AuditChainRow = AuditHashEvent & { sequence: number | null; prevHash: string | null; hash: string | null };
export type AuditChainFailure = { sequence: number | null; index: number; reason: "missing-sequence" | "missing-checkpoint" | "sequence-gap" | "prev-hash-mismatch" | "hash-mismatch" };
export type AuditChainCheckpoint = { sequence: number; hash: string };

export function verifyAuditChain(rows: AuditChainRow[], secret: string, checkpoint?: AuditChainCheckpoint): { valid: boolean; failures: AuditChainFailure[] } {
  // Rows without sequence belong to the pre-chain legacy log. They remain immutable
  // evidence but cannot be cryptographically verified by the new chain.
  const ordered = rows
    .map((row, index) => ({ row, originalIndex: index }))
    .filter(({ row }) => row.sequence !== null)
    .sort((a, b) => (a.row.sequence ?? Number.MAX_SAFE_INTEGER) - (b.row.sequence ?? Number.MAX_SAFE_INTEGER));
  const failures: AuditChainFailure[] = [];
  let previousHash: string | null = checkpoint?.hash ?? null;
  let previousSequence = checkpoint?.sequence ?? 0;
  if (!checkpoint && ordered.length > 0 && ordered[0].row.sequence !== 1) {
    failures.push({ index: ordered[0]?.originalIndex ?? 0, sequence: ordered[0]?.row.sequence ?? null, reason: "missing-checkpoint" });
  }
  if (checkpoint && (checkpoint.sequence < 1 || !checkpoint.hash)) {
    failures.push({ index: 0, sequence: checkpoint.sequence, reason: "missing-checkpoint" });
  }
  ordered.forEach(({ row, originalIndex }, index) => {
    if (!row.sequence || row.sequence <= 0) {
      failures.push({ index: originalIndex, sequence: row.sequence, reason: "missing-sequence" });
      return;
    }
    if (row.sequence !== previousSequence + 1) failures.push({ index, sequence: row.sequence, reason: "sequence-gap" });
    if (row.prevHash !== previousHash) failures.push({ index, sequence: row.sequence, reason: "prev-hash-mismatch" });
    const { sequence: _sequence, prevHash: _prevHash, hash: _hash, ...event } = row;
    const expected = createAuditChainHash(event, row.sequence, row.prevHash, secret);
    if (expected !== row.hash) failures.push({ index, sequence: row.sequence, reason: "hash-mismatch" });
    previousHash = row.hash;
    previousSequence = row.sequence;
  });
  return { valid: failures.length === 0, failures };
}
