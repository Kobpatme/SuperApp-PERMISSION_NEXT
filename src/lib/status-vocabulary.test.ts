import { describe, expect, it } from "vitest";
import {
  ductStatusKeys,
  guaranteeStatusKeys,
  legacyStatusAliases,
  poStatusKeys,
  poDeliveryStates,
  poStatusLabels,
  quotationStatusKeys,
  statusLabels,
  workStatusKeys,
  workflowStatusKeys,
  formatThaiDateTime,
  formatThaiMoney,
} from "./status-vocabulary";

describe("canonical status vocabulary", () => {
  it("publishes stable canonical keys and Thai labels for every owned module", () => {
    expect(guaranteeStatusKeys).toEqual(["draft", "evidence_pending", "submitted", "finance_review", "transfer_pending", "partially_refunded", "refunded", "cancelled"]);
    expect(workStatusKeys).toEqual(["queued", "in_progress", "blocked", "completed", "cancelled"]);
    expect(poStatusKeys).toEqual(["open", "on_hold", "closed"]);
    expect(poDeliveryStates).toEqual(["incomplete", "pending", "partial", "received"]);
    expect(quotationStatusKeys).toEqual(["draft", "submitted", "revision_requested", "approved", "cancelled"]);
    expect(ductStatusKeys).toContain("pending");
    expect(ductStatusKeys).toContain("contracted");
    for (const labels of Object.values(statusLabels)) {
      expect(Object.values(labels).every(label => /[\u0e00-\u0e7f]/.test(label))).toBe(true);
    }
    expect(poStatusLabels).toBe(statusLabels.po);
  });

  it("maps legacy spelling and casing without changing stored values", () => {
    expect(legacyStatusAliases.guarantee.Cancel).toBe("cancelled");
    expect(legacyStatusAliases.work["On Process"]).toBe("in_progress");
    expect(legacyStatusAliases.po.Open).toBe("open");
    expect(legacyStatusAliases.quotation["Revision Requested"]).toBe("revision_requested");
    expect(legacyStatusAliases.duct.CANCELLED).toBe("cancelled");
  });

  it("covers every persisted guarantee workflow status with a Thai display label", () => {
    expect(workflowStatusKeys).toEqual(["new", "fin", "att", "tl_wait", "tl_process", "ret", "clo", "refund_process", "on_service", "off_service_pending", "done", "cancel"]);
    for (const key of workflowStatusKeys) expect(statusLabels.guaranteeWorkflow[key]).toMatch(/[\u0e00-\u0e7f]/);
  });

  it("uses one locale formatter for money and timestamps", () => {
    expect(formatThaiMoney("12345.6")).toBe("฿12,345.60");
    expect(formatThaiDateTime("2026-01-02T03:04:00.000Z")).toContain("02/01/2569");
  });
});
