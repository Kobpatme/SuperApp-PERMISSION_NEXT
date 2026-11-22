import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const migration = () => readFileSync(join(process.cwd(), "supabase/migrations/0080_password_history.sql"), "utf8").toLowerCase();

describe("password_history row security", () => {
  it("forces idempotent actor-scoped RLS in the creating migration", () => {
    const sql = migration();
    expect(sql).toContain("alter table public.password_history enable row level security");
    expect(sql).toContain("alter table public.password_history force row level security");
    expect(sql).toContain("drop policy if exists password_history_user_scope on public.password_history");
    expect(sql).toMatch(/create policy password_history_user_scope[\s\S]*?for all[\s\S]*?using\s*\(user_id\s*=\s*nullif\(current_setting\('app\.user_id', true\), ''\)::uuid\)[\s\S]*?with check\s*\(user_id\s*=\s*nullif\(current_setting\('app\.user_id', true\), ''\)::uuid\)/);
  });
});
