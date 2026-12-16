import { test } from "node:test";
import assert from "node:assert/strict";
import { buildImportSummary, reconcileGuaranteeRows } from "./import-guarantee-csv.mjs";

test("replay is idempotent and reports duplicate rows without changing totals", () => {
  const source = [
    { sourceId: "G-1", sourceTotal: "100.00", data: { source_total: "100.00" } },
    { sourceId: "G-2", sourceTotal: "25.50", data: { source_total: "25.50" } },
  ];
  const first = reconcileGuaranteeRows(source, new Map());
  assert.deepEqual(first.counts, { imported: 2, updated: 0, skipped: 0, rejected: 0, duplicate: 0 });
  assert.equal(first.sourceTotal, "125.50");
  const stored = new Map(first.rows.map((row) => [row.sourceId, row]));
  const replay = reconcileGuaranteeRows(source, stored);
  assert.deepEqual(replay.counts, { imported: 0, updated: 0, skipped: 0, rejected: 0, duplicate: 2 });
  assert.equal(replay.sourceTotal, "125.50");
  assert.equal(replay.targetTotal, "125.50");
});

test("summary exposes all reconciliation counters and a financial delta", () => {
  const summary = buildImportSummary({ counts: { imported: 1, updated: 2, skipped: 3, rejected: 4, duplicate: 5 }, sourceTotal: "10.00", targetTotal: "9.50" });
  assert.deepEqual(summary.counts, { imported: 1, updated: 2, skipped: 3, rejected: 4, duplicate: 5 });
  assert.equal(summary.financial.source, "10.00");
  assert.equal(summary.financial.target, "9.50");
  assert.equal(summary.financial.delta, "0.50");
  assert.equal(summary.financial.reconciled, false);
});
