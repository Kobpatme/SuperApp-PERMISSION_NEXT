import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthorizationSubject, PermissionGrant } from "./authorization";

const routeMocks = vi.hoisted(() => ({
  getAccessContext: vi.fn(),
  loadNasBuilding: vi.fn(),
  queuePendingAuditLog: vi.fn(),
  requireApiIdentity: vi.fn(),
  writeAuditLog: vi.fn(),
}));

vi.mock("@/lib/access", () => ({ getAccessContext: routeMocks.getAccessContext }));
vi.mock("@/lib/audit-log", () => ({
  queuePendingAuditLog: routeMocks.queuePendingAuditLog,
  writeAuditLog: routeMocks.writeAuditLog,
}));
vi.mock("@/lib/nas-bridge-building-server", () => ({ loadNasBuilding: routeMocks.loadNasBuilding }));
vi.mock("@/lib/request-context", () => ({ requireApiIdentity: routeMocks.requireApiIdentity }));

import { GET as proxyNasGet } from "@/app/api/nas/[...path]/route";
import {
  NAS_BRIDGE_ROUTES,
  NAS_DENIED_ACTION,
  buildNasAuditEvent,
  buildNasAuditFailureEvent,
  buildNasResponseHeaders,
  classifyNasUpstreamOutcome,
  isNasRoutePath,
  matchNasRoute,
  resolveNasAccess,
  resolveNasRequestId,
  type NasBuildingScope,
} from "./nas-bridge-access";

const USER_ID = "user-1";

function subject(grants: PermissionGrant[], teamIds: string[] = ["team-a"], isPlatformAdmin = false): AuthorizationSubject {
  return { userId: USER_ID, teamIds, grants, isPlatformAdmin };
}

const readTeam = subject([{ permission: "building.attachment.read", scope: "TEAM" }]);
const readAll = subject([{ permission: "building.attachment.read", scope: "ALL" }], []);
const readAndUploadTeam = subject([
  { permission: "building.attachment.read", scope: "TEAM" },
  { permission: "building.attachment.upload", scope: "TEAM" },
]);
const uploadAll = subject([{ permission: "building.attachment.upload", scope: "ALL" }], []);

const OWN_BUILDING: NasBuildingScope = { id: "b-own", teamId: "team-a", area: "BKK" };
const OTHER_BUILDING: NasBuildingScope = { id: "b-other", teamId: "team-b", area: "CBI" };
const NO_AREA_BUILDING: NasBuildingScope = { id: "b-no-area", teamId: "team-a", area: "" };
const BLANK_AREA_BUILDING: NasBuildingScope = { id: "b-blank-area", teamId: "team-a", area: "   " };
const UPLOAD_PATH = ["building-documents", "upload"] as const;
const LIST_PATH = ["building-documents"] as const;
const DOWNLOAD_PATH = ["download"] as const;

const ALL_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  for (const mock of Object.values(routeMocks)) mock.mockReset();
});

describe("NAS bridge route allowlist", () => {
  it("covers only the routes the bridge actually serves", () => {
    expect(NAS_BRIDGE_ROUTES.map((route) => [route.segments.join("/"), route.methods.join(",")])).toEqual([
      ["building-documents", "GET,HEAD"],
      ["building-documents/upload", "POST"],
      ["download", "GET,HEAD"],
    ]);
  });

  it("matches allowlisted routes and rejects unknown shapes", () => {
    expect(matchNasRoute("get", LIST_PATH)?.route.id).toBe("building-documents.list");
    expect(matchNasRoute("POST", UPLOAD_PATH)?.route.id).toBe("building-documents.upload");
    expect(matchNasRoute("HEAD", DOWNLOAD_PATH)?.route.id).toBe("download.token");
    expect(matchNasRoute("GET", UPLOAD_PATH)).toBeNull();
    expect(matchNasRoute("POST", [...UPLOAD_PATH, "extra"])).toBeNull();
    expect(isNasRoutePath(UPLOAD_PATH)).toBe(true);
    expect(isNasRoutePath(["building-documents", "other"])).toBe(false);
  });

  it.each(ALL_METHODS)("denies the unlisted path /api/nas/admin/export for %s", (method) => {
    const decision = resolveNasAccess({ method, path: ["admin", "export"], subject: uploadAll, building: OWN_BUILDING });
    expect(decision.allowed).toBe(false);
    expect(decision.status).toBe(404);
    expect(decision.reason).toBe("unknown_route");
    expect(decision.action).toBe(NAS_DENIED_ACTION);
    expect(decision.capability).toBeNull();
  });

  it.each(ALL_METHODS)("denies the unknown path /api/nas/ for %s", (method) => {
    const decision = resolveNasAccess({ method, path: [], subject: readAll, building: OWN_BUILDING });
    expect(decision.allowed).toBe(false);
    expect(decision.status).toBe(404);
  });
});

