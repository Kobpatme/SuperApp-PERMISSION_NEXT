import { config } from 'dotenv';
import { spawnSync } from 'node:child_process';
import postgres from 'postgres';

config({ path: '.env.local' });
const source = process.env.DATABASE_URL_MIGRATE;
if (!source || !process.env.DATABASE_URL) throw new Error('Database URLs required');
const url = new URL(source);
if (!['127.0.0.1', 'localhost', '::1'].includes(url.hostname) || url.port !== '5432') throw new Error('Local PostgreSQL :5432 required');
url.pathname = '/postgres';
const db = postgres(url.href, { max: 1, prepare: false });
const name = 'permission_next_admin_delete_test';
let ran = false;
let failed = false;
try {
  const [server] = await db`select current_database() as db, inet_server_port() as port`;
  if (server.db !== 'postgres' || server.port !== 5432) throw new Error('Unexpected control database');
  const existing = await db`select datname from pg_database where datname=${name}`;
  console.log(`BASELINE preexisting=${existing.length}`);
  ran = existing.length === 0;
  const child = spawnSync('npm.cmd', ['run', 'test:admin-delete:db'], { stdio: 'inherit', env: process.env, shell: true });
  console.log(`npm run test:admin-delete:db exit=${child.status ?? 1}`);
  if (child.status !== 0) failed = true;
} catch (error) {
  failed = true;
  console.error(error.message);
} finally {
  try {
    if (ran) {
      await db.unsafe(`drop database ${name}`);
      const [left] = await db`select count(*)::integer as count from pg_database where datname=${name}`;
      console.log(`BASELINE DROP remaining=${left.count} exit=0`);
      if (left.count !== 0) failed = true;
    }
  } catch (error) { failed = true; console.error(`BASELINE cleanup failed: ${error.message}`); }
  await db.end();
}
if (failed) process.exitCode = 1;
