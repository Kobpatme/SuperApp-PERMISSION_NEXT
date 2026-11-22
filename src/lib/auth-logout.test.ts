import { beforeEach, describe, expect, it, vi } from "vitest";
import { authSessions } from "@/db/schema";

const mocks = vi.hoisted(() => ({
  token: "x".repeat(43) as string | undefined,
  transaction: vi.fn(),
  selectResult: [] as Array<{ id: string; userId: string }>,
  set: vi.fn(),
  where: vi.fn(),
  material: vi.fn(),
  deleted: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("react", () => ({ cache: (fn: unknown) => fn }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => mocks.token ? { value: mocks.token } : undefined, delete: mocks.deleted }) }));
vi.mock("@/lib/material-change", () => ({ runMaterialChange: mocks.material }));
vi.mock("@/db", () => ({ getDb: () => ({ transaction: mocks.transaction }) }));

import { destroySession } from "@/lib/auth";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DATABASE_URL", "postgres://fixture/fixture");
  mocks.selectResult = [{ id: "session-id", userId: "user-id" }];
  const tx = {
    select: () => ({ from: () => ({ where: () => ({ for: async () => mocks.selectResult }) }) }),
    update: (table: unknown) => ({ set: (values: unknown) => { expect(table).toBe(authSessions); mocks.set(values); return { where: (condition: unknown) => { mocks.where(condition); return { returning: async () => [{ id: "session-id" }] }; } }; } }),
  };
  mocks.transaction.mockImplementation(async (work: (value: typeof tx) => Promise<unknown>) => work(tx));
  mocks.material.mockImplementation(async (_change: unknown, mutate: (value: typeof tx) => Promise<unknown>, transaction: typeof tx) => mutate(transaction));
});

describe("logout revocation", () => {
  it("revokes the current session with an explicit reason and transactional audit", async () => {
    await destroySession();
    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.set).toHaveBeenCalledWith({ revokedAt: expect.any(Date), revokedReason: "signed_out" });
    expect(mocks.material).toHaveBeenCalledWith(expect.objectContaining({ audit: expect.objectContaining({ actorId: "user-id", action: "auth.logout", entityId: "session-id", after: { revokedReason: "signed_out" } }) }), expect.any(Function), expect.any(Object));
    expect(mocks.deleted).toHaveBeenCalledWith("pn_session");
  });
});
