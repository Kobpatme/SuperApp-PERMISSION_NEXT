import { beforeEach, describe, expect, it, vi } from "vitest";
import { auditLogs, pendingAuditLogs } from "@/db/schema";

const mocks = vi.hoisted(() => ({ insert: vi.fn(), values: vi.fn(), onConflictDoNothing: vi.fn() }));
vi.mock("@/db", () => ({ getDb: () => ({ insert: mocks.insert }) }));

import { queuePendingAuditLog, writeAuditLog, writeAuditLogDurably, insertAuditLogInTransaction, AuditTransactionCapabilityError } from "@/lib/audit-log";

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
  it("fails closed when a transaction cannot execute the chain lock", async () => {
    const tx = { insert: mocks.insert } as never;
    await expect(insertAuditLogInTransaction(tx, event)).rejects.toMatchObject({ name: "AuditTransactionCapabilityError", code: "AUDIT_TRANSACTION_REQUIRED" });
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(AuditTransactionCapabilityError).toBeDefined();
  });

  it("queues the same event when the primary audit insert fails", async () => {
    mocks.values.mockImplementationOnce(() => Promise.reject(new Error("primary unavailable"))).mockResolvedValueOnce(undefined);
    await expect(writeAuditLogDurably(event)).resolves.toBe("pending");
    expect(mocks.values.mock.calls[0][0]).toBe(auditLogs);
    expect(mocks.values.mock.calls[1][0]).toBe(pendingAuditLogs);
    expect(mocks.values.mock.calls[1][1]).toMatchObject({ requestId: "request-1", action: "auth.login.failure", lastError: "primary unavailable" });
  });

  it("double-queueing the same request id leaves one open pending row", async () => {
    const openRequestIds = new Set<string>();
    mocks.onConflictDoNothing.mockImplementation(async (_result, value: { requestId: string }) => { openRequestIds.add(value.requestId); });

    await queuePendingAuditLog(event, new Error("first failure"));
    await queuePendingAuditLog(event, new Error("retry failure"));

    expect(openRequestIds).toEqual(new Set(["request-1"]));
    expect(mocks.onConflictDoNothing).toHaveBeenCalledTimes(2);
  });

  it("writes a null hash when the audit hash secret is absent", async () => {
    mocks.values.mockResolvedValue(undefined);

    await writeAuditLog(event);

    expect(mocks.values).toHaveBeenCalledWith(auditLogs, expect.objectContaining({ hash: null }));
  });

  it("does not create a pending row when the primary insert succeeds", async () => {
    mocks.values.mockResolvedValue(undefined);
    await expect(writeAuditLogDurably(event)).resolves.toBe("written");
    expect(mocks.values).toHaveBeenCalledOnce();
  });
});
