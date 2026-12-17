import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { cache } from "react";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db";
import { authSessions } from "@/db/schema";
import { getIdleDurationMs, getSessionDurationMs } from "@/lib/session-duration";
import { logEvent } from "@/lib/logger";
import { persistSession } from "@/lib/auth-session-service";
import { SessionUnavailableError } from "@/lib/session-errors";
import { runMaterialChange } from "@/lib/material-change";

export const sessionCookieName = "pn_session";
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export type CurrentUser = { id: string; email: string; user_metadata: { display_name: string }; mustChangePassword?: boolean };
type SessionRow = {
  session_id: string;
  user_id: string;
  email: string;
  display_name: string | null;
  must_change_password: boolean;
  expires_at: Date;
  last_seen_at: Date;
};
type FailureRow = { reason: string | null };

// React cache is request-scoped; no identity is retained between requests/users.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  if (!process.env.DATABASE_URL) return null;
  const token = (await cookies()).get(sessionCookieName)?.value;
  if (!token || token.length < 40) return null;
  try {
    const now = new Date();
    const hash = hashToken(token);
    const rows = await getDb().execute(sql`select * from public.authenticate_session(${hash}) limit 1`) as unknown as SessionRow[];
    const row = rows[0];
    if (!row) return null;
    const lastSeenAt = row.last_seen_at instanceof Date ? row.last_seen_at : new Date(String(row.last_seen_at));
    const activityThreshold = new Date(now.getTime() - 60_000);

    if (lastSeenAt < activityThreshold) {
      // Conditional touch avoids duplicate touches and cannot refresh an expired row.
      await getDb().transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.user_id', ${row.user_id}, true)`);
        const changed = await tx.update(authSessions).set({ lastSeenAt: now }).where(and(
          eq(authSessions.id, row.session_id),
          lt(authSessions.lastSeenAt, activityThreshold),
          isNull(authSessions.revokedAt),
          gt(authSessions.expiresAt, now), gt(authSessions.lastSeenAt, new Date(now.getTime() - getIdleDurationMs())),
        ));
        // A concurrent request may have touched the row already; keep the session valid.
      });
    }

    return {
      id: row.user_id,
      email: row.email,
      user_metadata: { display_name: row.display_name ?? row.email.split("@")[0] },
      mustChangePassword: row.must_change_password,
    };
  } catch (error) {
    logEvent("error", "auth.session.validation_failed", { requestId: randomUUID(), errorType: error instanceof Error ? error.name : "UnknownError" });
    throw new SessionUnavailableError();
  }
});

/** Only distinguish a known superseded cookie; no session details leave the server. */
export const getSessionFailureReason = cache(async (): Promise<"superseded" | "expired"> => {
  const token = (await cookies()).get(sessionCookieName)?.value;
  if (!process.env.DATABASE_URL || !token || token.length < 40) return "expired";
  try {
    const rows = await getDb().execute(sql`select * from public.session_failure_reason(${hashToken(token)}) limit 1`) as unknown as FailureRow[];
    return rows[0]?.reason === "superseded" ? "superseded" : "expired";
  } catch { return "expired"; }
});

export async function createSession(userId: string, metadata?: { ipAddress?: string; userAgent?: string }) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + getSessionDurationMs());
  await persistSession(userId, hashToken(token), expiresAt, metadata);
  (await cookies()).set(sessionCookieName, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", priority: "high", path: "/", expires: expiresAt });
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(sessionCookieName)?.value;
  if (token && process.env.DATABASE_URL) {
    const hash = hashToken(token);
    let userId: string | null = null;
    try {
      const rows = await getDb().execute(sql`select user_id from public.authenticate_session(${hash}) limit 1`) as unknown as Array<{ user_id: string }>;
      userId = rows[0]?.user_id ?? null;
    } catch { /* fall through; revocation still attempted below */ }

    await getDb().transaction(async (tx) => {
      // Identity is known only AFTER the definer lookup; set it before the locked
      // read so the owner RLS policy (user_id = current_platform_user_id()) matches.
      if (userId) await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
      const [session] = await tx.select({ id: authSessions.id, userId: authSessions.userId }).from(authSessions)
        .where(and(eq(authSessions.tokenHash, hash), isNull(authSessions.revokedAt))).for("update");
      if (!session) return;
      const revokedAt = new Date();
      await runMaterialChange({ audit: {
        actorId: session.userId, moduleId: "core", action: "auth.logout", entityType: "auth_session",
        entityId: session.id, requestId: randomUUID(), before: { revokedReason: null }, after: { revokedReason: "signed_out" },
      } }, async (inner) => {
        const changed = await inner.update(authSessions).set({ revokedAt, revokedReason: "signed_out" })
          .where(and(eq(authSessions.id, session.id), isNull(authSessions.revokedAt))).returning({ id: authSessions.id });
        if (!changed.length) throw new Error("SESSION_LOGOUT_CONFLICT");
      }, tx);
    });
  }
  store.delete(sessionCookieName);
}
