import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("0093 audit hash chain migration", () => {
  it("adds monotonic chain metadata without deleting existing evidence", () => {
    const sql = readFileSync(join(process.cwd(), "supabase/migrations/0093_audit_hash_chain.sql"), "utf8").toLowerCase();
    expect(sql).toContain("add column if not exists sequence integer");
    expect(sql).toContain("add column if not exists prev_hash text");
    expect(sql).toContain("create unique index if not exists audit_logs_sequence_uidx");
    expect(sql).toContain("sequence is not null");
    expect(sql).not.toContain("row_number() over");
    expect(sql).not.toContain("update public.audit_logs");
    expect(sql).not.toContain("delete from");
    expect(sql).not.toContain("drop table");
  });
});
