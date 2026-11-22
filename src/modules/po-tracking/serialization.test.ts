import { describe, expect, it } from "vitest";
import { deriveLineTotals, toPoLineViewDto, type PoLineView } from "./domain";

function line(overrides: Partial<PoLineView> = {}): PoLineView {
  return {
    id: "line-1",
    origin: "import",
    poNumber: "PO-1",
    materialCode: "MAT-1",
    description: "Test material",
    unit: "PC",
    orderedQty: "10.5000",
    initialReceivedQty: "4.2500",
    receiptQty: "1.25",
    receiptCount: 1,
    unitPrice: "100.0000",
    poAmount: "1050.00",
    sourceOutstandingQty: "5.0000",
    poReleaseDate: "2026-11-01",
    lastGrDate: null,
    etaDate: null,
    etaText: null,
    orderCode: null,
    vendorCode: null,
    vendorName: null,
    status: "open",
    note: "",
    version: 1,
    sourceId: "source!1",
    totals: deriveLineTotals({ orderedQty: "10.5000", initialReceivedQty: "4.2500", receiptQty: "1.25" }),
    ...overrides,
  };
}

describe("PO client serialization", () => {
  it("converts Decimal totals to strings and preserves null totals", () => {
    const dto = toPoLineViewDto(line());
    expect(dto.totals).toEqual({
      ordered: "10.5",
      received: "5.5",
      outstanding: "5",
      delivery: "partial",
      overReceived: false,
    });

    const incomplete = toPoLineViewDto(line({
      orderedQty: null,
      totals: deriveLineTotals({ orderedQty: null, initialReceivedQty: "0" }),
    }));
    expect(incomplete.totals).toEqual({
      ordered: null,
      received: null,
      outstanding: null,
      delivery: "incomplete",
      overReceived: false,
    });
  });

  it("survives a JSON round-trip unchanged", () => {
    const dto = toPoLineViewDto(line());
    expect(JSON.parse(JSON.stringify(dto))).toEqual(dto);
  });
});
