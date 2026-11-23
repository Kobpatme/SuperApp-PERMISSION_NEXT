import test from "node:test";
import assert from "node:assert/strict";
import {
  STOCK_HEADERS, aggregateStockRows, evaluateExistingSnapshot, parseStockWorkbookRows,
  validateStockImportRequest,
} from "./stock-import-core.mjs";

const workbook = (rows) => ({ name: "Data", rows });
const header = { number: 1, cells: Object.fromEntries(STOCK_HEADERS.map((value, index) => [index + 1, value])) };
const row = (number, cells) => ({ number, cells: Object.fromEntries(cells.map((value, index) => [index + 1, value])) });

test("validates the exact Data header and ignores every other sheet by contract", () => {
  assert.throws(() => parseStockWorkbookRows(workbook([{ ...header, cells: { ...header.cells, 3: "Plant" } }])), /XLSX_HEADERS_UNEXPECTED/);
  const parsed = parseStockWorkbookRows(workbook([header, row(2, ["0001", "Cable", "H102", "1.2500", "PC", "0010", "Original", "GROUP", "INS"])]));
  assert.equal(parsed.rows[0].materialCode, "0001");
  assert.equal(parsed.rows[0].sloc, "0010");
  assert.equal(parsed.rows[0].unrestrictedQty, "1.25");
});

test("preserves blank, zero and decimal quantities as distinct values", () => {
  const parsed = parseStockWorkbookRows(workbook([
    header,
    row(2, ["A", "A", "P", "", "PC", "S1", "L", "G", "INS"]),
    row(3, ["B", "B", "P", "0", "PC", "S2", "L", "G", "MA"]),
    row(4, ["C", "C", "P", "0.1250", "BD", "S3", "L", "G", "INS"]),
  ]));
  assert.deepEqual(parsed.rows.map((item) => item.unrestrictedQty), [null, "0", "0.125"]);
});

test("rejects duplicate material Plant SLoc unit keys", () => {
  const parsed = parseStockWorkbookRows(workbook([
    header,
    row(2, ["A", "A", "P", "1", "PC", "S", "L", "G", "INS"]),
    row(3, ["A", "A", "P", "2", "PC", "S", "L2", "G", "MA"]),
  ]));
  assert.equal(parsed.duplicates.length, 1);
  assert.equal(parsed.errors.some((error) => error.code === "DUPLICATE_NATURAL_KEY"), true);
});

test("aggregates per material and unit without cross-unit totals", () => {
  const groups = aggregateStockRows([
    { materialCode: "A", unit: "PC", plant: "P", sloc: "S1", unrestrictedQty: "1.1" },
    { materialCode: "A", unit: "PC", plant: "P", sloc: "S2", unrestrictedQty: "2.2" },
    { materialCode: "A", unit: "EA", plant: "P", sloc: "S1", unrestrictedQty: "3" },
  ]);
  assert.deepEqual(groups.map((group) => [group.materialCode, group.unit, group.quantity, group.locationCount]), [
    ["A", "EA", "3", 1], ["A", "PC", "3.3", 2],
  ]);
});

test("same stable file sheet snapshot identity is idempotent and replacement is never implicit", () => {
  const identity = { fileHash: "hash", sheet: "Data", businessSnapshotDate: "2026-11-23" };
  assert.equal(evaluateExistingSnapshot(identity, identity).action, "already-imported");
  assert.equal(evaluateExistingSnapshot(identity, { ...identity, fileHash: "other" }).action, "create-new-snapshot");
  assert.equal(evaluateExistingSnapshot(identity, { ...identity, sheet: "Stock" }).action, "refuse-replacement");
});

test("requires an explicit valid business snapshot date", () => {
  const base = { apply: false };
  assert.throws(() => validateStockImportRequest(base, "a".repeat(64), {}), /--snapshot is required/);
  assert.throws(() => validateStockImportRequest({ ...base, snapshot: "23-11-2026" }, "a".repeat(64), {}), /--snapshot must be YYYY-MM-DD/);
  assert.equal(validateStockImportRequest({ ...base, snapshot: "2026-11-23" }, "a".repeat(64), {}).snapshot, "2026-11-23");
});

test("apply requires a valid expected hash that matches the parsed workbook before database use", () => {
  const base = { apply: true, snapshot: "2026-11-23", approvalReference: "change-123" };
  const env = { STOCK_IMPORT_DATABASE_URL: "postgres://must-not-be-used.invalid/example" };
  assert.throws(() => validateStockImportRequest(base, "a".repeat(64), env), /Apply requires --expected-hash=/);
  assert.throws(() => validateStockImportRequest({ ...base, expectedHash: "nope" }, "a".repeat(64), env), /64 lowercase hexadecimal/);
  assert.throws(() => validateStockImportRequest({ ...base, expectedHash: "b".repeat(64) }, "a".repeat(64), env), /EXPECTED_HASH_MISMATCH/);
});

test("apply requires an explicit operator-only database URL", () => {
  const request = { apply: true, snapshot: "2026-11-23", approvalReference: "change-123", expectedHash: "a".repeat(64) };
  assert.throws(
    () => validateStockImportRequest(request, "a".repeat(64), { DATABASE_URL: "postgres://web-runtime.invalid/example" }),
    /STOCK_IMPORT_DATABASE_URL is required/,
  );
});

test("approval reference is nonblank, bounded external evidence and deprecated alias is unambiguous", () => {
  const base = { apply: true, snapshot: "2026-11-23", expectedHash: "a".repeat(64) };
  const env = { STOCK_IMPORT_DATABASE_URL: "postgres://operator.invalid/example" };
  assert.throws(() => validateStockImportRequest({ ...base, approvalReference: "   " }, "a".repeat(64), env), /nonblank/);
  assert.throws(() => validateStockImportRequest({ ...base, approvalReference: "x".repeat(201) }, "a".repeat(64), env), /at most 200/);
  assert.throws(() => validateStockImportRequest({ ...base, approvalReference: "ref", approvedBy: "legacy" }, "a".repeat(64), env), /must not be used together/);
  assert.equal(validateStockImportRequest({ ...base, approvedBy: " legacy-ref " }, "a".repeat(64), env).approvalReference, "legacy-ref");
});
