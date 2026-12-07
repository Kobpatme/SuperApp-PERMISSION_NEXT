import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { deletePositionOrTeamPermanentlyInTransaction, deleteUserPermanentlyInTransaction } from "@/lib/permanent-delete";
import { formatDeletionBlockers, getDeletionBlockingReferences, attributionReferences } from "@/lib/deletion-reference-guard";

const databaseName = "permission_next_admin_delete_test";
const ids = Object.fromEntries(["actor", "target", "bookingOwner", "member", "held", "role", "team", "cleanTeam", "position", "cleanPosition", "car", "booking"].map((key) => [key, crypto.randomUUID()])) as Record<string, string>;
let admin: ReturnType<typeof postgres>;
let app: ReturnType<typeof postgres>;
let appDb: ReturnType<typeof drizzle<typeof schema>>;

describe.skipIf(process.env.PERMANENT_DELETE_INTEGRATION !== "1")("permanent-delete database gate", () => {
  beforeAll(async () => {
    const env = parse(readFileSync(".env.local", "utf8"));
    const adminUrl = new URL(process.env.DATABASE_URL_MIGRATE ?? env.DATABASE_URL_MIGRATE);
    const appUrl = new URL(process.env.DATABASE_URL ?? env.DATABASE_URL);
    if (!["localhost", "127.0.0.1", "[::1]"].includes(adminUrl.hostname) || !["localhost", "127.0.0.1", "[::1]"].includes(appUrl.hostname)) throw new Error("Loopback fixture required");
    if ([adminUrl.pathname.slice(1), appUrl.pathname.slice(1)].includes("permission_superapp_staging_20261104_1157")) throw new Error("Refusing to use protected staging database");
    adminUrl.pathname = `/${databaseName}`;
    appUrl.pathname = `/${databaseName}`;
    admin = postgres(adminUrl.href, { max: 1, prepare: false });
    app = postgres(appUrl.href, { max: 1, prepare: false });
    appDb = drizzle(app, { schema });
    const role = await app`select current_user`;
    expect(role[0].current_user).toBe("permission_core_app");
    await admin`insert into public.roles(id,code,name) values (${ids.role},${`delete-${ids.role}`},'Delete fixture')`;
    await admin`insert into public.profiles(id,email,display_name) values
      (${ids.actor},${`${ids.actor}@admin-delete.test`},'Fixture actor'),(${ids.target},${`${ids.target}@admin-delete.test`},'Clean target'),
      (${ids.bookingOwner},${`${ids.bookingOwner}@admin-delete.test`},'Booking owner'),(${ids.member},${`${ids.member}@admin-delete.test`},'Team member'),(${ids.held},${`${ids.held}@admin-delete.test`},'Inactive holder')`;
    await admin`insert into public.local_credentials(user_id,password_hash,must_change_password) values (${ids.actor},'fixture-not-a-credential',false)`;
    await admin`insert into public.user_role_assignments(user_id,role_id) select ${ids.actor},id from public.roles where code='platform_admin'`;
    await admin`insert into public.teams(id,code,name) values (${ids.team},${`team-${ids.team}`},'Blocked team'),(${ids.cleanTeam},${`team-${ids.cleanTeam}`},'Clean team')`;
    await admin`insert into public.positions(id,code,name,role_id) values (${ids.position},${`position-${ids.position}`},'Held position',${ids.role}),(${ids.cleanPosition},${`position-${ids.cleanPosition}`},'Clean position',${ids.role})`;
    await admin`update public.profiles set position_id=${ids.position},status='inactive' where id=${ids.held}`;
    await admin`insert into public.position_selected_teams(position_id,team_id) values (${ids.position},${ids.team})`;
    await admin`insert into public.local_credentials(user_id,password_hash) values (${ids.target},'fixture-not-a-credential')`;
    await admin`insert into public.auth_sessions(user_id,token_hash,expires_at) values (${ids.target},${`fixture-${ids.target}`},now()+interval '1 hour')`;
    await admin`insert into public.user_teams(user_id,team_id,is_primary) values (${ids.member},${ids.team},true),(${ids.target},${ids.cleanTeam},true)`;
    await admin`insert into public.car_booking_cars(id,license_plate) values (${ids.car},${`TEST-${ids.car.slice(0,8)}`})`;
    await admin`insert into public.car_booking_bookings(id,user_id,employee_name,car_id,destination,start_time,end_time,start_mileage) values (${ids.booking},${ids.bookingOwner},'Booking owner',${ids.car},'Test destination',now()+interval '1 day',now()+interval '1 day 1 hour',0)`;
  });

  afterAll(async () => { await app?.end(); await admin?.end(); });

  it("writes actor-attributed audit through app role and shared transaction code", async () => {
    const grant = await app`select has_table_privilege('permission_core_app','public.audit_logs','INSERT') as allowed`;
    expect(grant[0].allowed).toBe(true);
    await appDb.transaction(async (tx) => {
      await deleteUserPermanentlyInTransaction({
        tx, actorId: ids.actor, userId: ids.target,
        assertContainment: async (transaction) => {
          const [actor] = await transaction.select({ id: schema.profiles.id }).from(schema.profiles).where(eq(schema.profiles.id, ids.actor));
          if (!actor) throw new Error("Fixture actor containment failed");
        },
        assertNotLastPlatformAdmin: async () => {},
        deleteTarget: async (transaction) => {
          const [before] = await transaction.select().from(schema.profiles).where(eq(schema.profiles.id, ids.target));
          await transaction.delete(schema.profiles).where(eq(schema.profiles.id, ids.target));
          await transaction.insert(schema.auditLogs).values({ actorId: ids.actor, moduleId: "core", action: "user.delete.permanent", entityType: "profile", entityId: ids.target, requestId: crypto.randomUUID(), before, metadata: { references: [], auditActorReferences: 0 } });
        },
      });
    });
    const profile = await admin`select id from public.profiles where id=${ids.target}`;
    const children = await admin`select (select count(*) from public.local_credentials where user_id=${ids.target})::int as credentials,(select count(*) from public.auth_sessions where user_id=${ids.target})::int as sessions,(select count(*) from public.user_teams where user_id=${ids.target})::int as teams,(select count(*) from public.user_role_assignments where user_id=${ids.target})::int as assignments`;
    const audit = await admin`select actor_id,before,metadata from public.audit_logs where action='user.delete.permanent' and entity_id=${ids.target}`;
    expect(profile).toHaveLength(0);
    expect(Object.values(children[0]).every((count) => count === 0)).toBe(true);
    expect(audit).toHaveLength(1);
    expect(audit[0].actor_id).toBe(ids.actor);
    expect(audit[0].before).toMatchObject({ id: ids.target, email: `${ids.target}@admin-delete.test` });
    expect(audit[0].metadata).toMatchObject({ references: [], auditActorReferences: 0 });
    process.stdout.write("PASS Positive control: permission_core_app shared delete sets identity GUC; containment=true by fixture; audit actor/before/references recorded\n");
  });

  it("rejects direct audit insert without identity GUC with 23503", async () => {
    const nonexistentActor = crypto.randomUUID();
    await expect(app.begin(async (tx) => {
      await tx`insert into public.audit_logs(actor_id,module_id,action,entity_type,entity_id,request_id,before,metadata) values (${nonexistentActor},'core','negative.control','profile',${ids.target},${crypto.randomUUID()},'{}'::jsonb,'{}'::jsonb)`;
    })).rejects.toMatchObject({ code: "23503" });
    process.stdout.write("PASS Negative control: app-role audit insert without GUC fails SQLSTATE 23503\n");
  });

  it("reports car-booking blockers through the definer without deleting history", async () => {
    const blockers = await appDb.transaction((tx) => getDeletionBlockingReferences(tx, "profiles", ids.bookingOwner));
    const message = formatDeletionBlockers(blockers);
    expect(message).toContain("car_booking_bookings.");
    expect(message).not.toContain("permission denied");
    const booking = await admin`select id,user_id from public.car_booking_bookings where id=${ids.booking}`;
    expect(booking).toHaveLength(1);
    expect(booking[0].user_id).toBe(ids.bookingOwner);
    process.stdout.write(`PASS Car-booking blocker: ${message}; booking retained after read-only rollback check\n`);
  });

  it("keeps the last-platform-admin check behind one system-wide transaction lock", () => {
    const source = readFileSync("src/lib/permanent-delete.ts", "utf8");
    const systemLock = source.indexOf("hashtextextended('permanent-delete:platform-admin', 1)");
    const protectedCheck = source.indexOf("await input.assertNotLastPlatformAdmin(tx)");
    expect(systemLock).toBeGreaterThanOrEqual(0);
    expect(protectedCheck).toBeGreaterThan(systemLock);
    process.stdout.write("PASS F1 query contract: system-wide advisory xact lock precedes last-admin count; not a concurrent stress test\n");
  });

  it("matches every attribution table/column to the live disposable schema", async () => {
    const pairs: { table: string; column: string }[] = (Object.values(attributionReferences) as readonly (readonly { table: string; column: string }[])[]).flat();
    const columns = await admin`select table_name,column_name from information_schema.columns where table_schema='public'`;
    const available = new Set(columns.map(({ table_name, column_name }) => `${table_name}.${column_name}`));
    expect(pairs.filter(({ table, column }) => !available.has(`${table}.${column}`))).toEqual([]);
  });

  it("deletes an unreferenced team and blocks a referenced team with its exact reference", async () => {
    const blockers = await appDb.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${ids.actor}, true)`);
      const references = await getDeletionBlockingReferences(tx, "teams", ids.cleanTeam);
      expect(references).toEqual([]);
      return references;
    });
    expect(blockers).toEqual([]);
    const clean = await app.begin(async (tx) => tx`delete from public.teams where id=${ids.cleanTeam} returning id`);
    expect(clean).toHaveLength(1);
    process.stdout.write(`EVIDENCE F2: permission_core_app DELETE affected rows=${clean.length}; policy core_service_delete via permission_core_runtime membership\n`);
    const referenced = await appDb.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${ids.actor}, true)`);
      return getDeletionBlockingReferences(tx, "teams", ids.team);
    });
    expect(formatDeletionBlockers(referenced)).toContain("user_teams.team_id 1 รายการ");
    expect(formatDeletionBlockers(referenced)).not.toContain("guarantee_deposits.team_id");
    let deletedReferencedTeam = false;
    await expect(appDb.transaction((tx) => deletePositionOrTeamPermanentlyInTransaction({
      tx, actorId: ids.actor, id: ids.team, entity: "team",
      assertContainment: async () => {},
      deleteTarget: async () => { deletedReferencedTeam = true; },
    }))).rejects.toThrow("DELETE_REFERENCES_BLOCKED");
    expect(deletedReferencedTeam).toBe(false);
    process.stdout.write("PASS D1: clean team DELETE affected rows=1; referenced team blocked by user_teams.team_id; no 42703\n");
  });

  it("sees profile references to a position despite the deleting actor's RLS identity", async () => {
    const isAdmin = await appDb.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${ids.actor}, true)`);
      const result = await tx.execute(sql`select public.is_platform_admin() as is_admin`);
      return (result as unknown as { is_admin: boolean }[])[0]?.is_admin;
    });
    expect(isAdmin).toBe(true);
    let deleted = false;
    await expect(appDb.transaction((tx) => deletePositionOrTeamPermanentlyInTransaction({
      tx, actorId: ids.actor, id: ids.position, entity: "position",
      assertContainment: async () => {},
      deleteTarget: async () => { deleted = true; },
    }))).rejects.toThrow("DELETE_REFERENCES_BLOCKED");
    expect(deleted).toBe(false);
    const blockers = await appDb.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${ids.actor}, true)`);
      return getDeletionBlockingReferences(tx, "positions", ids.position);
    });
    expect(blockers).toContainEqual({ table: "profiles", column: "position_id", count: 1 });
    expect(formatDeletionBlockers(blockers)).toContain("profiles.position_id 1 รายการ");
    process.stdout.write("PASS D2/F3: non-owner actor sees profile position reference through SECURITY DEFINER count\n");
  });

  it("does not need the app role's SELECT grant on attribution tables", async () => {
    await admin`revoke select on public.guarantee_cases from permission_core_runtime`;
    try {
      const privilege = await app`select has_table_privilege(current_user,'public.guarantee_cases','SELECT') as allowed`;
      expect(privilege[0].allowed).toBe(false);
      const result = await appDb.transaction((tx) => deletePositionOrTeamPermanentlyInTransaction({
        tx, actorId: ids.actor, id: ids.cleanPosition, entity: "position",
        assertContainment: async () => {},
        deleteTarget: async (transaction) => { await transaction.delete(schema.positions).where(eq(schema.positions.id, ids.cleanPosition)); },
      }));
      expect(result.blockers).toEqual([]);
      process.stdout.write("PASS F3 no-SELECT: app role lacks SELECT on public.guarantee_cases; clean position delete still passed via definer counts\n");
    } finally {
      await admin`grant select on public.guarantee_cases to permission_core_runtime`;
    }
  });

  it("proves permission_core_app can delete through the live core_service_delete policy", async () => {
    const proof = await admin`select policyname,roles::text,cmd,qual from pg_policies where schemaname='public' and tablename='teams' and policyname='core_service_delete'`;
    const membership = await admin`select pg_has_role('permission_core_app','permission_core_runtime','member') as member`;
    expect(proof).toHaveLength(1);
    expect(membership[0].member).toBe(true);
    process.stdout.write(`EVIDENCE F2 policy=${JSON.stringify(proof[0])} membership=${membership[0].member} app_role=permission_core_app\n`);
  });

  it("retains existing blocker and privilege assertions", async () => {
    const members = await admin`select count(*)::int as count from public.user_teams where team_id=${ids.team}`;
    const scopes = await admin`select count(*)::int as count from public.position_selected_teams where team_id=${ids.team}`;
    const holders = await admin`select count(*)::int as count from public.profiles where position_id=${ids.position}`;
    expect(members[0].count).toBe(1);
    expect(scopes[0].count).toBe(1);
    expect(holders[0].count).toBe(1);
    await expect(app.begin(async (tx) => tx`delete from public.profiles where id=${ids.bookingOwner}`)).rejects.toMatchObject({ code: "23503" });
    const grants = await admin`select has_table_privilege('permission_core_app','public.profiles','DELETE') as profiles, has_table_privilege('permission_core_app','public.teams','DELETE') as teams, has_table_privilege('permission_core_app','public.positions','DELETE') as positions, has_table_privilege('permission_core_runtime','public.profiles','DELETE') as runtime_profiles`;
    expect(grants[0]).toMatchObject({ profiles: true, teams: true, positions: true, runtime_profiles: false });
  });
});
