import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePredeploy, exitCodeForResult } from './check-predeploy.mjs';

const tableNames = ['duct_rental_requests', 'duct_rental_rates', 'duct_rental_documents', 'duct_rental_sign_tasks', 'duct_rental_signature_assets', 'duct_rental_renewals', 'duct_rental_renewal_routes', 'duct_rental_cancellations', 'duct_rental_mutation_receipts', 'duct_rental_settings', 'duct_rental_signoff_configs'];
const valid = {
  migrations: ['0094_duct.sql', '0095_runtime.sql', '0096_grants.sql'],
  role: { exists: true, rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolbypassrls: false, memberOfRuntime: false },
  tables: tableNames.map((name) => ({ name, select: true, insert: name !== 'duct_rental_settings', update: name !== 'duct_rental_mutation_receipts', delete: false })),
  policy: { permissive: false, roles: ['duct_rental_runtime'] },
  disabledTriggers: [], duplicateSequences: [],
  ductTableCount: 11, ductFunctionCount: 38, executableFunctionCount: 25,
};

test('valid catalog data passes all checks', () => {
  const result = evaluatePredeploy(valid);
  assert.equal(result.ok, true);
  assert.ok(result.checks.every(({ status }) => status === 'PASS'));
});

test('unsafe role produces a failed role check and overall failure', () => {
  const result = evaluatePredeploy({ ...valid, role: { ...valid.role, rolbypassrls: true } });
  assert.equal(result.ok, false);
  assert.equal(exitCodeForResult(result), 1);
  assert.equal(result.checks.find(({ id }) => id === 'role-attributes').status, 'FAIL');
  assert.match(result.checks.find(({ id }) => id === 'role-attributes').detail, /bypassrls/i);
});

test('wrong policy role fails policy check', () => {
  const result = evaluatePredeploy({ ...valid, policy: { permissive: false, roles: ['public'] } });
  assert.equal(result.checks.find(({ id }) => id === 'audit-policy').status, 'FAIL');
});
