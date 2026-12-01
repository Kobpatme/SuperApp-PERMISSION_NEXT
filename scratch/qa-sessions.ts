import { getDb } from "@/db";
import { authSessions, profiles } from "@/db/schema";
import { eq, isNull, gt } from "drizzle-orm";

const db = getDb();
const now = new Date();

async function main() {
  console.log("STEP_NOW", now.toISOString());
  console.log("STEP_QUERY_START");
  const rows = await db.select({
  id: authSessions.id, userId: authSessions.userId, email: profiles.email,
  revokedAt: authSessions.revokedAt, expiresAt: authSessions.expiresAt,
  lastSeenAt: authSessions.lastSeenAt, createdAt: authSessions.createdAt,
}).from(authSessions)
  .innerJoin(profiles, eq(profiles.id, authSessions.userId))
  .where(gt(authSessions.expiresAt, now))
  .orderBy(authSessions.createdAt);

for (const r of rows) {
  const idleMs = now.getTime() - new Date(r.lastSeenAt ?? r.createdAt).getTime();
  console.log(`${r.email} | revoked=${r.revokedAt} | expires=${r.expiresAt} | lastSeen=${r.lastSeenAt} | idleMin=${Math.round(idleMs / 60000)} | valid=${!r.revokedAt && new Date(r.expiresAt) > now}`);
}

}

main().catch((e) => { console.error("FATAL", e); process.exit(1); });
