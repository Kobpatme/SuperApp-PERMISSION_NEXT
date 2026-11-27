import postgres from "postgres";

const ROLE_CORE = "permission_core_app";
const ROLE_RUNTIME = "permission_car_booking_runtime";
const SETTINGS_TABLE = "public.car_booking_settings";
const SETTINGS_COLUMN = "accept_new_bookings";
const FUNCTION_SIGNATURE = "public.has_scoped_permission(text,uuid,uuid)";
const MIGRATIONS = [
  "0091_car_booking_acceptance.sql",
  "0092_car_booking_acceptance_grants.sql",
];

const jsonOutput = process.argv.includes("--json");
const allowMissingRoles = process.argv.includes("--allow-missing-roles");
const connectionString = [
  "CAR_BOOKING_GRANTS_DATABASE_URL",
  "DATABASE_URL_MIGRATE",
  "DATABASE_URL",
].map((name) => process.env[name]).find(Boolean);

function emit(payload) {
  if (jsonOutput) {
    process.stdout.write(`${JSON.stringify(payload)}\n`);
    return;
  }

  if (payload.skip) {
    process.stdout.write(`SKIP: ${payload.reason}\n`);
    return;
  }

  for (const check of payload.checks) {
    const value = typeof check.value === "string" ? check.value : JSON.stringify(check.value);
    process.stdout.write(`${check.id.padEnd(3)} ${check.status.padEnd(4)} ${check.name}: ${value}${check.detail ? ` (${check.detail})` : ""}\n`);
  }
  process.stdout.write(`\nSummary: ${payload.summary.passed} passed, ${payload.summary.failed} failed\n`);
}

function result(id, name, passed, value, detail = "") {
  return { id, name, status: passed ? "PASS" : "FAIL", value, detail };
}

function safeError(error) {
  return error?.code || error?.name || "database_error";
}

if (!connectionString) {
  const message = "No database connection configured. Set CAR_BOOKING_GRANTS_DATABASE_URL, DATABASE_URL_MIGRATE, or DATABASE_URL.";
  if (jsonOutput) {
    emit({ error: message, exitCode: 2 });
  } else {
    process.stderr.write(`${message}\n`);
  }
  process.exit(2);
}

const sql = postgres(connectionString, {
  max: 1,
  prepare: false,
  connect_timeout: 8,
  onnotice: () => {},
});

