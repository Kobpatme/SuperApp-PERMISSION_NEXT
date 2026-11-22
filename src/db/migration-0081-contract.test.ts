import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sql = () => readFileSync(join(process.cwd(), "supabase/migrations/0081_audit_csrf_capability_cleanup.sql"), "utf8").toLowerCase();

describe("0081 security cleanup migration", () => {
  it("allows explicit logout tombstones and revokes legacy user_roles access", () => {
    expect(sql()).toContain("'signed_out'");
    expect(sql()).toContain("revoke all privileges on table public.user_roles from permission_core_runtime");
    expect(sql()).toContain("deprecated");
    expect(sql()).not.toContain("drop table public.user_roles");
  });
});
