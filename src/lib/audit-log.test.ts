import { beforeEach, describe, expect, it, vi } from "vitest";
import { auditLogs, pendingAuditLogs } from "@/db/schema";

const mocks = vi.hoisted(() => ({ insert: vi.fn(), values: vi.fn(), onConflictDoNothing: vi.fn() }));
vi.mock("@/db", () => ({ getDb: () => ({ insert: mocks.insert }) }));

import { queuePendingAuditLog, writeAuditLog, writeAuditLogDurably, writeExternalSideEffectAuditLogDurably, insertAuditLogInTransaction, AuditTransactionCapabilityError, AuditChainIntegrityError, AuditDevelopmentActorError } from "@/lib/audit-log";

const event = { moduleId: "core", action: "auth.login.failure", entityType: "authentication", requestId: "request-1", metadata: { reason: "invalid_credentials" } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DATABASE_URL", "postgres://fixture/fixture");
  vi.stubEnv("AUDIT_HASH_SECRET", "");
  mocks.onConflictDoNothing.mockResolvedValue(undefined);
  mocks.insert.mockImplementation((table: unknown) => ({
    values: (value: unknown) => {
      const result = mocks.values(table, value);
      return table === pendingAuditLogs ? { onConflictDoNothing: () => mocks.onConflictDoNothing(result, value) } : result;
    },
  }));
});

describe("durable audit fallback", () => {
  it("rejects development-session actors explicitly in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(writeAuditLog({ ...event, actorId: "development-session" })).rejects.toBeInstanceOf(AuditDevelopmentActorError);
  });
  it("fails closed when a transaction cannot execute the chain lock", async () => {
    const tx = { insert: mocks.insert } as never;
    await expect(insertAuditLogInTransaction(tx, event)).rejects.toMatchObject({ name: "AuditTransactionCapabilityError", code: "AUDIT_TRANSACTION_REQUIRED" });
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(AuditTransactionCapabilityError).toBeDefined();
  });

  it("fails closed instead of queueing a required audit without an external-side-effect policy", async () => {
    await expect(writeAuditLogDurably(event)).rejects.toMatchObject({ code: "AUDIT_TRANSACTION_REQUIRED" });
    expect(mocks.values).not.toHaveBeenCalled();
  });

  it("queues the same event only for an explicitly external side effect", async () => {
    await expect(writeExternalSideEffectAuditLogDurably(event)).resolves.toBe("pending");
    expect(mocks.values).toHaveBeenCalledOnce();
    expect(mocks.values.mock.calls[0][0]).toBe(pendingAuditLogs);
    expect(mocks.values.mock.calls[0][1]).toMatchObject({ requestId: "request-1", action: "auth.login.failure", lastError: "Audit chain writes require a transaction with execute support" });
  });

  it("double-queueing the same request id leaves one open pending row", async () => {
    const openRequestIds = new Set<string>();
    mocks.onConflictDoNothing.mockImplementation(async (_result, value: { requestId: string }) => { openRequestIds.add(value.requestId); });

    await queuePendingAuditLog(event, new Error("first failure"));
    await queuePendingAuditLog(event, new Error("retry failure"));

    expect(openRequestIds).toEqual(new Set(["request-1"]));
    expect(mocks.onConflictDoNothing).toHaveBeenCalledTimes(2);
  });

  it("fails closed when the adapter has no transaction capability", async () => {
    await expect(writeAuditLog(event)).rejects.toMatchObject({ name: "AuditTransactionCapabilityError" });
    expect(mocks.values).not.toHaveBeenCalled();
  });

  it("rejects a malformed previous chain row before inserting", async () => {
    const tx = { execute: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ sequence: null, hash: null }]), insert: mocks.insert } as never;
    await expect(insertAuditLogInTransaction(tx, event)).rejects.toBeInstanceOf(AuditChainIntegrityError);
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("does not create a pending row for a required audit when the adapter is unsupported", async () => {
    await expect(writeAuditLogDurably(event)).rejects.toMatchObject({ code: "AUDIT_TRANSACTION_REQUIRED" });
    expect(mocks.values).not.toHaveBeenCalled();
  });
});
