"use server";

import { createHmac } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { hash, verify } from "@node-rs/argon2";
import { getDb } from "@/db";
import { localCredentials, passwordHistory } from "@/db/schema";
import { revokeUserSessions } from "@/lib/auth-session-service";
import { createSession, destroySession, getCurrentUser, getSessionFailureReason } from "@/lib/auth";
import { clearLoginRateLimit, getLoginRateLimit, getTrustedClientIp, recordLoginFailure, type LoginRateLimitKey } from "@/lib/auth-rate-limit";
import { writeAuditLogDurably } from "@/lib/audit-log";
import { runMaterialChange } from "@/lib/material-change";
import { validatePassword } from "@/lib/password-policy";
import { safeNextPath } from "@/lib/safe-next-path";
import { copy } from "@/lib/copy";
import { logEvent } from "@/lib/logger";

export type LoginState = { error?: string; email?: string; destination?: string };
const genericLoginError = copy.auth.genericError;
class PasswordPreviouslyUsedError extends Error {}
const dummyPasswordHash = "$argon2id$v=19$m=19456,t=2,p=1$wkwySqmJsieZfznthHo2Qg$d8F9W9AnR5D2cjrarKTUpsdhwyYNsXeC5Zchro3ngaw";

function loginKeys(email: string, ipAddress?: string): LoginRateLimitKey[] {
  return [
    ...(email ? [{ kind: "email" as const, value: email }] : []),
    ...(ipAddress ? [{ kind: "ip" as const, value: ipAddress }] : []),
  ];
}

function unknownAccountAuditHash(email: string) {
  const configuredSecret = process.env.APP_AUTH_AUDIT_SECRET;
  const auditHashSecret = process.env.AUDIT_HASH_SECRET;
  // DATABASE_URL is tolerated only as a local-development fallback; production HMAC keys must be dedicated secrets.
  const developmentFallback = process.env.NODE_ENV === "production" ? undefined : process.env.DATABASE_URL;
  const existingServerSecret = auditHashSecret || developmentFallback;
  if (!configuredSecret && !existingServerSecret) throw new Error("Auth audit HMAC secret is unavailable");
  const key = configuredSecret || createHmac("sha256", existingServerSecret!).update("permission-next:auth-audit:v1").digest();
  return createHmac("sha256", key).update(email, "utf8").digest("hex").slice(0, 32);
}

async function auditLogin(input: { action: string; actorId?: string; requestId: string; reason: string; email: string; ipAddress?: string; userAgent?: string }) {
  const accountIdentity = input.actorId
    ? { email: input.email.slice(0, 320) }
    : { attemptedEmailHash: unknownAccountAuditHash(input.email) };
  await writeAuditLogDurably({
    actorId: input.actorId,
    moduleId: "core",
    action: input.action,
    entityType: "authentication",
    entityId: input.actorId,
    requestId: input.requestId,
    metadata: { reason: input.reason, ...accountIdentity, ipAddress: input.ipAddress || "unknown", userAgent: input.userAgent?.slice(0, 200) || "unknown" },
  });
}

