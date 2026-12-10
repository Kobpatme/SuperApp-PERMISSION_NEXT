import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ account: undefined as undefined | Record<string, unknown>, verify: vi.fn(), audit: vi.fn(), failure: vi.fn(), clear: vi.fn(), session: vi.fn(), limit: vi.fn(), update: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "x".repeat(250) }) }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); } }));
vi.mock("@node-rs/argon2", () => ({ verify: mocks.verify, hash: vi.fn() }));
vi.mock("@/lib/auth", () => ({ createSession: mocks.session, destroySession: vi.fn(), getCurrentUser: vi.fn() }));
vi.mock("@/lib/auth-rate-limit", () => ({ getLoginRateLimit: mocks.limit, recordLoginFailure: mocks.failure, clearLoginRateLimit: mocks.clear, getTrustedClientIp: () => undefined }));
vi.mock("@/lib/audit-log", () => ({ writeAuditLogDurably: mocks.audit }));
vi.mock("@/db", () => ({
  getDb: () => {
    const base = {
      select: () => ({ from: () => ({ innerJoin: () => ({ where: () => ({ limit: async () => mocks.account ? [mocks.account] : [] }) }) }) }),
      execute: async () => (mocks.account ? [mocks.account] : []),
      update: () => ({ set: (values: unknown) => { mocks.update(values); return { where: async () => undefined }; } }),
    };
    return {
      ...base,
      transaction: async (run: (tx: unknown) => Promise<unknown>) => run(base),
    };
  },
}));
import { loginAction } from "./actions";
import { changePasswordAction } from "./actions";

