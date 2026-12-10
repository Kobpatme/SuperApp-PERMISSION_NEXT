import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import postgres from "postgres";

config({ path: ".env.local" });
const source = process.env.DATABASE_URL_MIGRATE;
if (!source) throw new Error("DATABASE_URL_MIGRATE missing");
const url = new URL(source);
if (!['127.0.0.1', 'localhost', '::1'].includes(url.hostname) || url.port !== '5432') throw new Error('Local PostgreSQL :5432 required');
const name = `permission_next_moduleseed_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const adminUrl = new URL(url);
adminUrl.pathname = '/postgres';
const targetUrl = new URL(url);
targetUrl.pathname = `/${name}`;
const admin = postgres(adminUrl.href, { max: 1, prepare: false });
let created = false;
let failure;
try {
  const [server] = await admin`select current_database() as db, inet_server_port() as port`;
  if (server.db !== 'postgres' || server.port !== 5432) throw new Error('Unexpected control database');
  await admin.unsafe(`create database ${name}`);
  created = true;
  console.log(`CREATE ${name}: exit=0`);
  const db = postgres(targetUrl.href, { max: 1, prepare: false });
  try {
    const files = (await readdir('supabase/migrations')).filter(f => /^\d+.*\.sql$/.test(f)).sort();
    const [identity] = await db`select current_database() as db`;
    if (identity.db !== name) throw new Error('Wrong target database');
    await db`create table public.schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
    let before;
    for (const file of files) {
      const text = await readFile(`supabase/migrations/${file}`, 'utf8');
      await db.unsafe('begin');
      try {
        await db.unsafe(text);
        await db`insert into public.schema_migrations(name) values(${file})`;
        await db.unsafe('commit');
      } catch (error) {
        await db.unsafe('rollback');
        throw new Error(`Migration ${file} failed (${error.code ?? error.name})`);
      }
      if (file.startsWith('0101_')) {
        before = await db`select module_id,enabled,version from public.core_module_settings order by module_id`;
        console.log('BEFORE 0102:', JSON.stringify(before));
      }
      console.log(`APPLY ${file}: exit=0`);
    }
    const after = await db`select module_id,enabled,version from public.core_module_settings order by module_id`;
    const gate = await db`select module_id, (false or exists(select 1 from public.core_module_settings s where s.module_id=m.module_id and s.enabled)) as ordinary_enabled from (values ('permission-out'),('site-facility')) m(module_id) order by module_id`;
    console.log('AFTER:', JSON.stringify(after));
    console.log('NON_ADMIN_POLICY_0068:', JSON.stringify(gate));
    if (!before || before.length !== 5 || after.length !== 7 || before.some(row => !after.some(next => next.module_id === row.module_id && next.enabled === row.enabled && next.version === row.version)) || gate.length !== 2 || gate.some(row => !row.ordinary_enabled)) throw new Error('Seed assertion failed');
    console.log(`ASSERT migrations=${files.length} before=${before.length} after=${after.length} ordinary_enabled=${gate.length}: exit=0`);
  } finally { await db.end(); }
} catch (error) {
  failure = error;
  console.error(error.message);
} finally {
  try {
    if (created) {
      await admin.unsafe(`drop database ${name}`);
      const [remaining] = await admin`select count(*)::integer as count from pg_database where datname=${name}`;
      console.log(`DROP ${name}: remaining=${remaining.count} exit=0`);
      if (remaining.count !== 0) throw new Error('Database remains');
    }
  } catch (error) { failure ??= error; console.error(`Cleanup failed: ${error.message}`); }
  await admin.end();
}
if (failure) process.exitCode = 1;