export async function loginAction(_state: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") || "").trim().toLocaleLowerCase("en-US");
  const password = String(form.get("password") || "");
  const next = safeNextPath(String(form.get("next") || ""));
  const requestId = crypto.randomUUID();
  if (!process.env.DATABASE_URL) {
    logEvent("error", "auth.login.unavailable", { requestId, reason: "database_unconfigured" });
    return { email, error: copy.auth.serviceError(requestId) };
  }
  const requestHeaders = await headers();
  const ipAddress = getTrustedClientIp(requestHeaders);
  const userAgent = requestHeaders.get("user-agent") || undefined;
  const keys = loginKeys(email, ipAddress);
  let destination = "/";
  try {
    const rateLimit = await getLoginRateLimit(keys);
    if (rateLimit.blocked) {
      await auditLogin({ action: "auth.login.failure", requestId, reason: "rate_limited", email, ipAddress, userAgent });
      return { email, error: copy.auth.rateLimited(rateLimit.retryAfterSeconds) };
    }
    if (rateLimit.progressiveDelaySeconds > 0) {
      await new Promise((resolve) => setTimeout(resolve, rateLimit.progressiveDelaySeconds * 1000));
    }
    const validEmail = /^\S+@\S+\.\S+$/.test(email);
    const validInput = validEmail && password.length >= 8 && password.length <= 256;
    const [account] = await (getDb().execute(sql`select * from public.auth_credential_by_email(${email}) limit 1`) as Promise<Array<{
      user_id: string; status: string; password_hash: string; must_change_password: boolean;
      failed_attempts: number; locked_until: Date | null;
    }>>);
    const valid = await verify(account?.password_hash || dummyPasswordHash, validInput ? password : "invalid-input");
    if (!account) {
      await recordLoginFailure(keys);
      await auditLogin({ action: "auth.login.failure", requestId, reason: "invalid_credentials", email, ipAddress, userAgent });
      return { email, error: genericLoginError };
    }
    const now = new Date();
    if (account.locked_until && account.locked_until <= now) {
      await getDb().transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.user_id', ${account.user_id}, true)`);
        await tx.update(localCredentials).set({ failedAttempts: 0, lockedUntil: null, updatedAt: now }).where(eq(localCredentials.userId, account.user_id));
      });
      account.failed_attempts = 0;
      account.locked_until = null;
    }
    if (account.status !== "active") {
      await recordLoginFailure(keys);
      await auditLogin({ action: "auth.login.failure", actorId: account.user_id, requestId, reason: "inactive_account", email, ipAddress, userAgent });
      return { email, error: genericLoginError };
    }
    if (account.locked_until && account.locked_until > now) {
      await auditLogin({ action: "auth.login.failure", actorId: account.user_id, requestId, reason: "account_locked", email, ipAddress, userAgent });
      return { email, error: "บัญชีถูกล็อกชั่วคราวจากการพยายามเข้าสู่ระบบผิดพลาดหลายครั้ง กรุณาติดต่อผู้ดูแลระบบเพื่อปลดล็อก หรือรอให้การล็อกหมดอายุ" };
    }
    if (!valid) {
      await getDb().transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.user_id', ${account.user_id}, true)`);
        await tx.update(localCredentials).set({ failedAttempts: sql`${localCredentials.failedAttempts} + 1`,
          lockedUntil: sql`case when ${localCredentials.failedAttempts} + 1 >= 5 then now() + interval '15 minutes' else ${localCredentials.lockedUntil} end`, updatedAt: new Date() })
          .where(eq(localCredentials.userId, account.user_id));
      });
      await recordLoginFailure(keys);
      await auditLogin({ action: account.failed_attempts + 1 >= 5 ? "auth.account.locked" : "auth.login.failure", actorId: account.user_id, requestId, reason: "invalid_credentials", email, ipAddress, userAgent });
      return { email, error: genericLoginError };
    }
    await getDb().transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${account.user_id}, true)`);
      await tx.update(localCredentials).set({ failedAttempts: 0, lockedUntil: null, updatedAt: new Date() }).where(eq(localCredentials.userId, account.user_id));
    });
    await clearLoginRateLimit(keys);
    await auditLogin({ action: "auth.login.success", actorId: account.user_id, requestId, reason: "authenticated", email, ipAddress, userAgent });
    await createSession(account.user_id, { ipAddress, userAgent });
    if (account.must_change_password) destination = "/change-password";
    else destination = next;
  } catch (error) {
    logEvent("error", "auth.login.failed", { requestId, errorType: error instanceof Error ? error.name : "unknown" });
    return { email, error: copy.auth.serviceError(requestId) };
  }
  // Animated clients coordinate navigation after authentication and motion finish.
  // Existing callers that do not negotiate client navigation keep the redirect.
  if (form.get("navigation") === "client") return { destination };
  redirect(destination);
}

export async function changePasswordAction(_state: LoginState, form: FormData): Promise<LoginState> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?reason=${await getSessionFailureReason()}`);
  const currentPassword = String(form.get("currentPassword") || "");
  const password = String(form.get("password") || "");
  const confirm = String(form.get("confirm") || "");
  if (password !== confirm) return { error: copy.auth.passwordMismatch };
  const passwordCheck = validatePassword(password, { email: user.email, displayName: user.user_metadata.display_name });
  if (!passwordCheck.ok) return { error: passwordCheck.message };
  if (!currentPassword) return { error: "กรุณากรอกรหัสผ่านปัจจุบันค่ะ" };
  const passwordHash = await hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1, outputLen: 32 });
  try {
    const result = await runMaterialChange({ audit: { actorId: user.id, moduleId: "core", action: "password.change", entityType: "profile",
      entityId: user.id, requestId: crypto.randomUUID(), metadata: { sessionsRevoked: true } } }, async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${user.id}, true)`);
      const [cred] = await tx.execute(sql`select user_id, password_hash from public.local_credentials where user_id = ${user.id} limit 1`) as Array<{user_id: string; password_hash: string}>;
      if (!cred) return { error: copy.auth.genericError } as const;
      const currentValid = await verify(cred.password_hash, currentPassword);
      if (!currentValid) return { error: "รหัสผ่านปัจจุบันไม่ถูกต้องค่ะ" } as const;
      if (await verify(cred.password_hash, password)) return { error: "รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านปัจจุบันค่ะ" } as const;
      const previousHashes = await tx.select({ passwordHash: passwordHistory.passwordHash }).from(passwordHistory).where(eq(passwordHistory.userId, user.id));
      for (const row of previousHashes) {
        if (await verify(row.passwordHash, password)) throw new PasswordPreviouslyUsedError();
      }
      await tx.update(localCredentials).set({ passwordHash, mustChangePassword: false, failedAttempts: 0, lockedUntil: null, passwordChangedAt: new Date(), updatedAt: new Date() }).where(eq(localCredentials.userId, user.id));
      await tx.insert(passwordHistory).values({ userId: user.id, passwordHash: cred.password_hash, createdAt: new Date() });
      await revokeUserSessions(tx, user.id, "password_changed");
    });
    if (result && typeof result === "object" && "error" in result) return result;
  } catch (error) {
    if (error instanceof PasswordPreviouslyUsedError) return { error: "รหัสผ่านนี้เคยใช้ไปแล้ว กรุณาเลือกรหัสผ่านใหม่ค่ะ" };
    throw error;
  }
  await createSession(user.id);
  redirect("/");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login?reason=signed-out");
}
