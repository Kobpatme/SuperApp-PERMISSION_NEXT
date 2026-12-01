import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sql = () => readFileSync(join(process.cwd(), "supabase/migrations/0086_password_history_rls.sql"), "utf8").toLowerCase();

describe("0086 password history RLS migration", () => {
  it("enables RLS only on password_history", () => {
    expect(sql()).toContain("alter table public.password_history enable row level security");
    expect(sql().match(/enable row level security/g)).toHaveLength(1);
    expect(sql()).not.toContain("force row level security");
  });

  it("permits self inserts and self-or-platform-admin reads", () => {
    expect(sql()).toMatch(/create policy password_history_insert_self[\s\S]*?for insert[\s\S]*?with check\s*\(user_id\s*=\s*public\.current_platform_user_id\(\)\)/);
    expect(sql()).toMatch(/create policy password_history_select_self_or_admin[\s\S]*?for select[\s\S]*?using\s*\([\s\S]*?user_id\s*=\s*public\.current_platform_user_id\(\)[\s\S]*?public\.is_platform_admin\(\)[\s\S]*?\)/);
  });

  it("keeps password history append-only and the migration re-runnable", () => {
    expect(sql()).toContain("drop policy if exists password_history_insert_self on public.password_history");
    expect(sql()).toContain("drop policy if exists password_history_select_self_or_admin on public.password_history");
    expect(sql()).not.toMatch(/for\s+(update|delete|all)\b/);
  });
});
