import postgres from 'postgres';
import { config } from 'dotenv';

config({ path: '.env.local' });
config();

const roleName = 'permission_core_app';
const ductTables = [
  'duct_rental_requests', 'duct_rental_rates', 'duct_rental_documents', 'duct_rental_sign_tasks',
  'duct_rental_signature_assets', 'duct_rental_renewals', 'duct_rental_renewal_routes',
  'duct_rental_cancellations', 'duct_rental_mutation_receipts', 'duct_rental_settings', 'duct_rental_signoff_configs',
];
const expectedPrivileges = Object.fromEntries(ductTables.map((name) => [name,
  name === 'duct_rental_mutation_receipts' ? ['SELECT', 'INSERT'] :
    name === 'duct_rental_settings' ? ['SELECT', 'UPDATE'] : ['SELECT', 'INSERT', 'UPDATE'],
]));

function check(id, passed, detail) { return { id, status: passed ? 'PASS' : 'FAIL', detail }; }

export function exitCodeForResult(result) { return result.ok ? 0 : 1; }

export function evaluatePredeploy(data) {
  const migrationNames = ['0094', '0095', '0096'].map((prefix) => data.migrations.find((name) => name.startsWith(`${prefix}_`)));
  const ledgerOk = migrationNames.every(Boolean) && data.migrations.indexOf(migrationNames[0]) < data.migrations.indexOf(migrationNames[1]) && data.migrations.indexOf(migrationNames[1]) < data.migrations.indexOf(migrationNames[2]);
  const checks = [
    check('migration-ledger', ledgerOk, ledgerOk ? `Found in order: ${migrationNames.join(' → ')}` : `Expected 0094, 0095, 0096 migrations in order; found ${migrationNames.map((n) => n ?? 'missing').join(', ')}`),
  ];
  const roleIssues = [];
  if (!data.role?.exists) roleIssues.push(`${roleName} role is missing`);
  for (const [key, label] of [['rolsuper', 'superuser'], ['rolcreatedb', 'createdb'], ['rolcreaterole', 'createrole'], ['rolbypassrls', 'bypassrls']]) if (data.role?.[key]) roleIssues.push(`role has ${label}`);
  if (data.role?.memberOfRuntime) roleIssues.push(`role is a member of duct_rental_runtime`);
  checks.push(check('role-attributes', roleIssues.length === 0, roleIssues.join('; ') || 'Role is non-privileged and not a duct_rental_runtime member'));

  const tableMap = new Map(data.tables.map((table) => [table.name, table]));
  const grantIssues = [];
  for (const name of ductTables) {
    const table = tableMap.get(name);
    if (!table) { grantIssues.push(`${name} is missing`); continue; }
    for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
      const actual = table[privilege.toLowerCase()] === true;
      const expected = expectedPrivileges[name].includes(privilege);
      if (actual !== expected) grantIssues.push(`${name} ${privilege} expected ${expected}, found ${actual}`);
    }
  }
  for (const name of tableMap.keys()) if (!ductTables.includes(name)) grantIssues.push(`unexpected table ${name}`);
  checks.push(check('table-grants', grantIssues.length === 0, grantIssues.join('; ') || 'Expected per-table SELECT/INSERT/UPDATE ACLs; DELETE is false on all 11 tables'));
  const policyOk = data.policy?.permissive === false && data.policy.roles?.length === 1 && data.policy.roles[0] === 'duct_rental_runtime';
  checks.push(check('audit-policy', policyOk, policyOk ? 'duct_audit_boundary is restrictive and targets only duct_rental_runtime' : `Expected restrictive duct_audit_boundary with roles {duct_rental_runtime}; found permissive=${data.policy?.permissive ?? 'missing'}, roles={${data.policy?.roles?.join(', ') ?? ''}}`));
  checks.push(check('enabled-triggers', data.disabledTriggers.length === 0, data.disabledTriggers.length ? `Disabled non-internal public triggers: ${data.disabledTriggers.join(', ')}` : 'No disabled non-internal triggers in public'));
  checks.push(check('audit-chain-sequences', data.duplicateSequences.length === 0, data.duplicateSequences.length ? `Duplicate audit_logs.sequence values: ${data.duplicateSequences.join(', ')}` : 'No duplicate audit_logs.sequence values'));
  const objectsOk = data.ductTableCount === 11 && data.ductFunctionCount >= 25 && data.executableFunctionCount >= 25;
  checks.push(check('duct-objects', objectsOk, `Tables=${data.ductTableCount} (expected 11); functions=${data.ductFunctionCount}; EXECUTE granted to ${roleName}=${data.executableFunctionCount} (minimum 25)`));
  return { ok: checks.every(({ status }) => status === 'PASS'), checks };
}

