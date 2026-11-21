import { describe, expect, it } from "vitest";
import { depositPreviewItems } from "@/lib/deposit-v2-preview";
import { getActionNotifications, getInstallationDepositMetrics, getListPageKpiMetrics, getOperationalAnalytics,
  getRemovalDepositMetrics, getSidebarFinancialMetrics, getSmartWorkQueue, getWorkflowStatusKey, isInstallationTeamPending, isOnServiceItem, parseDateValue,
  parseMoneyDecimal, selectPersonalDepositItems, sortCompletedLast } from "@/lib/deposit-v2-domain";
import { depositItemInputSchema, validateDepositTransition } from "@/lib/deposit-v2-workflow";

describe("V2 building deposit rules", () => {
  it("separates installation, removal, On Service and cancellation", () => {
    const installation = getInstallationDepositMetrics(depositPreviewItems);
    const removal = getRemovalDepositMetrics(depositPreviewItems);
    const finance = getSidebarFinancialMetrics(depositPreviewItems);
    expect(installation.totalAmount).toBe(88000);
    expect(installation.outstandingAmount).toBe(71000);
    expect(removal.onServiceAmount).toBe(6000);
    expect(removal.offServicePendingAmount).toBe(2500);
    expect(finance.totalOutstandingAmount).toBe(96500);
    expect(isOnServiceItem(depositPreviewItems[7])).toBe(true);
    expect(getWorkflowStatusKey(depositPreviewItems[8])).toBe("off_service_pending");
    expect(getListPageKpiMetrics(depositPreviewItems).completedCount).toBe(3);
  });
  it("prioritizes overdue and missing evidence while excluding normal On Service", () => {
    const now = new Date("2026-09-25T12:00:00+07:00");
    const queue = getSmartWorkQueue(depositPreviewItems, now);
    expect(queue.some((entry) => entry.item.id === "example-on-service")).toBe(false);
    expect(queue[0].priority).toBe("high");
    expect(queue.find((entry) => entry.item.id === "example-off-service")?.missingDocuments).toContain("หลักฐาน Off Service");
    expect(getActionNotifications(depositPreviewItems, now).length).toBeGreaterThan(0);
    expect(getOperationalAnalytics(depositPreviewItems, now).overdueCount).toBeGreaterThan(0);
  });
  it("limits the installation team view to work that still needs team action", () => {
    expect(depositPreviewItems.filter(isInstallationTeamPending).map((item) => item.id)).toEqual([
      "example-tl-wait", "example-tl-process", "example-off-service",
    ]);
    expect(isInstallationTeamPending(depositPreviewItems.find((item) => item.id === "example-ret")!)).toBe(false);
  });
  it("handles Buddhist calendar dates", () => {
    expect(parseDateValue("09/09/2569 09:00:00")?.getFullYear()).toBe(2026);
  });
  it("keeps monetary totals exact across fractional and large row sets", () => {
      expect(getInstallationDepositMetrics([{ deposit: "0.1" }, { deposit: "0.2" }]).totalAmount).toBe(0.3);
      expect(getInstallationDepositMetrics(Array.from({ length: 10_000 }, () => ({ deposit: "0.1" }))).totalAmount).toBe(1_000);
      expect(getInstallationDepositMetrics([{ deposit: "-1" }, { deposit: "0" }, { deposit: "0.005" }]).totalAmount).toBe(0.005);
    });
  it("uses the same half-up two-decimal total as the CSV boundary", () => {
      const rows = [{ deposit: "0.1", demolish: "0.2", fee: "0.005", other: "0" }];
      expect(getSidebarFinancialMetrics(rows).totalPaymentAmount.toFixed(2)).toBe("0.30");
    });
  it("sums unrounded values and rounds only at the display boundary", () => {
    const rows = [{ deposit: "0.004" }, { deposit: "0.004" }];
    expect(getInstallationDepositMetrics(rows).totalAmount).toBe(0.008);
    expect(getSidebarFinancialMetrics(rows).totalPaymentAmount.toFixed(2)).toBe("0.01");
  });
  it.each([
    ["๑๒๓,๔๕๖.๗๘", "123456.78"],
    ["１２３.４５", "123.45"],
    [" 1,234.50 ", "1234.5"],
    ["", "0"],
    [null, "0"],
  ])("normalizes supported money input %j", (input, expected) => {
    const parsed = parseMoneyDecimal(input);
    expect(parsed.kind).not.toBe("malformed");
    expect(parsed.value.toString()).toBe(expected);
  });
  it.each(["not-money", "1e10", "1e400"])("returns a typed malformed result for %s", (input) => {
    expect(parseMoneyDecimal(input)).toMatchObject({ kind: "malformed", input });
  });
  it("orders fully completed, then on-service, then remaining rows with deterministic pre-sort ties", () => {
    const rows = [
      { id: "rest", status: "tl", updatedAt: "2026-01-03" },
      { id: "service", status: "done", demolish: 1, updatedAt: "2026-01-01" },
      { id: "complete-b", status: "done", updatedAt: "2026-01-02" },
      { id: "complete-a", status: "done", updatedAt: "2026-01-02" },
    ];
    expect(sortCompletedLast(rows, (a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)) || String(b.id).localeCompare(String(a.id))).map(row => row.id))
      .toEqual(["complete-b", "complete-a", "service", "rest"]);
  });
  it("limits the personal dashboard to owned or assigned rows", () => {
    const rows = [
      { id: "owned", ownerId: "user-1", tlAssigneeId: null },
      { id: "assigned", ownerId: "user-2", tlAssigneeId: "user-1" },
      { id: "other", ownerId: "user-2", tlAssigneeId: "user-3" },
    ];
    expect(selectPersonalDepositItems(rows, "user-1").map((item) => item.id)).toEqual(["owned", "assigned"]);
    expect(selectPersonalDepositItems(rows, "")).toEqual([]);
  });
});

describe("server-side workflow validation", () => {
  it("requires evidence before sending to TL", () => {
    expect(() => validateDepositTransition({ status: "att", place: "A" }, "tl")).toThrow("หลักฐาน");
    expect(() => validateDepositTransition({ status: "att", place: "A", tl_team: "BKK", pdf_payment: "https://example.invalid", pdf_layout: "https://example.invalid/drawing.pdf" }, "tl")).not.toThrow();
  });
  it("requires reasons for cancellation and rejects invalid jumps", () => {
    expect(() => validateDepositTransition({ status: "fin" }, "Cancel")).toThrow("เหตุผล");
    expect(() => validateDepositTransition({ status: "new" }, "done")).toThrow();
  });
  it("requires details for other costs and HTTPS evidence", () => {
    const input = { place: "A", area: "", customer: "", cid: "", pr: "", tl_team: "", inspected_by: "", deposit: 0, demolish: 0, fee: 0, other: 20,
      other_desc: "", dateReq: "", dateDue: "", tl_due_date: "", date_return: "", service_cancel_date: "", depReturn: "No", demoReturn: "No",
      pdf_payment: "http://unsafe.invalid", pdf_tl_work: "", pdf_user_final: "", pdf_demo_off: "" };
    expect(depositItemInputSchema.safeParse(input).success).toBe(false);
    expect(depositItemInputSchema.safeParse({ ...input, other_desc: "ค่าสำรวจ", pdf_payment: "https://example.invalid" }).success).toBe(true);
  });
});