try {
  const roles = await sql`
    select rolname, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
    from pg_catalog.pg_roles
    where rolname in ${sql([ROLE_CORE, ROLE_RUNTIME])}
  `;
  const roleByName = new Map(roles.map((role) => [role.rolname, role]));
  const missingRoles = [ROLE_CORE, ROLE_RUNTIME].filter((role) => !roleByName.has(role));

  if (missingRoles.length > 0 && allowMissingRoles) {
    emit({
      skip: true,
      reason: `Required app role(s) not present: ${missingRoles.join(", ")}. CI without app roles is allowed to skip this preflight.`,
      missingRoles,
      exitCode: 0,
    });
    process.exitCode = 0;
  } else {
    const [tableInfo] = await sql`
      select
        to_regclass(${SETTINGS_TABLE}) is not null as table_exists,
        exists (
          select 1
          from pg_catalog.pg_attribute a
          join pg_catalog.pg_class c on c.oid = a.attrelid
          join pg_catalog.pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public'
            and c.relname = 'car_booking_settings'
            and a.attname = ${SETTINGS_COLUMN}
            and a.attnum > 0
            and not a.attisdropped
            and a.atttypid = 'pg_catalog.bool'::regtype
            and a.attnotnull
        ) as acceptance_column_valid
    `;
    const migrationTable = await sql`
      select to_regclass('public.schema_migrations') is not null as table_exists
    `;
    const migrationRows = await sql`
      select name
      from public.schema_migrations
      where name in ${sql(MIGRATIONS)}
    `.catch(() => []);
    const [settingsRow] = await sql`
      select id, accept_new_bookings
      from public.car_booking_settings
      where id = 1
    `.catch(() => []);

    const checks = [
      result(
        "C1",
        "settings table and acceptance column",
        Boolean(tableInfo?.table_exists && tableInfo?.acceptance_column_valid),
        {
          table_exists: Boolean(tableInfo?.table_exists),
          accept_new_bookings: tableInfo?.acceptance_column_valid ? "boolean NOT NULL" : "missing or invalid",
        },
      ),
      result(
        "C2",
        "acceptance migrations",
        Boolean(migrationTable[0]?.table_exists && MIGRATIONS.every((name) => migrationRows.some((row) => row.name === name))),
        {
          schema_migrations_exists: Boolean(migrationTable[0]?.table_exists),
          applied: migrationRows.map((row) => row.name),
          required: MIGRATIONS,
        },
      ),
    ];

    const roleMissingDetail = missingRoles.length > 0 ? `role missing: ${missingRoles.join(", ")}` : "";
    const coreRole = roleByName.get(ROLE_CORE);
    const runtimeRole = roleByName.get(ROLE_RUNTIME);
    let privileges;

    if (missingRoles.length > 0) {
      checks.push(
        result("C3", "core SELECT on settings", false, false, roleMissingDetail),
        result("C4", "core table-level UPDATE denied", false, false, roleMissingDetail),
        result("C5", "core column UPDATE on accept_new_bookings", false, false, roleMissingDetail),
        result("C6", "core column UPDATE on updated_at", false, false, roleMissingDetail),
        result("C7", "core column UPDATE on parking_floors denied", false, false, roleMissingDetail),
        result("C8", "core column UPDATE on version denied", false, false, roleMissingDetail),
        result("C9", "core EXECUTE on scoped permission function", false, false, roleMissingDetail),
        result("C10", "runtime EXECUTE on scoped permission function", false, false, roleMissingDetail),
        result("C12", "app role posture", false, { core: coreRole ?? null, runtime: runtimeRole ?? null }, roleMissingDetail),
      );
    } else {
      [privileges] = await sql`
        select
          has_table_privilege(${ROLE_CORE}, ${SETTINGS_TABLE}, 'SELECT') as core_select,
          has_table_privilege(${ROLE_CORE}, ${SETTINGS_TABLE}, 'UPDATE') as core_table_update,
          has_column_privilege(${ROLE_CORE}, ${SETTINGS_TABLE}, 'accept_new_bookings', 'UPDATE') as core_accept_update,
          has_column_privilege(${ROLE_CORE}, ${SETTINGS_TABLE}, 'updated_at', 'UPDATE') as core_updated_at_update,
          has_column_privilege(${ROLE_CORE}, ${SETTINGS_TABLE}, 'parking_floors', 'UPDATE') as core_parking_floors_update,
          has_column_privilege(${ROLE_CORE}, ${SETTINGS_TABLE}, 'version', 'UPDATE') as core_version_update,
          has_function_privilege(${ROLE_CORE}, ${FUNCTION_SIGNATURE}, 'EXECUTE') as core_function_execute,
          has_function_privilege(${ROLE_RUNTIME}, ${FUNCTION_SIGNATURE}, 'EXECUTE') as runtime_function_execute,
          has_function_privilege('public', ${FUNCTION_SIGNATURE}, 'EXECUTE') as public_function_execute
      `;
      checks.push(
        result("C3", "core SELECT on settings", privileges.core_select === true, privileges.core_select),
        result("C4", "core table-level UPDATE denied", privileges.core_table_update === false, privileges.core_table_update),
        result("C5", "core column UPDATE on accept_new_bookings", privileges.core_accept_update === true, privileges.core_accept_update),
        result("C6", "core column UPDATE on updated_at", privileges.core_updated_at_update === true, privileges.core_updated_at_update),
        result("C7", "core column UPDATE on parking_floors denied", privileges.core_parking_floors_update === false, privileges.core_parking_floors_update),
        result("C8", "core column UPDATE on version denied", privileges.core_version_update === false, privileges.core_version_update),
        result("C9", "core EXECUTE on scoped permission function", privileges.core_function_execute === true, privileges.core_function_execute),
        result("C10", "runtime EXECUTE on scoped permission function", privileges.runtime_function_execute === true, privileges.runtime_function_execute),
        result("C12", "app role posture", [coreRole, runtimeRole].every((role) => role.rolsuper === false && role.rolbypassrls === false && role.rolcreatedb === false && role.rolcreaterole === false), {
          permission_core_app: coreRole,
          permission_car_booking_runtime: runtimeRole,
        }),
      );
    }

    checks.push(
      result("C11", "PUBLIC EXECUTE on scoped permission function denied", missingRoles.length === 0 && privileges.public_function_execute === false, missingRoles.length === 0 ? privileges.public_function_execute : false, roleMissingDetail),
      result("C13", "settings row id=1", Boolean(settingsRow && settingsRow.accept_new_bookings !== null), {
        found: Boolean(settingsRow),
        id: settingsRow?.id ?? null,
        accept_new_bookings: settingsRow?.accept_new_bookings ?? null,
      }),
    );

    const passed = checks.filter((check) => check.status === "PASS").length;
    const failed = checks.length - passed;
    emit({ checks, summary: { passed, failed }, exitCode: failed > 0 ? 1 : 0 });
    process.exitCode = failed > 0 ? 1 : 0;
  }
} catch (error) {
  const message = `Read-only grant preflight failed (${safeError(error)}). No database changes were attempted.`;
  if (jsonOutput) {
    emit({ error: message, exitCode: 1 });
  } else {
    process.stderr.write(`${message}\n`);
  }
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 3 }).catch(() => {});
}
