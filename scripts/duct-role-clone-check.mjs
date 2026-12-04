// Verifies Core/Duct audit RLS against the requested backup in an isolated PostgreSQL cluster.
import postgres from "postgres";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { randomInt } from "node:crypto";

const source = process.env.DATABASE_URL_MIGRATE || process.env.DATABASE_URL;
if (!source) throw new Error("DATABASE_URL_MIGRATE or DATABASE_URL must be supplied in the process environment (DSN is never printed)");
const pgBin = process.env.DUCT_ROLE_PG_BIN;
if (!pgBin) throw new Error("DUCT_ROLE_PG_BIN must point to the PostgreSQL bin directory");
const sourceUrl = new URL(source);
if (!["127.0.0.1", "localhost", "[::1]"].includes(sourceUrl.hostname) || sourceUrl.pathname !== "/permission_superapp_dev") {
  throw new Error("Clone source must be the local permission_superapp_dev database");
}
const backup = resolve(".data/backups/manual/uat-seed-pre-20261204-0851.dump");
const bin = resolve(pgBin);
const pg = name => join(bin, `${name}.exe`);
const run = (name, args, options = {}) => {
  const result = spawnSync(pg(name), args, { encoding: "utf8", windowsHide: true, maxBuffer: 24 * 1024 * 1024, ...options });
  if (result.error || result.status !== 0) throw new Error(`${name} failed (exit ${result.status ?? "spawn"}); output withheld`);
  return result.stdout ?? "";
};
const scratchRoot = process.env.TMPDIR;
if (!scratchRoot) throw new Error("TMPDIR must point to the active Hermes scratch directory");
const clusterRoot = await mkdtemp(join(resolve(scratchRoot), "duct-role-cluster-"));
const cluster = join(clusterRoot, "data");
const port = randomInt(55450, 55550);
let started = false;
let cloneDb;
let admin;
let core;
try {
  const sourceDb = postgres(source, { max: 1, prepare: false });
  try {
    const [identity] = await sourceDb`select current_database() as name,inet_server_addr()::text as address,inet_server_port() as port`;
    if (identity.name !== "permission_superapp_dev" || !["127.0.0.1", "127.0.0.1/32", "::1", "::1/128", "::ffff:127.0.0.1"].includes(identity.address)) throw new Error(`Unexpected clone source identity: database=${identity.name}, address=${identity.address}, port=${identity.port}`);
  } finally { await sourceDb.end(); }

  const password = decodeURIComponent(sourceUrl.password);
  const sourceEnv = { ...process.env, PGPASSWORD: password };
  run("initdb", ["-D", cluster, "-U", "postgres", "--encoding=UTF8", "--locale=C", "--auth=trust"]);
  run("pg_ctl", ["-D", cluster, "-l", join(clusterRoot, "postgres.log"), "-o", `-h 127.0.0.1 -p ${port}`, "-w", "start"]);
  started = true;

  // Read only cluster roles from the local source. No passwords are exported; output stays in memory.
  const globals = run("pg_dumpall", ["--host", sourceUrl.hostname, "--port", sourceUrl.port || "5432", "--username", decodeURIComponent(sourceUrl.username), "--roles-only", "--no-role-passwords"], { env: sourceEnv });
  run("psql", ["--host", "127.0.0.1", "--port", String(port), "--username", "postgres", "--dbname", "postgres", "--set", "ON_ERROR_STOP=1"], { input: globals });

  admin = postgres(`postgres://postgres@127.0.0.1:${port}/postgres`, { max: 1, prepare: false });
  cloneDb = `duct_rls_clone_${process.pid}_${randomInt(1000, 9999)}`;
  await admin.unsafe(`create database ${cloneDb}`);
  await admin.end(); admin = undefined;
  run("pg_restore", ["--host", "127.0.0.1", "--port", String(port), "--username", "postgres", "--dbname", cloneDb, "--exit-on-error", "--no-owner", "--no-privileges", backup]);

  admin = postgres(`postgres://postgres@127.0.0.1:${port}/${cloneDb}`, { max: 1, prepare: false });
  await admin.unsafe(await (await import("node:fs/promises")).readFile("supabase/migrations/0095_duct_runtime_noninheriting_membership.sql", "utf8"));
  const [membership] = await admin`select m.inherit_option as inherit,m.set_option as set from pg_auth_members m join pg_roles x on x.oid=m.member join pg_roles r on r.oid=m.roleid where x.rolname='permission_core_app' and r.rolname='duct_rental_runtime'`;
  if (membership?.inherit !== false || membership?.set !== true) throw new Error("0095 did not establish INHERIT=false, SET=true");
  const [policy] = await admin`select polpermissive as permissive,pg_get_expr(polwithcheck,polrelid) as check_expr from pg_policy p join pg_class c on c.oid=p.polrelid where c.relname='audit_logs' and p.polname='duct_audit_boundary'`;
  if (policy?.permissive !== false || !policy.check_expr.includes("module_id = 'duct-rental'") || !policy.check_expr.includes("current_platform_user_id")) throw new Error("duct_audit_boundary was not preserved as restrictive with its checks");
  const actors = await admin`select id from public.profiles order by id limit 2`;
  if (actors.length < 2) throw new Error("Backup does not contain two actors needed for actor-mismatch proof");
  await admin.end(); admin = undefined;

  core = postgres(`postgres://permission_core_app@127.0.0.1:${port}/${cloneDb}`, { max: 1, prepare: false });
  await core.begin(async tx => {
    await tx`select set_config('app.user_id',${actors[0].id},true)`;
    const [result] = await tx`insert into public.audit_logs(actor_id,module_id,action,entity_type,entity_id,request_id,sequence,prev_hash,hash) values(${actors[0].id},'core','clone_rls_check','test','core-ok',gen_random_uuid()::text,nextval('public.audit_logs_sequence_seq'),null,null) returning id`;
    if (!result?.id) throw new Error("Core audit row was not inserted");
  });
  await core.end(); core = undefined;

  const duct = postgres(`postgres://permission_core_app@127.0.0.1:${port}/${cloneDb}`, { max: 1, prepare: false });
  try {
    await duct.begin(async tx => {
      await tx.unsafe("set local role duct_rental_runtime");
      await tx`select set_config('app.user_id',${actors[0].id},true)`;
      await tx`insert into public.audit_logs(actor_id,module_id,action,entity_type,entity_id,request_id,sequence,prev_hash,hash) values(${actors[0].id},'duct-rental','clone_rls_check','test','duct-ok',gen_random_uuid()::text,nextval('public.audit_logs_sequence_seq'),null,null)`;
    });
    const rejected = [
      () => duct.begin(async tx => { await tx.unsafe("set local role duct_rental_runtime"); await tx`select set_config('app.user_id',${actors[0].id},true)`; await tx`insert into public.audit_logs(actor_id,module_id,action,entity_type,entity_id,request_id,sequence,prev_hash,hash) values(${actors[0].id},'core','clone_rls_check','test','wrong-module',gen_random_uuid()::text,nextval('public.audit_logs_sequence_seq'),null,null)`; }),
      () => duct.begin(async tx => { await tx.unsafe("set local role duct_rental_runtime"); await tx`select set_config('app.user_id',${actors[0].id},true)`; await tx`insert into public.audit_logs(actor_id,module_id,action,entity_type,entity_id,request_id,sequence,prev_hash,hash) values(${actors[1].id},'duct-rental','clone_rls_check','test','wrong-actor',gen_random_uuid()::text,nextval('public.audit_logs_sequence_seq'),null,null)`; }),
    ];
    for (const attempt of rejected) {
      let denied = false;
      try { await attempt(); } catch (error) { denied = error.code === "42501"; }
      if (!denied) throw new Error("Duct audit boundary failed to reject invalid module/actor (expected SQLSTATE 42501)");
    }
  } finally { await duct.end(); }
  console.log(JSON.stringify({ sourceBackup: "uat-seed-pre-20261204-0851.dump", isolatedCluster: true, membership: "INHERIT=false SET=true", coreAudit: "PASS", ductAudit: "PASS", wrongModule: "DENIED (42501)", wrongActor: "DENIED (42501)", policy: "RESTRICTIVE with module and actor checks" }));
} finally {
  if (core) await core.end().catch(() => {});
  if (admin) await admin.end().catch(() => {});
  if (started) {
    try { run("pg_ctl", ["-D", cluster, "-m", "fast", "-w", "stop"]); } catch {}
  }
  await rm(clusterRoot, { recursive: true, force: true });
}