describe("NAS document read scope", () => {
  type Case = {
    name: string;
    subject: AuthorizationSubject | undefined;
    building: NasBuildingScope | null;
    allowed: boolean;
    status: number;
  };

  const cases: Case[] = [
    { name: "own team with TEAM scope", subject: readTeam, building: OWN_BUILDING, allowed: true, status: 200 },
    { name: "another team with TEAM scope", subject: readTeam, building: OTHER_BUILDING, allowed: false, status: 403 },
    { name: "another team with ALL scope", subject: readAll, building: OTHER_BUILDING, allowed: true, status: 200 },
    {
      name: "another team with SELECTED_TEAMS scope that includes this team",
      subject: subject([{ permission: "building.attachment.read", scope: "SELECTED_TEAMS", selectedTeamId: "team-b" }]),
      building: OTHER_BUILDING,
      allowed: true,
      status: 200,
    },
    {
      name: "another team with SELECTED_TEAMS scope for a different team",
      subject: subject([{ permission: "building.attachment.read", scope: "SELECTED_TEAMS", selectedTeamId: "team-c" }]),
      building: OTHER_BUILDING,
      allowed: false,
      status: 403,
    },
    { name: "unmapped path without ALL scope", subject: readTeam, building: null, allowed: false, status: 403 },
    { name: "unmapped path with ALL scope", subject: readAll, building: null, allowed: true, status: 200 },
    { name: "unmapped path for a platform administrator", subject: subject([], [], true), building: null, allowed: true, status: 200 },
    { name: "a subject without any grants", subject: subject([]), building: OWN_BUILDING, allowed: false, status: 403 },
    { name: "a missing subject", subject: undefined, building: OWN_BUILDING, allowed: false, status: 403 },
    {
      name: "an upload-only grant cannot read documents",
      subject: subject([{ permission: "building.attachment.upload", scope: "ALL" }], []),
      building: OWN_BUILDING,
      allowed: false,
      status: 403,
    },
    {
      name: "an OWN-scope read grant is not a team scope",
      subject: subject([{ permission: "building.attachment.read", scope: "OWN" }]),
      building: OWN_BUILDING,
      allowed: false,
      status: 403,
    },
  ];

  it.each(cases)("$name", ({ subject: who, building, allowed, status }) => {
    expect(resolveNasAccess({ method: "GET", path: LIST_PATH, subject: who, building })).toMatchObject({
      allowed,
      status,
      routeId: "building-documents.list",
      capability: "building.attachment.read",
    });
  });

  it("allows HEAD with the same read scope", () => {
    expect(resolveNasAccess({ method: "HEAD", path: LIST_PATH, subject: readTeam, building: OWN_BUILDING }).allowed).toBe(true);
  });

  it("requires a resolved building for the opaque download token", () => {
    // A token is minted per building, so without a resolved building the proxy has nothing to
    // authorize the token against; this is no longer an ALL-scope fallback.
    expect(resolveNasAccess({ method: "GET", path: DOWNLOAD_PATH, subject: readTeam, building: null })).toMatchObject({
      allowed: false,
      status: 403,
      reason: "unbound_download",
    });
    expect(resolveNasAccess({ method: "GET", path: DOWNLOAD_PATH, subject: readAll, building: null })).toMatchObject({
      allowed: false,
      status: 403,
      reason: "unbound_download",
    });
    expect(resolveNasAccess({ method: "GET", path: DOWNLOAD_PATH, subject: readTeam, building: OWN_BUILDING }).allowed).toBe(true);
    expect(resolveNasAccess({ method: "GET", path: DOWNLOAD_PATH, subject: readTeam, building: OTHER_BUILDING }).allowed).toBe(false);
  });
});

