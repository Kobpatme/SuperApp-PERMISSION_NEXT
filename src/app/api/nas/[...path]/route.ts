import { getAccessContext } from "@/lib/access";
import { queuePendingAuditLog, writeAuditLog, type AuditEvent } from "@/lib/audit-log";
import {
  NAS_DENIED_MESSAGE,
  NAS_METHOD_MESSAGE,
  NAS_MISSING_AREA_MESSAGE,
  NAS_UNBOUND_DOWNLOAD_MESSAGE,
  NAS_UNKNOWN_PATH_MESSAGE,
  buildNasAuditFailureEvent,
  buildNasResponseHeaders,
  classifyNasUpstreamOutcome,
  matchNasRoute,
  resolveNasAccess,
  resolveNasRequestId,
  buildNasAuditEvent,
  type NasAccessDecision,
  type NasAuditPersistence,
  type NasBuildingScope,
  type NasUpstreamOutcome,
} from "@/lib/nas-bridge-access";
import { loadNasBuilding, type NasBuildingRecord } from "@/lib/nas-bridge-building-server";
import { validateNasBridgePath } from "@/lib/nas-bridge-path";
import { requireApiIdentity } from "@/lib/request-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ path: string[] }> };

function bridgeUrl(path: readonly string[], requestUrl: string, building: NasBuildingRecord | null, tokenBuildingId: string | null) {
  const base = (process.env.PERMISSION_NAS_BRIDGE_URL || "http://127.0.0.1:8766").replace(/\/$/, "");
  const incoming = new URL(requestUrl);
  const target = new URL(`${base}/api/nas/${validateNasBridgePath(path)}`);
  incoming.searchParams.forEach((value, key) => target.searchParams.append(key, value));
  // The caller-supplied building id is never forwarded as-is: the bridge only ever receives the
  // canonical id the proxy resolved, so it cannot be pointed at another building's binding.
  target.searchParams.delete("buildingId");
  if (building) {
    target.searchParams.set("buildingId", building.id);
    // The bridge resolves the NAS folder by name, so the proxy pins the canonical building
    // values: an authorized building id cannot be pointed at another building's folder.
    target.searchParams.set("nameTh", building.nameTh);
    if (building.nameEn) target.searchParams.set("nameEng", building.nameEn);
    else target.searchParams.delete("nameEng");
    // Always sent, even when empty: the proxy never removes the discriminator to make a
    // lookup succeed. Reads and writes of an area-less building are refused before this point.
    target.searchParams.set("area", building.area);
  }
  // A token-bound route has no name to resolve; the bridge compares this id with the one it
  // stamped into the token when it minted the download link.
  if (tokenBuildingId) target.searchParams.set("buildingId", tokenBuildingId);
  return target.toString();
}

async function recordAudit(events: readonly AuditEvent[]): Promise<"ok" | "pending" | "failed"> {
  let status: "ok" | "pending" | "failed" = "ok";
  for (const event of events) {
    try {
      await writeAuditLog(event);
    } catch (error) {
      try {
        await queuePendingAuditLog(event, error);
        if (status === "ok") status = "pending";
        console.error("NAS audit queued for retry", error);
      } catch (queueError) {
        status = "failed";
        console.error("NAS audit could not be persisted", { error, queueError });
      }
    }
  }
  return status;
}

function auditEvent(input: {
  decision: NasAccessDecision;
  actorId: string;
  requestId: string;
  path: readonly string[];
  fileName: string | null;
  outcome?: NasUpstreamOutcome;
  upstreamStatus?: number | null;
}): AuditEvent {
  return {
    actorId: input.actorId,
    requestId: input.requestId,
    ...buildNasAuditEvent({
      decision: input.decision,
      path: input.path,
      fileName: input.fileName,
      outcome: input.outcome,
      upstreamStatus: input.upstreamStatus,
    }),
  };
}

/**
 * An audit row that neither the table nor the pending queue accepted is an event, not a log
 * line: it is emitted as one JSON record so it can be alerted on without parsing prose.
 */
function reportAuditFailure(decision: NasAccessDecision, input: { actorId: string; requestId: string; path: readonly string[] }) {
  console.error(JSON.stringify(buildNasAuditFailureEvent({ decision, ...input })));
}

function denyResponse(decision: NasAccessDecision, auditStatus: NasAuditPersistence = "ok") {
  const message = decision.reason === "unknown_route"
    ? NAS_UNKNOWN_PATH_MESSAGE
    : decision.reason === "method_not_allowed"
      ? NAS_METHOD_MESSAGE
      : decision.reason === "missing_area"
        ? NAS_MISSING_AREA_MESSAGE
        : decision.reason === "unbound_download"
          ? NAS_UNBOUND_DOWNLOAD_MESSAGE
          : NAS_DENIED_MESSAGE;
  const headers = new Headers({ "cache-control": "no-store" });
  if (auditStatus !== "ok") headers.set("x-audit-status", auditStatus);
  return Response.json({ error: message }, { status: decision.status, headers });
}

