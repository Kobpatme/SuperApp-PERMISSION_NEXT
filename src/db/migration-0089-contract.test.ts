import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = join(process.cwd(), "supabase/migrations");

function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * PostgreSQL dollar quotes toggle on the same `$tag$`: `DO $tag$` opens a block
 * and the next `$tag$` closes it, so embedding a `$$[...]$$` literal inside
 * `DO $$ ... END $$;` terminates the block early and the migration will not
 * parse. Fail any migration that reuses its own opening dollar tag inside the
 * DO body before the matching `END $tag$;`.
 */
function sameTagNestingViolations(
  sql: string,
): Array<{ tag: string; openIndex: number; innerIndex: number }> {
  const violations: Array<{ tag: string; openIndex: number; innerIndex: number }> = [];
  const doOpener = /\bdo\s+\$([\w]*)\$/gi;
  let opener: RegExpExecArray | null;
  while ((opener = doOpener.exec(sql)) !== null) {
    const tag = opener[1];
    const openToken = `$${tag}$`;
    const closerPattern = new RegExp(`\\bend\\s*${escapeRegExp(openToken)}\\s*;`, "gi");
    closerPattern.lastIndex = opener.index;
    const closer = closerPattern.exec(sql);
    if (!closer) continue;
    const body = sql.slice(opener.index + opener[0].length, closer.index);
    const innerToken = new RegExp(escapeRegExp(openToken), "g");
    let inner: RegExpExecArray | null;
    while ((inner = innerToken.exec(body)) !== null) {
      violations.push({
        tag,
        openIndex: opener.index,
        innerIndex: opener.index + openToken.length + inner.index,
      });
    }
  }
  return violations;
}

describe("migration dollar-quote nesting contract", () => {
  it.each(migrationFiles())(
    "does not nest the same dollar-quote tag inside a DO block in %s",
    (file) => {
      const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
      expect(sameTagNestingViolations(sql)).toEqual([]);
    },
  );
});
