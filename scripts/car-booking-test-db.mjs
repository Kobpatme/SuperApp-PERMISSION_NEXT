import { config } from 'dotenv';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import postgres from 'postgres';

export const testDatabaseName = 'permission_next_car_booking_test';
export function carBookingTestUrl() {
  config({ path: '.env.local', quiet: true });
  // Test fixtures need an operator connection for DDL/fixture setup. Runtime
  // assertions still switch to car_booking_test_runtime inside transactions.
  const value = process.env.CAR_BOOKING_TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!value) throw new Error('Local test connection is required (not printed)');
  const target = new URL(value);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)) throw new Error('Car tests require loopback PostgreSQL');
  if (process.env.CAR_BOOKING_TEST_DATABASE_URL && target.pathname !== `/${testDatabaseName}`) throw new Error('Unexpected car test database');
  target.pathname = `/${testDatabaseName}`;
  return target;
}
export async function initializeCarBookingTestDb() {
  const target = carBookingTestUrl();
  const operatorSource = process.env.DATABASE_URL_MIGRATE;
  if (!operatorSource) throw new Error('DATABASE_URL_MIGRATE is required for isolated car-booking schema setup');
  const operatorTarget = new URL(operatorSource); operatorTarget.pathname = '/postgres';
  const operator = postgres(operatorTarget.href, { max: 1, onnotice: () => {} });
  try {
    if (!(await operator`select 1 from pg_database where datname=${testDatabaseName}`).length) {
      await operator.unsafe(`create database ${testDatabaseName}`);
    }
  } finally { await operator.end(); }
  const elevatedTarget = new URL(operatorTarget); elevatedTarget.pathname = `/${testDatabaseName}`;
  const migration = spawnSync(process.execPath, ['scripts/migrate-postgres.mjs'], {
    stdio: 'inherit', env: { ...process.env, DATABASE_URL_MIGRATE: elevatedTarget.href },
  });
  if (migration.status !== 0) throw new Error(`Car-booking migration failed (${migration.status ?? 1})`);
  const db = postgres(elevatedTarget.href, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await db`create table if not exists public.schema_migrations(name text primary key,applied_at timestamptz not null default now())`;
    let applied = 0;
    for (const name of (await readdir('supabase/migrations')).filter(n => /^\d.*\.sql$/.test(n)).sort()) {
      if ((await db`select 1 from public.schema_migrations where name=${name}`).length) continue;
      await db.begin(async tx => {
        await tx.unsafe(await readFile(resolve('supabase/migrations', name), 'utf8'));
        await tx`insert into public.schema_migrations(name) values(${name})`;
      });
      applied++;
    }
    const tables = await db`select schemaname,tablename from pg_tables where schemaname='public' and tablename <> 'schema_migrations'`;
    if (tables.length) await db.unsafe(`truncate table ${tables.map(({ schemaname, tablename }) => `"${schemaname.replaceAll('"', '""')}"."${tablename.replaceAll('"', '""')}"`).join(',')} cascade`);
    await db`insert into public.car_booking_osp_state(id) values(1) on conflict (id) do nothing`;
    await db`update public.car_booking_osp_state set lease_token=null,lease_expires_at=null where id=1`;
    await db`insert into public.permissions(code,module_id,resource,action,description) values
      ('car_booking.module.admin','car_booking','module','admin','test fixture'),
      ('car_booking.module.use','car_booking','module','use','test fixture'),
      ('core.user.manage','core','user','manage','test fixture'),
      ('building.record.read','building','record','read','test fixture'),
      ('building.record.update','building','record','update','test fixture'),
      ('work.task.read','work','task','read','test fixture') on conflict (code) do nothing`;
    await db`insert into public.car_booking_settings(id,parking_floors,accept_new_bookings) values(1,array['2A','2B','3A','3B','4A','4B','5A','5B','6A','6B','7A','7B','8A','8B'],true) on conflict (id) do update set parking_floors=excluded.parking_floors,accept_new_bookings=excluded.accept_new_bookings,version=1`;
    await db`insert into public.roles(id,code,name) values
      (gen_random_uuid(),'car_booking_use','Car booking test user'),
      (gen_random_uuid(),'car_booking_admin','Car booking test admin') on conflict (code) do nothing`;
    await db`insert into public.role_permissions(role_id,permission_code) select id,'car_booking.module.use' from public.roles where code='car_booking_use' on conflict do nothing`;
    await db`insert into public.role_permissions(role_id,permission_code) select id,'car_booking.module.admin' from public.roles where code='car_booking_admin' on conflict do nothing`;
    await db.unsafe(`do $$ begin
      if not exists(select 1 from pg_roles where rolname='car_booking_test_runtime') then
        create role car_booking_test_runtime nologin noinherit nosuperuser nobypassrls;
      end if;
      if exists(select 1 from pg_roles where rolname='car_booking_test_runtime' and (rolsuper or rolbypassrls or rolcanlogin)) then
        raise exception 'Unsafe test runtime role';
      end if;
      if exists(select 1 from pg_roles where rolname='permission_core_app') then
        execute 'grant permission_core_runtime to permission_core_app';
        execute 'grant car_booking_test_runtime to permission_core_app';
      end if;
    end $$;
    grant usage on schema public to car_booking_test_runtime;
    grant select,insert,update,delete on public.car_booking_cars,public.car_booking_bookings,public.car_booking_logs to car_booking_test_runtime;
    grant select,insert,update,delete,truncate on public.car_booking_cars,public.car_booking_bookings,public.car_booking_logs,public.car_booking_osp_jobs,public.car_booking_osp_state to permission_core_app;
    grant select on public.car_booking_osp_report to car_booking_test_runtime;
    grant execute on function public.car_booking_has_access(text,uuid),public.car_booking_calendar(timestamptz,timestamptz) to car_booking_test_runtime;`);
    await db.unsafe(`grant execute on function public.car_booking_lock_car(uuid),public.car_booking_previous_unreturned(uuid),public.car_booking_sync_return(uuid),public.car_booking_vehicle_state(),public.car_booking_busy_cars(timestamptz,timestamptz) to car_booking_test_runtime;
      grant insert on public.audit_logs,public.activity_events,public.outbox_messages to car_booking_test_runtime;`);
    await db.unsafe(`grant select,update on public.car_booking_settings to car_booking_test_runtime;
      grant execute on function public.car_booking_can_manage_access(),public.car_booking_access_users(),public.car_booking_set_user_access(uuid,boolean,boolean) to car_booking_test_runtime;`);
    await db.unsafe(`grant select,insert,update on public.car_booking_osp_jobs to car_booking_test_runtime; grant select,update on public.car_booking_osp_state to car_booking_test_runtime;`);
    const [{ count }] = await db`select count(*)::int as count from public.schema_migrations`;
    console.log(JSON.stringify({ database: testDatabaseName, applied, migrations: count, role: 'non-owner/non-superuser/NOBYPASSRLS' }));
  } finally { await db.end(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await initializeCarBookingTestDb(); }
  catch (error) { console.error(JSON.stringify({ error: 'Isolated migration failed', code: error.code || error.name })); process.exitCode = 1; }
}