describe("NAS document write scope", () => {
  it("denies an upload with read-only permission", () => {
    expect(resolveNasAccess({ method: "POST", path: UPLOAD_PATH, subject: readTeam, building: OWN_BUILDING })).toMatchObject({
      allowed: false,
      status: 403,
      reason: "forbidden",
      capability: "building.attachment.upload",
      action: NAS_DENIED_ACTION,
    });
  });

  it("allows an upload with building.attachment.upload on the owning team", () => {
    expect(resolveNasAccess({ method: "POST", path: UPLOAD_PATH, subject: readAndUploadTeam, building: OWN_BUILDING })).toMatchObject({
      allowed: true,
      status: 200,
      routeId: "building-documents.upload",
      capability: "building.attachment.upload",
    });
  });

  it("denies an upload to another team even with upload permission", () => {
    expect(resolveNasAccess({ method: "POST", path: UPLOAD_PATH, subject: readAndUploadTeam, building: OTHER_BUILDING }).allowed).toBe(false);
  });

  it("denies writes of an unmapped request even with an ALL grant", () => {
    expect(resolveNasAccess({ method: "POST", path: UPLOAD_PATH, subject: uploadAll, building: null })).toMatchObject({
      allowed: false,
      status: 403,
      reason: "unmapped_write",
    });
  });

  it.each(["GET", "HEAD", "PUT", "PATCH", "DELETE"] as const)("denies %s on the upload route as an unsupported method", (method) => {
    expect(resolveNasAccess({ method, path: UPLOAD_PATH, subject: uploadAll, building: OWN_BUILDING })).toMatchObject({
      allowed: false,
      status: 403,
      reason: "method_not_allowed",
    });
  });

  it.each(ALL_METHODS)("denies %s on the document list route for a read-only grant other than GET/HEAD", (method) => {
    const decision = resolveNasAccess({ method, path: LIST_PATH, subject: readTeam, building: OWN_BUILDING });
    expect(decision.allowed).toBe(["GET", "HEAD"].includes(method));
  });

  it("denies every write shape because the bridge exposes no delete, replace or move route", () => {
    for (const method of ["DELETE", "PUT", "PATCH"]) {
      for (const path of [["building-documents"], [...UPLOAD_PATH, "delete"], [...LIST_PATH, "b-own"]]) {
        const decision = resolveNasAccess({ method, path, subject: uploadAll, building: OWN_BUILDING });
        expect(decision.allowed).toBe(false);
      }
    }
  });
});

