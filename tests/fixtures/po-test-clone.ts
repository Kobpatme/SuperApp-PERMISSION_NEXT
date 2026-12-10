import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import postgres from "postgres";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
// @ts-expect-error The existing import parser is a JavaScript-only module.
import { parsePoSource } from "../../scripts/po-tracking-import-core.mjs";
const execute = promisify(execFile);

/** Snapshot a busy local test source without terminating any application session. */
export async function createPoTestClone(name: string, operatorUrl: URL, sourceUrl: URL) {
  if (!/^po_(tracking|excel|browser)_test_\d+$/.test(name) || !["/permission_superapp_staging_20261104_1157", "/permission_next_po_test"].includes(sourceUrl.pathname) || ![operatorUrl, sourceUrl].every(u => ["127.0.0.1", "localhost"].includes(u.hostname))) throw new Error("Isolated local PO test database required");
  const operator = postgres(operatorUrl.href, { max: 1 });
  try {
    if (sourceUrl.pathname === "/permission_next_po_test") {
      if (!process.env.PO_TEST_DATABASE_URL || new URL(process.env.PO_TEST_DATABASE_URL).href !== sourceUrl.href) throw new Error("Explicit PO fixture URL required");
      await operator.unsafe(`create database ${name} template template0`);
      const target = new URL(operatorUrl); target.pathname = `/${name}`;
      const fixture = postgres(target.href, { max: 1, prepare: false, onnotice: () => {} });
      try {
        // Fresh CI cluster has no provisioned login/runtime roles. Production and
        // staging get them from ops provisioning; the disposable fixture must
        // create the two roles that migrations grant to (0092/0101) before the
        // migration loop runs.
        await fixture.unsafe(`
          do $$
          begin
            if not exists (select 1 from pg_roles where rolname = 'permission_core_app') then
              create role permission_core_app login nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
            end if;
            if not exists (select 1 from pg_roles where rolname = 'permission_car_booking_runtime') then
              create role permission_car_booking_runtime nologin noinherit nosuperuser nocreatedb nocreaterole nobypassrls;
            end if;
          end
          $$;
        `);
        await fixture`create table schema_migrations(name text primary key, applied_at timestamptz not null default now())`;
        for (const migration of (await readdir("supabase/migrations")).filter(file => /^\d.*\.sql$/.test(file)).sort()) await fixture.begin(async tx => { await tx.unsafe(await readFile(`supabase/migrations/${migration}`, "utf8")); await tx`insert into schema_migrations(name) values(${migration})`; });
        await fixture`insert into profiles(id,email,display_name) values('00000000-0000-4000-8000-000000000001','po-fixture@example.test','PO fixture')`;
        if (name.startsWith("po_tracking_test_")) {
          const source = parsePoSource(await readFile("ข้อมูล/PO Pending Max.xlsx"));
          if (source.errors.length || source.sourceRowCount !== 237 || source.rows.length !== 237) throw new Error("PO fixture workbook does not match the imported source contract");
          const runId = randomUUID();
          await fixture.begin(async tx => {
            await tx`insert into source_import_runs
              (id, source_system, entity_type, source_snapshot, status, source_count, imported_count, anomaly_count, checksum, started_at, finished_at)
              values (${runId}, 'po-pending-max', 'po_line', ${source.fileChecksum}, 'reconciled', ${source.sourceRowCount}, ${source.rows.length}, ${source.anomalies.length}, ${source.fileChecksum}, now(), now())`;
            for (const row of source.rows) {
              // Deterministic ids keep the `order by po_number, id` page order
              // stable across runs; random UUIDs made the report assertion flaky.
              const lineId = `10000000-0000-4000-8000-${String(row.sourceRowNumber).padStart(12, "0")}`;
              await tx`insert into po_lines
                (id, import_run_id, source_id, source_row_number, po_number, material_code, description, unit,
                 ordered_qty, initial_received_qty, unit_price, po_amount, stock_qty, source_outstanding_qty,
                 po_release_date, last_gr_date, eta_date, eta_text, order_code, vendor_code, vendor_name)
                values (${lineId}, ${runId}, ${row.sourceId}, ${row.sourceRowNumber}, ${row.poNumber}, ${row.materialCode}, ${row.description}, ${row.unit},
                  ${row.orderedQty}, ${row.initialReceivedQty}, ${row.unitPrice}, ${row.poAmount}, ${row.stockQty}, ${row.sourceOutstandingQty},
                  ${row.poReleaseDate}, ${row.lastGrDate}, ${row.etaDate}, ${row.etaText}, ${row.orderCode}, ${row.vendorCode}, ${row.vendorName})`;
              await tx`insert into source_import_rows
                (run_id, source_id, source_checksum, status, target_entity_type, target_entity_id, raw_payload)
                values (${runId}, ${row.sourceId}, ${row.sourceChecksum}, 'imported', 'po_line', ${lineId}, ${tx.json(row.raw)})`;
            }
          });
        }
      } finally { await fixture.end(); }
      return;
    }
    try { await operator.unsafe(`create database ${name} template permission_superapp_staging_20261104_1157`); return; }
    catch (error) { if ((error as { code?: string }).code !== "55006") throw error; }
    const bin = process.env.PO_TEST_PG_BIN || (process.platform === "win32" ? join(process.env.LOCALAPPDATA || "", "Programs/PostgreSQL-17.11-portable/pgsql/bin") : "");
    const environment = { ...process.env, PGHOST: operatorUrl.hostname, PGPORT: operatorUrl.port || "5432", PGUSER: decodeURIComponent(operatorUrl.username), PGPASSWORD: decodeURIComponent(operatorUrl.password), PGDATABASE: sourceUrl.pathname.slice(1) };
    const dump = await execute(join(bin, process.platform === "win32" ? "pg_dump.exe" : "pg_dump"), ["--format=custom", "--no-owner"], { env: environment, encoding: "buffer", maxBuffer: 128 * 1024 * 1024, windowsHide: true });
    await operator.unsafe(`create database ${name} template template0`);
    // execFile cannot stream stdin; feed the private archive through a spawned process.
    const { spawn } = await import("node:child_process");
    await new Promise<void>((resolve, reject) => {
      const child = spawn(join(bin, process.platform === "win32" ? "pg_restore.exe" : "pg_restore"), ["--no-owner", "--exit-on-error", "--dbname", name], { env: environment, windowsHide: true, stdio: ["pipe", "ignore", "pipe"] });
      child.stderr.resume();
      child.on("error", reject);
      child.on("close", code => code === 0 ? resolve() : reject(new Error(`Local test snapshot restore failed (${code})`)));
      child.stdin.on("error", reject);
      child.stdin.end(dump.stdout);
    });
  } finally { await operator.end(); }
}
