import { describe, expect, it, vi } from "vitest";
import {
  addSkippedDuplicateSummary,
  BULK_OPERATION_LIMIT,
  normalizeBulkInputs,
  runPerRowBulk,
  sanitizeBulkKey,
} from "./bulk-operations";

describe("runPerRowBulk", () => {
  it("reports each success and failure in input order without rolling back successful rows", async () => {
    const visited: string[] = [];
    const result = await runPerRowBulk([
      { id: "1", key: "BLD-1" },
      { id: "2", key: "BLD-2" },
      { id: "3", key: "BLD-3" },
    ], async (row) => {
      visited.push(row.id);
      return row.id === "2" ? { ok: false, reason: "ไม่มีสิทธิ์" } : { ok: true };
    });

    expect(visited).toEqual(["1", "2", "3"]);
    expect(result.successful).toBe(2);
    expect(result.failedKeys).toEqual(["BLD-2"]);
    expect(result.rows).toEqual([
      { id: "1", key: "BLD-1", outcome: "succeeded" },
      { id: "2", key: "BLD-2", outcome: "failed", reason: "ไม่มีสิทธิ์" },
      { id: "3", key: "BLD-3", outcome: "succeeded" },
    ]);
  });

  it("turns an unexpected row exception into a per-row failure and continues", async () => {
    const result = await runPerRowBulk([{ id: "1", key: "one" }, { id: "2", key: "two" }], async (row) => {
      if (row.id === "1") throw new Error("ข้อมูลมีการเปลี่ยนแปลง");
      return { ok: true };
    });
    expect(result.rows[0]).toEqual({ id: "1", key: "one", outcome: "failed", reason: "ข้อมูลมีการเปลี่ยนแปลง" });
    expect(result.successful).toBe(1);
  });

  it("rejects empty and oversized selections before doing row work", async () => {
    const work = vi.fn().mockResolvedValue({ ok: true });
    expect((await runPerRowBulk([], work)).message).toBe("กรุณาเลือกรายการอย่างน้อย 1 รายการ");
    const rows = Array.from({ length: BULK_OPERATION_LIMIT + 1 }, (_, index) => ({ id: String(index), key: String(index) }));
    const result = await runPerRowBulk(rows, work);
    expect(work).not.toHaveBeenCalled();
    expect(result.successful).toBe(0);
    expect(result.failedKeys).toHaveLength(BULK_OPERATION_LIMIT + 1);
    expect(result.message).toContain(String(BULK_OPERATION_LIMIT));
  });
});

describe("bulk input normalization", () => {
  it("sanitizes control characters, emoji, non-Thai combining marks, and disallowed symbols", () => {
    expect(sanitizeBulkKey("  BLD\u0000\t#1 😀 Z\u0301 ฿:  ")).toBe("BLD #1 Z");
  });

  it("preserves Thai text and the documented printable punctuation", () => {
    expect(sanitizeBulkKey(" อาคาร-๑ / ห้อง_2 (#A). ")).toBe("อาคาร-๑ / ห้อง_2 (#A).");
  });

  it("caps keys at 120 characters", () => {
    expect(sanitizeBulkKey("a".repeat(121))).toBe("a".repeat(120));
  });

  it("uses a sanitized fallback and never returns an empty key", () => {
    expect(sanitizeBulkKey("😀\u0000", "row/#1😀")).toBe("row/#1");
    expect(sanitizeBulkKey("😀", "😀")).toBe("-");
  });

  it("keeps the first row for each id in input order and reports skipped duplicates", () => {
    const normalized = normalizeBulkInputs([
      { id: "2", key: "first-2" },
      { id: "1", key: "first-1" },
      { id: "2", key: "second-2" },
      { id: "1", key: "second-1" },
      { id: "3", key: "third" },
    ]);

    expect(normalized.rows).toEqual([
      { id: "2", key: "first-2" },
      { id: "1", key: "first-1" },
      { id: "3", key: "third" },
    ]);
    expect(normalized.duplicatesSkipped).toBe(2);
    expect(addSkippedDuplicateSummary({ successful: 3, failedKeys: [], rows: [], message: "3 สำเร็จ, 0 ไม่สำเร็จ" }, 2).message)
      .toBe("3 สำเร็จ, 0 ไม่สำเร็จ; ข้ามรายการซ้ำ 2 รายการ");
  });
});
