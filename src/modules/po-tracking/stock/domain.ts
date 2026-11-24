import Decimal from "decimal.js";
import { z } from "zod";

export const stockUnits = ["PC", "M", "EA", "SET", "BD"] as const;
export type StockUnit = typeof stockUnits[number];
export const stockListQuerySchema = z.object({
  q: z.string().trim().max(120).default(""), plant: z.string().max(40).default(""), sloc: z.string().max(40).default(""),
  materialGroup: z.string().max(80).default(""), unit: z.union([z.enum(stockUnits), z.literal("")]).default(""),
  page: z.coerce.number().int().min(1).default(1),
});
export type StockListQuery = z.infer<typeof stockListQuerySchema>;
export type StockAggregateInput = { materialCode: string; unit: string; plant: string; sloc: string; unrestrictedQty: string | null };

export function aggregateStock(rows: StockAggregateInput[]) {
  const groups = new Map<string, { materialCode: string; unit: string; quantity: string | null; locations: Set<string> }>();
  for (const row of rows) {
    const key = JSON.stringify([row.materialCode, row.unit]);
    const group = groups.get(key) ?? { materialCode: row.materialCode, unit: row.unit, quantity: null, locations: new Set<string>() };
    if (row.unrestrictedQty !== null) group.quantity = new Decimal(group.quantity ?? 0).plus(row.unrestrictedQty).toString();
    group.locations.add(JSON.stringify([row.plant, row.sloc]));
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.materialCode.localeCompare(b.materialCode) || a.unit.localeCompare(b.unit)).map(({ locations, ...group }) => ({ ...group, locationCount: locations.size }));
}

type MatchablePo = { materialCode: string; unit: string; outstandingQty: string | null };
export function matchOutstandingPo(stock: { materialCode: string; unit: string }, lines: MatchablePo[]) {
  if (!(stockUnits as readonly string[]).includes(stock.unit) || stock.unit === "BD") return [];
  return lines.filter((line) => line.materialCode === stock.materialCode && line.unit === stock.unit && line.outstandingQty !== null && new Decimal(line.outstandingQty).gt(0));
}

export function formatStockQty(value: string | null) {
  if (value === null) return "—";
  const [whole, fraction = ""] = new Decimal(value).toFixed(4).replace(/\.?0+$/, "").split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${fraction ? `.${fraction}` : ""}`;
}
