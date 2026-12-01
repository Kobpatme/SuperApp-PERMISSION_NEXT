import { z } from "zod";
import { getAccessContext } from "@/lib/access";
import { authenticationRequiredResponse } from "@/lib/request-context";
import { hasSameOrigin } from "@/lib/request-origin";
import { logEvent } from "@/lib/logger";
import { createRequest, changeRequest, listRequests, readRequest } from "./requests";
import { advanceRenewal, changeCancellation, createCancellation, createRenewal, readProcesses, readRenewal, readCancellation, reviewRenewal } from "./processes";
import { downloadDocument, generateNtDocument, previewNtDocument, summaryDocument, uploadDocument, uploadAnnualDocument, ntTemplate } from "./files";
import { assignSignature, changeSignatureAsset, readSignatureAsset, readSigning, revokeSignature, saveSignatureAsset, signDocument, previewSignature } from "./signing";
import { DuctError, type DuctContext } from "./transaction";
import { id as idSchema } from "../schemas/operations";
import { readOptions, readSettings, saveSettings } from "./options";
import { changeSignals } from "./events";
import { readTracking } from "./tracking";
import { listCables, createCable, changeCable } from "./cables";

const noStore = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };

export const ductRentalOperationKeys = [
  "GET requests/$collection", "GET requests/$id", "GET requests/summary", "GET requests/nt-template", "GET requests/nt-preview",
  "GET documents/$id", "GET assets/$id", "GET cables/$collection", "GET options/$collection", "GET settings/$collection",
  "GET tracking/$collection", "GET processes/$collection", "GET renewals/$id", "GET cancellations/$id", "GET signatures/$collection", "GET events/$collection",
  "POST requests/$collection", "POST requests/documents", "POST requests/nt-form", "POST requests/assign", "POST requests/accept",
  "POST requests/submit", "POST requests/save", "POST requests/archive", "POST cables/$collection", "POST cables/change",
  "POST renewals/$collection", "POST renewals/review", "POST renewals/documents", "POST renewals/advance", "POST renewals/archive",
  "POST cancellations/$collection", "POST cancellations/advance", "POST cancellations/reject", "POST cancellations/archive",
  "POST signatures/preview", "POST signatures/sign", "POST signatures/revoke", "POST assets/$collection", "POST assets/default",
  "POST assets/archive", "POST settings/$collection",
] as const;
export type DuctRentalOperation = (typeof ductRentalOperationKeys)[number];
type ReadOperation = Extract<DuctRentalOperation, `GET ${string}`>;
type UploadOperation = "POST requests/documents" | "POST renewals/documents" | "POST assets/$collection";
type JsonOperation = Exclude<Extract<DuctRentalOperation, `POST ${string}`>, UploadOperation>;
const operationSet = new Set<string>(ductRentalOperationKeys);

export function resolveDuctRentalOperation(method: string, path: string[]): DuctRentalOperation | undefined {
  if (!path.length || path.length > 3) return undefined;
  const [resource, id, operation] = path;
  const key = `${method} ${resource}/${operation ?? (id ? "$id" : "$collection")}`;
  return operationSet.has(key) ? key as DuctRentalOperation : undefined;
}

async function dispatch<K extends DuctRentalOperation, T>(handlers: Record<K, () => Promise<T>>, operation: DuctRentalOperation | undefined) {
  if (!operation || !(operation in handlers)) return undefined;
  const handler = handlers[operation as K];
  return handler();
}

async function limitedBody(request: Request, max: number) {
  const advertised = Number(request.headers.get("content-length"));
  if (Number.isFinite(advertised) && advertised > max) throw new DuctError("PAYLOAD", "ข้อมูลมีขนาดใหญ่เกินกำหนด", 413);
  const reader = request.body?.getReader(); if (!reader) throw new DuctError("PAYLOAD", "ไม่มีข้อมูลคำขอ");
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const item = await reader.read(); if (item.done) break;
      size += item.value.length;
      if (size > max) { await reader.cancel(); throw new DuctError("PAYLOAD", "ข้อมูลมีขนาดใหญ่เกินกำหนด", 413); }
      chunks.push(item.value);
    }
  } finally { reader.releaseLock(); }
  const body = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
  return body;
}
function binary(file: { bytes: Uint8Array; name: string; mediaType: string }, download: boolean) {
  return new Response(new Uint8Array(file.bytes).buffer, { headers: { ...noStore, "Content-Type": file.mediaType, "Content-Disposition": `${download ? "attachment" : "inline"}; filename="duct-document.${file.mediaType === "application/pdf" ? "pdf" : "bin"}"; filename*=UTF-8''${encodeURIComponent(file.name)}` } });
}

// Exported for testability - handler maps with typed lookups
export const UNKNOWN_OPERATION_MESSAGE_THAI = "ไม่พบคำสั่งที่ต้องการ";

