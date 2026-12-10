import { readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { maskPiiForAudit } from "@/lib/mask-pii-for-audit";
import { runMaterialChange } from "@/lib/material-change";
import { deleteUserPermanentlyInTransaction } from "@/lib/permanent-delete";

const databaseName = "permission_next_admin_delete_test";

describe.skip("F-06 evidence: permanent-delete audit snapshot masking (read-only, disposable DB)", () => {
  let app: ReturnType<typeof postgres>;
  let appDb: ReturnType<typeof drizzle<typeof schema>>;
  let admin: ReturnType<typeof postgres>;
  const actorId = crypto.randomUUID();
  const targetId = crypto.randomUUID();
  const employeeCode = `EVID-${crypto.randomUUID().slice(0, 8)}`;
  const actorCode = `EACT-${crypto.randomUUID().slice(0, 8)}`;
  const targetEmail = `evidence.raw.${crypto.randomUUID().slice(0, 8)}@delete.test`;
  const actorEmail = `evidence.actor.${crypto.randomUUID().slice(0, 8)}@delete.test`;

  beforeAll(async () => {
    const env = parseDotenv(readFileSync(".env.local", "utf8"));
    const appUrl = new URL(env.DATABASE_URL);
    appUrl.pathname = `/${databaseName}`;
    const adminUrl = new URL(env.DATABASE_URL_MIGRATE);
    adminUrl.pathname = `/${databaseName}`;
    for (const u of [appUrl, adminUrl]) {
      if (!["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) throw new Error("loopback fixture required");
      if (u.pathname.slice(1) === "permission_superapp_staging_20261104_1157") throw new Error("refusing staging DB");
    }
    app = postgres(appUrl.href, { max: 1, prepare: false });
    appDb = drizzle(app, { schema });
    admin = postgres(adminUrl.href, { max: 1, prepare: false });
    // รหัสลับแฮชโซ่ในสภาพแวดล้อมท้องถิ่นมักสั้นเกินไป (createAuditHash จะคืน null และเตือนเท่านั้น)
    // ตั้งค่าในเฉพาะกระบวนการทดสอบนี้เพื่อให้โซ่ทำงานสมบูรณ์ระหว่างการพิสูจน์
    process.env.AUDIT_HASH_SECRET = process.env.AUDIT_HASH_SECRET ?? "x".repeat(32);
    await app`insert into public.profiles(id, email, display_name, employee_code, status) values
      (${targetId}, ${targetEmail}, 'Raw Evidence User', ${employeeCode}, 'active'),
      (${actorId}, ${actorEmail}, 'Evidence Actor', ${actorCode}, 'active')`;
  });

  afterAll(async () => {
    await app?.end();
    await admin?.end();
  });

  it("masks before-image of real delete and keeps full traceability", async () => {
    const requestId = crypto.randomUUID();
    let maskedBefore: Record<string, unknown> | null = null;

    await appDb.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${targetId}, true)`);
      const [row] = (await tx.execute(
        sql`select id, email, display_name, employee_code, status from public.profiles where id=${targetId}`
      )) as unknown as { id: string; email: string; display_name: string; employee_code: string; status: string }[];
      expect(row).toMatchObject({
        email: targetEmail,
        display_name: "Raw Evidence User",
        employee_code: employeeCode,
        status: "active",
      });
      maskedBefore = maskPiiForAudit(row as unknown as Record<string, unknown>);

      await runMaterialChange(
        {
          audit: {
            actorId,
            moduleId: "core",
            action: "user.delete.permanent",
            entityType: "profile",
            entityId: targetId,
            requestId,
            before: maskedBefore,
            metadata: { references: [], auditActorReferences: 0 },
          },
        },
        async (mutateTx) => {
          await deleteUserPermanentlyInTransaction({
            tx: mutateTx,
            actorId,
            userId: targetId,
            assertContainment: async () => undefined,
            assertNotLastPlatformAdmin: async () => undefined,
            deleteTarget: async (t) => {
              await t.execute(sql`delete from public.profiles where id=${targetId}`);
            },
          });
        },
        tx
      );
    });

    const remaining = (await app`
      select count(*)::text as n from public.profiles where id=${targetId}
    `) as unknown as { n: string }[];
    expect(remaining[0].n).toBe("0");

    const rows = (await admin`
      select actor_id, entity_id, request_id, before, after, metadata, created_at, sequence, hash from public.audit_logs where entity_id=${targetId} and action='user.delete.permanent'
    `) as unknown as { actor_id: string; entity_id: string; request_id: string; before: unknown; after: unknown; metadata: unknown; created_at: Date; sequence: number; hash: string }[];
    expect(rows).toHaveLength(1);
    const r = rows[0];
    expect(r.actor_id).toBe(actorId);
    expect(r.entity_id).toBe(targetId);
    expect(r.request_id).toBe(requestId);
    expect(r.created_at).toBeInstanceOf(Date);
    expect(r.sequence).toBeGreaterThan(0);
    expect(r.hash).toMatch(/^[0-9a-f]+$/);
    expect(r.after).toBeNull();

    const b = r.before as { id?: string; email?: string; display_name?: string; employee_code?: string; status?: string };
    expect(b.id).toBe(targetId);
    expect(b.email).toBe("e***@delete.test");
    expect(b.display_name).toBe("***");
    expect(b.status).toBe("active");
    const json = JSON.stringify(b);
    expect(json).not.toContain(targetEmail);
    expect(json).not.toContain("Raw Evidence User");
    // employee_code ถูกคงไว้โดยเจตนาตามดีไซน์ F-06 (รหัสตัวตนสำหรับตรวจสอบย้อนหลัง ไม่ใช่ PII โดยตรง)
    expect(r.metadata).toMatchObject({ references: [], auditActorReferences: 0 });

    process.stdout.write(`EVIDENCE real-delete audit row: entity_id=${r.entity_id} actor_id=${r.actor_id} sequence=${r.sequence}\n`);
    process.stdout.write(`EVIDENCE masked before=${json}\n`);
    process.stdout.write(`EVIDENCE metadata=${JSON.stringify(r.metadata)}\n`);
  });

  it("rejected-audit path records refusal without target PII", async () => {
    const requestId = crypto.randomUUID();

    await appDb.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${actorId}, true)`);
      await runMaterialChange(
        {
          audit: {
            actorId,
            moduleId: "core",
            action: "user.delete.permanent.rejected",
            entityType: "profile",
            entityId: targetId,
            requestId,
            metadata: { rejected: true, reasonCode: "TYPED_CONFIRM_MISMATCH", reason: "อีเมลยืนยันไม่ตรงกับบัญชีเป้าหมาย" },
          },
        },
        async () => undefined,
        tx
      );
    });

    const rows = (await admin`
      select metadata, before, after from public.audit_logs where entity_id=${targetId} and action='user.delete.permanent.rejected'
    `) as unknown as { metadata: unknown; before: unknown; after: unknown }[];
    expect(rows).toHaveLength(1);
    const text = JSON.stringify(rows[0]);
    expect(text).not.toContain("@");
    expect(text).not.toContain("Raw Evidence User");
    expect(text).not.toContain(targetEmail);
    expect(rows[0].before).toBeNull();
    expect(rows[0].after).toBeNull();
    process.stdout.write(`EVIDENCE rejected metadata=${JSON.stringify(rows[0].metadata)}\n`);
  });

  it("baseline count of pre-existing raw-PII audit rows (disposable DB only)", async () => {
    const harnessRaw = (await admin`
      select count(*)::text as n from public.audit_logs where before::text ilike '%@admin-delete.test%'
    `) as unknown as { n: string }[];
    const maskedEvidence = (await admin`
      select count(*)::text as n from public.audit_logs where before::text ilike '%@delete.test%'
    `) as unknown as { n: string }[];
    const rawTarget = (await admin`
      select count(*)::text as n from public.audit_logs where before::text ilike ${`%${targetEmail}%`}
    `) as unknown as { n: string }[];
    process.stdout.write(`BASELINE raw-before rows from test harness (@admin-delete.test)=${harnessRaw[0].n} (gateway harness insert, not product path)\n`);
    process.stdout.write(`BASELINE masked-evidence rows (@delete.test)=${maskedEvidence[0].n}; raw fixture rows=${rawTarget[0].n}\n`);
  });

  it("masking is lossy/not base64 and does not over-mask position/team snapshot fields", () => {
    const position = { id: "p-id", code: "POS-01", name: "ตำแหน่งทดสอบ", roleId: "r-id", scopeType: "OWN", isActive: true };
    const team = { id: "t-id", code: "T-01", name: "ทีมทดสอบ", isActive: true };
    expect(maskPiiForAudit(position)).toMatchObject(position);
    expect(maskPiiForAudit(team)).toMatchObject(team);
    expect(maskPiiForAudit(position)).toHaveProperty("id");
    expect(maskPiiForAudit(position)).toHaveProperty("code");
    const emailMask = maskPiiForAudit({ email: targetEmail } as Record<string, unknown>);
    expect(emailMask.email).toBe("e***@delete.test");
    expect((emailMask.email as string)).not.toMatch(/^[A-Za-z0-9+/=]+$/);
    const deleted = maskPiiForAudit({ id: "x", phone: "0812345678", nationalId: "1234567890123", citizenId: "999", passport: "P1" } as Record<string, unknown>);
    expect(deleted).not.toHaveProperty("phone");
    expect(deleted).not.toHaveProperty("nationalId");
    expect(deleted).not.toHaveProperty("citizenId");
    expect(deleted).not.toHaveProperty("passport");
  });
});

function parseDotenv(text: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    env[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
  }
  return env;
}
