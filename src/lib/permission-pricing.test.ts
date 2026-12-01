import { expect, it } from "vitest";
import { calculateBuildingQuotation, pricingPolicySchema } from "./permission-pricing";
import type { StoredEditorFee } from "./building-editor";
import { readFileSync } from "node:fs";
const sourceGolden = JSON.parse(readFileSync(new URL("../../tests/fixtures/pricing-source-golden.json", import.meta.url), "utf8")) as {
  cases: Array<{ name: string; conditions: Record<string, unknown>; input: unknown; expected: Array<{ key: string; rawAmount: string; payable: boolean; period: string; costType: string }> }>;
};
const input = { customer: "ลูกค้าจำลอง", customerFloor: "2", wmFloor: "B1", horizontal: "5", shaftTimes: 2, circuitCount: 3, otNights: 2, contractYears: 2, monthlyRevenue: "1000", annualRevenue: "12000", notes: "" };
// Synthetic policy, never a seeded business configuration.
const policy = { taxRate: "0.1", lineScale: 2, taxScale: 2, lineRounding: "HALF_UP", taxRounding: "HALF_UP", taxableCostTypes: ["CAPEX"], reason: "synthetic test policy" };
const conditions = { type: "OTHER", installation_profile: { meters_per_floor: "4", cable_rate_per_meter: "2", equipment_cost: "10", odf_cost: "0", splice_cost: "0" } };
function fee(sourceKey: string, amount: string, overrides: Partial<StoredEditorFee> = {}): StoredEditorFee { return { sourceKey, amount, label: sourceKey, category: "building_fee", costType: "CAPEX", calculationType: "fixed", rate: null, revenuePeriod: null, payable: true, unit: "ครั้ง", note: null, ...overrides }; }
it("counts both endpoints across basement/ground and leaves tax/rounded totals unknown without approval", () => {
  const result = calculateBuildingQuotation(conditions, [], input);
  expect(result).toMatchObject({ floorCount: 4, vertical: "16", distance: "21", subtotal: null, tax: null, total: null });
  expect(result.lines.every(line => line.amount === null)).toBe(true);
  expect(result.lines.find(line => line.key === "cable")?.rawAmount).toBe("42");
});
it("applies shaft and total-cable multipliers, excluding nonpayable deposits from initial totals", () => {
  const result = calculateBuildingQuotation(conditions, [fee("shaft_fee_per_floor", "3", { category: "variable_fee" }), fee("horizontal_fee", "4", { category: "variable_fee" }), fee("damage_deposit", "500", { payable: false, costType: "DEPOSIT" })], input, policy);
  expect(result).toMatchObject({ subtotal: "148.00", tax: "14.80", total: "162.80" });
});
it("keeps annual/monthly revenue share separate from startup totals with exact decimals", () => {
  const result = calculateBuildingQuotation(conditions, [fee("share-monthly", "0", { calculationType: "revenue_share", rate: "1.2345", revenuePeriod: "monthly", costType: "OPEX" }), fee("share-annual", "0", { calculationType: "revenue_share", rate: "2.5", revenuePeriod: "annual", costType: "OPEX" })], input, policy);
  expect(result.total).toBe("57.20");
  expect(result.lines.find(line => line.key === "share-monthly")).toMatchObject({ rawAmount: "12.345", amount: "12.35", period: "monthly" });
  expect(result.lines.find(line => line.key === "share-annual")).toMatchObject({ rawAmount: "300", period: "annual" });
});
it("respects explicit rounding independently per line and tax", () => {
  const f = [fee("small", "0.005")];
  const result = calculateBuildingQuotation({ ...conditions, installation_profile: { meters_per_floor: "1", cable_rate_per_meter: "0", equipment_cost: "0", odf_cost: "0", splice_cost: "0" } }, f, input, { ...policy, lineRounding: "HALF_EVEN" });
  expect(result.subtotal).toBe("0.00"); expect(pricingPolicySchema.safeParse({ ...policy, taxRate: "1.01" }).success).toBe(false);
});
it("uses the copied L2 registry to constrain building modes, ignores unselected configured fields, and separates core rent", () => {
  const result = calculateBuildingQuotation({ ...conditions, type: "L2", main_fee: "10", monthly_fee: "2", shaft_fee_per_time: "3", core_rent_per_month_2yr: "5",
    permission_calculation: { fixed_capex_fields: ["main_fee", "not_in_registry"], recurring_fields: ["monthly_fee"], shaft_mode: "per_time", core_rent_mode: "by_contract" } }, [], input, policy);
  expect(result.subtotal).toBe("68.00");
  expect(result.lines.find(line => line.key === "core_rent_per_month_2yr")).toMatchObject({ rawAmount: "15", period: "monthly" });
  expect(result.lines.some(line => line.key === "not_in_registry")).toBe(false);
});
it("rejects invalid WM selection/unsupported formula and flags imported review or excessive horizontal distance", () => {
  expect(() => calculateBuildingQuotation({ ...conditions, wm_point: "G" }, [], input)).toThrow("ชั้น WM");
  expect(() => calculateBuildingQuotation({ ...conditions, permission_calculation: { shaft_mode: "unknown" } }, [], input)).toThrow("สูตร");
  const result = calculateBuildingQuotation({ ...conditions, max_horizontal: "1", _migration: { fee_review_required: true } }, [], input);
  expect(result.issues).toHaveLength(1); expect(result.warnings).toHaveLength(1);
});
it.each(sourceGolden.cases)("matches the frozen source oracle: $name", fixture => {
  const result = calculateBuildingQuotation(fixture.conditions, [], fixture.input);
  expect(result.lines.map(({ key, rawAmount, payable, period, costType }) => ({ key, rawAmount, payable, period, costType })).sort((a, b) => a.key.localeCompare(b.key))).toEqual(fixture.expected);
});
