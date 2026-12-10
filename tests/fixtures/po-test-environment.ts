import { readFile } from "node:fs/promises";
import { parse } from "dotenv";
export async function poTestEnvironment() {
  const ci = process.env.PO_TEST_DATABASE_URL;
  if (ci) {
    const url = new URL(ci);
    if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/permission_next_po_test") throw new Error("Dedicated loopback PO fixture required");
    // CI fixture has no app env; the audit chain needs a real >=32-char secret or
    // createAuditHash returns null and every chained insert fails.
    if (!process.env.AUDIT_HASH_SECRET) process.env.AUDIT_HASH_SECRET = "po-test-audit-hash-secret-0123456789abcdef";
    return { DATABASE_URL: ci, DATABASE_URL_MIGRATE: ci };
  }
  return parse(await readFile(".env.local", "utf8"));
}
