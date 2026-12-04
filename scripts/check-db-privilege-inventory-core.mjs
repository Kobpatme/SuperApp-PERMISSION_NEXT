export const EXPECTED_MEMBERSHIPS = ['permission_core_runtime'];
export const DUCT_TABLES = [
  'duct_rental_requests', 'duct_rental_rates', 'duct_rental_documents', 'duct_rental_sign_tasks',
  'duct_rental_signature_assets', 'duct_rental_renewals', 'duct_rental_renewal_routes',
  'duct_rental_cancellations', 'duct_rental_mutation_receipts', 'duct_rental_settings',
  'duct_rental_signoff_configs',
];
// Functions intentionally restricted to the policy-worker / internal trigger path.
export const DENIED_FUNCTIONS = [
  'duct_rental_guard_request()', 'duct_rental_guard_task()', 'duct_rental_guard_document()',
  'duct_rental_guard_process()', 'duct_rental_guard_rate()', 'duct_rental_guard_route()',
  'duct_rental_guard_process_details()', 'duct_rental_guard_settings()',
  'duct_rental_guard_signoff_config()', 'duct_rental_guard_nt_design()',
  'duct_rental_guard_signing_open()', 'duct_rental_guard_financial_json()',
  'duct_rental_signal_change()',
];

export function inventoryDrift(inventory) {
  const issues = [];
  const expected = new Set(EXPECTED_MEMBERSHIPS);
  const actual = new Set(inventory.memberships);
  for (const role of [...actual].sort()) if (!expected.has(role)) issues.push(`unexpected membership: ${role}`);
  for (const role of [...expected].sort()) if (!actual.has(role)) issues.push(`missing membership: ${role}`);
  if (inventory.ductMembership) issues.push('permission_core_app must not be a member of duct_rental_runtime');
  if (inventory.ductAuditPolicy?.permissive !== false || !inventory.ductAuditPolicy?.withCheck?.includes("module_id = 'duct-rental'") || !inventory.ductAuditPolicy?.withCheck?.includes('current_platform_user_id')) {
    issues.push('duct_audit_boundary must remain RESTRICTIVE with module and actor checks');
  }
  if (!inventory.role?.login || inventory.role?.superuser || inventory.role?.bypassRls || !inventory.role?.inherit) {
    issues.push('unsafe permission_core_app role attributes (expected LOGIN, NOSUPERUSER, NOBYPASSRLS, INHERIT)');
  }
  if (inventory.policyWorkerMember) issues.push('permission_core_app is a member of duct_rental_policy_worker');
  if (inventory.schemaCreate) issues.push('permission_core_app has CREATE on public schema');
  if (inventory.tables.length !== DUCT_TABLES.length) issues.push(`unexpected Duct table inventory size: expected ${DUCT_TABLES.length}, found ${inventory.tables.length}`);
  const tableMap = new Map(inventory.tables.map((table) => [table.name, table]));
  // Expected privileges mirror the Duct runtime ACL that the module was designed with:
  // workflow tables allow S/I/U, the receipt ledger is append-only (S/I), settings are
  // readable and updatable but never inserted by runtime (S/U). DELETE is never granted.
  const EXPECTED_TABLE_PRIVILEGES = {
    'duct_rental_mutation_receipts': ['select', 'insert'],
    'duct_rental_settings': ['select', 'update'],
  };
  for (const name of DUCT_TABLES) {
    const table = tableMap.get(name);
    if (!table) { issues.push(`missing Duct table: ${name}`); continue; }
    if (table.delete) issues.push(`unexpected DELETE on ${name}`);
    const expected = EXPECTED_TABLE_PRIVILEGES[name] ?? ['select', 'insert', 'update'];
    for (const privilege of expected) if (!table[privilege]) issues.push(`missing ${privilege.toUpperCase()} on ${name}`);
    for (const privilege of ['select', 'insert', 'update']) {
      if (!expected.includes(privilege) && table[privilege]) issues.push(`unexpected ${privilege.toUpperCase()} on ${name}`);
    }
  }
  for (const name of tableMap.keys()) if (!DUCT_TABLES.includes(name)) issues.push(`unexpected Duct table: ${name}`);
  if (inventory.ownedObjects.length) issues.push(`runtime owns Duct objects: ${inventory.ownedObjects.join(', ')}`);
  if (inventory.functions.length !== 38) issues.push(`unexpected Duct function inventory size: expected 38, found ${inventory.functions.length}`);
  const functionMap = new Map(inventory.functions.map((fn) => [fn.name, fn.execute]));
  for (const name of DENIED_FUNCTIONS) if (functionMap.get(name) !== false) issues.push(`expected function EXECUTE denied: ${name}`);
  for (const [name, execute] of functionMap) if (!DENIED_FUNCTIONS.includes(name) && execute !== true) issues.push(`unexpected function EXECUTE denial: ${name}`);
  return issues;
}

export function assertInventory(inventory) {
  const issues = inventoryDrift(inventory);
  if (issues.length) throw new Error(`Privilege inventory drift:\n- ${issues.join('\n- ')}`);
  return issues;
}
