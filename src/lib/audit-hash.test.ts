import { afterEach, describe, expect, it, vi } from "vitest";
import { assertAuditHashSecretConfigured, createAuditHash } from "@/lib/audit-hash";

const event = {
  actorId: "00000000-0000-4000-8000-000000000001",
  moduleId: "core",
  action: "user.update",
  entityType: "profile",
  entityId: "00000000-0000-4000-8000-000000000002",
  requestId: "request-1",
  before: { status: "inactive" },
  after: { status: "active" },
  metadata: { source: "admin", changes: { status: "active", displayName: "สมชาย" } },
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("audit event HMAC", () => {
  it("throws in production when the audit secret is missing", () => {
    expect(() => assertAuditHashSecretConfigured("", "production")).toThrow("AUDIT_HASH_SECRET");
  });

  it("throws in production when the audit secret is too short", () => {
    expect(() => assertAuditHashSecretConfigured("too-short", "production")).toThrow("at least 32 characters");
  });

  it("continues outside production and warns only once when the audit secret is missing", async () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.resetModules();
    const freshAuditHash = await import("@/lib/audit-hash");

    expect(() => freshAuditHash.assertAuditHashSecretConfigured("", "development")).not.toThrow();
    expect(warning).toHaveBeenCalledTimes(1);
    warning.mockRestore();
  });

  it("accepts a valid production audit secret", () => {
    expect(() => assertAuditHashSecretConfigured("x".repeat(32), "production")).not.toThrow();
  });

  it("returns a stable hash for identical canonical events", () => {
    vi.stubEnv("AUDIT_HASH_SECRET", "a-long-random-test-secret-that-is-not-production");

    expect(createAuditHash(event)).toBe(createAuditHash({ ...event, metadata: { changes: { displayName: "สมชาย", status: "active" }, source: "admin" } }));
  });

  it("changes the hash when any canonical field changes", () => {
    vi.stubEnv("AUDIT_HASH_SECRET", "a-long-random-test-secret-that-is-not-production");
    const original = createAuditHash(event);

    for (const changed of [
      { ...event, actorId: `${event.actorId.slice(0, -1)}3` },
      { ...event, moduleId: "work" },
      { ...event, action: "user.delete" },
      { ...event, entityType: "team" },
      { ...event, entityId: `${event.entityId.slice(0, -1)}4` },
      { ...event, requestId: "request-2" },
      { ...event, before: { status: "locked" } },
      { ...event, after: { status: "inactive" } },
      { ...event, metadata: { ...event.metadata, source: "api" } },
    ]) expect(createAuditHash(changed)).not.toBe(original);
  });

  it("returns null when AUDIT_HASH_SECRET is absent", () => {
    vi.stubEnv("AUDIT_HASH_SECRET", "");

    expect(createAuditHash(event)).toBeNull();
  });
});
