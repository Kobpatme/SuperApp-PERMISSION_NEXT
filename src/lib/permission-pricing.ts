import Decimal from "decimal.js";
import { z } from "zod";
import source from "./permission-pricing-source.json";
import { countVerticalFloors, parseFloorInput, parseWmFloors } from "./permission-quotation";
import type { StoredEditorFee } from "./building-editor";

const D = Decimal.clone({ precision: 50 });
const decimal = z.string().regex(/^\d{1,12}(?:\.\d{1,4})?$/);
export const quotationInputSchema = z.object({
  customer: z.string().trim().min(1).max(240), customerFloor: z.string().trim().min(1).max(20), wmFloor: z.string().trim().min(1).max(20),
  horizontal: decimal, shaftTimes: z.coerce.number().int().min(0).max(100000), circuitCount: z.coerce.number().int().min(1).max(100000),
  otNights: z.coerce.number().int().min(0).max(100000), contractYears: z.coerce.number().int().min(1).max(100),
  monthlyRevenue: decimal, annualRevenue: decimal, notes: z.string().trim().max(5000).default(""),
});
const costTypes = ["CAPEX", "OPEX", "DEPOSIT", "UNCLASSIFIED"] as const;
export const pricingPolicySchema = z.object({
  taxRate: z.string().regex(/^(?:0(?:\.\d{1,6})?|1(?:\.0{1,6})?)$/),
  lineScale: z.coerce.number().int().min(0).max(2), taxScale: z.coerce.number().int().min(0).max(2),
  lineRounding: z.enum(["HALF_UP", "HALF_EVEN", "DOWN", "UP"]), taxRounding: z.enum(["HALF_UP", "HALF_EVEN", "DOWN", "UP"]),
  taxableCostTypes: z.array(z.enum(costTypes)).max(4).refine(rows => new Set(rows).size === rows.length),
  reason: z.string().trim().min(5).max(500),
}).strict();
export type PricingPolicy = z.infer<typeof pricingPolicySchema>;
export type QuotationInput = z.infer<typeof quotationInputSchema>;
type Line = { key: string; description: string; quantity: string; unitPrice: string; rawAmount: string; costType: string; period: "initial" | "monthly" | "annual"; payable: boolean; amount: string | null };
const roundings = { HALF_UP: Decimal.ROUND_HALF_UP, HALF_EVEN: Decimal.ROUND_HALF_EVEN, DOWN: Decimal.ROUND_DOWN, UP: Decimal.ROUND_UP };
const fieldRules: Record<string, { type: string; multiplier?: string; period?: "monthly" | "annual"; payable?: boolean }> = {
  main_fee: { type: "CAPEX" }, coordination_fee: { type: "CAPEX" }, engineer_sign_fee: { type: "CAPEX" },
  circuit_activation_fee: { type: "CAPEX", multiplier: "circuitCount" }, ot_fee_per_night: { type: "CAPEX", multiplier: "otNights" },
  insurance_fee: { type: "CAPEX" }, customer_fee: { type: "CAPEX" }, damage_deposit: { type: "DEPOSIT", payable: false },
  contract_deposit: { type: "DEPOSIT" }, monthly_fee: { type: "OPEX", period: "monthly" }, annual_fee: { type: "OPEX", period: "annual" },
};
const fieldLabels: Record<string, string> = { main_fee: "ค่าธรรมเนียมอาคาร", coordination_fee: "ค่าประสานงาน", engineer_sign_fee: "ค่าวิศวกรลงนาม", circuit_activation_fee: "ค่าเปิดวงจร", ot_fee_per_night: "ค่าดำเนินงานนอกเวลา", insurance_fee: "ค่าประกัน", customer_fee: "ค่าใช้จ่ายต่อลูกค้า", damage_deposit: "เงินประกันติดตั้ง", contract_deposit: "ค่ามัดจำสัญญา", monthly_fee: "ค่าบริการรายเดือน", annual_fee: "ค่าบริการรายปี" };
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
function number(value: unknown) {
  const text = String(value ?? "").trim();
  if (!/^\d{1,16}(?:\.\d{1,8})?$/.test(text)) throw Error("ค่าต้นทุนหรือปริมาณไม่ครบหรือไม่ใช่ตัวเลข กรุณาตรวจเงื่อนไขอาคาร");
  return new D(text);
}

