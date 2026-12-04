import postgres from 'postgres';
import { assertInventory, DUCT_TABLES } from './check-db-privilege-inventory-core.mjs';

const roleName = 'permission_core_app';
const sql = String.raw`
WITH RECURSIVE memberships(role_oid) AS (
  SELECT m.roleid FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname=$1
  UNION
  SELECT m.roleid FROM pg_auth_members m JOIN memberships x ON m.member=x.role_oid
), role_data AS (
  SELECT r.rolcanlogin AS login, r.rolsuper AS superuser, r.rolbypassrls AS "bypassRls", r.rolinherit AS inherit
  FROM pg_roles r WHERE r.rolname=$1
)
SELECT json_build_object(
 'role', (SELECT row_to_json(role_data) FROM role_data),
 'memberships', COALESCE((SELECT json_agg(r.rolname ORDER BY r.rolname) FROM memberships m JOIN pg_roles r ON r.oid=m.role_oid), '[]'::json),
 'ductMembership', (SELECT json_build_object('inherit',m.inherit_option,'set',m.set_option) FROM pg_auth_members m JOIN pg_roles member_role ON member_role.oid=m.member JOIN pg_roles granted_role ON granted_role.oid=m.roleid WHERE member_role.rolname=$1 AND granted_role.rolname='duct_rental_runtime'),
 'ductAuditPolicy', (SELECT json_build_object('permissive',p.polpermissive,'withCheck',pg_get_expr(p.polwithcheck,p.polrelid)) FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='audit_logs' AND p.polname='duct_audit_boundary'),
 'policyWorkerMember', pg_has_role($1, 'duct_rental_policy_worker', 'MEMBER'),
 'schemaCreate', has_schema_privilege($1, 'public', 'CREATE'),
 'tables', (SELECT json_agg(json_build_object('name', c.relname,'select',has_table_privilege($1,c.oid,'SELECT'),'insert',has_table_privilege($1,c.oid,'INSERT'),'update',has_table_privilege($1,c.oid,'UPDATE'),'delete',has_table_privilege($1,c.oid,'DELETE')) ORDER BY c.relname)
   FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname LIKE 'duct_rental_%'),
 'functions', (SELECT json_agg(json_build_object('name',p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')','execute',has_function_privilege($1,p.oid,'EXECUTE')) ORDER BY p.proname,p.oid)
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'duct_rental_%'),
  'ownedObjects', (SELECT COALESCE(json_agg(owned.object_name ORDER BY owned.object_name),'[]'::json) FROM (
   SELECT n.nspname || '.' || c.relname AS object_name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles r ON r.oid=c.relowner
    WHERE n.nspname='public' AND c.relname LIKE 'duct_rental_%' AND r.rolname=$1
   UNION ALL
   SELECT n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_roles r ON r.oid=p.proowner
    WHERE n.nspname='public' AND p.proname LIKE 'duct_rental_%' AND r.rolname=$1
 ) owned)
) AS inventory`;

async function main() {
  if (!process.argv.includes('--live')) {
    console.log('Usage: DATABASE_URL=<read-only DSN> node scripts/check-db-privilege-inventory.mjs --live');
    console.log('No database connection attempted (mock coverage: node --test scripts/check-db-privilege-inventory.test.mjs).');
    return;
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required; connection string was not printed.');
  const db = postgres(connectionString, { max: 1, idle_timeout: 5, connect_timeout: 10, prepare: false });
  try {
    const rows = await db.unsafe(sql, [roleName]);
    const inventory = rows[0]?.inventory;
    if (!inventory) throw new Error('Database returned no privilege inventory.');
    console.log(`Role ${roleName}: LOGIN=${inventory.role.login} NOSUPERUSER=${!inventory.role.superuser} NOBYPASSRLS=${!inventory.role.bypassRls} INHERIT=${inventory.role.inherit}`);
    console.log(`Memberships (${inventory.memberships.length}): ${inventory.memberships.join(', ') || '(none)'}`);
    console.log(`Duct runtime membership=${inventory.ductMembership ? `INHERIT=${inventory.ductMembership.inherit} SET=${inventory.ductMembership.set}` : 'none'}`);
    console.log(`duct_audit_boundary: RESTRICTIVE=${inventory.ductAuditPolicy?.permissive === false} WITH CHECK=${inventory.ductAuditPolicy?.withCheck ?? '(missing)'}`);
    console.log(`Duct functions EXECUTE (${inventory.functions.filter((fn) => fn.execute).length}/${inventory.functions.length}):`);
    for (const fn of inventory.functions) console.log(`  ${fn.execute ? 'ALLOW' : 'DENY '} ${fn.name}`);
    console.log('Duct table privileges (SELECT/INSERT/UPDATE/DELETE):');
    for (const table of DUCT_TABLES) {
      const privileges = inventory.tables.find((item) => item.name === table);
      console.log(`  ${table}: ${privileges ? ['select','insert','update','delete'].map((p) => `${p.toUpperCase()}=${privileges[p]}`).join(' ') : 'MISSING'}`);
    }
    console.log(`Schema public CREATE=${inventory.schemaCreate}`);
    console.log(`Policy worker membership=${inventory.policyWorkerMember}`);
    console.log(`Runtime-owned Duct objects (${inventory.ownedObjects.length}): ${inventory.ownedObjects.join(', ') || '(none)'}`);
    assertInventory(inventory);
    console.log('Drift guard: PASS');
  } finally {
    await db.end({ timeout: 5 });
  }
}
main().catch((error) => {
  console.error(`Privilege inventory failed: ${error.message}`);
  process.exitCode = 1;
});
