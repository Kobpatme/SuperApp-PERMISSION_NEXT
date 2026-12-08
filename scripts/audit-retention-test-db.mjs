import { config } from "dotenv";
import { spawnSync } from "node:child_process";
import postgres from "postgres";

config({ path: ".env.local" }); config();
const source = process.env.DATABASE_URL_MIGRATE;
const appSource = process.env.DATABASE_URL;
if (!source || !appSource) throw new Error("Both database URLs are required; no connection attempted.");
const targetName = `permission_next_audit_retention_${Date.now()}`;
const adminUrl = new URL(source); adminUrl.pathname = "/postgres";
const targetUrl = new URL(source); targetUrl.pathname = `/${targetName}`;
const appUrl = new URL(appSource); appUrl.pathname = `/${targetName}`;
if (targetUrl.pathname.slice(1) !== targetName || appUrl.pathname.slice(1) !== targetName) throw new Error("Refusing non-disposable database URL.");
const admin = postgres(adminUrl.href, { max: 1, prepare: false });
try {
  try { await admin.unsafe(`create database ${targetName}`); }
  catch (error) { if (error.code !== "42P04") throw error; }
} finally { await admin.end(); }
const migration = spawnSync(process.execPath, ["scripts/migrate-postgres.mjs"], { stdio: "inherit", env: { ...process.env, DATABASE_URL_MIGRATE: targetUrl.href } });
if (migration.status !== 0) process.exit(migration.status ?? 1);
const test = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "src/lib/audit-retention.integration.test.ts"], {
  stdio: "inherit", env: { ...process.env, DATABASE_URL_MIGRATE: targetUrl.href, DATABASE_URL: appUrl.href, AUDIT_RETENTION_INTEGRATION: "1" },
});
process.exitCode = test.status ?? 1;
