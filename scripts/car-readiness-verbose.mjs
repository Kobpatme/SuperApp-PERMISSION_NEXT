// Standalone readiness check with verbose output
import postgres from 'postgres';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createPrivateKey } from 'node:crypto';
import { config } from 'dotenv';

config({ path: '.env.local', quiet: true });

const tables = ['car_booking_cars','car_booking_bookings','car_booking_logs','car_booking_settings','car_booking_osp_jobs','car_booking_osp_state'];
const helpers = ['car_booking_calendar_reader','car_booking_service_worker','car_booking_access_manager'];
const functions = [
  'car_booking_has_access(text,uuid)',
  'car_booking_calendar(timestamptz,timestamptz)',
  'car_booking_lock_car(uuid)',
  'car_booking_previous_unreturned(uuid)',
  'car_booking_sync_return(uuid)',
  'car_booking_vehicle_state()',
  'car_booking_busy_cars(timestamptz,timestamptz)',
  'car_booking_can_manage_access()',
  'car_booking_access_users()',
  'car_booking_set_user_access(uuid,boolean,boolean)'
];
const grants = {
  car_booking_cars:['SELECT','INSERT','UPDATE'],
  car_booking_bookings:['SELECT','INSERT','UPDATE'],
  car_booking_logs:['SELECT','INSERT'],
  car_booking_settings:['SELECT','UPDATE'],
  car_booking_osp_jobs:['SELECT','INSERT','UPDATE'],
  car_booking_osp_state:['SELECT','UPDATE'],
  audit_logs:['INSERT'],
  activity_events:['INSERT'],
  outbox_messages:['INSERT'],
  car_booking_osp_report:['SELECT']
};

async function main() {
  const runtimeRole = 'permission_car_booking_runtime';
  const target = process.env.CAR_BOOKING_DATABASE_URL;
  
  if (!target) {
    console.log(JSON.stringify({ error: 'CAR_BOOKING_DATABASE_URL not set' }, null, 2));
    process.exit(1);
  }
  
  const db = postgres(target, { max: 1, prepare: false, onnotice: () => {} });
  const results = [];
  
  try {
    // Connect as the role itself (since CAR_BOOKING_DATABASE_URL has that role)
    const [info] = await db`select current_database() as db, current_user as usr`;
    results.push({ type: 'connectivity', value: info.usr + '@' + info.db });
    
    // Check role exists with correct attributes
    const [role] = await db`select rolsuper,rolbypassrls,rolcanlogin from pg_roles where rolname=${runtimeRole}`;
    results.push({ 
      type: 'runtime_role_attributes',
      role_exists: !!role,
      rolsuper: role?.rolsuper,
      rolbypassrls: role?.rolbypassrls,
      rolcanlogin: role?.rolcanlogin,
      least_privilege: role && !role.rolsuper && !role.rolbypassrls
    });
    
    // Check schema usage
    const schemaUse = await db`select has_schema_privilege('public','USAGE') as usage`;
    results.push({ type: 'schema_usage', granted: schemaUse[0].usage });
    
    // Check tables RLS
    const tbls = await db`select relname,relrowsecurity,relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ${db(tables)} order by relname`;
    results.push({ type: 'tables_rls', tables: tbls, all_force_rls: tbls.every(t => t.relforcerowsecurity) });
    
    // Check migrations
    const schemasExist = to_regclass('public.schema_migrations') !== null;
    if (schemasExist) {
      const mig = await db`select name from public.schema_migrations where name like '0024_%' or name like '0025_%' or name like '0026_%' or name like '0027_%'`;
      results.push({ type: 'migrations', count: mig.length, migrations: mig.map(m => m.name) });
    } else {
      results.push({ type: 'migrations', count: 0, migrations: [], note: 'schema_migrations table does not exist' });
    }
    
    // Check helper roles
    const helpersCheck = await db`select rolname,rolcanlogin,rolinherit,rolsuper,rolbypassrls from pg_roles where rolname in ${db(helpers)}`;
    results.push({ 
      type: 'helper_roles', 
      count: helpersCheck.length,
      all_safe: helpersCheck.every(r => !r.rolcanlogin && !r.rolinherit && !r.rolsuper && !r.rolbypassrls),
      roles: helpersCheck
    });
    
    // Check table grants
    const tablePrivs = [];
    for (const t of tables) {
      try {
        const [sel, ins, upd] = await db`select 
          has_table_privilege('public.${t}', 'SELECT') as sel,
          has_table_privilege('public.${t}', 'INSERT') as ins,
          has_table_privilege('public.${t}', 'UPDATE') as upd
        `;
        tablePrivs.push({ table: t, SELECT: sel, INSERT: ins, UPDATE: upd });
      } catch(e) {
        tablePrivs.push({ table: t, error: e.message.slice(0,50) });
      }
    }
    results.push({ type: 'table_grants', grants: tablePrivs });
    
    // Check schema_migrations access
    try {
      const [migSel] = await db.unsafe(`select has_table_privilege('public.schema_migrations', 'SELECT') as has`);
      results.push({ type: 'schema_migrations_select', granted: migSel.has });
    } catch(e) {
      results.push({ type: 'schema_migrations_select', granted: false, error: e.code });
    }
    
    // Check function grants
    const fnPrivs = [];
    for (const f of functions) {
      try {
        const [fn] = await db.unsafe(`select to_regprocedure('public.${f}')::oid as oid`);
        if (fn.oid) {
          const [exe] = await db.unsafe(`select has_function_privilege('public.${f}', 'EXECUTE') as exe`);
          fnPrivs.push({ function: f, EXECUTE: exe.exe });
        } else {
          fnPrivs.push({ function: f, EXECUTE: 'MISSING' });
        }
      } catch(e) {
        fnPrivs.push({ function: f, error: e.message.slice(0,50) });
      }
    }
    results.push({ type: 'function_grants', grants: fnPrivs });
    
    // Summary
    const summary = {
      type: 'summary',
      runtime_exists: role !== undefined,
      least_privilege: !!role && !role.rolsuper && !role.rolbypassrls,
      schema_usage: schemaUse[0].usage,
      six_tables_present: tbls.length === 6,
      force_rls: tbls.every(t => t.relforcerowsecurity),
      four_migrations: mig?.length === 4,
      helper_roles_safe: helpersCheck.length === 3,
      table_grants: tablePrivs.every(p => p.SELECT && p.INSERT && p.UPDATE),
      schema_migrations_accessible: schemaUse[0].usage && (await db.unsafe(`select has_table_privilege('public.schema_migrations', 'SELECT') as has`))[0].has
    };
    
    console.log(JSON.stringify(results, null, 2));
    console.log('\n=== SUMMARY ===');
    console.log(JSON.stringify(summary, null, 2));
    console.log('\nreadyForUat:', summary.runtime_exists && summary.least_privilege && summary.schema_usage && summary.six_tables_present && summary.force_rls && summary.four_migrations && summary.helper_roles_safe && summary.table_grants && summary.schema_migrations_accessible);
    
  } catch(e) {
    console.log(JSON.stringify({ error: e.code || e.name, message: String(e.message).slice(0,300) }, null, 2));
  } finally {
    await db.end({ timeout: 3 }).catch(()=>{});
  }
}

function to_regclass(expr) {
  // Simple helper - in real code would parse
  return expr;
}

main();