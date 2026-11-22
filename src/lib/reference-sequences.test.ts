import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/0083_reference_sequences.sql", "utf8");

describe("human-readable reference sequences", () => {
  it("allocates year-scoped, zero-padded references atomically", () => {
    expect(migration).toContain("CREATE TABLE public.reference_sequences");
    expect(migration).toContain("PRIMARY KEY (kind, reference_year)");
    expect(migration).toContain("INSERT INTO public.reference_sequences");
    expect(migration).toContain("ON CONFLICT (kind, reference_year) DO UPDATE");
    expect(migration).toContain("lpad(next_value::text, 6, '0')");
    expect(migration).toMatch(/BLD[\s\S]*PN[\s\S]*RQ/);
  });

  it.each([
    ["src/lib/building-editor-server.ts", "next_reference('building')"],
    ["src/lib/quotation-server.ts", "next_reference('quotation')"],
    ["src/modules/duct-rental/server/requests.ts", "next_reference('duct_request')"],
  ])("uses the database allocator in %s", (path, call) => {
    expect(readFileSync(path, "utf8")).toContain(call);
  });
});
