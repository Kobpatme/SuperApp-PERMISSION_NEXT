import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { readWorkbook } from "./po-tracking-xlsx.mjs";

export const STOCK_SOURCE_SYSTEM = "stock-workbook";
export const STOCK_ENTITY_TYPE = "stock_location_balance";
export const STOCK_HEADERS = ["Material", "Material Description", "Plnt", "Unrestricted", "BUn", "SLoc", "Description", "Matl Group", "Type"];
export const STOCK_UNITS = ["PC", "M", "EA", "SET", "BD"];
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const text = (value) => String(value ?? "").replace(/\u00a0/g, " ").trim();
const exactText = (value) => String(value ?? "").replace(/\u00a0/g, " ");
const canonicalHeader = (value) => text(value).replace(/^\s+|\s+$/g, "");
const SHA256_HEX = /^[0-9a-f]{64}$/;

function validIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? "")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

/** Validate all apply preconditions before the caller creates a database client. */
export function validateStockImportRequest(request, actualFileHash, env = process.env) {
  if (!request.snapshot) throw new Error("--snapshot is required (YYYY-MM-DD); there is no default snapshot");
  if (!validIsoDate(request.snapshot)) throw new Error("--snapshot must be YYYY-MM-DD and a real calendar date");
  if (request.approvedBy !== undefined) console.error("Warning: --approved-by is deprecated; use --approval-reference.");
  if (!request.apply) return { snapshot: request.snapshot, approvalReference: null, databaseUrl: null };

  if (!request.expectedHash) throw new Error("Apply requires --expected-hash=<64 lowercase hexadecimal SHA-256>");
  if (!SHA256_HEX.test(request.expectedHash)) throw new Error("--expected-hash must be 64 lowercase hexadecimal characters");
  if (request.expectedHash !== actualFileHash) throw new Error("EXPECTED_HASH_MISMATCH: workbook does not match the approved SHA-256");

  if (request.approvalReference !== undefined && request.approvedBy !== undefined) {
    throw new Error("--approval-reference and deprecated --approved-by must not be used together");
  }
  const approvalReference = String(request.approvalReference ?? request.approvedBy ?? "").trim();
  if (!approvalReference) throw new Error("Apply requires a nonblank --approval-reference=<external-evidence-reference>");
  if (approvalReference.length > 200) throw new Error("--approval-reference must be at most 200 characters");
  if (!env.STOCK_IMPORT_DATABASE_URL) throw new Error("STOCK_IMPORT_DATABASE_URL is required only with --apply; DATABASE_URL is never used");

  return {
    snapshot: request.snapshot,
    approvalReference,
    databaseUrl: env.STOCK_IMPORT_DATABASE_URL,
  };
}

function quantity(value, rowNumber) {
  const raw = text(value).replaceAll(",", "");
  if (raw === "") return null;
  if (!/^-?\d+(?:\.\d+)?$/.test(raw)) throw new Error(`INVALID_NUMBER:Unrestricted:row ${rowNumber}`);
  const parsed = new Decimal(raw);
  if (parsed.decimalPlaces() > 4) throw new Error(`NUMBER_SCALE:Unrestricted:row ${rowNumber}`);
  return parsed.toFixed(4).replace(/\.?0+$/, "") || "0";
}

