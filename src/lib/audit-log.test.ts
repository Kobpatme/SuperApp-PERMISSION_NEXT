import { beforeEach, describe, expect, it, vi } from "vitest";
import { auditLogs, pendingAuditLogs } from "@/db/schema";

const mocks = vi.hoisted(() => ({ insert: vi.fn(), values: vi.fn() }));
vi.mock("@/db", () => ({ getDb: () => ({ insert: mocks.insert }) }));

import { writeAuditLogDurably } from "@/lib/audit-log";

const event = { moduleId: "core", action: "auth.login.failure", entityType: "authentication", requestId: "request-1", metadata: { reason: "invalid_credentials" } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DATABASE_URL", "postgres://fixture/fixture");
  mocks.insert.mockImplementation((table: unknown) => ({ values: (value: unknown) => mocks.values(table, value) }));
});

describe("durable audit fallback", () => {
  it("queues the same event when the primary audit insert fails", async () => {
    mocks.values.mockImplementationOnce(() => Promise.reject(new Error("primary unavailable"))).mockResolvedValueOnce(undefined);
    await expect(writeAuditLogDurably(event)).resolves.toBe("pending");
    expect(mocks.values.mock.calls[0][0]).toBe(auditLogs);
    expect(mocks.values.mock.calls[1][0]).toBe(pendingAuditLogs);
    expect(mocks.values.mock.calls[1][1]).toMatchObject({ requestId: "request-1", action: "auth.login.failure", lastError: "primary unavailable" });
  });

  it("does not create a pending row when the primary insert succeeds", async () => {
    mocks.values.mockResolvedValue(undefined);
    await expect(writeAuditLogDurably(event)).resolves.toBe("written");
    expect(mocks.values).toHaveBeenCalledOnce();
  });
});