describe("NAS access audit mapping", () => {
  it("records building entity type, resolved entity id, operation and capability for every allowed route", () => {
    const expectations = [
      { method: "GET", path: LIST_PATH, subject: readTeam, building: OWN_BUILDING, action: "document.list", entityId: "b-own" },
      { method: "POST", path: UPLOAD_PATH, subject: readAndUploadTeam, building: OWN_BUILDING, action: "document.upload", entityId: "b-own" },
      { method: "GET", path: DOWNLOAD_PATH, subject: readTeam, building: OWN_BUILDING, action: "document.download", entityId: "b-own" },
    ] as const;

    for (const expectation of expectations) {
      const decision = resolveNasAccess({
        method: expectation.method,
        path: expectation.path,
        subject: expectation.subject,
        building: expectation.building,
      });
      expect(decision).toMatchObject({
        allowed: true,
        entityType: "building",
        entityId: expectation.entityId,
        action: expectation.action,
      });
      expect(decision.capability).toBe(expectation.path === UPLOAD_PATH ? "building.attachment.upload" : "building.attachment.read");
    }
  });

  it("keeps the resolved building id on denials so a refused access is traceable", () => {
    const decision = resolveNasAccess({ method: "GET", path: LIST_PATH, subject: readTeam, building: OTHER_BUILDING });
    expect(decision).toMatchObject({
      allowed: false,
      action: NAS_DENIED_ACTION,
      entityType: "building",
      entityId: "b-other",
      reason: "forbidden",
    });
  });

  it("uses a null entity id when the request cannot be mapped to a building", () => {
    expect(resolveNasAccess({ method: "POST", path: UPLOAD_PATH, subject: uploadAll, building: null })).toMatchObject({
      entityType: "building",
      entityId: null,
      action: NAS_DENIED_ACTION,
    });
  });
});

describe("NAS document list without a discriminable area", () => {
  it.each([
    ["an empty area", NO_AREA_BUILDING],
    ["a whitespace-only area", BLANK_AREA_BUILDING],
  ])("denies a list request for %s instead of widening the folder lookup", (_label, building) => {
    for (const method of ["GET", "HEAD"] as const) {
      const decision = resolveNasAccess({ method, path: LIST_PATH, subject: readTeam, building });
      expect(decision).toMatchObject({
        allowed: false,
        status: 403,
        reason: "missing_area",
        action: NAS_DENIED_ACTION,
        routeId: "building-documents.list",
        entityType: "building",
        entityId: building.id,
      });
    }
  });

  it("denies an all-scope list of an area-less building rather than falling back to a name-only match", () => {
    expect(resolveNasAccess({ method: "GET", path: LIST_PATH, subject: readAll, building: NO_AREA_BUILDING })).toMatchObject({
      allowed: false,
      status: 403,
      reason: "missing_area",
    });
  });

  it("denies an upload for an area-less building instead of resolving the folder by name", () => {
    for (const building of [NO_AREA_BUILDING, BLANK_AREA_BUILDING]) {
      expect(resolveNasAccess({ method: "POST", path: UPLOAD_PATH, subject: readAndUploadTeam, building })).toMatchObject({
        allowed: false,
        status: 403,
        reason: "missing_area",
        action: NAS_DENIED_ACTION,
        routeId: "building-documents.upload",
        capability: "building.attachment.upload",
        entityType: "building",
        entityId: building.id,
      });
    }
  });

  it("denies an area-less upload even for an all-scope upload grant", () => {
    expect(resolveNasAccess({ method: "POST", path: UPLOAD_PATH, subject: uploadAll, building: NO_AREA_BUILDING })).toMatchObject({
      allowed: false,
      status: 403,
      reason: "missing_area",
    });
  });

  it("reports forbidden before missing_area so an unauthorized caller learns nothing about the folder", () => {
    expect(resolveNasAccess({ method: "GET", path: LIST_PATH, subject: readTeam, building: { ...NO_AREA_BUILDING, teamId: "team-b" } })).toMatchObject({
      allowed: false,
      reason: "forbidden",
    });
  });

  it("leaves the download token route unaffected by the area rule because it is not resolved by name", () => {
    expect(resolveNasAccess({ method: "GET", path: DOWNLOAD_PATH, subject: readTeam, building: NO_AREA_BUILDING }).allowed).toBe(true);
  });

  it("still allows a list when the building carries an area", () => {
    expect(resolveNasAccess({ method: "GET", path: LIST_PATH, subject: readTeam, building: OWN_BUILDING })).toMatchObject({
      allowed: true,
      status: 200,
      reason: "allowed",
    });
  });
});

