import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  identity: vi.fn(),
  parseQuery: vi.fn(),
  listBuildings: vi.fn(),
  BuildingScopeError: class BuildingScopeError extends Error {
    readonly code = "BUILDING_OWN_SCOPE_UNSUPPORTED";
    readonly status = 403;
    constructor() {
      super("Building records do not have a canonical person owner for OWN scope");
      this.name = "BuildingScopeError";
    }
  },
}));

vi.mock("@/lib/request-context", () => ({ requireApiIdentity: mocks.identity }));
vi.mock("@/lib/building-query", () => ({ parseBuildingQuery: mocks.parseQuery }));
vi.mock("@/lib/permission-building-server", () => ({
  listPermissionBuildings: mocks.listBuildings,
  BuildingScopeError: mocks.BuildingScopeError,
}));

import { GET } from "./route";

const request = new Request("http://localhost/api/buildings/list");
const readyPage = { state: "ready", items: [], total: 0 };

function namedError(name: string, message = name) {
  const error = new Error(message);
  error.name = name;
  return error;
}

describe("buildings list API errors", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.identity.mockResolvedValue({ ok: true });
    mocks.parseQuery.mockReturnValue({ query: "", limit: 50 });
    mocks.listBuildings.mockResolvedValue(readyPage);
  });

  it("returns 403 for an OWN building scope instead of treating it as unavailable", async () => {
    mocks.listBuildings.mockRejectedValue(new mocks.BuildingScopeError());

    const response = await GET(request);

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      code: "BUILDING_OWN_SCOPE_UNSUPPORTED",
      message: "ไม่รองรับขอบเขต OWN สำหรับข้อมูลอาคาร",
    });
  });

  it.each([
    [namedError("AuthorizationError")],
    [new Error("BUILDING_FORBIDDEN")],
  ])("returns a stable 403 response for authorization denial", async (error) => {
    mocks.listBuildings.mockRejectedValue(error);

    const response = await GET(request);

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      code: "BUILDING_FORBIDDEN",
      message: "ไม่มีสิทธิ์เข้าถึงโมดูลอาคาร",
    });
  });

  it("keeps grant-loading failures as typed 503 responses", async () => {
    mocks.listBuildings.mockRejectedValue(namedError("AuthorizationGrantLoadError"));

    const response = await GET(request);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      code: "AUTHORIZATION_GRANTS_UNAVAILABLE",
      message: "โหลดสิทธิ์ไม่สำเร็จ กรุณาลองอีกครั้ง",
    });
  });

  it("uses 503 only for genuine building availability failures", async () => {
    mocks.listBuildings.mockRejectedValue(new Error("database offline"));

    const response = await GET(request);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      code: "BUILDINGS_UNAVAILABLE",
      message: "โหลดรายการอาคารไม่สำเร็จ กรุณาลองใหม่",
    });
  });

  it("returns 503 when the building source reports it is unavailable", async () => {
    mocks.listBuildings.mockResolvedValue({ ...readyPage, state: "unavailable" });

    const response = await GET(request);

    expect(response.status).toBe(503);
  });

  it("preserves malformed filters as 400 rather than availability failures", async () => {
    mocks.parseQuery.mockImplementation(() => { throw new Error("invalid query"); });

    const response = await GET(request);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      code: "INVALID_BUILDING_FILTERS",
      message: "ตัวกรองไม่ถูกต้อง",
    });
    expect(mocks.listBuildings).not.toHaveBeenCalled();
  });
});
