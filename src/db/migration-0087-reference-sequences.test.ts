import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const migration = () =>
  readFileSync(join(process.cwd(), "supabase/migrations/0087_next_reference_ambiguity_fix.sql"), "utf8");

function functionBody(sql: string) {
  const match = sql.match(
    /create\s+or\s+replace\s+function\s+public\.next_reference\s*\(requested_kind\s+text\)[\s\S]*?as\s+\$\$([\s\S]*?)\$\$\s*;/i,
  );
  expect(match, "next_reference function body").not.toBeNull();
  return match![1];
}

describe("0087 next_reference ambiguity fix", () => {
  it("replaces the hardened function without changing its contract", () => {
    const sql = migration().toLowerCase();

    expect(sql).toMatch(/create\s+or\s+replace\s+function\s+public\.next_reference/);
    expect(sql).toContain("security definer");
    expect(sql).toMatch(/set\s+search_path\s*=\s*pg_catalog,\s*public/);
    expect(sql).toMatch(/when\s+'building'\s+then\s+'bld'/);
    expect(sql).toMatch(/when\s+'quotation'\s+then\s+'pn'/);
    expect(sql).toMatch(/when\s+'duct_request'\s+then\s+'rq'/);
    expect(sql).toContain("errcode = '22023'");
    expect(sql).toContain("errcode = '22003'");
  });

  it("does not declare a variable matching a reference_sequences conflict column", () => {
    const body = functionBody(migration());
    const conflictTarget = body.match(
      /insert\s+into\s+public\.reference_sequences[\s\S]*?on\s+conflict\s*\(([^)]+)\)/i,
    );
    const declarationBlock = body.match(/\bdeclare\b([\s\S]*?)\bbegin\b/i);

    expect(conflictTarget, "reference_sequences ON CONFLICT target").not.toBeNull();
    expect(declarationBlock, "PL/pgSQL declaration block").not.toBeNull();

    const conflictColumns = conflictTarget![1]
      .split(",")
      .map((column) => column.trim().toLowerCase());
    const declaredVariables = Array.from(
      declarationBlock![1].matchAll(/^\s*([a-z_][a-z0-9_]*)\s+[a-z_][a-z0-9_]*(?:\s*:=|\s*;)/gim),
      (match) => match[1].toLowerCase(),
    );

    expect(declaredVariables).not.toContain("reference_year");
    expect(declaredVariables.filter((name) => conflictColumns.includes(name))).toEqual([]);
  });
});
