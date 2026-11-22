import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sql = () => readFileSync(join(process.cwd(), "supabase/migrations/0084_pending_audit_idempotency.sql"), "utf8").toLowerCase();

describe("0084 pending audit idempotency migration", () => {
  it("deduplicates request IDs with a full unique index", () => {
    expect(sql()).toContain("create unique index if not exists pending_audit_logs_request_id_uidx");
    expect(sql()).toContain("on public.pending_audit_logs(request_id)");
    expect(sql()).not.toContain("where resolved_at is null");
  });

  it("documents daily cleanup and provides the cleanup index", () => {
    expect(sql()).toContain("cleanup interval: every 24 hours");
    expect(sql()).toContain("pending_audit_logs_cleanup_idx");
    expect(sql()).toContain("resolved_at, created_at");
  });
});
