import postgres from "postgres";
import { purgeExpiredAuditLogs } from "../src/lib/audit-retention.ts";

try {
  const result = await purgeExpiredAuditLogs();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required to read the retention anchor");
  const sql = postgres(databaseUrl, { max: 1, prepare: false });
  try {
    const [anchor] = await sql`select * from public.read_audit_retention_anchor()`;
    process.stdout.write(JSON.stringify({ ...result, anchor: anchor ?? null }) + "\n");
  } finally {
    await sql.end();
  }
} catch (error) {
  process.stderr.write(`Audit retention purge failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
}
