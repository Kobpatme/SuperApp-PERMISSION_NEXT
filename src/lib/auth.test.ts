import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const mocks = vi.hoisted(() => ({
  token: "x".repeat(43) as string | undefined,
  row: undefined as Record<string, unknown> | undefined,
  selectWhere: vi.fn(),
  updateWhere: vi.fn(),
  set: vi.fn(),
  fail: false,
  touchBlocked: false,
  log: vi.fn(),
  cache: vi.fn((fn: unknown) => fn),
}));
vi.mock("server-only", () => ({}));
vi.mock("react", () => ({ cache: mocks.cache }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (mocks.token ? { value: mocks.token } : undefined) }),
}));
vi.mock("@/lib/logger", () => ({ logEvent: mocks.log }));
vi.mock("@/db", () => ({
  getDb: () => {
    const selectLike = () => {
      if (mocks.fail) throw new Error("private_connection_detail");
      const q = {
        from: () => q,
        innerJoin: () => q,
        where: (s: unknown) => { mocks.selectWhere(s); return q; },
        limit: async () => (mocks.row ? [mocks.row] : []),
      };
      return q;
    };
    return {
      select: selectLike,
      execute: async () => {
        if (mocks.fail) throw new Error("private_connection_detail");
        return mocks.row ? [mocks.row] : [];
      },
      update: () => ({
        set: (s: unknown) => {
          mocks.set(s);
          return {
            where: async (s: unknown) => {
              mocks.updateWhere(s);
              return mocks.touchBlocked ? [] : [mocks.row];
            },
          };
        },
      }),
      transaction: async (run: (tx: unknown) => Promise<unknown>) =>
        run({
          select: selectLike,
          execute: async () => {
            if (mocks.fail) throw new Error("private_connection_detail");
            return mocks.row ? [mocks.row] : [];
          },
          update: () => ({
            set: (s: unknown) => {
              mocks.set(s);
              return {
                where: async (s: unknown) => {
                  mocks.updateWhere(s);
                  return mocks.touchBlocked ? [] : [mocks.row];
                },
              };
            },
          }),
        }),
    };
  },
}));
import { getCurrentUser, getSessionFailureReason } from "./auth";

const now = new Date("2026-10-03T12:00:00Z");
const activityThreshold = new Date(now.getTime() - 60_000);

const sessionRow = (overrides: Record<string, unknown> = {}) => ({
  session_id: "s-1",
  user_id: "fixture-id",
  email: "นักทดสอบ@example.test",
  display_name: "ผู้ใช้ทดสอบ",
  must_change_password: true,
  expires_at: new Date(now.getTime() + 3_600_000),
  last_seen_at: new Date(now.getTime() - 10_000),
  revoked_at: null,
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubEnv("DATABASE_URL", "postgres://fixture/fixture");
  mocks.fail = false;
  mocks.touchBlocked = false;
  mocks.token = "x".repeat(43);
  mocks.row = sessionRow();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("session validation and activity writes", () => {
  it("distinguishes superseded from expired without exposing session metadata", async () => {
    mocks.row = { reason: "superseded" };
    expect(await getSessionFailureReason()).toBe("superseded");
    mocks.row = undefined;
    expect(await getSessionFailureReason()).toBe("expired");
  });

  it("returns expired on DB failure without leaking the error", async () => {
    mocks.fail = true;
    expect(await getSessionFailureReason()).toBe("expired");
    expect(JSON.stringify(mocks.log.mock.calls)).not.toContain("private_connection_detail");
  });

  it("rejects missing or malformed cookies before SQL", async () => {
    for (const token of [undefined, "short"]) {
      mocks.token = token;
      expect(await getCurrentUser()).toBeNull();
      expect(mocks.selectWhere).not.toHaveBeenCalled();
      expect(mocks.set).not.toHaveBeenCalled();
    }
  });

  it("returns the current user from a valid session without setting the identity GUC", async () => {
    const user = await getCurrentUser();
    expect(user).toMatchObject({
      id: "fixture-id",
      email: "นักทดสอบ@example.test",
      mustChangePassword: true,
      user_metadata: { display_name: "ผู้ใช้ทดสอบ" },
    });
    expect(mocks.set).not.toHaveBeenCalled();
    expect(mocks.updateWhere).not.toHaveBeenCalled();
  });

  it("falls back display name from email when profile name is null", async () => {
    mocks.row = sessionRow({ display_name: null });
    const user = await getCurrentUser();
    expect(user!.user_metadata.display_name).toBe("นักทดสอบ");
  });

  it("rejects a missing session row without refreshing the timestamp", async () => {
    mocks.row = undefined;
    expect(await getCurrentUser()).toBeNull();
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("touches an older valid session conditionally inside a transaction with the identity GUC set first", async () => {
    mocks.row!.last_seen_at = new Date(now.getTime() - 65_000);
    const user = await getCurrentUser();
    expect(user).toMatchObject({ id: "fixture-id" });
    expect(mocks.set).toHaveBeenCalledExactlyOnceWith({ lastSeenAt: now });
    const q = new PgDialect().sqlToQuery(mocks.updateWhere.mock.calls[0][0]);
    expect(q.sql).toContain('"revoked_at" is null');
    expect(q.sql).toContain('"expires_at" >');
    expect(q.sql).toContain('"last_seen_at" >');
    expect(q.sql).toContain('"id" =');
    expect(q.params).toContain(activityThreshold.toISOString());
  });

  it("touches sessions when the database driver returns timestamp text", async () => {
    mocks.row!.last_seen_at = new Date(now.getTime() - 65_000).toISOString();
    await expect(getCurrentUser()).resolves.toMatchObject({ id: "fixture-id" });
    expect(mocks.set).toHaveBeenCalledExactlyOnceWith({ lastSeenAt: now });
  });

  it("fails closed when the conditional touch conflicts with a concurrent writer", async () => {
    mocks.row!.last_seen_at = new Date(now.getTime() - 65_000);
    mocks.touchBlocked = true;
    await expect(getCurrentUser()).resolves.toMatchObject({ id: "fixture-id" });
    expect(mocks.set).toHaveBeenCalledTimes(1);
  });

  it("logs only a correlation id and error type when validation fails", async () => {
    mocks.fail = true;
    await expect(getCurrentUser()).rejects.toMatchObject({ name: "SessionUnavailableError" });
    expect(mocks.log).toHaveBeenCalledOnce();
    expect(JSON.stringify(mocks.log.mock.calls)).not.toContain("private_connection_detail");
    expect(JSON.stringify(mocks.log.mock.calls)).toContain("validation_failed");
  });
});
