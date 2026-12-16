import { and, eq, or } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { isIP } from "node:net";
import { getDb } from "@/db";
import { authRateLimits } from "@/db/schema";
import { logEvent } from "@/lib/logger";

const windowMs = 15 * 60 * 1000;
const limits = { email: 5, ip: 20 } as const;
const globalLoginKey: LoginRateLimitKey = { kind: "ip", value: "__global_login__" };
// Per-account failures hard-block at 5 and trusted IPs at 20; the shared fallback
// waits for 50 failures/15 min (a spray signal) and adds 2s latency, never a NAT-wide rejection.
const globalFailureLimit = 50;
const globalDelaySeconds = 2;
const perAccountProgressiveDelay = { 1: 0, 2: 2, 3: 5, 4: 15, 5: 60 } as const;

export type LoginRateLimitKey = { kind: keyof typeof limits; value: string };

let globalFallbackWarningLogged = false;
function warnIfGlobalFallbackActive(): string | undefined {
  if (globalFallbackWarningLogged) return undefined;
  const isProd = process.env.NODE_ENV === "production";
  const msg = "No trusted client IP is available; a shared global login rate-limit bucket and per-account progressive delay remain active. Configure TRUSTED_PROXY_COUNT to enable per-client throttling.";
  if (isProd) {
    logEvent("warn", "auth.rate_limit.global_fallback", { message: msg });
  } else {
    console.warn(`[auth-rate-limit] ${msg}`);
  }
  globalFallbackWarningLogged = true;
  return msg;
}

function cleanKeys(keys: LoginRateLimitKey[]) {
  return keys.filter((key, index, all) => key.value && all.findIndex((candidate) => candidate.kind === key.kind && candidate.value === key.value) === index);
}

export function normalizeLoginRateLimitKeys(keys: LoginRateLimitKey[]) {
  const normalized = cleanKeys(keys);
  if (normalized.some((key) => key.kind === "ip")) return normalized;
  if (process.env.NODE_ENV === "production") return normalized;
  warnIfGlobalFallbackActive();
  return [...normalized, globalLoginKey];
}

export interface RateLimitResult {
  blocked: boolean;
  retryAfterSeconds: number;
  progressiveDelaySeconds: number;
  warningNeeded: boolean;
}

export async function getLoginRateLimit(keys: LoginRateLimitKey[]): Promise<RateLimitResult> {
  const normalized = normalizeLoginRateLimitKeys(keys);
  const warningNeeded = !cleanKeys(keys).some((key) => key.kind === "ip");
  if (!normalized.length || !process.env.DATABASE_URL) return { blocked: false, retryAfterSeconds: 0, progressiveDelaySeconds: 0, warningNeeded };
  const rows = await getDb().select({ blockedUntil: authRateLimits.blockedUntil, attempts: authRateLimits.attempts, subjectType: authRateLimits.subjectType, subjectKey: authRateLimits.subjectKey })
    .from(authRateLimits)
    .where(or(...normalized.map((key) => and(eq(authRateLimits.subjectType, key.kind), eq(authRateLimits.subjectKey, key.value)))));
  const now = Date.now();
  const globalRow = rows.find((row) => row.subjectType === globalLoginKey.kind && row.subjectKey === globalLoginKey.value);
  const blockedUntil = rows.filter((row) => row !== globalRow).map((row) => row.blockedUntil?.getTime() || 0).filter((value) => value > now).sort((a, b) => b - a)[0] || 0;
  const emailRow = rows.find((row) => row.subjectType === "email");
  const emailAttempts = emailRow?.attempts ?? 0;
  const accountDelaySeconds = emailAttempts >= 1 ? (perAccountProgressiveDelay[Math.min(emailAttempts, 5) as keyof typeof perAccountProgressiveDelay] ?? 60) : 0;
  const globalDelay = (globalRow?.blockedUntil?.getTime() || 0) > now ? globalDelaySeconds : 0;
  return { blocked: blockedUntil > now, retryAfterSeconds: blockedUntil > now ? Math.ceil((blockedUntil - now) / 1000) : 0, progressiveDelaySeconds: Math.max(accountDelaySeconds, globalDelay), warningNeeded };
}

export async function recordLoginFailure(keys: LoginRateLimitKey[]) {
  const normalized = normalizeLoginRateLimitKeys(keys);
  if (!normalized.length || !process.env.DATABASE_URL) return;
  await getDb().transaction(async (tx) => {
    for (const key of normalized) {
      const maxAttempts = key.kind === globalLoginKey.kind && key.value === globalLoginKey.value ? globalFailureLimit : limits[key.kind];
      await tx.execute(sql`
        insert into auth_rate_limits (subject_type, subject_key, window_started_at, attempts, blocked_until, updated_at)
        values (${key.kind}, ${key.value}, now(), 1, case when ${maxAttempts} <= 1 then now() + interval '15 minutes' else null end, now())
        on conflict (subject_type, subject_key) do update set
          attempts = case when auth_rate_limits.window_started_at <= now() - interval '15 minutes' then 1 else auth_rate_limits.attempts + 1 end,
          window_started_at = case when auth_rate_limits.window_started_at <= now() - interval '15 minutes' then now() else auth_rate_limits.window_started_at end,
          blocked_until = case
            when auth_rate_limits.window_started_at <= now() - interval '15 minutes' then case when 1 >= ${maxAttempts} then now() + interval '15 minutes' else null end
            when auth_rate_limits.attempts + 1 >= ${maxAttempts} then now() + interval '15 minutes'
            else auth_rate_limits.blocked_until
          end,
          updated_at = now()
      `);
    }
  });
}

export async function clearLoginRateLimit(keys: LoginRateLimitKey[]) {
  // A successful account login must not reset the process-wide spray-defense bucket.
  const normalized = cleanKeys(keys);
  if (!normalized.length || !process.env.DATABASE_URL) return;
  await getDb().delete(authRateLimits).where(or(...normalized.map((key) => and(eq(authRateLimits.subjectType, key.kind), eq(authRateLimits.subjectKey, key.value)))));
}

export function getTrustedClientIp(requestHeaders: Headers) {
  const trustedProxyCount = Number(process.env.TRUSTED_PROXY_COUNT || "0");
  if (!Number.isInteger(trustedProxyCount) || trustedProxyCount < 1) return undefined;
  const forwarded = requestHeaders.get("x-forwarded-for")?.split(",").map((value) => value.trim()).filter(Boolean) || [];
  const candidate = forwarded.length > trustedProxyCount ? forwarded[forwarded.length - trustedProxyCount - 1] : requestHeaders.get("x-real-ip")?.trim();
  if (!candidate || candidate.length > 64 || isIP(candidate) === 0) return undefined;
  return candidate;
}
