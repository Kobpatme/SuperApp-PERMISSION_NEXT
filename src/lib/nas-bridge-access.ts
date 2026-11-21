import { isAuthorized, type AuthorizationSubject } from "@/lib/authorization";

/**
 * Declarative allowlist for the NAS document bridge proxy (`/api/nas/[...path]`).
 *
 * The bridge (mods/permission-next/dev-server.js) exposes exactly three routes. Anything
 * that is not listed here is denied before the bridge is contacted, so a new bridge route
 * cannot silently inherit another route's permission.
 */
export type NasBridgeCapability = "building.attachment.read" | "building.attachment.upload";

export type NasBridgeRoute = {
  readonly id: string;
  readonly methods: readonly string[];
  /** Path segments after `/api/nas`; a segment starting with ":" captures a value. */
  readonly segments: readonly string[];
  readonly capability: NasBridgeCapability;
  readonly access: "read" | "write";
  /** Audit action recorded for an allowed request. */
  readonly action: string;
  /** True when the bridge resolves the NAS folder from the nameTh/nameEng/area query. */
  readonly buildingQuery: boolean;
  /**
   * True when the route is authorized by an opaque token the bridge minted while scanning a
   * building folder. Such a request carries no name to resolve, so the building must come from
   * the caller's `buildingId` and the bridge re-checks it against the token's own binding.
   */
  readonly tokenBound: boolean;
};

export const NAS_BRIDGE_ROUTES: readonly NasBridgeRoute[] = [
  {
    id: "building-documents.list",
    methods: ["GET", "HEAD"],
    segments: ["building-documents"],
    capability: "building.attachment.read",
    access: "read",
    action: "document.list",
    buildingQuery: true,
    tokenBound: false,
  },
  {
    id: "building-documents.upload",
    methods: ["POST"],
    segments: ["building-documents", "upload"],
    capability: "building.attachment.upload",
    access: "write",
    action: "document.upload",
    buildingQuery: true,
    tokenBound: false,
  },
  {
    id: "download.token",
    methods: ["GET", "HEAD"],
    segments: ["download"],
    capability: "building.attachment.read",
    access: "read",
    action: "document.download",
    buildingQuery: false,
    tokenBound: true,
  },
];

export const NAS_DENIED_ACTION = "document.access.denied";
export const NAS_FAILED_ACTION = "document.access.failed";
export const NAS_DENIED_MESSAGE = "คุณไม่มีสิทธิ์เข้าถึงเอกสารของอาคารนี้";
export const NAS_UNKNOWN_PATH_MESSAGE = "ไม่พบเส้นทางเอกสารที่ระบบรองรับ";
export const NAS_METHOD_MESSAGE = "คำสั่งนี้ไม่รองรับสำหรับเส้นทางเอกสารนี้";
export const NAS_MISSING_AREA_MESSAGE = "อาคารนี้ยังไม่มีข้อมูล Area ระบบจึงไม่สามารถระบุโฟลเดอร์เอกสารได้อย่างปลอดภัย";
export const NAS_UNBOUND_DOWNLOAD_MESSAGE = "ลิงก์ดาวน์โหลดนี้ไม่ได้ผูกกับอาคารที่ระบุ จึงไม่สามารถดาวน์โหลดได้";

/** Reason recorded when the bridge (the dependency) refuses the request itself. */
export const NAS_DEPENDENCY_DENIED_REASON = "dependency_denied";
/** Reason recorded when the bridge could not serve the request (5xx, network, misconfiguration). */
export const NAS_DEPENDENCY_ERROR_REASON = "dependency_error";

/**
 * The resolved building a bridge request is bound to; null when the request cannot be mapped.
 *
 * `area` is mandatory: the bridge resolves a NAS folder by nameTh/nameEng and uses the area
 * to tell same-name buildings apart. A building without an area cannot be pinned to exactly
 * one folder, so callers must supply what the database actually holds (empty string included)
 * instead of leaving the discriminator out of the lookup.
 */
export type NasBuildingScope = {
  id: string;
  teamId: string | null;
  ownerId?: string | null;
  area: string;
};

export type NasAccessReason =
  | "allowed"
  | "unknown_route"
  | "method_not_allowed"
  | "unmapped_write"
  | "missing_area"
  | "unbound_download"
  | "forbidden"
  | "dependency_denied"
  | "dependency_error";

