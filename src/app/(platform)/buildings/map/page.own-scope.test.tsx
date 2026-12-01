import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const { ownError } = vi.hoisted(() => ({ ownError: class BuildingScopeError extends Error {
  readonly code = "BUILDING_OWN_SCOPE_UNSUPPORTED";
  readonly status = 403;
  constructor() {
    super("Building records do not have a canonical person owner for OWN scope");
    this.name = "BuildingScopeError";
  }
} }));
const access = {
  allowed: true,
  subject: { grants: [{ permission: "building.record.read", scope: "OWN" }], teamIds: [] },
};

vi.mock("@/lib/copy", () => ({ copy: { pages: { buildings_map: "แผนที่อาคาร" }, feedback: { unavailable: "ไม่พร้อมใช้งาน" } } }));
vi.mock("@/lib/access", () => ({ getAccessContext: vi.fn(async () => access) }));
vi.mock("@/lib/permission-building-server", () => ({
  listPermissionBuildings: vi.fn(async () => { throw new ownError(); }),
  BuildingScopeError: ownError,
}));
vi.mock("@/lib/building-query", () => ({ parseBuildingQuery: vi.fn(() => ({ query: "", page: 1, limit: 2000, after: "", before: "" })) }));
vi.mock("@/components/access-denied", () => ({ AccessDenied: ({ moduleName }: { moduleName: string }) => <div role="alert">ไม่มีสิทธิ์: {moduleName}</div> }));
vi.mock("../buildings-workspace", () => ({ BuildingsWorkspace: () => null }));

import BuildingMapPage from "./page";

describe("building map page OWN scope denial", () => {
  it("renders a stable denied state instead of throwing", async () => {
    const html = renderToStaticMarkup(await BuildingMapPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("role=\"alert\"");
    expect(html).toContain("ไม่มีสิทธิ์");
  });
});