async function proxy(request: Request, context: RouteContext) {
  const identity = await requireApiIdentity();
  if (!identity.ok) return identity.response;
  const method = request.method.toUpperCase();
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const origin = request.headers.get("origin");
    if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const { path } = await context.params;
  try { validateNasBridgePath(path); }
  catch { return Response.json({ error: "Invalid document path" }, { status: 400 }); }

  const access = await getAccessContext("buildings");
  if (!access.allowed) return Response.json({ error: NAS_DENIED_MESSAGE }, { status: 403 });

  const incoming = new URL(request.url);
  const requestId = resolveNasRequestId(request.headers.get("x-request-id"));
  const fileName = incoming.searchParams.get("fileName");
  const routeMatch = matchNasRoute(method, path);

  // Default-deny: an unlisted route or method is rejected before any building lookup
  // or bridge call, so a new bridge route cannot inherit another route's permission.
  if (!routeMatch) {
    const decision = resolveNasAccess({ method, path, subject: access.subject, building: null });
    const auditStatus = await recordAudit([auditEvent({ decision, actorId: access.userId, requestId, path, fileName })]);
    if (auditStatus === "failed") reportAuditFailure(decision, { actorId: access.userId, requestId, path });
    return denyResponse(decision, auditStatus);
  }

  const building = await loadNasBuilding(routeMatch.pathBuildingId ?? incoming.searchParams.get("buildingId"));
  const decision = resolveNasAccess({
    method,
    path,
    subject: access.subject,
    building: building
      ? { id: building.id, teamId: building.teamId, ownerId: building.ownerId, area: building.area } satisfies NasBuildingScope
      : null,
  });
  if (!decision.allowed) {
    const auditStatus = await recordAudit([auditEvent({ decision, actorId: access.userId, requestId, path, fileName })]);
    if (auditStatus === "failed") reportAuditFailure(decision, { actorId: access.userId, requestId, path });
    return denyResponse(decision, auditStatus);
  }

  const secret = process.env.PERMISSION_NAS_BRIDGE_SECRET;
  if (!secret) {
    // Nothing was sent to the bridge, so this is a failure, not a recorded read.
    const outcome = classifyNasUpstreamOutcome(decision, null);
    const auditStatus = await recordAudit([auditEvent({ decision, actorId: access.userId, requestId, path, fileName, outcome, upstreamStatus: null })]);
    if (auditStatus === "failed") reportAuditFailure(decision, { actorId: access.userId, requestId, path });
    return Response.json(
      { error: "ยังไม่ได้ตั้งค่าความปลอดภัยของ NAS Bridge" },
      { status: 503, headers: auditStatus === "ok" ? { "cache-control": "no-store" } : { "cache-control": "no-store", "x-audit-status": auditStatus } },
    );
  }

  const headers = new Headers();
  headers.set("x-permission-bridge-secret", secret);
  headers.set("x-permission-actor-id", access.userId);
  const contentType = request.headers.get("content-type");
  const contentLength = request.headers.get("content-length");
  if (contentType) headers.set("content-type", contentType);
  if (contentLength) headers.set("content-length", contentLength);

  const init: RequestInit & { duplex?: "half" } = {
    method,
    headers,
    cache: "no-store",
  };
  if (method !== "GET" && method !== "HEAD") {
    init.body = request.body;
    init.duplex = "half";
  }

  const scopedBuilding = routeMatch.route.buildingQuery ? building : null;
  const tokenBuildingId = routeMatch.route.tokenBound ? building?.id ?? null : null;

  let upstream: Response;
  try {
    upstream = await fetch(bridgeUrl(path, request.url, scopedBuilding, tokenBuildingId), init);
  } catch (error) {
    console.error("NAS bridge request failed", error);
    const outcome = classifyNasUpstreamOutcome(decision, null);
    const auditStatus = await recordAudit([auditEvent({ decision, actorId: access.userId, requestId, path, fileName, outcome, upstreamStatus: null })]);
    if (auditStatus === "failed") reportAuditFailure(decision, { actorId: access.userId, requestId, path });
    return Response.json(
      { error: "ไม่สามารถเชื่อมต่อคลังเอกสารภายในได้" },
      { status: 503, headers: auditStatus === "ok" ? { "cache-control": "no-store" } : { "cache-control": "no-store", "x-audit-status": auditStatus } },
    );
  }

  // The audit row is written from the upstream result, never from the mere fact that access
  // was allowed: a 401/403 becomes a denial entry and any other failure a failed entry, so an
  // investigation can tell a real read from a rejected or broken one.
  const outcome = classifyNasUpstreamOutcome(decision, upstream.status);
  const auditStatus = await recordAudit([
    auditEvent({ decision, actorId: access.userId, requestId, path, fileName, outcome, upstreamStatus: upstream.status }),
  ]);
  // A document that is streamed while its audit row could not be persisted is still served
  // (the caller was authorized), but the response must not claim to be audited: the failure is
  // surfaced on the response and as one structured event for alerting.
  if (auditStatus === "failed") reportAuditFailure(decision, { actorId: access.userId, requestId, path });

  return new Response(upstream.body, {
    status: upstream.status,
    headers: buildNasResponseHeaders(upstream.headers, auditStatus),
  });
}

export const GET = proxy;
export const HEAD = proxy;
export const POST = proxy;