export function createGetHandlers(context: DuctContext, request: Request, url: URL, id: string | undefined): Record<ReadOperation, () => Promise<Response | unknown>> {
  return {
    "GET events/$collection": () => changeSignals(request, context),
    "GET documents/$id": async () => binary(await downloadDocument(id!, context, url.searchParams.get("download") === "1"), url.searchParams.get("download") === "1"),
    "GET assets/$id": async () => binary(await readSignatureAsset(id!, context), false),
    "GET requests/summary": async () => binary(await summaryDocument(id!, context), true),
    "GET requests/nt-template": async () => binary(await ntTemplate(id!, context, url.searchParams.get("variant") || "original", url.searchParams.get("download") === "1"), url.searchParams.get("download") === "1"),
    "GET requests/nt-preview": async () => binary(await previewNtDocument(id!, context, url.searchParams.get("reference") ?? undefined, url.searchParams.get("download") === "1"), url.searchParams.get("download") === "1"),
    "GET requests/$collection": () => listRequests(Object.fromEntries(url.searchParams), context),
    "GET requests/$id": () => readRequest(id!, context),
    "GET cables/$collection": () => listCables(Object.fromEntries(url.searchParams), context),
    "GET options/$collection": () => readOptions(context, url.searchParams.get("center") ?? ""),
    "GET settings/$collection": () => readSettings(context),
    "GET tracking/$collection": () => readTracking(Object.fromEntries(url.searchParams), context),
    "GET processes/$collection": () => readProcesses(context, z.coerce.number().int().min(0).parse(url.searchParams.get("offset") ?? 0), { query: url.searchParams.get("query") ?? "", status: url.searchParams.get("status") ?? "" }),
    "GET renewals/$id": () => readRenewal(id!, context),
    "GET cancellations/$id": () => readCancellation(id!, context),
    "GET signatures/$collection": () => readSigning(context, url.searchParams.get("task") || undefined, z.coerce.number().int().min(0).max(1000000).parse(url.searchParams.get("offset") ?? 0), url.searchParams.get("query") ?? ""),
  };
}

export function createJsonHandlers(context: DuctContext, raw: unknown, key: string, id: string | undefined, version: () => number): Record<JsonOperation, () => Promise<Response | unknown>> {
  const object = z.record(z.string(), z.unknown()).parse(raw) as { design: unknown; teamId?: string | null; draft?: unknown; reference?: unknown; data?: unknown };
  return {
    "POST signatures/preview": async () => binary(await previewSignature(id!, raw, context), false),
    "POST requests/$collection": () => createRequest(object.design, object.teamId ?? null, key, context, z.boolean().parse(object.draft ?? false)),
    "POST requests/nt-form": () => generateNtDocument(id!, version(), key, context, object.reference === undefined ? undefined : z.string().parse(object.reference as string)),
    "POST requests/assign": () => assignSignature(id!, raw, key, context),
    "POST requests/accept": () => changeRequest(id!, "accept", version(), object.data ?? {}, key, context),
    "POST requests/submit": () => changeRequest(id!, "submit", version(), object.data ?? {}, key, context),
    "POST requests/save": () => changeRequest(id!, "save", version(), object.data ?? {}, key, context),
    "POST requests/archive": () => changeRequest(id!, "archive", version(), object.data ?? {}, key, context),
    "POST cables/$collection": () => createCable(raw, key, context),
    "POST cables/change": () => changeCable(id!, raw, key, context),
    "POST renewals/$collection": () => createRenewal(raw, key, context),
    "POST renewals/review": () => reviewRenewal(id!, raw, key, context),
    "POST renewals/advance": () => advanceRenewal(id!, raw, key, context, false),
    "POST renewals/archive": () => advanceRenewal(id!, raw, key, context, true),
    "POST cancellations/$collection": () => createCancellation(raw, key, context),
    "POST cancellations/advance": () => changeCancellation(id!, "advance", raw, key, context),
    "POST cancellations/reject": () => changeCancellation(id!, "reject", raw, key, context),
    "POST cancellations/archive": () => changeCancellation(id!, "archive", raw, key, context),
    "POST signatures/sign": () => signDocument(id!, raw, key, context),
    "POST signatures/revoke": () => revokeSignature(id!, version(), key, context),
    "POST assets/default": () => changeSignatureAsset(id!, "default", key, context),
    "POST assets/archive": () => changeSignatureAsset(id!, "archive", key, context),
    "POST settings/$collection": () => saveSettings(raw, key, context),
  };
}

