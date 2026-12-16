/** Import the legacy deposit report with durable lineage and reconciliation. */
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import Decimal from "decimal.js";
import { config } from "dotenv";

config({ path: ".env.local" });

const requiredHeaders = ["ID", "สถานะ", "อาคาร", "ลูกค้า", "เจ้าของงาน", "พื้นที่", "CID", "PR No.", "วันตั้งเบิก", "ยอดรวม", "ประกันติดตั้ง", "ประกันรื้อถอน", "ค่าธรรมเนียม", "คืนประกันติดตั้ง", "คืนประกันรื้อถอน"];
const allowedStatuses = new Set(["new", "fin", "att", "tl", "On Process", "ret", "clo", "done", "Cancel"]);
const numericPattern = /^\d+(?:,\d{3})*(?:\.\d+)?$/;
const SOURCE_SYSTEM = "legacy_guarantee_csv";
const ENTITY_TYPE = "guarantee_work_item";

export function parseCsv(text) {
  const rows = []; let row = [], field = "", quoted = false; const input = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index++) { const char = input[index];
    if (quoted) { if (char === '"' && input[index + 1] === '"') { field += '"'; index++; } else if (char === '"') quoted = false; else field += char; continue; }
    if (char === '"') quoted = true; else if (char === ",") { row.push(field); field = ""; } else if (char === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; } else field += char;
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field");
  if (field || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  const nonEmpty = rows.filter((entry) => entry.some((value) => value.trim() !== "")); if (!nonEmpty.length) return [];
  const headers = nonEmpty[0].map((value) => value.trim()); const missing = requiredHeaders.filter((header) => !headers.includes(header)); if (missing.length) throw new Error(`Missing CSV headers: ${missing.join(", ")}`);
  return nonEmpty.slice(1).map((values, rowIndex) => { if (values.length !== headers.length) throw new Error(`CSV row ${rowIndex + 2} has ${values.length} fields; expected ${headers.length}`); return Object.fromEntries(headers.map((header, index) => [header, values[index].trim()])); });
}

function money(value, field, sourceId) { if (!value) return "0.00"; if (!numericPattern.test(value)) throw new Error(`Invalid ${field} amount for source ID ${sourceId}: ${value}`); return new Decimal(value.replaceAll(",", "")).toFixed(2); }
function ownerKey(name) { return createHash("sha256").update(name.normalize("NFC")).digest("hex").slice(0, 12); }
function rowChecksum(row) { return createHash("sha256").update(JSON.stringify(row)).digest("hex"); }
function addMoney(a, b) { return new Decimal(a).plus(b).toFixed(2); }

export function mapDepositRow(row, snapshotDate = "2026-09-25") {
  const sourceId = row.ID.trim(); const status = row["สถานะ"].trim(); const place = row["อาคาร"].trim(); const owner = row["เจ้าของงาน"].trim();
  if (!sourceId || !place || !owner) throw new Error("Every row needs ID, building and owner");
  if (!allowedStatuses.has(status)) throw new Error(`Unsupported status ${status} for source ID ${sourceId}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row["วันตั้งเบิก"])) throw new Error(`Invalid request date for source ID ${sourceId}`);
  const deposit = money(row["ประกันติดตั้ง"], "installation deposit", sourceId), demolish = money(row["ประกันรื้อถอน"], "removal deposit", sourceId), fee = money(row["ค่าธรรมเนียม"], "fee", sourceId), sourceTotal = money(row["ยอดรวม"], "total", sourceId);
  const other = new Decimal(sourceTotal).minus(deposit).minus(demolish).minus(fee); if (other.isNegative()) throw new Error(`Components exceed total for source ID ${sourceId}`);
  const data = { id_firestore: sourceId, source_system: SOURCE_SYSTEM, source_snapshot: snapshotDate, place, area: row["พื้นที่"], customer: row["ลูกค้า"], cid: row.CID, pr: row["PR No."], owner, dateReq: row["วันตั้งเบิก"], deposit, demolish, fee, other: other.toFixed(2), other_desc: other.isZero() ? "" : "รอตรวจสอบส่วนต่างจากยอดรวมในรายงานต้นทาง", source_total: sourceTotal, depReturn: row["คืนประกันติดตั้ง"], demoReturn: row["คืนประกันรื้อถอน"], pdf_payment: "", pdf_layout: "", pdf_additional: "", pdf_tl_work: "", pdf_tl_extra: "", pdf_demo_off: "", pdf_user_final: "", migration_review_required: !other.isZero() };
  const record = { sourceId, status, place, area: row["พื้นที่"] || null, owner, ownerKey: ownerKey(owner), data, createdAt: `${row["วันตั้งเบิก"]}T00:00:00+07:00`, updatedAt: `${snapshotDate}T00:00:00+07:00`, sourceTotal, other: other.toFixed(2) };
  return { ...record, sourceChecksum: rowChecksum(data), raw: row };
}

export function reconcileGuaranteeRows(source, stored) {
  const counts = { imported: 0, updated: 0, skipped: 0, rejected: 0, duplicate: 0 }; let sourceTotal = "0.00", targetTotal = "0.00"; const rows = [];
  for (const record of source) { sourceTotal = addMoney(sourceTotal, record.sourceTotal); const existing = stored.get(record.sourceId); const same = existing && existing.sourceChecksum === record.sourceChecksum;
    const status = same ? "duplicate" : existing ? "updated" : "imported"; counts[status]++; targetTotal = addMoney(targetTotal, record.sourceTotal); rows.push({ ...record, status }); }
  return { counts, sourceTotal, targetTotal, rows };
}

export function buildImportSummary(result) { const source = new Decimal(result.sourceTotal), target = new Decimal(result.targetTotal); return { counts: result.counts, financial: { source: source.toFixed(2), target: target.toFixed(2), delta: source.minus(target).abs().toFixed(2), reconciled: source.eq(target) } }; }

async function main() {
  const file = process.argv.slice(2).find((argument) => !argument.startsWith("--")); if (!file) throw new Error("Usage: node scripts/import-guarantee-csv.mjs <deposit-report.csv> [--apply]");
  const databaseUrl = process.env.DATABASE_URL; if (!databaseUrl) throw new Error("DATABASE_URL is required in .env.local"); const url = new URL(databaseUrl); if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/permission_superapp_dev") throw new Error("This importer only runs against the local permission_superapp_dev database");
  const text = await readFile(file, "utf8"); const rows = parseCsv(text); const checksum = createHash("sha256").update(text).digest("hex"); const snapshotDate = file.match(/(\d{4}-\d{2}-\d{2})(?=\.csv$)/i)?.[1] ?? new Date().toISOString().slice(0, 10);
  const records = []; const rejected = []; rows.forEach((row, index) => { try { records.push(mapDepositRow(row, snapshotDate)); } catch (error) { rejected.push({ sourceId: row.ID?.trim() || `row-${index + 2}`, raw: row, reason: error instanceof Error ? error.message : String(error) }); } });
  if (new Set(records.map((record) => record.sourceId)).size !== records.length) throw new Error("Duplicate source IDs in valid CSV rows");
  const owners = [...new Set(records.map((record) => record.owner))]; const apply = process.argv.includes("--apply");
  if (!apply) { const summary = buildImportSummary({ counts: { imported: records.length, updated: 0, skipped: 0, rejected: rejected.length, duplicate: 0 }, sourceTotal: records.reduce((sum, row) => addMoney(sum, row.sourceTotal), "0.00"), targetTotal: records.reduce((sum, row) => addMoney(sum, row.sourceTotal), "0.00") }); console.log(JSON.stringify({ ok: true, mode: "dry-run", fileChecksum: checksum, sourceRows: rows.length, ...summary }, null, 2)); return; }
  const sql = postgres(databaseUrl, { max: 1, prepare: false });
  try { const result = await sql.begin(async (tx) => {
    const [existingRun] = await tx`select id, status, source_count, imported_count, updated_count, skipped_count, rejected_count, duplicate_count, source_total, target_total from public.source_import_runs where source_system=${SOURCE_SYSTEM} and entity_type=${ENTITY_TYPE} and source_snapshot=${checksum}`;
    if (existingRun) { const lineage = await tx`select source_id as "sourceId", source_checksum as "sourceChecksum" from public.source_import_rows where run_id=${existingRun.id}`; const stored = new Map(lineage.map((row) => [row.sourceId, row])); const replay = reconcileGuaranteeRows(records, stored); replay.counts.rejected = rejected.length; return { runId: existingRun.id, replay: true, ...replay }; }
    const runId = randomUUID(); const sourceTotal = records.reduce((sum, row) => addMoney(sum, row.sourceTotal), "0.00");
    await tx`insert into public.source_import_runs (id, source_system, entity_type, source_snapshot, status, source_count, imported_count, updated_count, skipped_count, rejected_count, duplicate_count, anomaly_count, checksum, source_total, target_total, started_at) values (${runId},${SOURCE_SYSTEM},${ENTITY_TYPE},${checksum},'running',${rows.length},0,0,0,${rejected.length},0,${rejected.length},${checksum},${sourceTotal},0,now())`;
    const ownersByName = new Map(); const [team] = await tx`insert into teams (code,name) values ('guarantee','เงินประกันอาคาร') on conflict(code) do update set name=excluded.name,updated_at=now() returning id`;
    for (const name of owners) { const key = ownerKey(name); const [profile] = await tx`insert into profiles (id,employee_code,email,display_name,status) values(gen_random_uuid(),${`legacy-deposit-${key}`},${`legacy-deposit-${key}@local.invalid`},${name},'active') on conflict(employee_code) do update set display_name=excluded.display_name,updated_at=now() returning id`; await tx`insert into user_teams(user_id,team_id,is_primary) values(${profile.id},${team.id},true) on conflict(user_id,team_id) do update set is_primary=excluded.is_primary`; ownersByName.set(name, profile.id); }
    const stored = new Map(); for (const record of records) { const [old] = await tx`select id, data from guarantee_work_items where data->>'id_firestore'=${record.sourceId} limit 1`; let targetId = old?.id; let status = old ? "skipped" : "imported"; if (!old) { const [item] = await tx`insert into guarantee_work_items(owner_id,team_id,status,place,area,data,created_at,updated_at) values(${ownersByName.get(record.owner)},${team.id},${record.status},${record.place},${record.area},${tx.json(record.data)},${record.createdAt},${record.updatedAt}) returning id`; targetId = item.id; await tx`insert into guarantee_work_events(item_id,actor_id,action,to_status,reason,occurred_at) values(${targetId},${ownersByName.get(record.owner)},'import',${record.status},'Initial legacy deposit CSV import; attachments unavailable',${record.updatedAt})`; } else if (JSON.stringify(old.data) !== JSON.stringify(record.data)) { status = "updated"; await tx`update guarantee_work_items set owner_id=${ownersByName.get(record.owner)},status=${record.status},place=${record.place},area=${record.area},data=${tx.json(record.data)},updated_at=${record.updatedAt},version=version+1 where id=${targetId}`; }
      stored.set(record.sourceId, { sourceId: record.sourceId, sourceChecksum: record.sourceChecksum, status }); await tx`insert into public.source_import_rows(run_id,source_id,source_checksum,status,target_entity_type,target_entity_id,raw_payload) values(${runId},${record.sourceId},${record.sourceChecksum},${status},${ENTITY_TYPE},${targetId},${tx.json(record.raw)})`; }
    for (const item of rejected) await tx`insert into public.source_import_rows(run_id,source_id,source_checksum,status,target_entity_type,target_entity_id,raw_payload,anomaly_code,anomaly_detail) values(${runId},${item.sourceId},${rowChecksum(item.raw)},'rejected',null,null,${tx.json(item.raw)},'VALIDATION_REJECTED',${item.reason})`;
    const counts = [...records].reduce((all, record) => { const found = stored.get(record.sourceId); all[found?.status ?? "imported"] = (all[found?.status ?? "imported"] ?? 0) + 1; return all; }, { imported: 0, updated: 0, skipped: 0, rejected: rejected.length, duplicate: 0 }); const targetTotal = records.reduce((sum, row) => addMoney(sum, row.sourceTotal), "0.00"); await tx`update public.source_import_runs set status='reconciled',imported_count=${counts.imported},updated_count=${counts.updated},skipped_count=${counts.skipped},rejected_count=${counts.rejected},duplicate_count=0,target_total=${targetTotal},finished_at=now() where id=${runId}`;
    return { runId, replay: false, counts, sourceTotal, targetTotal, rows: records };
  });
    const summary = buildImportSummary(result); const [verify] = await sql`select status,source_count,imported_count,updated_count,skipped_count,rejected_count,duplicate_count,source_total,target_total,(select count(*) from source_import_rows where run_id=${result.runId}) as lineage_count from source_import_runs where id=${result.runId}`; if (verify.status !== "reconciled" || Number(verify.lineage_count) !== rows.length || new Decimal(verify.source_total).minus(verify.target_total).abs().greaterThan(0)) throw new Error(`POST_WRITE_VERIFICATION_FAILED:${JSON.stringify(verify)}`); console.log(JSON.stringify({ ok: true, mode: result.replay ? "duplicate-replay" : "apply", fileChecksum: checksum, runId: result.runId, sourceRows: rows.length, ...summary, verification: verify }, null, 2));
  } finally { await sql.end(); }
}
if (process.argv[1]?.replaceAll("\\", "/").endsWith("/import-guarantee-csv.mjs")) main().catch((error) => { console.error(error.message); process.exitCode = 1; });