describe("NAS audit row is written from the upstream result", () => {
  function listDecision(building: NasBuildingScope = OWN_BUILDING) {
    return resolveNasAccess({ method: "GET", path: LIST_PATH, subject: readTeam, building });
  }

  it("records the success action only for a 2xx upstream response", () => {
    const decision = listDecision();
    const outcome = classifyNasUpstreamOutcome(decision, 200);
    expect(outcome).toEqual({ action: "document.list", allowed: true, reason: "allowed", outcome: "success" });
    expect(buildNasAuditEvent({ decision, path: LIST_PATH, outcome, upstreamStatus: 200 })).toMatchObject({
      moduleId: "buildings",
      action: "document.list",
      entityType: "building",
      entityId: "b-own",
      metadata: { allowed: true, reason: "allowed", outcome: "success", upstreamStatus: 200, buildingId: "b-own" },
    });
  });

  it.each([500, 404, 503])("records a failed entry instead of a success row when the bridge answers %i", (status) => {
    const decision = listDecision();
    const outcome = classifyNasUpstreamOutcome(decision, status);
    const event = buildNasAuditEvent({ decision, path: LIST_PATH, outcome, upstreamStatus: status });
    expect(event.action).toBe("document.access.failed");
    expect(event.action).not.toBe("document.list");
    expect(event).toMatchObject({
      entityType: "building",
      entityId: "b-own",
      metadata: { allowed: false, reason: "dependency_error", outcome: "failed", upstreamStatus: status },
    });
  });

  it.each([401, 403])("records a dependency_denied entry while the upstream status is relayed unchanged (%i)", (status) => {
    const decision = listDecision();
    const outcome = classifyNasUpstreamOutcome(decision, status);
    expect(outcome).toMatchObject({ action: NAS_DENIED_ACTION, allowed: false, reason: "dependency_denied" });
    expect(buildNasAuditEvent({ decision, path: LIST_PATH, outcome, upstreamStatus: status })).toMatchObject({
      moduleId: "buildings",
      action: NAS_DENIED_ACTION,
      entityType: "building",
      entityId: "b-own",
      metadata: { reason: "dependency_denied", outcome: "denied", upstreamStatus: status },
    });
  });

  it("treats an unreachable bridge as a failure, not a read", () => {
    const decision = listDecision();
    const outcome = classifyNasUpstreamOutcome(decision, null);
    expect(outcome.outcome).toBe("failed");
    expect(buildNasAuditEvent({ decision, path: LIST_PATH, outcome, upstreamStatus: null }).action).toBe("document.access.failed");
  });

  it("keeps the entity mapping on a pre-bridge denial", () => {
    const decision = resolveNasAccess({ method: "GET", path: LIST_PATH, subject: readAll, building: NO_AREA_BUILDING });
    expect(buildNasAuditEvent({ decision, path: LIST_PATH })).toMatchObject({
      action: NAS_DENIED_ACTION,
      entityType: "building",
      entityId: "b-no-area",
      metadata: { reason: "missing_area", allowed: false },
    });
    expect(buildNasAuditEvent({ decision, path: LIST_PATH }).metadata).not.toHaveProperty("upstreamStatus");
  });
});