function form() { const data = new FormData(); data.set("email", "fixture@example.test"); data.set("password", "FixtureWrong123!"); data.set("next", "/work"); return data; }
beforeEach(() => {
  vi.useRealTimers(); vi.clearAllMocks(); vi.stubEnv("DATABASE_URL", "postgres://fixture/fixture"); vi.stubEnv("APP_AUTH_AUDIT_SECRET", "fixture-auth-audit-secret"); mocks.account = undefined;
  mocks.limit.mockResolvedValue({ blocked: false, retryAfterSeconds: 0 }); mocks.verify.mockResolvedValue(false);
});
describe("login security branches", () => {
  it("verifies a dummy hash and audits unknown accounts with a secret-keyed HMAC without storing stranger PII", async () => {
    const result = await loginAction({}, form());
    expect(result.error).toBe("อีเมลหรือรหัสผ่านไม่ถูกต้อง หรือบัญชียังไม่พร้อมใช้งาน");
    expect(mocks.verify).toHaveBeenCalledOnce(); expect(mocks.verify.mock.calls[0][0]).toMatch(/^\$argon2id/);
    expect(mocks.failure).toHaveBeenCalledOnce();
    const event = mocks.audit.mock.calls[0][0];
    expect(event.metadata).toMatchObject({ reason: "invalid_credentials", attemptedEmailHash: expect.stringMatching(/^[a-f0-9]{24,}$/), userAgent: "x".repeat(200) });
    const firstHash = event.metadata.attemptedEmailHash;
    vi.stubEnv("APP_AUTH_AUDIT_SECRET", "different-fixture-auth-audit-secret");
    await loginAction({}, form());
    expect(mocks.audit.mock.calls[1][0].metadata.attemptedEmailHash).not.toBe(firstHash);
    expect(event.metadata).not.toHaveProperty("email");
    expect(JSON.stringify(event)).not.toContain("fixture@example.test");
    expect(JSON.stringify(result)).not.toContain("FixtureWrong123!"); expect(result).not.toHaveProperty("password");
  });
  it.each(["suspended", "locked", "wrong-password"])("keeps generic errors and audit for %s", async (scenario) => {
    mocks.account = { user_id: "fixture-id", status: scenario === "suspended" ? "suspended" : "active", password_hash: "fixture-hash", failed_attempts: 0, locked_until: scenario === "locked" ? new Date(Date.now() + 60000) : null };
    if (scenario === "locked") {
      const result = await loginAction({}, form());
      expect(result.error).toBe("บัญชีถูกล็อกชั่วคราวจากการพยายามเข้าสู่ระบบผิดพลาดหลายครั้ง กรุณาติดต่อผู้ดูแลระบบเพื่อปลดล็อก หรือรอให้การล็อกหมดอายุ");
    } else {
      expect((await loginAction({}, form())).error).toBe("อีเมลหรือรหัสผ่านไม่ถูกต้อง หรือบัญชียังไม่พร้อมใช้งาน");
    }
    expect(mocks.verify).toHaveBeenCalledOnce(); expect(mocks.audit).toHaveBeenCalledOnce(); expect(mocks.session).not.toHaveBeenCalled();
  });
  it("resets an expired lock before counting the new failure", async () => {
    mocks.account = { user_id: "fixture-id", status: "active", password_hash: "fixture-hash", failed_attempts: 5, locked_until: new Date(Date.now() - 1000) };
    await loginAction({}, form()); expect(mocks.update.mock.calls[0][0]).toMatchObject({ failedAttempts: 0, lockedUntil: null });
    expect(mocks.audit.mock.calls[0][0].action).toBe("auth.login.failure");
  });
  it("returns identical limiter feedback for known and unknown emails without looking up accounts", async () => {
    mocks.limit.mockResolvedValue({ blocked: true, retryAfterSeconds: 61 });
    const unknown = await loginAction({}, form());
    mocks.account = { user_id: "fixture-id", status: "active" };
    const known = await loginAction({}, form());
    expect(known).toEqual(unknown); expect(known.error).toContain("2 นาที");
    expect(known.email).toBe("fixture@example.test"); expect(mocks.verify).not.toHaveBeenCalled(); expect(mocks.audit).toHaveBeenCalledTimes(2);
  });
  it("delays rather than rejects when only the global spray bucket is saturated", async () => {
    vi.useFakeTimers();
    mocks.limit.mockResolvedValue({ blocked: false, retryAfterSeconds: 0, progressiveDelaySeconds: 2 });
    const pending = loginAction({}, form());
    await vi.advanceTimersByTimeAsync(1_999);
    expect(mocks.verify).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect((await pending).error).toBe("อีเมลหรือรหัสผ่านไม่ถูกต้อง หรือบัญชียังไม่พร้อมใช้งาน");
    expect(mocks.verify).toHaveBeenCalledOnce();
  });
  it("audits and creates a session before safe redirect", async () => {
    mocks.account = { user_id: "fixture-id", status: "active", password_hash: "fixture-hash", failed_attempts: 0, locked_until: null };
    mocks.verify.mockResolvedValue(true);
    await expect(loginAction({}, form())).rejects.toThrow("REDIRECT:/work");
    expect(mocks.audit.mock.calls[0][0]).toMatchObject({ action: "auth.login.success", actorId: "fixture-id", metadata: { email: "fixture@example.test", reason: "authenticated", userAgent: "x".repeat(200) } });
    expect(mocks.audit.mock.calls[0][0].metadata).not.toHaveProperty("attemptedEmailHash");
    expect(mocks.session).toHaveBeenCalledOnce();
  });
  it.each([false,true])("returns a safe destination after authentication for concurrent animation; password change=%s",async(mustChangePassword)=>{
    mocks.account={user_id:"fixture-id",status:"active",password_hash:"fixture-hash",failed_attempts:0,locked_until:null,must_change_password:mustChangePassword};
    mocks.verify.mockResolvedValue(true);
    const data=form();data.set("navigation","client");data.set("next","//evil.example");
    expect(await loginAction({},data)).toEqual({destination:mustChangePassword?"/change-password":"/"});
    expect(mocks.session).toHaveBeenCalledOnce();expect(mocks.audit.mock.calls[0][0].action).toBe("auth.login.success");
  });
  it("does not return a destination for invalid credentials when client navigation is requested",async()=>{
    const data=form();data.set("navigation","client");
    expect(await loginAction({},data)).not.toHaveProperty("destination");expect(mocks.session).not.toHaveBeenCalled();
  });
});

// Note: Integration tests for changePasswordAction are in separate files
// with proper mock setup due to vi.mock requirements.
