import { describe, expect, it } from "vitest";
import { aggregateStock, matchOutstandingPo, stockListQuerySchema } from "./domain";

describe("stock domain", () => {
  it("keeps material units separate and counts distinct Plant/SLoc locations", () => {
    const result = aggregateStock([
      { materialCode: "0001", unit: "PC", plant: "P1", sloc: "S1", unrestrictedQty: "1.1" },
      { materialCode: "0001", unit: "PC", plant: "P1", sloc: "S1", unrestrictedQty: "2.2" },
      { materialCode: "0001", unit: "EA", plant: "P1", sloc: "S1", unrestrictedQty: "4" },
    ]);
    expect(result.map((item) => [item.unit, item.quantity, item.locationCount])).toEqual([["EA", "4", 1], ["PC", "3.3", 1]]);
  });

  it("preserves null versus zero in quantities", () => {
    const result = aggregateStock([
      { materialCode: "A", unit: "PC", plant: "P", sloc: "S1", unrestrictedQty: null },
      { materialCode: "B", unit: "PC", plant: "P", sloc: "S2", unrestrictedQty: "0" },
    ]);
    expect(result.map((item) => item.quantity)).toEqual([null, "0"]);
  });

  it("matches outstanding PO by exact material and exact compatible unit only", () => {
    const stock = { materialCode: "MAT-01", unit: "PC" };
    const lines = [
      { materialCode: "MAT-01", unit: "PC", outstandingQty: "2" },
      { materialCode: "mat-01", unit: "PC", outstandingQty: "3" },
      { materialCode: "MAT-01", unit: "EA", outstandingQty: "4" },
      { materialCode: "MAT-01", unit: "PC", outstandingQty: "0" },
    ];
    expect(matchOutstandingPo(stock, lines)).toEqual([lines[0]]);
    expect(matchOutstandingPo({ materialCode: "MAT-01", unit: "BD" }, lines)).toEqual([]);
  });

  it("validates compact list filters and server pagination", () => {
    expect(stockListQuerySchema.parse({ page: "2", q: " 0001 " })).toMatchObject({ page: 2, q: "0001" });
    expect(stockListQuerySchema.safeParse({ page: "0" }).success).toBe(false);
  });
});
