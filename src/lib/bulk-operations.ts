export const BULK_OPERATION_LIMIT = 200;

export type BulkOperationInput = { id: string; key: string };
export type BulkRowResult = { id: string; key: string; outcome: "succeeded" | "failed"; reason?: string };
export type BulkOperationResult = {
  successful: number;
  failedKeys: string[];
  rows: BulkRowResult[];
  message: string;
};

const UNSAFE_BULK_KEY_CHARACTERS = /[^\p{L}\p{N}\u0E31\u0E34-\u0E3A\u0E47-\u0E4E ._/#()-]+/gu;

function sanitizeBulkKeyValue(value: unknown): string {
  return String(value ?? "")
    .replace(/\s+/gu, " ")
    .replace(UNSAFE_BULK_KEY_CHARACTERS, "")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 120)
    .trim();
}

/** Keep client-supplied identifiers safe for audit metadata and rendered failure lists. */
export function sanitizeBulkKey(value: unknown, fallback: unknown = "-"): string {
  return sanitizeBulkKeyValue(value) || sanitizeBulkKeyValue(fallback) || "-";
}

/** Normalize at the server-action boundary and keep only the first occurrence of each id. */
export function normalizeBulkInputs(inputs: readonly BulkOperationInput[]): { rows: BulkOperationInput[]; duplicatesSkipped: number } {
  const seen = new Set<string>();
  const rows: BulkOperationInput[] = [];
  let duplicatesSkipped = 0;
  for (const input of inputs) {
    const id = String(input.id);
    if (seen.has(id)) {
      duplicatesSkipped += 1;
      continue;
    }
    seen.add(id);
    rows.push({ id, key: sanitizeBulkKey(input.key, id) });
  }
  return { rows, duplicatesSkipped };
}

export function addSkippedDuplicateSummary(result: BulkOperationResult, duplicatesSkipped: number): BulkOperationResult {
  if (!duplicatesSkipped) return result;
  return { ...result, message: `${result.message}; ข้ามรายการซ้ำ ${duplicatesSkipped} รายการ` };
}

type RowWorkResult = { ok: true } | { ok: false; reason: string };

/** Rows are intentionally processed independently; a failed row never rolls back rows already committed. */
export async function runPerRowBulk<T extends BulkOperationInput>(
  rows: readonly T[],
  work: (row: T) => Promise<RowWorkResult>,
): Promise<BulkOperationResult> {
  if (!rows.length) return { successful: 0, failedKeys: [], rows: [], message: "กรุณาเลือกรายการอย่างน้อย 1 รายการ" };
  if (rows.length > BULK_OPERATION_LIMIT) {
    const results = rows.map((row) => ({ ...row, outcome: "failed" as const, reason: `เลือกได้ไม่เกิน ${BULK_OPERATION_LIMIT} รายการต่อครั้ง` }));
    return { successful: 0, failedKeys: rows.map((row) => row.key), rows: results, message: `เลือกได้ไม่เกิน ${BULK_OPERATION_LIMIT} รายการต่อครั้ง` };
  }

  const results: BulkRowResult[] = [];
  for (const row of rows) {
    try {
      const outcome = await work(row);
      results.push(outcome.ok ? { id: row.id, key: row.key, outcome: "succeeded" } : { id: row.id, key: row.key, outcome: "failed", reason: outcome.reason });
    } catch (error) {
      results.push({ id: row.id, key: row.key, outcome: "failed", reason: error instanceof Error ? error.message : "เกิดข้อผิดพลาด" });
    }
  }
  const failed = results.filter((row) => row.outcome === "failed");
  const successful = results.length - failed.length;
  return {
    successful,
    failedKeys: failed.map((row) => row.key),
    rows: results,
    message: `${successful} สำเร็จ, ${failed.length} ไม่สำเร็จ`,
  };
}