export function parseStockWorkbookRows(workbook) {
  if (workbook.name !== "Data") throw new Error(`SOURCE_SHEET_REFUSED:${workbook.name}`);
  const header = workbook.rows.find((item) => item.number === 1);
  if (!header) throw new Error("XLSX_HEADER_ROW_MISSING");
  const actual = STOCK_HEADERS.map((_, index) => canonicalHeader(header.cells[index + 1]));
  if (actual.some((value, index) => value !== STOCK_HEADERS[index])) throw new Error(`XLSX_HEADERS_UNEXPECTED:${actual.join("|")}`);
  const rows = [], errors = [], duplicates = [], keys = new Map();
  for (const source of workbook.rows.filter((item) => item.number > 1 && Object.values(item.cells).some((value) => text(value)))) {
    const at = (index) => exactText(source.cells[index + 1]);
    try {
      const [materialCode, materialDescription, plant, , unit, sloc, locationDescription, materialGroup, type] = STOCK_HEADERS.map((_, index) => at(index));
      for (const [field, value] of [["Material", materialCode], ["Material Description", materialDescription], ["Plnt", plant], ["BUn", unit], ["SLoc", sloc]]) {
        if (text(value) === "") throw new Error(`MISSING_VALUE:${field}:row ${source.number}`);
      }
      if (!STOCK_UNITS.includes(unit)) throw new Error(`INVALID_UNIT:${unit}:row ${source.number}`);
      const unrestrictedQty = quantity(at(3), source.number);
      const naturalKey = JSON.stringify([materialCode, plant, sloc, unit]);
      if (keys.has(naturalKey)) {
        duplicates.push({ key: [materialCode, plant, sloc, unit], rows: [keys.get(naturalKey), source.number] });
        errors.push({ row: source.number, code: "DUPLICATE_NATURAL_KEY", message: naturalKey });
        continue;
      }
      keys.set(naturalKey, source.number);
      const raw = Object.fromEntries(STOCK_HEADERS.map((name, index) => [name, source.cells[index + 1] ?? ""]));
      rows.push({ sourceRowNumber: source.number, sourceId: `Data!${source.number}`, materialCode, materialDescription, plant, unrestrictedQty, unit, sloc, locationDescription: locationDescription || null, materialGroup: materialGroup || null, type: type || null, raw, sourceChecksum: sha256(JSON.stringify(raw)) });
    } catch (error) {
      errors.push({ row: source.number, code: "INVALID_ROW", message: error instanceof Error ? error.message : String(error) });
    }
  }
  return { sheet: workbook.name, sourceRowCount: workbook.rows.length - 1, rows, errors, duplicates };
}

export function parseStockSource(buffer, { sheetName = "Data" } = {}) {
  const parsed = parseStockWorkbookRows(readWorkbook(buffer, sheetName));
  return { ...parsed, fileHash: sha256(buffer) };
}

export function aggregateStockRows(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = JSON.stringify([row.materialCode, row.unit]);
    const current = groups.get(key) ?? { materialCode: row.materialCode, unit: row.unit, quantity: null, locationCount: 0, locations: new Set() };
    if (row.unrestrictedQty !== null) current.quantity = new Decimal(current.quantity ?? 0).plus(row.unrestrictedQty).toString();
    current.locations.add(JSON.stringify([row.plant, row.sloc]));
    current.locationCount = current.locations.size;
    groups.set(key, current);
  }
  return [...groups.values()].sort((a, b) => a.materialCode.localeCompare(b.materialCode) || a.unit.localeCompare(b.unit)).map(({ locations: _, ...item }) => item);
}

export function summarizeStock(source) {
  const distinct = (field) => new Set(source.rows.map((row) => row[field])).size;
  const totalsByUnit = Object.fromEntries(STOCK_UNITS.map((unit) => [unit, source.rows.filter((row) => row.unit === unit).reduce((total, row) => row.unrestrictedQty === null ? total : total.plus(row.unrestrictedQty), new Decimal(0)).toString()]));
  return { sheet: source.sheet, fileHash: source.fileHash, sourceRows: source.sourceRowCount, parsedRows: source.rows.length, rejectedRows: source.errors.length, duplicateRows: source.duplicates.length, materials: distinct("materialCode"), plants: distinct("plant"), slocs: distinct("sloc"), units: [...new Set(source.rows.map((row) => row.unit))].sort(), totalsByUnit };
}

export function evaluateExistingSnapshot(requested, existing) {
  if (requested.sheet !== "Data" || existing.sheet !== "Data") return { action: "refuse-replacement" };
  if (requested.fileHash === existing.fileHash && requested.sheet === existing.sheet && requested.businessSnapshotDate === existing.businessSnapshotDate) return { action: "already-imported" };
  return { action: "create-new-snapshot" };
}
