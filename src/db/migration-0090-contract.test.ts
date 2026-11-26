import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationPath = "supabase/migrations/0090_work_positions.sql";

describe("work positions migration 0090 contract", () => {
  it("binds the three work roles to idempotent positions with the expected scopes", () => {
    const sql = readFileSync(migrationPath, "utf8");

    for (const [code, name, roleCode, scopeType] of [
      ["staff", "Staff", "work_staff", "OWN"],
      ["section", "Section", "work_section", "TEAM"],
      ["manager", "Manager", "work_manager", "SELECTED_TEAMS"],
    ]) {
      expect(sql).toContain(`'${code}'`);
      expect(sql).toContain(`'${name}'`);
      expect(sql).toContain(`'${roleCode}'`);
      expect(sql).toContain(`'${scopeType}'`);
    }
    expect(sql.match(/insert\s+into\s+public\.positions/gi)).toHaveLength(3);
    expect(sql.match(/insert\s+into[\s\S]*?select[\s\S]*?from\s+public\.roles[\s\S]*?where\s+code\s*=\s*'work_(?:staff|section|manager)'[\s\S]*?on\s+conflict\s*\(code\)\s+do\s+nothing/gi)).toHaveLength(3);
  });

  it("has no dollar-tag nesting and never writes user or team assignments", () => {
    const sql = readFileSync(migrationPath, "utf8");
    expect(sql).not.toMatch(/\bdo\s+\$/i);
    expect(sql).not.toMatch(/\b(insert|update|delete)\s+(?:into\s+|from\s+)?public\.(profiles|user_teams|user_role_assignments|data_scope_grants|position_selected_teams)\b/i);
  });
});