const catalogQuery = String.raw`
SELECT json_build_object(
 'database', current_database(),
 'migrations', (SELECT COALESCE(json_agg(name ORDER BY name), '[]'::json) FROM public.schema_migrations),
 'role', (SELECT json_build_object('exists', true, 'rolsuper', r.rolsuper, 'rolcreatedb', r.rolcreatedb, 'rolcreaterole', r.rolcreaterole, 'rolbypassrls', r.rolbypassrls,
   'memberOfRuntime', EXISTS (WITH RECURSIVE memberships(role_oid) AS (SELECT m.roleid FROM pg_auth_members m WHERE m.member=r.oid UNION SELECT m.roleid FROM pg_auth_members m JOIN memberships x ON m.member=x.role_oid) SELECT 1 FROM memberships x JOIN pg_roles rr ON rr.oid=x.role_oid WHERE rr.rolname='duct_rental_runtime')) FROM pg_roles r WHERE r.rolname=$1),
 'tables', (SELECT COALESCE(json_agg(json_build_object('name', c.relname, 'select', has_table_privilege($1,c.oid,'SELECT'), 'insert', has_table_privilege($1,c.oid,'INSERT'), 'update', has_table_privilege($1,c.oid,'UPDATE'), 'delete', has_table_privilege($1,c.oid,'DELETE')) ORDER BY c.relname), '[]'::json) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname LIKE 'duct_rental_%'),
 'policy', (SELECT json_build_object('permissive', p.polpermissive, 'roles', (SELECT COALESCE(json_agg(r.rolname ORDER BY r.rolname), '[]'::json) FROM unnest(p.polroles) AS policy_role(role_oid) JOIN pg_roles r ON r.oid=policy_role.role_oid)) FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='audit_logs' AND p.polname='duct_audit_boundary'),
 'disabledTriggers', (SELECT COALESCE(json_agg(n.nspname || '.' || c.relname || '.' || t.tgname ORDER BY c.relname,t.tgname), '[]'::json) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT t.tgisinternal AND t.tgenabled='D'),
 'duplicateSequences', (SELECT COALESCE(json_agg(sequence ORDER BY sequence), '[]'::json) FROM (SELECT sequence FROM public.audit_logs WHERE sequence IS NOT NULL GROUP BY sequence HAVING count(*) > 1) d),
 'ductTableCount', (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname LIKE 'duct_rental_%'),
 'ductFunctionCount', (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'duct_rental_%'),
 'executableFunctionCount', (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'duct_rental_%' AND has_function_privilege($1,p.oid,'EXECUTE'))
) AS catalog`;

function render(result, json) {
  if (json) console.log(JSON.stringify({ ok: result.ok, checks: result.checks }, null, 2));
  else {
    if (result.database) console.log(`Database: ${result.database}`);
    for (const item of result.checks) console.log(`${item.status.padEnd(4)} ${item.id}: ${item.detail}`);
    console.log(result.ok ? 'Pre-deploy gate: PASS' : 'Pre-deploy gate: FAIL');
  }
}

async function main() {
  const json = process.argv.includes('--json');
  const connectionString = process.env.DATABASE_URL || process.env.DATABASE_URL_MIGRATE;
  if (!connectionString) {
    const result = { ok: false, checks: [{ id: 'database-connection', status: 'FAIL', detail: 'DATABASE_URL or DATABASE_URL_MIGRATE is required (connection value suppressed)' }] };
    render(result, json); process.exitCode = exitCodeForResult(result); return;
  }
  const db = postgres(connectionString, { max: 1, idle_timeout: 5, connect_timeout: 10, prepare: false, connection: { default_transaction_read_only: 'on' } });
  try {
    const [row] = await db.unsafe(catalogQuery, [roleName]);
    const result = { ...evaluatePredeploy(row.catalog), database: row.catalog.database };
    render(result, json); process.exitCode = exitCodeForResult(result);
  } catch (error) {
    const result = { ok: false, checks: [{ id: 'database-catalog', status: 'FAIL', detail: `Unable to read required catalog: ${error.code ? `database error ${error.code}` : 'connection or query failed'} (sensitive connection details suppressed)` }] };
    render(result, json); process.exitCode = 1;
  } finally { await db.end({ timeout: 5 }); }
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('/check-predeploy.mjs')) await main();
