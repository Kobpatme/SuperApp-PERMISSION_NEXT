import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { getEnvironmentReadiness } from "@/lib/env";
import { resolveBuildInfo } from "@/lib/build-info";
import generatedBuildInfo from "@/generated/build-info.json";

export const dynamic = "force-dynamic";

let ownershipCheckDone = false;

/**
 * Migration 0077 lets the table owner write a platform_admin assignment without an
 * acting identity, because that is how the seeding migration works. When the *runtime*
 * login is that owner, the guard's "actor asserted" path becomes optional without
 * anyone noticing, so the condition is reported once per process. Diagnostic only: it
 * never changes the health status and never appears in the public body.
 */
async function warnIfRuntimeOwnsAdminTables() {
  if (ownershipCheckDone) return;
  ownershipCheckDone = true;
  try {
    const [row] = await getDb().execute<{ owns_admin_tables: boolean }>(sql`
      select exists (
        select 1 from pg_class c
        where c.relname in ('user_role_assignments', 'roles', 'data_scope_grants')
          and c.relnamespace = 'public'::regnamespace
          and pg_get_userbyid(c.relowner) = current_user
      ) as owns_admin_tables`);
    if (row?.owns_admin_tables) {
      console.warn("Runtime login owns the admin tables (user_role_assignments/roles/data_scope_grants); the platform_admin assignment guard falls back to its owner path. Run the app as a non-owner runtime role.");
    }
  } catch {
    // Health must not fail on a diagnostic query, and driver errors can carry
    // connection details, so nothing from the failure is logged.
  }
}

export async function GET() {
  const readiness = getEnvironmentReadiness();
  let databaseReachable: boolean | null = null;
  if (readiness.database) {
    try {
      await getDb().execute(sql`select 1`);
      databaseReachable = true;
    } catch {
      databaseReachable = false;
    }
  }
  if (databaseReachable) await warnIfRuntimeOwnsAdminTables();
  const ready = readiness.productionReady && databaseReachable !== false;
  return Response.json(
    { status: ready ? "ready" : "degraded", checks: { ...readiness, databaseReachable }, build: resolveBuildInfo(process.env, generatedBuildInfo) },
    { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