/** Frozen source registry + exact decimals; policy is deliberately separate from the source's defaults. */
export function calculateBuildingQuotation(conditions: Record<string, unknown>, fees: StoredEditorFee[], rawInput: unknown, rawPolicy?: unknown) {
  const input = quotationInputSchema.parse(rawInput), policy = rawPolicy ? pricingPolicySchema.parse(rawPolicy) : null;
  const wm = parseFloorInput(input.wmFloor), customer = parseFloorInput(input.customerFloor);
  if (!wm || !customer || Math.abs(wm.numeric) > 10000 || Math.abs(customer.numeric) > 10000) throw Error("ชั้นอาคารไม่ถูกต้อง");
  const allowedWm = parseWmFloors(conditions.wm_point);
  if (allowedWm.length && !allowedWm.some(floor => floor.numeric === wm.numeric)) throw Error("ชั้น WM ไม่ตรงกับเงื่อนไขอาคาร");
  const floorCount = countVerticalFloors(wm.numeric, customer.numeric);
  const installation = { ...source.installation, ...Object.fromEntries(Object.entries(object(conditions.installation_profile ?? conditions.calculation_profile)).filter(([, value]) => value != null && value !== "")) };
  const vertical = number(installation.meters_per_floor).mul(floorCount), distance = vertical.plus(input.horizontal);
  if (number(installation.meters_per_floor).lte(0)) throw Error("ระยะต่อชั้นต้องมากกว่าศูนย์");
  const warnings: string[] = [], issues: string[] = [];
  const review = object(conditions._migration);
  if (review.fee_review_required) issues.push("เงื่อนไขค่าใช้จ่ายอาคารยังรอการตรวจทาน");
  if (conditions.max_horizontal != null && String(conditions.max_horizontal) !== "" && number(conditions.max_horizontal).gt(0) && number(input.horizontal).gt(number(conditions.max_horizontal))) warnings.push("ระยะแนวนอนเกินเงื่อนไขอาคาร ต้องยืนยันกับทีม Permission");
  const lines: Line[] = [];
  function add(key: string, description: string, rate: unknown, quantity: Decimal.Value = 1, costType = "CAPEX", period: Line["period"] = "initial", payable = true) {
    const price = number(rate), qty = number(quantity), amount = price.mul(qty);
    if (amount.isZero()) return;
    lines.push({ key, description, quantity: qty.toFixed(), unitPrice: price.toFixed(), rawAmount: amount.toFixed(), costType, period, payable,
      amount: policy ? amount.toDecimalPlaces(policy.lineScale, roundings[policy.lineRounding]).toFixed(2) : null });
  }
  add("cable", "ค่าสายตามระยะรวม", installation.cable_rate_per_meter, distance);
  add("equipment", "ค่าอุปกรณ์", installation.equipment_cost); add("odf", "ค่า ODF", installation.odf_cost); add("splice", "ค่าเชื่อมสาย", installation.splice_cost);
  const configured = object(conditions.permission_calculation), type = String(conditions.type ?? "").trim().toUpperCase();
  const registry = object((source.formulas as Record<string, unknown>)[type]);
  let profile: Record<string, unknown> | null = null;
  const enabledConfig = configured.enabled !== false ? configured : {};
  if (Object.keys(registry).length && registry.enabled !== false) {
    profile = { ...registry };
    for (const [field, allowedField] of [["horizontal_mode", "allowed_horizontal_modes"], ["horizontal_distance_basis", "allowed_horizontal_distance_bases"], ["shaft_mode", "allowed_shaft_modes"], ["fee_per_meter_basis", "allowed_fee_per_meter_bases"], ["annual_fee_per_meter_basis", "allowed_annual_fee_per_meter_bases"], ["core_rent_mode", "allowed_core_rent_modes"]]) {
      const allowed = Array.isArray(registry[allowedField]) ? registry[allowedField] as string[] : ["none"];
      const mode = String(enabledConfig[field] || registry[field] || "none"); profile[field] = allowed.includes(mode) ? mode : "none";
    }
    for (const field of ["fixed_capex_fields", "refundable_fields", "recurring_fields"]) {
      const allowed = Array.isArray(registry[field]) ? registry[field] as string[] : [];
      profile[field] = Array.isArray(enabledConfig[field]) ? (enabledConfig[field] as string[]).filter(key => allowed.includes(key)) : [];
    }
  } else if (Object.keys(enabledConfig).length) profile = enabledConfig;
  function rate(field: string) {
    const raw = conditions[field], fallback = fees.find(fee => fee.sourceKey === field)?.amount;
    if (raw != null && String(raw).trim() !== "" && /^\d+(?:\.\d+)?$/.test(String(raw))) return raw;
    if (fallback != null) return fallback;
    if (raw != null && String(raw).trim()) issues.push(`ค่า ${field} ต้องตรวจทานก่อนส่งอนุมัติ`);
    return "0"; // Source defines an absent optional fee as no charge, never an invented rate.
  }
  if (profile) {
    const processed = new Set<string>();
    for (const field of ["fixed_capex_fields", "refundable_fields", "recurring_fields"]) for (const key of (Array.isArray(profile[field]) ? profile[field] as string[] : [])) {
      if (processed.has(key)) continue; processed.add(key);
      const rule = fieldRules[key]; if (!rule) throw Error(`ยังไม่รองรับกฎค่าใช้จ่าย ${key}`);
      add(key, fees.find(fee => fee.sourceKey === key)?.label || fieldLabels[key] || "ค่าใช้จ่ายอาคาร", rate(key), rule.multiplier ? input[rule.multiplier as keyof QuotationInput] : 1,
        field === "refundable_fields" ? "DEPOSIT" : field === "recurring_fields" ? "OPEX" : rule.type, rule.period, rule.payable !== false);
    }
    const mode = (field: string, allowed: string[]) => { const value = String(profile![field] || "none"); if (!allowed.includes(value)) throw Error(`ยังไม่รองรับสูตร ${field}`); return value; };
    if (mode("horizontal_mode", ["none", "fixed"]) === "fixed") {
      if (mode("horizontal_distance_basis", ["none", "indoor"]) !== "indoor") throw Error("สูตรระยะสายต้องใช้ระยะภายในอาคาร");
      add("horizontal_fee", "ค่าวางสายทั้งเส้น", rate("horizontal_fee"), distance);
    }
    const shaft = mode("shaft_mode", ["none", "per_floor", "per_meter", "per_time"]);
    if (shaft !== "none") { const key = `shaft_fee_${shaft}`; add(key, "ค่า Shaft", rate(key), shaft === "per_floor" ? floorCount : shaft === "per_meter" ? vertical : input.shaftTimes); }
    if (mode("fee_per_meter_basis", ["none", "indoor"]) === "indoor") add("fee_per_meter", "ค่าธรรมเนียมตามระยะ", rate("fee_per_meter"), distance);
    if (mode("annual_fee_per_meter_basis", ["none", "indoor"]) === "indoor") add("annual_fee_per_meter", "ค่าบริการรายปีตามระยะ", rate("annual_fee_per_meter"), distance, "OPEX", "annual");
    if (mode("core_rent_mode", ["none", "by_contract"]) === "by_contract") {
      const key = `core_rent_per_month_${input.contractYears <= 1 ? 1 : input.contractYears === 2 ? 2 : 3}yr`;
      add(key, "ค่าเช่า Core รายเดือน", conditions[key] == null || conditions[key] === "" ? rate("core_rent_per_month_contract") : rate(key), input.circuitCount, "OPEX", "monthly");
    }
  } else for (const fee of fees.filter(fee => fee.calculationType === "fixed")) {
    if (fee.amount == null) { issues.push(`ไม่พบจำนวนเงิน ${fee.label}`); continue; }
    const qty = fee.sourceKey === "shaft_fee_per_floor" ? floorCount : fee.sourceKey === "horizontal_fee" ? distance : 1;
    if (fee.category === "variable_fee" && !["shaft_fee_per_floor", "horizontal_fee"].includes(fee.sourceKey)) throw Error("ยังไม่รองรับฐานคำนวณค่าใช้จ่ายแปรผันนี้");
    add(fee.sourceKey, fee.label, fee.amount, qty, fee.costType, "initial", fee.payable);
  }
  for (const fee of fees.filter(fee => fee.payable && fee.calculationType === "revenue_share")) {
    if (fee.rate == null || number(fee.rate).gt(100)) throw Error("อัตราส่วนแบ่งรายได้ไม่ถูกต้อง");
    if (!["monthly", "annual"].includes(fee.revenuePeriod ?? "")) throw Error("รอบส่วนแบ่งรายได้ไม่ถูกต้อง");
    const annual = fee.revenuePeriod === "annual", base = annual ? input.annualRevenue : input.monthlyRevenue;
    add(fee.sourceKey, fee.label, number(fee.rate).div(100), base, "OPEX", annual ? "annual" : "monthly");
  }
  if (lines.some(line => line.payable && line.costType === "UNCLASSIFIED")) issues.push("มีค่าใช้จ่ายที่ยังไม่ได้จัดประเภท");
  const initial = lines.filter(line => line.payable && line.period === "initial");
  const subtotal = policy ? initial.reduce((sum, line) => sum.plus(line.amount!), new D(0)) : null;
  const taxable = policy ? initial.filter(line => policy.taxableCostTypes.includes(line.costType as typeof costTypes[number])).reduce((sum, line) => sum.plus(line.amount!), new D(0)) : null;
  const tax = policy ? taxable!.mul(policy.taxRate).toDecimalPlaces(policy.taxScale, roundings[policy.taxRounding]) : null;
  const total = subtotal?.plus(tax!);
  if (total?.gte("10000000000000000")) throw Error("ยอดเงินเกินขอบเขตที่ระบบรองรับ");
  return { sourceVersion: source.version, sourceAppSha256: source.sourceAppSha256, input, floorCount, vertical: vertical.toFixed(), distance: distance.toFixed(), lines,
    subtotal: subtotal?.toFixed(2) ?? null, tax: tax?.toFixed(2) ?? null, total: total?.toFixed(2) ?? null, warnings, issues, policy };
}
