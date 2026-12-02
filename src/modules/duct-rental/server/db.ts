import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as coreSchema from "@/db/schema";
import type { Database } from "@/db";
import { databaseSslOptions } from "@/lib/database-ssl.mjs";
import { getDb } from "@/db";

export type DuctReadSource = "legacy" | "main" | "shadow";
export type DuctWriteTarget = "legacy" | "main";
export type DuctRentalPoolConfig = { readSource: DuctReadSource; writeTarget: DuctWriteTarget; dualWrite: boolean };

const state = globalThis as typeof globalThis & { ductRentalSql?: Partial<Record<"legacy" | "shadow", ReturnType<typeof postgres>>> };

/** Parse the rollout contract without connecting to a database. Invalid values fail closed. */
export function resolveDuctRentalPoolConfig(env: Record<string, string | undefined> = process.env): DuctRentalPoolConfig {
  const readSource = env.DUCT_RENTAL_READ_SOURCE ?? "legacy";
  const writeTarget = env.DUCT_RENTAL_WRITE_TARGET ?? "legacy";
  const dualWrite = env.DUCT_RENTAL_DUAL_WRITE === undefined ? false : env.DUCT_RENTAL_DUAL_WRITE === "true";
  if (!["legacy", "main", "shadow"].includes(readSource)) throw new Error(`Invalid DUCT_RENTAL_READ_SOURCE: ${readSource}`);
  if (!["legacy", "main"].includes(writeTarget)) throw new Error(`Invalid DUCT_RENTAL_WRITE_TARGET: ${writeTarget}`);
  if (env.DUCT_RENTAL_DUAL_WRITE !== undefined && !["true", "false"].includes(env.DUCT_RENTAL_DUAL_WRITE)) throw new Error(`Invalid DUCT_RENTAL_DUAL_WRITE: ${env.DUCT_RENTAL_DUAL_WRITE}`);
  return { readSource: readSource as DuctReadSource, writeTarget: writeTarget as DuctWriteTarget, dualWrite };
}

export function resolveDuctRentalPoolUrl(source: DuctReadSource | DuctWriteTarget, env: Record<string, string | undefined> = process.env): string | undefined {
  if (source === "main") {
    if (!env.DATABASE_URL) throw new Error("DATABASE_URL is required for duct main runtime");
    if (env.DATABASE_URL === env.DATABASE_URL_MIGRATE) throw new Error("DATABASE_URL must not use DATABASE_URL_MIGRATE");
    return env.DATABASE_URL;
  }
  const name = source === "legacy" ? "DUCT_RENTAL_DATABASE_URL" : "DUCT_RENTAL_SHADOW_DATABASE_URL";
  const url = env[name];
  if (!url) throw new Error(`${name} is required for duct runtime`);
  if (url === env.DATABASE_URL_MIGRATE) throw new Error(`${name} must not use DATABASE_URL_MIGRATE`);
  return url;
}

function getDuctRentalDbForSource(source: "legacy" | "shadow", fixtureRequestId?: string): Database {
  const url = resolveDuctRentalPoolUrl(source, process.env)!;
  state.ductRentalSql ??= {};
  state.ductRentalSql[source] ??= postgres(url, { ...databaseSslOptions(), max: process.env.NODE_ENV === "production" ? 8 : 3, idle_timeout: 20, connect_timeout: 10, prepare: false });
  const fixtureMetrics = process.env.DUCT_RENTAL_FIXTURE_METRICS === "1" && new URL(url).pathname === "/permission_next_duct_rental_test" && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
  return drizzle(state.ductRentalSql[source]!, { schema: coreSchema, logger: fixtureMetrics ? { logQuery(query: string) {
    console.log(JSON.stringify({ event: "duct_fixture_query", trace: fixtureRequestId ?? "change-stream", time: Date.now(), kind: query.trim().split(/\s/, 1)[0].toLowerCase(), queue: query.includes("duct_rental_phase_permission"), count: query.includes("count(*)"), search: query.includes("strpos"), pipeline: query.includes("group by") }));
  } } : undefined });
}
// Reads and writes intentionally have separate selectors so a future rollout can
// stage read-main before write-main without silently changing the legacy default.
export function getDuctRentalReadDb(fixtureRequestId?: string): Database {
  const source = resolveDuctRentalPoolConfig().readSource;
  return source === "main" ? getDb() : getDuctRentalDbForSource(source, fixtureRequestId);
}
export function getDuctRentalWriteDb(fixtureRequestId?: string): Database {
  const target = resolveDuctRentalPoolConfig().writeTarget;
  return target === "main" ? getDb() : getDuctRentalDbForSource("legacy", fixtureRequestId);
}
// Backwards-compatible mutation name: existing transaction callers use the write target.
export function getDuctRentalDb(fixtureRequestId?: string): Database { return getDuctRentalWriteDb(fixtureRequestId); }
export async function listenDuctRentalChanges(callback: () => void) {
  const source = resolveDuctRentalPoolConfig().readSource;
  if (source === "main") return getDuctRentalReadDb().$client.listen("duct_rental_changed", callback);
  getDuctRentalReadDb(); return state.ductRentalSql![source]!.listen("duct_rental_changed", callback);
}
