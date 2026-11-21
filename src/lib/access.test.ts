import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getDb: vi.fn(), logEvent: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ getDb: mocks.getDb }));
vi.mock("@/lib/logger", () => ({ logEvent: mocks.logEvent }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn(), getSessionFailureReason: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("react", () => ({ cache: <T,>(fn: T) => fn }));

import { AuthorizationGrantLoadError, loadAuthorizationSubject } from "./access";

const rejectingSelect = () => ({
  from: () => ({
    innerJoin() { return this; },
    where: () => Promise.reject(new Error("database offline")),
  }),
});

describe("authorization grant loading", () => {
  beforeEach(() => { vi.clearAllMocks(); process.env.DATABASE_URL = "postgres://fixture.invalid/test"; mocks.getDb.mockReturnValue({ select: rejectingSelect }); });

  it("throws a typed availability failure instead of silently returning no grants", async () => {
    await expect(loadAuthorizationSubject("00000000-0000-4000-8000-000000000001", "request-123"))
      .rejects.toEqual(expect.objectContaining({ name: "AuthorizationGrantLoadError", requestId: "request-123", userMessage: "โหลดสิทธิ์ไม่สำเร็จ กรุณาลองอีกครั้ง" }));
    expect(mocks.logEvent).toHaveBeenCalledWith("error", "authorization.grants.load_failed", expect.objectContaining({ requestId: "request-123" }));
    expect(AuthorizationGrantLoadError).toBeDefined();
  });
});
