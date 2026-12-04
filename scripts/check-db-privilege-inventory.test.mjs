import test from 'node:test';
import assert from 'node:assert/strict';
import { assertInventory } from './check-db-privilege-inventory-core.mjs';

import { DENIED_FUNCTIONS, DUCT_TABLES } from './check-db-privilege-inventory-core.mjs';
const tables = DUCT_TABLES;
const functions = [...DENIED_FUNCTIONS, ...Array.from({ length: 25 }, (_, i) => `duct_rental_allowed_${String(i + 1).padStart(2, '0')}()` )];
const deniedFunctions = DENIED_FUNCTIONS;
function fixture() {
  return {
    role: { login: true, superuser: false, bypassRls: false, inherit: true },
    memberships: ['permission_core_runtime'],
    ductAuditPolicy: { permissive: false, withCheck: "((module_id = 'duct-rental'::text) AND (actor_id = current_platform_user_id()))" },
    policyWorkerMember: false,
    schemaCreate: false,
    tables: tables.map((name) => ({
      name,
      select: true,
      // mirror the runtime ACL: settings are never inserted, receipts are append-only
      insert: name !== 'duct_rental_settings',
      update: name !== 'duct_rental_mutation_receipts',
      delete: false,
    })),
    functions: functions.map((name) => ({ name, execute: !deniedFunctions.includes(name) })),
    ownedObjects: [],
  };
}

test('accepts expected privilege inventory', () => assert.deepEqual(assertInventory(fixture()), []));
test('reports unexpected membership drift and fails closed', () => {
  const inventory = fixture();
  inventory.memberships.push('unexpected_admin');
  assert.throws(() => assertInventory(inventory), /unexpected_admin/);
});
test('rejects Duct role membership and preserves restrictive audit boundary', () => {
  const inventory = fixture();
  inventory.ductMembership = { inherit: false, set: true };
  inventory.ductAuditPolicy.permissive = true;
  inventory.ductAuditPolicy.withCheck = "module_id = 'duct-rental'";
  assert.throws(() => assertInventory(inventory), /must not be a member|duct_audit_boundary/);
});
test('rejects Duct DELETE, schema CREATE, worker membership and ownership', () => {
  const inventory = fixture();
  inventory.tables[0].delete = true;
  inventory.schemaCreate = true;
  inventory.policyWorkerMember = true;
  inventory.ownedObjects = ['public.duct_rental_requests'];
  assert.throws(() => assertInventory(inventory), /DELETE|CREATE|policy_worker|owner/i);
});
test('pins denied functions by name rather than count alone', () => {
  const inventory = fixture();
  inventory.functions[13].execute = false;
  inventory.functions[0].execute = true;
  assert.throws(() => assertInventory(inventory), new RegExp(`${DENIED_FUNCTIONS[0]}|duct_rental_allowed_01`));
});
