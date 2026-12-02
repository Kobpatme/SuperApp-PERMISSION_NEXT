import { afterEach, describe, expect, it } from "vitest";
import { resolveDuctRentalPoolConfig, resolveDuctRentalPoolUrl } from "../server/db";

afterEach(() => {
  delete process.env.DUCT_RENTAL_READ_SOURCE;
  delete process.env.DUCT_RENTAL_WRITE_TARGET;
  delete process.env.DUCT_RENTAL_DUAL_WRITE;
});

describe("Duct pool adapter rollout contract", () => {
  it("keeps the legacy read/write pool and disables dual-write by default", () => {
    expect(resolveDuctRentalPoolConfig({})).toEqual({ readSource: "legacy", writeTarget: "legacy", dualWrite: false });
  });

  it("resolves main as an injectable pool selection without opening a database", () => {
    expect(resolveDuctRentalPoolConfig({ DUCT_RENTAL_READ_SOURCE: "main", DUCT_RENTAL_WRITE_TARGET: "main" })).toEqual({ readSource: "main", writeTarget: "main", dualWrite: false });
  });

  it.each([
    ["DUCT_RENTAL_READ_SOURCE", "invalid"],
    ["DUCT_RENTAL_WRITE_TARGET", "shadow"],
    ["DUCT_RENTAL_DUAL_WRITE", "yes"],
  ])("rejects an invalid %s value instead of falling back", (name, value) => {
    expect(() => resolveDuctRentalPoolConfig({ [name]: value })).toThrow(`Invalid ${name}`);
  });

  it("preserves the explicit dual-write setting for a later outbox rollout", () => {
    expect(resolveDuctRentalPoolConfig({ DUCT_RENTAL_DUAL_WRITE: "true" }).dualWrite).toBe(true);
  });

  it("fails closed when a selected pool credential is missing or is the migrate credential", () => {
    expect(() => resolveDuctRentalPoolUrl("shadow", {})).toThrow("DUCT_RENTAL_SHADOW_DATABASE_URL");
    expect(() => resolveDuctRentalPoolUrl("main", { DATABASE_URL_MIGRATE: "postgresql://operator.invalid/db" })).toThrow("DATABASE_URL");
    expect(() => resolveDuctRentalPoolUrl("legacy", { DUCT_RENTAL_DATABASE_URL: "postgresql://operator.invalid/db", DATABASE_URL_MIGRATE: "postgresql://operator.invalid/db" })).toThrow("DATABASE_URL_MIGRATE");
  });
});