describe("NAS request id trust", () => {
  const generated = "11111111-2222-4333-8444-555555555555";

  it("accepts a UUID and a bounded opaque id", () => {
    const uuid = "3f2a6c1e-8b47-4a2d-9c55-1d2f3e4a5b6c";
    expect(resolveNasRequestId(uuid, () => generated)).toBe(uuid);
    expect(resolveNasRequestId("web-2024_11.21:req-01", () => generated)).toBe("web-2024_11.21:req-01");
  });

  it.each([
    ["an empty value", ""],
    ["a null header", null],
    ["whitespace inside", "bad request id"],
    ["a newline injection", "abcd1234\nabcd1234"],
    ["a header-breaking value", "req-1\r\nx-injected: 1"],
    ["an over-long id", `a${"b".repeat(80)}`],
    ["a too-short id", "abc"],
    ["a quoted value", '"req-123456"'],
  ])("replaces %s with a server-generated id", (_label, value) => {
    expect(resolveNasRequestId(value, () => generated)).toBe(generated);
  });

  it("generates a UUID by default", () => {
    expect(resolveNasRequestId(null)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });
});

describe("NAS audit persistence is surfaced on the response", () => {
  const upstreamHeaders = () => new Headers({
    "content-type": "application/pdf",
    "connection": "keep-alive",
    "keep-alive": "timeout=5",
    "content-length": "42",
  });

  it("marks a persisted audit row as ok by omitting the header", () => {
    const headers = buildNasResponseHeaders(upstreamHeaders(), "ok");
    expect(headers.has("x-audit-status")).toBe(false);
  });

  it.each(["pending", "failed"] as const)("forwards a %s audit state through x-audit-status", (status) => {
    expect(buildNasResponseHeaders(upstreamHeaders(), status).get("x-audit-status")).toBe(status);
  });

  it("keeps the streamed body headers while dropping hop-by-hop ones", () => {
    const headers = buildNasResponseHeaders(upstreamHeaders(), "failed");
    expect(headers.get("content-type")).toBe("application/pdf");
    expect(headers.get("content-length")).toBe("42");
    expect(headers.get("cache-control")).toBe("private, no-store");
    expect(headers.has("connection")).toBe(false);
    expect(headers.has("keep-alive")).toBe(false);
  });

  it("emits one structured event naming the request, route and building when the row is lost", () => {
    const decision = resolveNasAccess({ method: "GET", path: LIST_PATH, subject: readTeam, building: OWN_BUILDING });
    expect(buildNasAuditFailureEvent({ decision, actorId: "user-1", requestId: "req-12345678", path: LIST_PATH })).toEqual({
      event: "nas.audit.persist_failed",
      requestId: "req-12345678",
      actorId: "user-1",
      method: "GET",
      route: "building-documents.list",
      operation: "document.list",
      path: "building-documents",
      buildingId: "b-own",
    });
  });

  it("returns x-audit-status failed and logs a structured event when both audit stores reject", async () => {
    const buildingId = "11111111-2222-4333-8444-555555555555";
    routeMocks.requireApiIdentity.mockResolvedValue({ ok: true });
    routeMocks.getAccessContext.mockResolvedValue({ allowed: true, userId: USER_ID, subject: readAll });
    routeMocks.loadNasBuilding.mockResolvedValue({
      id: buildingId,
      teamId: "team-a",
      ownerId: null,
      area: "BKK",
      nameTh: "อาคารทดสอบ",
      nameEn: "Test Building",
    });
    routeMocks.writeAuditLog.mockRejectedValue(new Error("audit unavailable"));
    routeMocks.queuePendingAuditLog.mockRejectedValue(new Error("queue unavailable"));
    vi.stubEnv("PERMISSION_NAS_BRIDGE_SECRET", "test-bridge-secret");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("document", {
      status: 200,
      headers: { "content-type": "application/pdf" },
    })));
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = await proxyNasGet(
      new Request(`http://app.test/api/nas/download?token=token-a&buildingId=${buildingId}`, {
        headers: { "x-request-id": "req-12345678" },
      }),
      { params: Promise.resolve({ path: ["download"] }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("x-audit-status")).toBe("failed");
    expect(await response.text()).toBe("document");
    expect(routeMocks.writeAuditLog).toHaveBeenCalledOnce();
    expect(routeMocks.queuePendingAuditLog).toHaveBeenCalledOnce();
    const structuredLog = errorLog.mock.calls
      .map(([value]) => value)
      .find((value): value is string => typeof value === "string" && value.startsWith("{"));
    expect(structuredLog).toBeDefined();
    expect(JSON.parse(structuredLog ?? "{}")).toMatchObject({
      event: "nas.audit.persist_failed",
      requestId: "req-12345678",
      actorId: USER_ID,
      route: "download.token",
      operation: "document.download",
      buildingId,
    });
  });
});
