import "server-only";
import { cache } from "react";
import { getDb } from "@/db";
import { sql } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth";
import { coreModuleSettings as moduleSettings } from "@/db/schema";
export { moduleSettings };
import type { ModuleManifest } from "./module-contract";
import { effectiveModuleEnabled } from "./module-lifecycle-contract";


export const readModuleSettings = cache(async () => {
  if (!process.env.DATABASE_URL) return { available: false, rows: [] as typeof moduleSettings.$inferSelect[] };
  try {
    const user = await getCurrentUser();
    if (!user || user.mustChangePassword) return { available: true, rows: [] as typeof moduleSettings.$inferSelect[] };
    return { available: true, rows: await getDb().transaction(async tx => {
      await tx.execute(sql`select set_config('app.user_id',${user.id},true)`);
      return tx.select().from(moduleSettings);
    }) };
  }
  catch (error) {
    const cause = error as { code?: string; cause?: { code?: string } };
    // Backward compatible before this additive migration; other failures fail closed.
    if ((cause.code ?? cause.cause?.code) === "42P01") return { available: false, rows: [] as typeof moduleSettings.$inferSelect[] };
    throw new Error("Module lifecycle state unavailable");
  }
});
export async function moduleEnabled(module: ModuleManifest, isPlatformAdmin = false) {
  try { const settings = await readModuleSettings(); return effectiveModuleEnabled(module, settings.rows.find(row => row.moduleId === module.id)?.enabled, isPlatformAdmin); }
  catch { return false; }
}
