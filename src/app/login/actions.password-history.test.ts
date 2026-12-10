import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const mocks = vi.hoisted(() => ({
  order: [] as string[],
  verify: vi.fn(),
  hash: vi.fn(),
  createSession: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); } }));
vi.mock("@node-rs/argon2", () => ({ verify: mocks.verify, hash: mocks.hash }));
vi.mock("@/lib/auth", () => ({
  createSession: mocks.createSession,
  destroySession: vi.fn(),
  getCurrentUser: async () => ({ id: "user-id", email: "user@example.test", user_metadata: { display_name: "User" } }),
  getSessionFailureReason: vi.fn(),
}));
vi.mock("@/lib/auth-session-service", () => ({ revokeUserSessions: vi.fn() }));
vi.mock("@/lib/auth-rate-limit", () => ({}));
vi.mock("@/lib/audit-log", () => ({}));
vi.mock("@/lib/logger", () => ({ logEvent: vi.fn() }));
vi.mock("@/lib/password-policy", () => ({ validatePassword: () => ({ ok: true }) }));
vi.mock("@/lib/material-change", () => ({
  runMaterialChange: async (_change: unknown, mutate: (tx: unknown) => Promise<unknown>) => mutate({
    execute: async (statement: unknown) => {
      const query = new PgDialect().sqlToQuery(statement as never);
      if (query.sql.includes("set_config('app.user_id'")) {
        expect(query.params).toContain("user-id");
        mocks.order.push("guc");
        return [];
      }
      mocks.order.push("credential");
      return [{ user_id: "user-id", password_hash: "current-hash" }];
    },
    select: () => ({ from: () => ({ where: async () => { mocks.order.push("history"); return []; } }) }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
    insert: () => ({ values: async () => undefined }),
  }),
}));
vi.mock("@/db", () => ({ getDb: () => ({
  select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ userId: "user-id", passwordHash: "current-hash" }] }) }) }),
}) }));

import { changePasswordAction } from "./actions";

beforeEach(() => {
  mocks.order.length = 0;
  vi.clearAllMocks();
  mocks.verify.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  mocks.hash.mockResolvedValue("new-hash");
});

describe("change password history RLS", () => {
  it("sets app.user_id before selecting password history in the mutation transaction", async () => {
    const form = new FormData();
    form.set("currentPassword", "Current123!");
    form.set("password", "NewPassword123!");
    form.set("confirm", "NewPassword123!");

    await expect(changePasswordAction({}, form)).rejects.toThrow("REDIRECT:/");

    expect(mocks.order).toEqual(["guc", "credential", "history"]);
    expect(mocks.createSession).toHaveBeenCalledWith("user-id");
  });
});
