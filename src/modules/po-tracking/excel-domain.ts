import Decimal from "decimal.js";
import { z } from "zod";

export const excelHeaders = ["Material", "Description", "BUn", "PO No.", "PO Rel.Date", "LastGRdate", "Stock", "Order QTY", "Actual GR", "Outstanding", "ETA", "Unit Price", "PO Amount", "Project code", "Vendor", "Name"] as const;
const normalizeHeader = (s: string) => {
  const name = s.trim().replace(/\s+/g, " ").toLowerCase();
  return name === "order" ? "project code" : name;
};
export type ExcelCells = Record<number, string>;

/** Convert untrusted text to a literal value before assigning it to an exported workbook cell. */
export function excelExportCellValue<T>(value: T): T | string {
  if (typeof value !== "string") return value;
  return /^[=+@\-\t\r]/.test(value) || /^[\s\u0000-\u001f]+[=+@-]/.test(value) ? `'${value}` : value;
}

export function findExcelHeaders(rows: { number: number; cells: ExcelCells }[]) {
  for (const row of rows.slice(0, 20)) {
    const columns = new Map<string, number>();
    let duplicate = false;
    for (const [col, text] of Object.entries(row.cells)) {
      const name = normalizeHeader(text);
      if (columns.has(name) && excelHeaders.some(h => normalizeHeader(h) === name)) duplicate = true;
      columns.set(name, Number(col));
    }
    if (excelHeaders.every(h => columns.has(normalizeHeader(h)))) {
      if (duplicate) throw new Error("หัวตารางมีชื่อคอลัมน์ซ้ำ กรุณาแก้ไขไฟล์");
      return { row: row.number, columns };
    }
  }
  throw new Error(`ไม่พบหัวตารางที่ครบถ้วน ต้องมี: ${excelHeaders.join(", ")}`);
}
const optionalText = (max: number) => z.string().max(max).nullable();
const numeric = (scale: number) => z.string().regex(new RegExp(`^\\d{1,14}(?:\\.\\d{1,${scale}})?$`), "ตัวเลขไม่ถูกต้องหรือทศนิยมเกินกำหนด");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => { const d = new Date(`${s}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; }, "วันที่ไม่ถูกต้อง");
export const excelRowSchema = z.object({
  row: z.number().int().positive(), poNumber: z.string().min(1).max(40), materialCode: z.string().min(1).max(80),
  description: z.string().min(1).max(500), unit: z.enum(["M", "PC", "SET", "EA"]),
  orderedQty: numeric(4).nullable(), initialReceivedQty: numeric(4).nullable(), unitPrice: numeric(4).nullable(),
  poAmount: numeric(2).nullable(), stockQty: numeric(4).nullable(), sourceOutstandingQty: numeric(4).nullable(),
  poReleaseDate: date, lastGrDate: date.nullable(), etaDate: date.nullable(), etaText: optionalText(200),
  orderCode: optionalText(60), vendorCode: optionalText(60), vendorName: optionalText(300), note: optionalText(2000),
}).refine(r => r.orderedQty === null || r.initialReceivedQty === null || new Decimal(r.initialReceivedQty).lte(r.orderedQty), "ยอดรับในไฟล์เกินจำนวนสั่ง");
export type ExcelPoRow = z.infer<typeof excelRowSchema>;

function parseDate(text: string): string | null {
  if (!text) return null;
  if (/^\d{5}(?:\.0+)?$/.test(text)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Number(text) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(text);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : text;
}
export function parseExcelRows(rows: { number: number; cells: ExcelCells }[]) {
  const header = findExcelHeaders(rows);
  const data = rows.filter(r => r.number > header.row && Object.values(r.cells).some(s => s.trim()));
  if (!data.length || data.length > 20000) throw new Error("ไฟล์ต้องมีข้อมูลไม่เกิน 20,000 แถว");
  const errors: { row: number; message: string }[] = [];
  const parsed: ExcelPoRow[] = [];
  for (const row of data) {
    const get = (name: string) => (row.cells[header.columns.get(normalizeHeader(name))!] ?? "").trim();
    const num = (name: string) => {
      const text = get(name).replaceAll(",", "");
      if (!text) return null;
      // Excel stores numbers in binary; use the same persisted precision as
      // the existing importer (four decimals for quantity/price, two for amount).
      if (!/^\d+(?:\.\d+)?$/.test(text)) return text;
      return new Decimal(text).toFixed(name === "PO Amount" ? 2 : 4);
    };
    const eta = get("ETA");
    const etaDate = /^\d{5}(?:\.0+)?$|^\d{4}-\d{2}-\d{2}$|^\d{1,2}[./]\d{1,2}[./]\d{4}$/.test(eta) ? parseDate(eta) : null;
    const result = excelRowSchema.safeParse({ row: row.number, poNumber: get("PO No."), materialCode: get("Material"), description: get("Description"), unit: get("BUn").toUpperCase(),
      orderedQty: num("Order QTY"), initialReceivedQty: num("Actual GR"), unitPrice: num("Unit Price"), poAmount: num("PO Amount"), stockQty: num("Stock"), sourceOutstandingQty: num("Outstanding"),
      poReleaseDate: parseDate(get("PO Rel.Date")), lastGrDate: parseDate(get("LastGRdate")), etaDate, etaText: etaDate ? null : eta || null,
      orderCode: get("Project code") || null, vendorCode: get("Vendor") || null, vendorName: get("Name") || null,
      note: header.columns.has(normalizeHeader("หมายเหตุ")) ? get("หมายเหตุ") || null : header.columns.has("note") ? get("Note") || null : null,
    });
    if (result.success) parsed.push(result.data);
    else errors.push({ row: row.number, message: result.error.issues.map(i => `${i.path.join(".")}: ${i.message}`).join("; ") });
  }
  return { rows: parsed, errors, headerRow: header.row, total: data.length };
}

/** Parse CSV rows into ExcelPoRow format. Accepts either array of strings or a single CSV string. */
export function parseCsvRows(csvInput: string | string[]): { rows: ExcelPoRow[]; errors: { row: number; message: string }[]; headerRow: number; total: number } {
  const lines = Array.isArray(csvInput) ? csvInput : csvInput.split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 2) throw new Error("ไฟล์ไม่มีข้อมูลหรือข้อมูลไม่เพียงพอ");

  // Parse header row
  const headerLine = lines[0];
  const columns = new Map<string, number>();
  const headerTexts = headerLine.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map(h => h.trim().replace(/^"|"$/g, "").replace(/\s+/g, " ").toLowerCase());

  for (let i = 0; i < headerTexts.length; i++) {
    const name = headerTexts[i];
    if (excelHeaders.some(h => normalizeHeader(h) === name)) {
      columns.set(name, i + 1);
    }
  }

  if (!excelHeaders.every(h => columns.has(normalizeHeader(h)))) {
    throw new Error(`ไม่พบหัวตารางที่ครบถ้วน ต้องมี: ${excelHeaders.join(", ")}`);
  }

  const dataLines = lines.slice(1).filter(line => line.trim());
  if (!dataLines.length || dataLines.length > 20000) {
    throw new Error("ไฟล์ต้องมีข้อมูลไม่เกิน 20,000 แถว");
  }

  const errors: { row: number; message: string }[] = [];
  const parsed: ExcelPoRow[] = [];

  for (let idx = 0; idx < dataLines.length; idx++) {
    const line = dataLines[idx];
    const rowNumber = idx + 2; // +2 because header is row 1 and we start from index 0

    // Parse CSV line - handle quoted fields
    const cells: Record<number, string> = {};
    let current = "";
    let inQuotes = false;
    let cellIndex = 1;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"' && line[i + 1] === '"') {
        current += '"';
        i++; // Skip next quote
      } else if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        cells[cellIndex] = current.trim();
        current = "";
        cellIndex++;
      } else {
        current += char;
      }
    }
    cells[cellIndex] = current.trim();

    const get = (name: string) => (cells[headerTexts.findIndex(h => normalizeHeader(h) === normalizeHeader(name)) + 1] ?? "").trim();
    const num = (name: string) => {
      const text = (cells[headerTexts.findIndex(h => normalizeHeader(h) === normalizeHeader(name)) + 1] ?? "").replaceAll(",", "").trim();
      if (!text) return null;
      if (!/^\d+(?:\.\d+)?$/.test(text)) return text;
      return new Decimal(text).toFixed(name === "PO Amount" ? 2 : 4);
    };
    const eta = get("ETA");
    const etaDate = /^\d{5}(?:\.0+)?$|^\d{4}-\d{2}-\d{2}$|^\d{1,2}[./]\d{1,2}[./]\d{4}$/.test(eta) ? parseDate(eta) : null;

    const result = excelRowSchema.safeParse({
      row: rowNumber,
      poNumber: get("PO No."),
      materialCode: get("Material"),
      description: get("Description"),
      unit: get("BUn").toUpperCase(),
      orderedQty: num("Order QTY"),
      initialReceivedQty: num("Actual GR"),
      unitPrice: num("Unit Price"),
      poAmount: num("PO Amount"),
      stockQty: num("Stock"),
      sourceOutstandingQty: num("Outstanding"),
      poReleaseDate: parseDate(get("PO Rel.Date")),
      lastGrDate: parseDate(get("LastGRdate")),
      etaDate,
      etaText: etaDate ? null : eta || null,
      orderCode: get("Project code") || null,
      vendorCode: get("Vendor") || null,
      vendorName: get("Name") || null,
      note: get("หมายเหตุ") || get("Note") || null,
    });
    if (result.success) parsed.push(result.data);
    else errors.push({ row: rowNumber, message: result.error.issues.map(i => `${i.path.join(".")}: ${i.message}`).join("; ") });
  }

  return { rows: parsed, errors, headerRow: 1, total: dataLines.length };
}

export type ExistingExcelLine = Omit<ExcelPoRow, "row" | "note"> & { id: string; version: number; note: string; status: string; receiptQty: string };
export type ExcelChange = { field: string; before: string | null; after: string | null };
export type ExcelDecision = { row: ExcelPoRow; kind: "new" | "update" | "unchanged" | "conflict" | "ambiguous" | "duplicate"; targetId?: string; version?: number; changes: ExcelChange[]; message: string };
export const excelFieldLabels: Record<string, string> = { description: "รายละเอียด", unit: "หน่วยนับ", orderedQty: "จำนวนสั่ง", initialReceivedQty: "ยอดรับ", unitPrice: "ราคาต่อหน่วย", poAmount: "มูลค่า PO", stockQty: "Stock", sourceOutstandingQty: "ยอดคงค้างจากไฟล์", poReleaseDate: "วันที่ออก PO", lastGrDate: "วันที่ GR ล่าสุด", orderCode: "Project code", vendorCode: "รหัสผู้ขาย", vendorName: "ชื่อผู้ขาย", etaDate: "วันที่ ETA", etaText: "ข้อความ ETA", note: "หมายเหตุ" };
const key = (r: { poNumber: string; materialCode: string }) => JSON.stringify([r.poNumber, r.materialCode]);
const numericFields = new Set(["orderedQty", "initialReceivedQty", "unitPrice", "poAmount", "stockQty", "sourceOutstandingQty"]);
function same(field: string, a: string | null, b: string | null) {
  return a === b || (a !== null && b !== null && numericFields.has(field) && new Decimal(a).eq(b));
}
export function planExcelRows(rows: ExcelPoRow[], existing: ExistingExcelLine[]): ExcelDecision[] {
  const fileKeys = new Map<string, number>();
  for (const row of rows) fileKeys.set(key(row), (fileKeys.get(key(row)) ?? 0) + 1);
  return rows.map(row => {
    const candidates = existing.filter(e => key(e) === key(row));
    const base = { row, changes: [] as ExcelChange[] };
    if (fileKeys.get(key(row))! > 1) return { ...base, kind: "duplicate", message: "เลข PO และวัสดุซ้ำในไฟล์ ต้องแยกรายการให้ชัดก่อนนำเข้า" };
    if (candidates.length > 1) return { ...base, kind: "ambiguous", message: "พบรายการเดิมหลายแถวที่มีเลข PO และวัสดุเดียวกัน กรุณาตรวจสอบเอง" };
    if (!candidates.length) return { ...base, kind: "new", message: "เพิ่มรายการใหม่" };
    const target = candidates[0];
    const changes = Object.keys(excelFieldLabels).flatMap(field => {
      if (field === "note" && row.note === null) return [];
      let before = target[field as keyof ExistingExcelLine] as string | null;
      if (field === "initialReceivedQty" && before !== null) before = new Decimal(before).plus(target.receiptQty).toFixed(4);
      return same(field, before, row[field as keyof ExcelPoRow] as string | null) ? [] : [{ field, before, after: row[field as keyof ExcelPoRow] as string | null }];
    });
    const fixed = changes.filter(c => !["etaDate", "etaText", "note"].includes(c.field));
    return { row, targetId: target.id, version: target.version, changes, kind: fixed.length ? "conflict" : changes.length ? "update" : "unchanged",
      message: fixed.length ? "ข้อมูลหลักต่างจากเดิม จะไม่ทับจำนวน ราคา หรือยอดรับ" : changes.length ? "อัปเดตเฉพาะ ETA / หมายเหตุ" : "ข้อมูลซ้ำ ไม่มีการเปลี่ยนแปลง" };
  });
}
