import { test } from "node:test";
import assert from "node:assert/strict";
import { bangkokMonth, processKpiBatch } from "./kpi-worker.mjs";
test("calendar month uses Bangkok midnight across month/year boundaries", () => {
  assert.deepEqual(bangkokMonth("2026-11-30T16:59:59.999Z"), { start: "2026-10-31T17:00:00.000Z", end: "2026-11-30T17:00:00.000Z" });
  assert.deepEqual(bangkokMonth("2026-11-30T17:00:00Z"), { start: "2026-11-30T17:00:00.000Z", end: "2026-12-31T17:00:00.000Z" });
  assert.deepEqual(bangkokMonth("2026-12-31T17:00:00Z"), { start: "2026-12-31T17:00:00.000Z", end: "2027-01-31T17:00:00.000Z" });
  assert.deepEqual(bangkokMonth("2028-02-15T00:00:00Z"), { start: "2028-01-31T17:00:00.000Z", end: "2028-02-29T17:00:00.000Z" });
  assert.throws(() => bangkokMonth("invalid"), /KPI_INVALID_DATE/);
});
test("worker rejects privileged roles and unbounded batch sizes before processing", async () => {
  await assert.rejects(processKpiBatch(async () => [{ unsafe: true, allowed: true }]), /KPI_UNSAFE_RUNTIME_ROLE/);
  await assert.rejects(processKpiBatch(async () => [{ unsafe: false, allowed: false }]), /KPI_UNSAFE_RUNTIME_ROLE/);
  await assert.rejects(processKpiBatch(null, 101), /KPI_INVALID_BATCH/);
});
