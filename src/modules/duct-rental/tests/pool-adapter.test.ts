import { afterEach, describe, expect, it } from "vitest";
import { getDuctRentalReadDb, getDuctRentalWriteDb, resolveDuctRentalPoolConfig, resolveDuctRentalPoolUrl } from "../server/db";
import { hasDuctRentalIdentity } from "../server/identity";

const originalDatabaseUrl = process.env.DATABASE_URL;
const originalMigrateUrl = process.env.DATABASE_URL_MIGRATE;

afterEach(() => {
  delete process.env.DUCT_RENTAL_READ_SOURCE;
  delete process.env.DUCT_RENTAL_WRITE_TARGET;
  delete process.env.DUCT_RENTAL_DUAL_WRITE;
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalMigrateUrl === undefined) delete process.env.DATABASE_URL_MIGRATE;
  else process.env.DATABASE_URL_MIGRATE = originalMigrateUrl;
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

  it("rejects a migrate credential before creating the main read pool", () => {
    process.env.DUCT_RENTAL_READ_SOURCE = "main";
    process.env.DATABASE_URL = "postgresql://operator.invalid/db";
    process.env.DATABASE_URL_MIGRATE = process.env.DATABASE_URL;

    expect(() => getDuctRentalReadDb()).toThrow("DATABASE_URL_MIGRATE");
  });

  it("rejects a migrate credential before creating the main write pool", () => {
    process.env.DUCT_RENTAL_WRITE_TARGET = "main";
    process.env.DATABASE_URL = "postgresql://operator.invalid/db";
    process.env.DATABASE_URL_MIGRATE = process.env.DATABASE_URL;

    expect(() => getDuctRentalWriteDb()).toThrow("DATABASE_URL_MIGRATE");
  });

  it("rejects the migrate credential on the main identity path", async () => {
    process.env.DUCT_RENTAL_READ_SOURCE = "main";
    process.env.DATABASE_URL = "postgresql://operator.invalid/db";
    process.env.DATABASE_URL_MIGRATE = process.env.DATABASE_URL;

    await expect(hasDuctRentalIdentity("actor-1")).rejects.toThrow("DATABASE_URL_MIGRATE");
  });

  it("allows a distinct runtime credential on the main pool", () => {
    process.env.DUCT_RENTAL_READ_SOURCE = "main";
    process.env.DUCT_RENTAL_WRITE_TARGET = "main";
    process.env.DATABASE_URL = "postgresql://runtime.invalid/db";
    process.env.DATABASE_URL_MIGRATE = "postgresql://operator.invalid/db";

    expect(getDuctRentalReadDb()).toBeDefined();
    expect(getDuctRentalWriteDb()).toBeDefined();
  });
});
