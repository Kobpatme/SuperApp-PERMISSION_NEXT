import { config } from "dotenv";
import { spawnSync } from "node:child_process";
import postgres from "postgres";

config({ path: ".env.local" });
const databaseName = "permission_next_admin_delete_test";
const sourceUrl = process.env.DATABASE_URL_MIGRATE;
if (!sourceUrl) throw new Error("DATABASE_URL_MIGRATE is required; no database connection attempted.");
const adminUrl = new URL(sourceUrl);
if (adminUrl.pathname.slice(1) === "permission_superapp_staging_20261104_1157") throw new Error("Refusing to use the protected staging database.");
adminUrl.pathname = "/postgres";
const targetUrl = new URL(sourceUrl);
targetUrl.pathname = `/${databaseName}`;
const admin = postgres(adminUrl.href, { max: 1, prepare: false });
try {
  try {
    await admin.unsafe(`create database ${databaseName}`);
    process.stdout.write(`created disposable database ${databaseName}\n`);
  } catch (error) {
    if (error.code !== "42P04") throw error;
    process.stdout.write(`using disposable database ${databaseName}\n`);
  }
} finally { await admin.end(); }
const migration = spawnSync(process.execPath, ["scripts/migrate-postgres.mjs"], {
  stdio: "inherit", env: { ...process.env, DATABASE_URL_MIGRATE: targetUrl.href },
});
if (migration.status !== 0) process.exit(migration.status ?? 1);
const cleanup = postgres(adminUrl.href, { max: 1, prepare: false });
await cleanup`revoke car_booking_test_runtime from permission_core_app`;
await cleanup.end();
const inventory = spawnSync(process.execPath, ["scripts/check-db-privilege-inventory.mjs", "--live"], {
  stdio: "inherit", env: { ...process.env, DATABASE_URL: targetUrl.href },
});
if (inventory.status !== 0) process.exit(inventory.status ?? 1);
process.stdout.write(`ready ${targetUrl.href.replace(/:([^:@/]+)@/, ":***@")}\n`);
const appSourceUrl = process.env.DATABASE_URL;
if (!appSourceUrl) throw new Error("DATABASE_URL is required for the app-role integration test.");
const appTargetUrl = new URL(appSourceUrl);
appTargetUrl.pathname = `/${databaseName}`;
if (appTargetUrl.pathname.slice(1) === "permission_superapp_staging_20261104_1157") throw new Error("Refusing to use the protected staging database.");
const test = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "src/lib/permanent-delete.integration.test.ts"], {
  stdio: "inherit", env: { ...process.env, DATABASE_URL_MIGRATE: targetUrl.href, DATABASE_URL: appTargetUrl.href, PERMANENT_DELETE_INTEGRATION: "1" },
});
if (test.status !== 0) process.exit(test.status ?? 1);
