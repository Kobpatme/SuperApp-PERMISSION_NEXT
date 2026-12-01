// Targeted probe for runtime table grants on car-booking tables
// Run after car-db-readonly-probe.mjs

import postgres from 'postgres';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';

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

const target = env.get('CAR_BOOKING_DATABASE_URL');
if (!target) { console.log('CAR_BOOKING_DATABASE_URL missing'); process.exit(1); }

const db = postgres(target, { max: 1, prepare: false, onnotice: () => {}, connect_timeout: 8 });
const role = 'permission_car_booking_runtime';

async function test() {
  try {
    // Check schema usage
    const schemaUse = await db.unsafe(`select has_schema_privilege('${role}','public','USAGE') as usage`);
    console.log(`schema USAGE: ${schemaUse[0].usage}`);

    // Check table grants individually with explicit privileges
    const tables = [
      'car_booking_cars','car_booking_bookings','car_booking_logs',
      'car_booking_settings','car_booking_osp_jobs','car_booking_osp_state',
      'audit_logs','activity_events','outbox_messages',
      'car_booking_osp_report','profiles'
    ];
    
    for (const t of tables) {
      try {
        const r = await db.unsafe(`select 
          has_table_privilege('${role}', 'public.${t}', 'SELECT') as SELECT,
          has_table_privilege('${role}', 'public.${t}', 'INSERT') as INSERT,
          has_table_privilege('${role}', 'public.${t}', 'UPDATE') as UPDATE,
          has_table_privilege('${role}', 'public.${t}', 'DELETE') as DELETE
        `);
        console.log(`${t}: ${JSON.stringify(r[0])}`);
      } catch(e) {
        console.log(`${t}: ERROR - ${e.message.slice(0,50)}`);
      }
    }

    // Check function grants
    const funcs = [
      'car_booking_has_access', 'car_booking_calendar', 'car_booking_lock_car',
      'car_booking_previous_unreturned', 'car_booking_sync_return', 'car_booking_vehicle_state',
      'car_booking_busy_cars', 'car_booking_can_manage_access', 'car_booking_access_users',
      'car_booking_set_user_access'
    ];
    
    for (const f of funcs) {
      try {
        const fn = await db.unsafe(`select to_regprocedure('public.${f}')::oid as oid`);
        if (fn[0].oid) {
          const exe = await db.unsafe(`select has_function_privilege('${role}', fn.oid::regprocedure, 'EXECUTE') as exe`);
          console.log(`${f}(): ${exe[0].exe}`);
        } else {
          console.log(`${f}(): MISSING`);
        }
      } catch(e) {
        console.log(`${f}(): ERROR - ${e.message.slice(0,50)}`);
      }
    }

    // Check SELECT on schema_migrations
    try {
      const migSel = await db.unsafe(`select has_table_privilege('${role}', 'public.schema_migrations', 'SELECT') as has_select`);
      console.log(`schema_migrations SELECT: ${migSel[0].has_select}`);
    } catch(e) {
      console.log(`schema_migrations SELECT: ERROR - ${e.message.slice(0,50)}`);
    }

    // Check SELECT on car_booking_settings
    try {
      const settings = await db`select parking_floors from public.car_booking_settings where id=1`;
      console.log(`car_booking_settings accessible: YES, value=${JSON.stringify(settings[0])}`);
    } catch(e) {
      console.log(`car_booking_settings: ACCESS DENIED - ${e.message.slice(0,50)}`);
    }

  } finally {
    await db.end({ timeout: 3 }).catch(()=>{});
  }
}

test();