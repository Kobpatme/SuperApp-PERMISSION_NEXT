// PostgreSQL read-only probe for car-booking module staging analysis
// Run from within the project directory to use local postgres package

import postgres from 'postgres';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';

// Read .env.local to get database URL
const envPath = resolve(process.cwd() + '/.env.local');
const raw = await readFile(envPath, 'utf8');
const env = new Map();
for (const line of raw.split(/\r?\n/)) {
  const t = line.trim();
  if (!t || t.startsWith('#')) continue;
  const i = t.indexOf('=');
  if (i < 1) continue;
  env.set(t.slice(0, i).trim(), t.slice(i + 1).trim().replace(/^["']|["']$/g, ''));
}

function label(url) {
  const u = new URL(url);
  return `${u.hostname}:${u.port || 5432}/${u.pathname.replace(/^\//, '')} as ${u.username}`;
}

async function probe() {
  // First check CORE database for permissions/migrations context
  const coreTarget = env.get('DATABASE_URL');
  if (coreTarget) {
    console.log('\n=== PROBING CORE DATABASE ===');
    const coreDb = postgres(coreTarget, { max: 1, prepare: false, onnotice: () => {}, connect_timeout: 8 });
    try {
      const [info] = await coreDb`select current_database() as db, current_user as usr`;
      console.log(JSON.stringify({ core_connectivity: info.usr + '@' + info.db }, null, 2));

      // Check if schema_migrations exists and has car migrations
      const migCheck = await coreDb.unsafe(`select to_regclass('public.schema_migrations') is not null as present`);
      if (migCheck[0].present) {
        const carMig = await coreDb`select name from public.schema_migrations where name like '0024_%' or name like '0025_%' or name like '0026_%' or name like '0027_%'`;
        console.log(JSON.stringify({ core_car_migrations_recorded: carMig.map(m => m.name) }, null, 2));
      } else {
        console.log(JSON.stringify({ core_schema_migrations: 'NOT PRESENT' }, null, 2));
      }

      // Check if car tables exist in core (shouldn't, but verify)
      const carTables = ['car_booking_cars','car_booking_bookings','car_booking_logs','car_booking_settings','car_booking_osp_jobs','car_booking_osp_state'];
      for (const t of carTables) {
        const tbl = await coreDb.unsafe(`select to_regclass('public.${t}') is not null as exists`);
      }

      // Check helper roles
      const roles = await coreDb`select rolname,rolsuper,rolbypassrls,rolcanlogin,rolinherit from pg_roles where rolname in ('car_booking_calendar_reader','car_booking_service_worker','car_booking_access_manager')`;
      console.log(JSON.stringify({ core_helper_roles: roles }, null, 2));

      // Check if permission_car_booking_runtime exists and its attributes
      const runtimeRole = await coreDb`select rolname,rolsuper,rolbypassrls,rolcanlogin,rolinherit from pg_roles where rolname='permission_car_booking_runtime'`;
      console.log(JSON.stringify({ core_runtime_role: runtimeRole[0] || 'NOT FOUND' }, null, 2));

      // Check permissions
      const perms = await coreDb`select code from public.permissions where code like 'car_booking%' order by code`;
      console.log(JSON.stringify({ core_car_booking_permissions: perms.map(p => p.code) }, null, 2));

    } catch(e) {
      console.log(JSON.stringify({ core_error: e.code || e.name, message: String(e.message).slice(0,200) }, null, 2));
    } finally {
      await coreDb.end({ timeout: 3 }).catch(()=>{}); 
    }
  }

  const target = env.get('CAR_BOOKING_DATABASE_URL');
  if (!target) {
    console.log(JSON.stringify({ error: 'CAR_BOOKING_DATABASE_URL missing', suggestion: 'Module is not configured for local staging' }, null, 2));
    return;
  }
  
  const db = postgres(target, { max: 1, prepare: false, onnotice: () => {}, connect_timeout: 8 });
  
  try {
    console.log(JSON.stringify({ probe_target: label(target) }, null, 2));

    // 1. Basic connectivity test
    const [info] = await db`select current_database() as db, current_user as usr`;
    console.log(JSON.stringify({ connectivity: info.usr + '@' + info.db }, null, 2));

    // 2. Check role existence and attributes
    const roles = await db`select rolname from pg_roles where rolname in ('permission_car_booking_runtime','car_booking_calendar_reader','car_booking_service_worker','car_booking_access_manager') order by rolname`;
    console.log(JSON.stringify({ roles_found: roles.map(r => r.rolname) }, null, 2));

    // 3. Detailed role attributes
    const roleDetails = await db`select rolname,rolsuper,rolbypassrls,rolcanlogin,rolinherit from pg_roles where rolname = 'permission_car_booking_runtime'`;
    console.log(JSON.stringify({ permission_car_booking_runtime_attributes: roleDetails[0] }, null, 2));

    // 4. Check car-booking tables exist and their RLS status
    const tables = ['car_booking_cars','car_booking_bookings','car_booking_logs','car_booking_settings','car_booking_osp_jobs','car_booking_osp_state'];
    const tbls = await db`select c.relname,c.relrowsecurity as rls,c.relforcerowsecurity as force,pg_get_userbyid(c.relowner) as owner from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ${db(tables)} order by c.relname`;
    console.log(JSON.stringify({ car_tables_rls: tbls }, null, 2));

    // 5. Check migrations applied
    const mig = await db`select name from public.schema_migrations where name like '0024_%' or name like '0025_%' or name like '0026_%' or name like '0027_%' order by name`;
    console.log(JSON.stringify({ car_booking_migrations: mig.map(m => m.name) }, null, 2));

    // 6. Check grants on tables for runtime role
    const tableGrants = [];
    for (const t of tables) {
      const tbl = await db.unsafe(`select has_table_privilege('permission_car_booking_runtime', 'public.${t}', 'SELECT') as sel, has_table_privilege('permission_car_booking_runtime', 'public.${t}', 'INSERT') as ins, has_table_privilege('permission_car_booking_runtime', 'public.${t}', 'UPDATE') as upd`);
      tableGrants.push({ table: t, SELECT: tbl[0].sel, INSERT: tbl[0].ins, UPDATE: tbl[0].upd });
    }
    console.log(JSON.stringify({ runtime_table_grants: tableGrants }, null, 2));

    // 7. Check function grants
    const functions = ['car_booking_has_access(text,uuid)','car_booking_calendar(timestamptz,timestamptz)','car_booking_lock_car(uuid)','car_booking_previous_unreturned(uuid)','car_booking_sync_return(uuid)','car_booking_vehicle_state()','car_booking_busy_cars(timestamptz,timestamptz)','car_booking_can_manage_access()','car_booking_access_users()','car_booking_set_user_access(uuid,boolean,boolean)'];
    const fnGrants = [];
    for (const f of functions) {
      try {
        const oid = await db`select to_regprocedure(${'public.' + f})::oid as oid`;
        if (oid[0].oid) {
          const exe = await db.unsafe(`select has_function_privilege('permission_car_booking_runtime', 'public.${f}', 'EXECUTE') as exe`);
          fnGrants.push({ function: f, EXECUTE: exe[0].exe, oid: oid[0].oid });
        } else {
          fnGrants.push({ function: f, EXECUTE: 'MISSING', oid: null });
        }
      } catch(e) {
        fnGrants.push({ function: f, EXECUTE: 'ERROR', detail: e.message.slice(0,50) });
      }
    }
    console.log(JSON.stringify({ runtime_function_grants: fnGrants }, null, 2));

    // 8. Check PUBLIC execute - security flag
    const publicExecute = [];
    for (const f of functions) {
      try {
        const [acl] = await db.unsafe(`select exists(select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=to_regprocedure('public.${f}'::regprocedure) and a.grantee=0 and a.privilege_type='EXECUTE') as exposed`);
        publicExecute.push({ function: f, PUBLIC_execute: acl.exposed });
      } catch {}
    }
    console.log(JSON.stringify({ public_execute_check: publicExecute }, null, 2));

    // 9. Check car_booking_calendar_reader role (NOLOGIN, etc)
    const calReader = await db`select rolname,rolsuper,rolbypassrls,rolcanlogin,rolinherit from pg_roles where rolname='car_booking_calendar_reader'`;
    console.log(JSON.stringify({ car_booking_calendar_reader: calReader[0] }, null, 2));

    // 10. Check car_booking_service_worker role
    const svcWorker = await db`select rolname,rolsuper,rolbypassrls,rolcanlogin,rolinherit from pg_roles where rolname='car_booking_service_worker'`;
    console.log(JSON.stringify({ car_booking_service_worker: svcWorker[0] }, null, 2));

    // 11. Check for membership of runtime in helper roles
    const helperMembership = await db.unsafe(`select pg_has_role('permission_car_booking_runtime','car_booking_calendar_reader','MEMBER') as calendar_reader, pg_has_role('permission_car_booking_runtime','car_booking_service_worker','MEMBER') as service_worker, pg_has_role('permission_car_booking_runtime','car_booking_access_manager','MEMBER') as access_manager`);
    console.log(JSON.stringify({ runtime_not_member_of_helpers: !helperMembership[0].calendar_reader && !helperMembership[0].service_worker && !helperMembership[0].access_manager }, null, 2));

    // 12. Check app.user_id setting capability
    const canSetUserId = await db.unsafe(`select current_setting('app.user_id', true) as user_id_setting`);
    console.log(JSON.stringify({ set_config_available: !canSetUserId[0].user_id_setting }, null, 2));

    // 13. Check core tables row counts (for context)
    const coreTables = ['profiles','local_credentials','roles','role_permissions','user_role_assignments','data_scope_grants','permissions'];
    const coreCounts = {};
    for (const t of coreTables) {
      try {
        const r = await db.unsafe(`select count(*)::int as c from public.${t}`);
        coreCounts[t] = r[0].c;
      } catch(e) {
        coreCounts[t] = `ERR:${e.code || 'unknown'}`;
      }
    }
    console.log(JSON.stringify({ core_table_counts: coreCounts }, null, 2));

    // 14. Check car_booking_settings config
    const settings = await db`select parking_floors from car_booking_settings where id=1`;
    if (settings.length) console.log(JSON.stringify({ car_booking_settings: settings[0] }, null, 2));

  } catch(e) {
    console.log(JSON.stringify({ error: e.code || e.name, message: String(e.message).slice(0,300) }, null, 2));
  } finally {
    await db.end({ timeout: 3 }).catch(()=>{}); 
  }
}

await probe();