export type NasAccessDecision = {
  allowed: boolean;
  status: 200 | 403 | 404;
  reason: NasAccessReason;
  routeId: string | null;
  capability: NasBridgeCapability | null;
  /** Audit action: the route action when allowed, `document.access.denied` otherwise. */
  action: string;
  entityType: "building";
  entityId: string | null;
  method: string;
};

export type NasRouteMatch = { route: NasBridgeRoute; pathBuildingId: string | null };

function matchSegments(route: NasBridgeRoute, path: readonly string[]) {
  if (route.segments.length !== path.length) return null;
  let pathBuildingId: string | null = null;
  for (let index = 0; index < route.segments.length; index += 1) {
    const pattern = route.segments[index];
    const segment = path[index];
    if (!segment) return null;
    if (pattern.startsWith(":")) {
      if (pattern === ":buildingId") pathBuildingId = segment;
      continue;
    }
    if (pattern !== segment) return null;
  }
  return { pathBuildingId };
}

/** True when the path shape exists in the allowlist, regardless of method. */
export function isNasRoutePath(path: readonly string[]) {
  return NAS_BRIDGE_ROUTES.some((route) => matchSegments(route, path) !== null);
}

/** Exact allowlist lookup by method + path. Returns null for any unlisted route or method. */
export function matchNasRoute(method: string, path: readonly string[]): NasRouteMatch | null {
  const normalized = String(method || "").toUpperCase();
  for (const route of NAS_BRIDGE_ROUTES) {
    if (!route.methods.includes(normalized)) continue;
    const match = matchSegments(route, path);
    if (match) return { route, pathBuildingId: match.pathBuildingId };
  }
  return null;
}

function decision(partial: Omit<NasAccessDecision, "entityType">): NasAccessDecision {
  return { ...partial, entityType: "building" };
}

/**
 * Pure authorization decision for one bridge request: method + path (allowlist) and
 * building/team scope (row scope), with the audit action/entity mapping the route needs.
 */
export function resolveNasAccess(input: {
  method: string;
  path: readonly string[];
  subject?: AuthorizationSubject | null;
  building?: NasBuildingScope | null;
}): NasAccessDecision {
  const method = String(input.method || "").toUpperCase();
  const path = input.path ?? [];
  const building = input.building ?? null;
  const entityId = building?.id ?? null;
  const match = matchNasRoute(method, path);

  if (!match) {
    const knownPath = isNasRoutePath(path);
    return decision({
      allowed: false,
      status: knownPath ? 403 : 404,
      reason: knownPath ? "method_not_allowed" : "unknown_route",
      routeId: null,
      capability: null,
      action: NAS_DENIED_ACTION,
      entityId,
      method,
    });
  }

  const { route } = match;
  const deny = (reason: NasAccessReason, status: 403 | 404 = 403) => decision({
    allowed: false,
    status,
    reason,
    routeId: route.id,
    capability: route.capability,
    action: NAS_DENIED_ACTION,
    entityId,
    method,
  });

  if (!building) {
    // Unmapped request: never proxy a write, and only an ALL-scope grant may read.
    if (route.access === "write") return deny("unmapped_write");
    // A token-only route has no name to resolve and the bridge mints its token per building;
    // without a resolved building there is nothing to authorize the token against, so the
    // request is refused instead of being granted on the caller's word alone.
    if (route.tokenBound) return deny("unbound_download");
    if (!isAuthorized(input.subject, route.capability, {})) return deny("forbidden");
    return decision({ allowed: true, status: 200, reason: "allowed", routeId: route.id, capability: route.capability, action: route.action, entityId, method });
  }

  if (!isAuthorized(input.subject, route.capability, { teamId: building.teamId, ownerId: building.ownerId ?? null })) {
    return deny("forbidden");
  }
  // Every name-resolved route (list AND upload) must pin exactly one folder. Without an area
  // the bridge can only match by name, which widens a list to every same-name building's
  // folder and can land an upload in a different building's folder, so the request is refused
  // instead of being retried without the discriminator. The bridge re-checks the same rule.
  if (route.buildingQuery && !building.area.trim()) return deny("missing_area");
  return decision({ allowed: true, status: 200, reason: "allowed", routeId: route.id, capability: route.capability, action: route.action, entityId, method });
}

/**
 * Audit classification for a request that already passed authorization and reached the bridge.
 * The success action is only ever recorded for a 2xx upstream response; a dependency refusal or
 * failure gets its own action so an investigation can separate a real read from a rejected one.
 */
export type NasUpstreamOutcome = {
  action: string;
  allowed: boolean;
  reason: NasAccessReason;
  outcome: "success" | "denied" | "failed";
};

