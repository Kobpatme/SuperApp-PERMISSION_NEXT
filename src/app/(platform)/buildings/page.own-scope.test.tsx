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

vi.mock("@/lib/copy", () => ({ copy: { pages: { buildings: "อาคาร" }, feedback: { unavailable: "ไม่พร้อมใช้งาน" } } }));
vi.mock("@/lib/access", () => ({ getAccessContext: vi.fn(async () => access) }));
vi.mock("@/lib/permission-building-server", () => ({
  listPermissionBuildings: vi.fn(async () => { throw new ownError(); }),
  BuildingScopeError: ownError,
}));
vi.mock("@/lib/building-query", () => ({
  parseBuildingQuery: vi.fn(() => ({ query: "", page: 1, limit: 20, after: "", before: "" })),
  buildingQueryParams: vi.fn(() => new URLSearchParams()),
}));
vi.mock("@/components/access-denied", () => ({ AccessDenied: ({ moduleName }: { moduleName: string }) => <div role="alert">ไม่มีสิทธิ์: {moduleName}</div> }));
vi.mock("./buildings-progressive-workspace", () => ({ BuildingsProgressiveWorkspace: () => null }));
vi.mock("@/lib/deposit-bulk-operations", () => ({ hasAnyBulkCapability: () => false }));
vi.mock("./bulk-actions", () => ({ markBuildingsForPermissionCheck: vi.fn() }));

import BuildingsPage from "./page";

describe("buildings page OWN scope denial", () => {
  it("renders a stable denied state instead of throwing", async () => {
    const html = renderToStaticMarkup(await BuildingsPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("role=\"alert\"");
    expect(html).toContain("ไม่มีสิทธิ์");
  });
});
