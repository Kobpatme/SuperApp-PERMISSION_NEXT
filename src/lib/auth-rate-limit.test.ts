import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const state = vi.hoisted(() => ({
  rows: new Map<string, { subjectType: string; attempts: number; blockedUntil: Date | null }>(),
}));

vi.mock("@/db", () => ({
  getDb: () => ({
    select: () => ({ from: () => ({ where: async () => [...state.rows.values()] }) }),
    transaction: async (callback: (tx: { execute: (statement: unknown) => Promise<void> }) => Promise<void>) => callback({
      execute: async (statement: unknown) => {
        const query = new PgDialect().sqlToQuery(statement as never);
        const kind = String(query.params[0]);
        const value = String(query.params[1]);
        const maxAttempts = Number(query.params[2]);
        const key = `${kind}:${value}`;
        const current = state.rows.get(key);
        const attempts = (current?.attempts ?? 0) + 1;
        state.rows.set(key, { subjectType: kind, attempts,
          blockedUntil: attempts >= maxAttempts ? new Date(Date.now() + 15 * 60 * 1000) : null });
      },
    }),
    delete: () => ({ where: async () => undefined }),
  }),
}));
vi.mock("@/lib/logger", () => ({ logEvent: vi.fn() }));

import { getLoginRateLimit, getTrustedClientIp, normalizeLoginRateLimitKeys, recordLoginFailure } from "./auth-rate-limit";

const originalDatabaseUrl = process.env.DATABASE_URL;
const originalProxyCount = process.env.TRUSTED_PROXY_COUNT;

beforeEach(() => {
  state.rows.clear();
  process.env.DATABASE_URL = "postgres://test";
});

afterEach(() => {
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalProxyCount === undefined) delete process.env.TRUSTED_PROXY_COUNT;
  else process.env.TRUSTED_PROXY_COUNT = originalProxyCount;
  vi.restoreAllMocks();
});

describe("trusted client IP", () => {
  it("does not trust forwarded headers by default", () => {
    delete process.env.TRUSTED_PROXY_COUNT;
    expect(getTrustedClientIp(new Headers({ "x-forwarded-for": "203.0.113.10" }))).toBeUndefined();
  });

  it("selects the client before the configured proxy chain", () => {
    process.env.TRUSTED_PROXY_COUNT = "1";
    expect(getTrustedClientIp(new Headers({ "x-forwarded-for": "203.0.113.10, 10.0.0.5" }))).toBe("203.0.113.10");
  });

  it("rejects malformed addresses", () => {
    process.env.TRUSTED_PROXY_COUNT = "1";
    expect(getTrustedClientIp(new Headers({ "x-forwarded-for": "not-an-ip, 10.0.0.5" }))).toBeUndefined();
  });
});

describe("global login throttling", () => {
  it("increments and eventually blocks the global bucket when no trusted IP is available and warns once", async () => {
    delete process.env.TRUSTED_PROXY_COUNT;
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const keys = [{ kind: "email" as const, value: "rotating-1@example.test" }];

    for (let attempt = 0; attempt < 19; attempt += 1) {
      await recordLoginFailure([{ kind: "email", value: `rotating-${attempt}@example.test` }]);
    }
    expect((await getLoginRateLimit(keys)).blocked).toBe(false);

    await recordLoginFailure(keys);

    expect((await getLoginRateLimit([{ kind: "email", value: "another@example.test" }])).blocked).toBe(true);
    expect(state.rows.get("ip:__global_login__")?.attempts).toBe(20);
    expect(warning).toHaveBeenCalledTimes(1);
  });

  it("uses the trusted per-IP key without adding the coarse fallback bucket", () => {
    process.env.TRUSTED_PROXY_COUNT = "1";
    expect(normalizeLoginRateLimitKeys([
      { kind: "email", value: "user@example.test" },
      { kind: "ip", value: "203.0.113.10" },
    ])).toEqual([
      { kind: "email", value: "user@example.test" },
      { kind: "ip", value: "203.0.113.10" },
    ]);
  });
});