export function classifyNasUpstreamOutcome(decision: NasAccessDecision, upstreamStatus: number | null): NasUpstreamOutcome {
  if (upstreamStatus !== null && upstreamStatus >= 200 && upstreamStatus < 300) {
    return { action: decision.action, allowed: true, reason: "allowed", outcome: "success" };
  }
  if (upstreamStatus === 401 || upstreamStatus === 403) {
    return { action: NAS_DENIED_ACTION, allowed: false, reason: NAS_DEPENDENCY_DENIED_REASON, outcome: "denied" };
  }
  return { action: NAS_FAILED_ACTION, allowed: false, reason: NAS_DEPENDENCY_ERROR_REASON, outcome: "failed" };
}

const NAS_REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,63}$/;

/**
 * Correlation id for audit rows. A caller-supplied `x-request-id` is only trusted when it is a
 * plain, bounded identifier; anything else (empty, over-long, control/whitespace characters)
 * is replaced by a server-generated UUID so a caller cannot dictate or poison audit correlation.
 */
export function resolveNasRequestId(headerValue: string | null | undefined, generate: () => string = () => crypto.randomUUID()): string {
  const candidate = String(headerValue ?? "").trim();
  return NAS_REQUEST_ID_PATTERN.test(candidate) ? candidate : generate();
}

export type NasAuditEvent = {
  moduleId: "buildings";
  action: string;
  entityType: NasAccessDecision["entityType"];
  entityId?: string;
  metadata: Record<string, unknown>;
};

/**
 * Audit row body for one bridge decision. Entity mapping (module/entityType/entityId) always
 * comes from the resolved decision so a denial stays traceable to the building; `outcome`
 * overrides only the action/allowed/reason once the upstream response is known.
 */
export function buildNasAuditEvent(input: {
  decision: NasAccessDecision;
  path: readonly string[];
  fileName?: string | null;
  outcome?: NasUpstreamOutcome;
  upstreamStatus?: number | null;
}): NasAuditEvent {
  const { decision } = input;
  const metadata: Record<string, unknown> = {
    method: decision.method,
    operation: decision.action,
    route: decision.routeId,
    capability: decision.capability,
    path: input.path.join("/"),
    allowed: input.outcome?.allowed ?? decision.allowed,
    reason: input.outcome?.reason ?? decision.reason,
    buildingId: decision.entityId,
  };
  if (input.fileName) metadata.fileName = input.fileName;
  if (input.outcome) metadata.outcome = input.outcome.outcome;
  if (input.upstreamStatus !== undefined) metadata.upstreamStatus = input.upstreamStatus;
  return {
    moduleId: "buildings",
    action: input.outcome?.action ?? decision.action,
    entityType: decision.entityType,
    entityId: decision.entityId ?? undefined,
    metadata,
  };
}

/** Persistence state of the audit row for one proxied request. */
export type NasAuditPersistence = "ok" | "pending" | "failed";

/**
 * Response headers for a proxied bridge answer.
 *
 * `x-audit-status` is only set when the audit row is not durably stored, so a client and an
 * operator reading the response can both tell that the document was served (or refused)
 * without a recorded entry. Hop-by-hop headers are dropped because the upstream body is
 * re-streamed over a different connection.
 */
export function buildNasResponseHeaders(upstream: Headers, auditStatus: NasAuditPersistence): Headers {
  const headers = new Headers(upstream);
  headers.set("cache-control", "private, no-store");
  headers.delete("connection");
  headers.delete("keep-alive");
  if (auditStatus !== "ok") headers.set("x-audit-status", auditStatus);
  return headers;
}

export type NasAuditFailureEvent = {
  event: "nas.audit.persist_failed";
  requestId: string;
  actorId: string;
  method: string;
  route: string | null;
  operation: string;
  path: string;
  buildingId: string | null;
};

/**
 * Structured event emitted when neither `writeAuditLog` nor `queuePendingAuditLog` accepted the
 * row. It is returned as data (not logged here) so the route owns the sink and tests can assert
 * the payload without capturing console output.
 */
export function buildNasAuditFailureEvent(input: {
  decision: NasAccessDecision;
  actorId: string;
  requestId: string;
  path: readonly string[];
}): NasAuditFailureEvent {
  return {
    event: "nas.audit.persist_failed",
    requestId: input.requestId,
    actorId: input.actorId,
    method: input.decision.method,
    route: input.decision.routeId,
    operation: input.decision.action,
    path: input.path.join("/"),
    buildingId: input.decision.entityId,
  };
}
