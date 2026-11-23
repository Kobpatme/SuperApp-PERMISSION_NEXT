import { config } from "dotenv";
import { basename, resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { databaseSslOptions } from "../src/lib/database-ssl.mjs";
import {
  STOCK_ENTITY_TYPE,
  STOCK_SOURCE_SYSTEM,
  parseStockSource,
  summarizeStock,
  validateStockImportRequest,
} from "./stock-import-core.mjs";

config({ path: ".env.local", quiet: true });
config({ quiet: true });
const { values } = parseArgs({
  options: {
    file: { type: "string" },
    snapshot: { type: "string" },
    apply: { type: "boolean", default: false },
    "expected-hash": { type: "string" },
    "approval-reference": { type: "string" },
    "approved-by": { type: "string" },
  },
});
if (!values.file) throw new Error("--file is required");

const filePath = resolve(values.file);
const source = parseStockSource(await readFile(filePath), { sheetName: "Data" });
const request = validateStockImportRequest({
  apply: values.apply,
  snapshot: values.snapshot,
  expectedHash: values["expected-hash"],
  approvalReference: values["approval-reference"],
  approvedBy: values["approved-by"],
}, source.fileHash);
const summary = summarizeStock(source);
const report = {
  ok: source.errors.length === 0 && source.duplicates.length === 0 && source.rows.length === source.sourceRowCount,
  mode: values.apply ? "apply" : "dry-run",
  businessSnapshotDate: request.snapshot,
  sourceFilename: basename(filePath),
  ...summary,
  errors: source.errors.slice(0, 20),
};
if (!report.ok) {
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = 2;
} else if (!values.apply) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const db = postgres(request.databaseUrl, { ...databaseSslOptions(), max: 1, prepare: false });
  try{let outcome="imported",runId;
    await db.begin(async tx=>{await tx`select pg_advisory_xact_lock(hashtext('stock-workbook-import'))`;const [existing]=await tx`select id,status,source_row_count as "sourceRows",imported_row_count as "importedRows" from public.stock_import_runs where file_hash=${source.fileHash} and source_sheet='Data' and business_snapshot_date=${request.snapshot}::date`;
      if(existing){const [count]=await tx`select count(*)::int n from public.stock_location_balances where import_run_id=${existing.id}`;if(existing.status!=="reconciled"||Number(existing.sourceRows)!==source.rows.length||Number(existing.importedRows)!==source.rows.length||Number(count.n)!==source.rows.length)throw new Error("EXISTING_SNAPSHOT_DOES_NOT_RECONCILE");runId=existing.id;outcome="already-imported";return;}
      const [sameIdentity]=await tx`select file_hash from public.stock_import_runs where source_sheet='Data' and business_snapshot_date=${request.snapshot}::date and status='reconciled' limit 1`;if(sameIdentity&&sameIdentity.file_hash!==source.fileHash)throw new Error("REPLACEMENT_REFUSED: a different file already represents this snapshot date");
      runId=randomUUID();await tx`insert into public.stock_import_runs(id,source_system,entity_type,source_filename,source_sheet,file_hash,business_snapshot_date,status,source_row_count,approved_by,started_at) values(${runId},${STOCK_SOURCE_SYSTEM},${STOCK_ENTITY_TYPE},${basename(filePath)},'Data',${source.fileHash},${request.snapshot}::date,'running',${source.sourceRowCount},${request.approvalReference},now())`;
      for(const row of source.rows)await tx`insert into public.stock_location_balances(id,import_run_id,source_row_number,source_id,source_checksum,material_code,material_description,plant,unrestricted_qty,unit,sloc,location_description,material_group,type,raw_payload) values(${randomUUID()},${runId},${row.sourceRowNumber},${row.sourceId},${row.sourceChecksum},${row.materialCode},${row.materialDescription},${row.plant},${row.unrestrictedQty},${row.unit},${row.sloc},${row.locationDescription},${row.materialGroup},${row.type},${tx.json(row.raw)})`;
      const [stored]=await tx`select count(*)::int n from public.stock_location_balances where import_run_id=${runId}`;if(Number(stored.n)!==source.rows.length)throw new Error("RECONCILIATION_ROW_COUNT_FAILED");await tx`update public.stock_import_runs set status='reconciled',imported_row_count=${source.rows.length},rejected_row_count=0,duplicate_row_count=0,totals_by_unit=${tx.json(summary.totalsByUnit)},imported_at=now() where id=${runId}`;});
    console.log(JSON.stringify({...report,mode:outcome,runId},null,2));
  }finally{await db.end();}
}