const noStoreHandler = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
export async function handleDuctRentalRequest(request: Request, path: string[]) {
  const requestId = crypto.randomUUID();
  try {
    if (path[0] === "datasets") {
      throw new DuctError("DUCT_DATASETS_UNAVAILABLE", "ฟีเจอร์ชุดข้อมูลยังไม่เปิดให้ใช้งาน", 404);
    }
    const access = await getAccessContext("duct-rental");
    if (!access.userId) return authenticationRequiredResponse({ code: "AUTHENTICATION_REQUIRED", message: "กรุณาเข้าสู่ระบบ" });
    if (!access.allowed || access.passwordChangeRequired) throw new DuctError("FORBIDDEN", "คุณไม่มีสิทธิ์ใช้งานโมดูลเช่าท่อร้อยสาย", 403);
    const context: DuctContext = { actorId: access.userId, requestId };
    if (!path.length || path.length > 3) throw new DuctError("NOT_FOUND", UNKNOWN_OPERATION_MESSAGE_THAI, 404);
    const [resource, id] = path, url = new URL(request.url);
    if (id) idSchema.parse(id);
    if (request.method === "GET") {
      const handlers = createGetHandlers(context, request, url, id);
      const data = await dispatch(handlers, resolveDuctRentalOperation("GET", path));
      if (data === undefined) throw new DuctError("NOT_FOUND", UNKNOWN_OPERATION_MESSAGE_THAI, 404);
      if (data instanceof Response) return data;
      return Response.json({ data }, { headers: noStore });
    }
    if (request.method !== "POST" || !hasSameOrigin(request)) throw new DuctError("FORBIDDEN", "คำขอไม่ถูกต้อง", 403);
    const key = idSchema.parse(request.headers.get("idempotency-key")!);
    if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const body = await limitedBody(request, resource === "assets" ? 2 * 1024 * 1024 + 65536 : 25 * 1024 * 1024 + 65536);
      const form = await new Request(request.url, { method: "POST", headers: { "Content-Type": request.headers.get("content-type")! }, body: body.buffer }).formData();
      const file = form.get("file"); if (!(file instanceof File)) throw new DuctError("FILE", "กรุณาเลือกไฟล์");
      const bytes = new Uint8Array(await file.arrayBuffer());
      // Note: Upload handlers need file metadata from FormData, which can't be factored out easily
      // Keeping inline for now to preserve exact behavior
      const handlers: Record<UploadOperation, () => Promise<unknown>> = {
        "POST requests/documents": () => uploadDocument(id!, { version: form.get("version"), fileType: form.get("fileType"), ...(form.get("supersedesId") ? { supersedesId: form.get("supersedesId") } : {}) }, { name: file.name, bytes }, key, context),
        "POST renewals/documents": () => uploadAnnualDocument(id!, z.coerce.number().int().positive().parse(form.get("version") as string), { name: file.name, bytes }, key, context),
        "POST assets/$collection": () => saveSignatureAsset(z.string().parse(form.get("name") as string), bytes, z.enum(["true", "false"]).parse(form.get("setDefault") as string ?? "false") === "true", key, context),
      };
      const data = await dispatch(handlers, resolveDuctRentalOperation("POST", path));
      if (data === undefined) throw new DuctError("NOT_FOUND", "ไม่พบคำสั่งอัปโหลด", 404);
      return Response.json({ data }, { headers: noStore, status: 201 });
    }
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new DuctError("PAYLOAD", "คำขอต้องเป็น JSON");
    let raw: unknown;
    try { raw = JSON.parse(new TextDecoder().decode(await limitedBody(request, 65536))); }
    catch (error) { if (error instanceof DuctError) throw error; throw new DuctError("PAYLOAD", "ข้อมูลคำขอไม่ถูกต้อง"); }
    const object = z.record(z.string(), z.unknown()).parse(raw);
    const version = () => z.number().int().positive().parse(object.version);
    const handlers = createJsonHandlers(context, object, key, id, version);
    const data = await dispatch(handlers, resolveDuctRentalOperation("POST", path));
    if (data === undefined) throw new DuctError("NOT_FOUND", UNKNOWN_OPERATION_MESSAGE_THAI, 404);
    if (data instanceof Response) return data;
    return Response.json({ data }, { headers: noStore });
  } catch (error) {
    if (error instanceof DuctError) return Response.json({ code: error.code, message: error.message }, { status: error.status, headers: noStore });
    if (error instanceof z.ZodError) return Response.json({ code: "VALIDATION", message: "กรุณากรอกข้อมูลให้ครบถ้วนและถูกต้อง", fields: error.issues.map(issue => ({ path: issue.path.join("."), message: /[\u0e00-\u0e7f]/.test(issue.message) ? issue.message : "ข้อมูลไม่ถูกต้อง" })) }, { status: 400, headers: noStore });
    logEvent("error", "duct-rental.request.failed", { requestId, errorType: error instanceof Error ? error.name : "UnknownError" });
    return Response.json({ code: "REQUEST_FAILED", message: "ดำเนินการไม่สำเร็จ กรุณาลองใหม่หรือติดต่อผู้ดูแล" }, { status: 500, headers: noStore });
  }
}
