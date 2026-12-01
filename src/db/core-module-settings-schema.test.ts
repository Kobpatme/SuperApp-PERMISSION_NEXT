import { readFileSync } from "node:fs";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { coreModuleSettings } from "@/db/schema";

const migration0036 = readFileSync(new URL("../../supabase/migrations/0036_core_module_lifecycle.sql", import.meta.url), "utf8");

describe("core_module_settings Drizzle schema", () => {
  it("matches the 0036 migration columns and nullability", () => {
    expect(migration0036).toContain("create table public.core_module_settings");
    for (const definition of [
      "module_id text primary key",
      "enabled boolean not null",
      "version integer not null default 1",
      "changed_by uuid references public.profiles(id)",
      "updated_at timestamptz not null default now()",
    ]) expect(migration0036).toContain(definition);

    const config = getTableConfig(coreModuleSettings);
    expect(config.name).toBe("core_module_settings");
    expect(config.columns.map((column) => [column.name, column.notNull, column.primary])).toEqual([
      ["module_id", true, true],
      ["enabled", true, false],
      ["version", true, false],
      ["changed_by", false, false],
      ["updated_at", true, false],
    ]);
    expect(config.columns.find((column) => column.name === "version")?.hasDefault).toBe(true);
    expect(config.columns.find((column) => column.name === "updated_at")?.hasDefault).toBe(true);
  });
});
