import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { spawnSync } from "node:child_process";

/**
 * Integration test for RLS-SEC-R3: auth-session + credential lookup under RLS
 * on a DISPOSABLE database. Runs only with RLS_AUTH_INTEGRATION=1 and explicit
 * loopback database URLs — never against the dev app database or staging.
 *
 * connection roles:
 *   - postgres (superuser): schema setup, fixture inserts, bypasses RLS for assertions
 *   - permission_core_app: the app role; exercises SECURITY DEFINER functions
 *     and RLS-protected direct table access exactly as the running app does
 */
const HOST = "127.0.0.1:5432";
const MAINTENANCE_DB = "postgres";
const DB_NAME = "permission_next_rls_auth_test";
const ADMIN_URL = `postgres://postgres@${HOST}/${MAINTENANCE_DB}`;
const ADMIN_TARGET = `postgres://postgres@${HOST}/${DB_NAME}`;
const APP_URL = `postgres://permission_core_app@${HOST}/${DB_NAME}`;

const randomToken = () => randomBytes(24).toString("hex"); // 48 hex chars; authenticate_session() requires >= 40

const MIGRATION_GUARD =
  "Refusing to run integration test: DATABASE_URL_MIGRATE/DATABASE_URL must point at the disposable loopback database";

function requireDisposable(url: string, label: string): void {
  try {
    const u = new URL(url);
    if (u.hostname !== "127.0.0.1" && u.hostname !== "localhost" && u.hostname !== "[::1]")
      throw new Error(`${label}: non-loopback host ${u.hostname}`);
    if (u.pathname.slice(1) !== DB_NAME) throw new Error(`${label}: wrong database ${u.pathname}`);
  } catch (error) {
    throw new Error(`${MIGRATION_GUARD}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const ids = {
  alice: crypto.randomUUID(),
  bob: crypto.randomUUID(),
  carol: crypto.randomUUID(),
  platformAdmin: crypto.randomUUID(),
};
const positionId = crypto.randomUUID();
const roleId = crypto.randomUUID();
let platformAdminRoleId: string;

let admin: ReturnType<typeof postgres>;
let app: ReturnType<typeof postgres>;
let adminTarget: ReturnType<typeof postgres>;

async function terminateAndDrop(url: string, name: string): Promise<void> {
  const c = postgres(url, { max: 1 });
  try {
    await c`select pg_terminate_backend(pid) from pg_stat_activity where datname = ${name} and pid <> pg_backend_pid()`;
    await c`drop database ${c.unsafe(name)}`; // eslint-disable-line no-restricted-syntax
  } finally {
    await c.end();
  }
}

describe.skipIf(process.env.RLS_AUTH_INTEGRATION !== "1")(
  "auth-session RLS + authenticate_session() on disposable database",
  () => {
    beforeAll(async () => {
      requireDisposable(process.env.DATABASE_URL_MIGRATE ?? "", "DATABASE_URL_MIGRATE");
      requireDisposable(process.env.DATABASE_URL ?? "", "DATABASE_URL");

      // 1. Create a fresh disposable database on the loopback server.
      const maintenance = postgres(ADMIN_URL, { max: 1 });
      try {
        try {
          await maintenance`create database ${maintenance.unsafe(DB_NAME)}`;
          process.stdout.write(`created disposable database ${DB_NAME}\n`);
        } catch (error) {
          if ((error as { code?: string }).code !== "42P04") throw error;
          process.stdout.write(`using disposable database ${DB_NAME}\n`);
        }
      } finally {
        await maintenance.end();
      }

      // 2. Apply the FULL migration sequence (0001 ... 0101) to the disposable DB.
      const migration = spawnSync(process.execPath, ["scripts/migrate-postgres.mjs"], {
        stdio: "inherit",
        env: { ...process.env, DATABASE_URL_MIGRATE: ADMIN_TARGET },
      });
      if (migration.status !== 0) throw new Error(`migration failed with status ${migration.status}`);

      app = postgres(APP_URL, { max: 1 });
      adminTarget = postgres(ADMIN_TARGET, { max: 1 });

      // 3. Fixtures as superuser (bypasses RLS).
      await adminTarget`insert into public.profiles(id, email, display_name, status) values
        (${ids.alice}, 'alice@rls.test', 'Alice', 'active'),
        (${ids.bob}, 'bob@rls.test', 'Bob', 'active'),
        (${ids.carol}, 'carol@rls.test', 'Carol', 'inactive'),
        (${ids.platformAdmin}, 'admin@rls.test', 'Platform Admin', 'active')
        on conflict (id) do nothing`;
      await adminTarget`insert into public.user_roles(user_id, module_id, role) values
        (${ids.platformAdmin}, 'core', 'admin')
        on conflict do nothing`;
      await adminTarget`insert into public.local_credentials(user_id, password_hash, must_change_password) values
        (${ids.alice}, 'fixture-hash-alice', false),
        (${ids.bob}, 'fixture-hash-bob', false),
        (${ids.carol}, 'fixture-hash-carol', true),
        (${ids.platformAdmin}, 'fixture-hash-admin', false)
        on conflict do nothing`;
        await adminTarget`insert into public.roles(id, code, name) values (${roleId}, 'role-rls-test', 'RLS test role') on conflict (code) do nothing`;
        const [platformAdminRole] = await adminTarget`select id from public.roles where code = 'platform_admin' limit 1`;
        if (!platformAdminRole) throw new Error("platform_admin role must be seeded by migrations");
        platformAdminRoleId = platformAdminRole.id;
        await adminTarget`insert into public.user_role_assignments(user_id, role_id, created_by, valid_from, valid_until) values
          (${ids.platformAdmin}, ${platformAdminRoleId}, ${ids.platformAdmin}, now() - interval '1 hour', null)
          on conflict do nothing`;
      const now = new Date();
      await adminTarget`insert into public.auth_sessions(id, user_id, token_hash, expires_at, last_seen_at, revoked_at, revoked_reason) values
         (${crypto.randomUUID()}, ${ids.alice}, ${randomToken()}, now() + interval '1 hour', now(), null, null),
         (${crypto.randomUUID()}, ${ids.alice}, ${randomToken()}, now() - interval '1 hour', now(), null, null),
         (${crypto.randomUUID()}, ${ids.alice}, ${randomToken()}, now() + interval '1 hour', now() - interval '40 minutes', null, null),
         (${crypto.randomUUID()}, ${ids.alice}, ${randomToken()}, now() + interval '1 hour', now(), now(), 'superseded'),
         (${crypto.randomUUID()}, ${ids.bob}, ${randomToken()}, now() + interval '1 hour', now(), null, null),
         (${crypto.randomUUID()}, ${ids.carol}, ${randomToken()}, now() + interval '1 hour', now(), null, null)
        on conflict do nothing`;
      await adminTarget`insert into public.positions(id, code, name, role_id) values (${positionId}, 'pos-rls-test', 'RLS test position', ${roleId}) on conflict (id) do nothing`;

      // Capture token hashes for the assertions below.
      // eslint-disable-next-line no-console
    }, 180000);

    beforeEach(async () => {
      // Identity GUC must not leak between tests.
      await app`reset app.user_id`;
    });

    afterAll(async () => {
      await app?.end();
      await adminTarget?.end();
      try {
        await terminateAndDrop(ADMIN_URL, DB_NAME);
        process.stdout.write(`dropped disposable database ${DB_NAME}\n`);
      } catch (error) {
        process.stdout.write(`cleanup note: ${error instanceof Error ? error.message : String(error)}\n`);
      }
    });

    it("current_platform_user_id() is NULL before the app sets the identity GUC", async () => {
      const rows = await app`select public.current_platform_user_id() as uid`;
      expect(rows[0].uid).toBeNull();
    });

    describe("authenticate_session() — token-hash lookup before identity is known", () => {
      it("returns the valid session row without app.user_id", async () => {
        const [token] = await adminTarget`select token_hash from public.auth_sessions where user_id = ${ids.alice} and revoked_at is null and expires_at > now() and last_seen_at > now() - interval '30 minutes' limit 1`;
        const rows = await app`select * from public.authenticate_session(${token.token_hash})`;
        expect(rows).toHaveLength(1);
        expect(rows[0].user_id).toBe(ids.alice);
        expect(rows[0].email).toBe("alice@rls.test");
        expect(rows[0].must_change_password).toBe(false);
        expect("password_hash" in rows[0]).toBe(false);
      });

      it("returns no rows for an expired session without app.user_id", async () => {
        const [token] = await adminTarget`select token_hash from public.auth_sessions where user_id = ${ids.alice} and expires_at < now() limit 1`;
        const rows = await app`select * from public.authenticate_session(${token.token_hash})`;
        expect(rows).toHaveLength(0);
      });

      it("returns no rows for a revoked session without app.user_id", async () => {
        const [token] = await adminTarget`select token_hash from public.auth_sessions where user_id = ${ids.alice} and revoked_at is not null limit 1`;
        const rows = await app`select * from public.authenticate_session(${token.token_hash})`;
        expect(rows).toHaveLength(0);
      });

      it("returns no rows for an idle-exceeded session without app.user_id", async () => {
        const [token] = await adminTarget`select token_hash from public.auth_sessions where user_id = ${ids.alice} and last_seen_at < now() - interval '30 minutes' and revoked_at is null limit 1`;
        const rows = await app`select * from public.authenticate_session(${token.token_hash})`;
        expect(rows).toHaveLength(0);
      });

      it("returns no rows for an inactive profile without app.user_id", async () => {
        const [token] = await adminTarget`select s.token_hash from public.auth_sessions s join public.profiles p on p.id = s.user_id where p.id = ${ids.carol} limit 1`;
        const rows = await app`select * from public.authenticate_session(${token.token_hash})`;
        expect(rows).toHaveLength(0);
      });

      it("returns no rows for an unknown token without app.user_id", async () => {
        const rows = await app`select * from public.authenticate_session(${randomBytes(16).toString("hex")})`;
        expect(rows).toHaveLength(0);
      });

      it("rejects an empty token hash without touching tables", async () => {
        const rows = await app`select * from public.authenticate_session('')`;
        expect(rows).toHaveLength(0);
      });
    });

    describe("session_failure_reason()", () => {
      it("returns superseded for a superseded-but-not-expired token", async () => {
        const [token] = await adminTarget`select token_hash from public.auth_sessions where user_id = ${ids.alice} and revoked_reason = 'superseded' and expires_at > now() limit 1`;
        const rows = await app`select * from public.session_failure_reason(${token.token_hash})`;
        expect(rows).toHaveLength(1);
        expect(rows[0].reason).toBe("superseded");
      });

      it("returns no row for a token without a superseded revocation", async () => {
        const rows = await app`select * from public.session_failure_reason(${randomToken()})`;
        expect(rows).toHaveLength(0);
      });
    });

    describe("auth_credential_by_email() — credential lookup before identity is known", () => {
      it("returns credential columns by email without app.user_id", async () => {
        const rows = await app`select * from public.auth_credential_by_email('alice@rls.test')`;
        expect(rows).toHaveLength(1);
        expect(rows[0].user_id).toBe(ids.alice);
        expect(typeof rows[0].password_hash).toBe("string");
        expect(rows[0].status).toBe("active");
      });

      it("returns no rows for an unknown email without app.user_id", async () => {
        const rows = await app`select * from public.auth_credential_by_email('no-such-user@rls.test')`;
        expect(rows).toHaveLength(0);
      });
    });

    describe("RLS: auth_sessions direct access", () => {
      it("select without GUC returns zero rows (fail-closed)", async () => {
        const rows = await app`select count(*)::int as n from public.auth_sessions`;
        expect(rows[0].n).toBe(0);
      });

      it("select with app.user_id = alice returns alice's rows only", async () => {
        const rows = await app.begin(async (tx) => {
          await tx`select set_config('app.user_id', ${ids.alice}, true)`;
          return tx`select id, user_id from public.auth_sessions`;
        });
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every((row) => row.user_id === ids.alice)).toBe(true);
      });

      it("alice cannot read bob's session rows", async () => {
        const rows = await app.begin(async (tx) => {
          await tx`select set_config('app.user_id', ${ids.alice}, true)`;
          return tx`select id from public.auth_sessions where user_id = ${ids.bob}`;
        });
        expect(rows).toHaveLength(0);
      });

      it("bob cannot read alice's session rows", async () => {
        const rows = await app.begin(async (tx) => {
          await tx`select set_config('app.user_id', ${ids.bob}, true)`;
          return tx`select id from public.auth_sessions where user_id = ${ids.alice}`;
        });
        expect(rows).toHaveLength(0);
      });

      it("platform admin GUC reads all session rows", async () => {
        const rows = await app.begin(async (tx) => {
          await tx`select set_config('app.user_id', ${ids.platformAdmin}, true)`;
          return tx`select count(*)::int as n from public.auth_sessions`;
        });
        expect(rows[0].n).toBeGreaterThan(0);
        const [all] = await adminTarget`select count(*)::int as n from public.auth_sessions`;
        expect(rows[0].n).toBe(all.n);
      });

      it("owner can update own session when identity GUC is set (revoke pattern)", async () => {
        const [token] = await adminTarget`select token_hash from public.auth_sessions where user_id = ${ids.alice} and revoked_at is null limit 1`;
        let sessionId = "";
        const updated = await app.begin(async (tx) => {
          await tx`select set_config('app.user_id', ${ids.alice}, true)`;
          const [session] = await tx`select id from public.auth_sessions where token_hash = ${token.token_hash} limit 1`;
          if (!session) throw new Error("session not found");
          sessionId = session.id;
          return tx`update public.auth_sessions set revoked_at = now(), revoked_reason = 'signed_out' where id = ${session.id} returning id`;
        });
        expect(updated).toHaveLength(1);
        const [still] = await adminTarget`select revoked_at from public.auth_sessions where id = ${sessionId}`;
        expect(still.revoked_at).not.toBeNull();
      });

      it("another user cannot update alice's session", async () => {
        const [token] = await adminTarget`select token_hash from public.auth_sessions where user_id = ${ids.alice} and revoked_at is null limit 1`;
        let sessionId = "";
        await app.begin(async (tx) => {
          await tx`select set_config('app.user_id', ${ids.alice}, true)`;
          const [session] = await tx`select id from public.auth_sessions where token_hash = ${token.token_hash} limit 1`;
          if (!session) throw new Error("session not found");
          sessionId = session.id;
        });
        const updated = await app.begin(async (tx) => {
          await tx`select set_config('app.user_id', ${ids.bob}, true)`;
          return tx`update public.auth_sessions set revoked_at = now(), revoked_reason = 'signed_out' where id = ${sessionId} returning id`;
        });
        expect(updated).toHaveLength(0);
        const [still] = await adminTarget`select revoked_at from public.auth_sessions where id = ${sessionId}`;
        expect(still.revoked_at).toBeNull();
      });
    });

    describe("RLS: local_credentials direct access", () => {
      it("select without GUC returns zero rows", async () => {
        const rows = await app`select count(*)::int as n from public.local_credentials`;
        expect(rows[0].n).toBe(0);
      });

      it("select with app.user_id = alice returns alice's credential only", async () => {
        const rows = await app.begin(async (tx) => {
          await tx`select set_config('app.user_id', ${ids.alice}, true)`;
          return tx`select user_id from public.local_credentials`;
        });
        expect(rows).toHaveLength(1);
        expect(rows[0].user_id).toBe(ids.alice);
      });

      it("alice cannot read bob's credential", async () => {
        const rows = await app.begin(async (tx) => {
          await tx`select set_config('app.user_id', ${ids.alice}, true)`;
          return tx`select user_id from public.local_credentials where user_id = ${ids.bob}`;
        });
        expect(rows).toHaveLength(0);
      });
    });

    describe("RLS: positions (service-role policy decision)", () => {
      it("permission_core_app reads all positions (app-enforced RBAC, no owner column)", async () => {
        const rows = await app`select count(*)::int as n from public.positions`;
        expect(rows[0].n).toBeGreaterThan(0);
      });

      it("permission_core_app can insert a position (trusted service role)", async () => {
        const newId = crypto.randomUUID();
        const inserted = await app`insert into public.positions(id, code, name, role_id) values (${newId}, 'pos-insert-test', 'Inserted position', ${roleId}) returning id`;
        expect(inserted).toHaveLength(1);
        await app`delete from public.positions where id = ${newId}`;
      });
    });

    describe("identity GUC lifecycle", () => {
      it("set_config inside a transaction is visible to current_platform_user_id(); RESET clears it", async () => {
        const [set] = await app.begin(async (tx) => {
          await tx`select set_config('app.user_id', ${ids.alice}, true)`;
          return tx`select public.current_platform_user_id() as uid`;
        });
        expect(set.uid).toBe(ids.alice);
        await app`reset app.user_id`;
        const [unset] = await app`select public.current_platform_user_id() as uid`;
        expect(unset.uid).toBeNull();
      });
    });
  },
);
