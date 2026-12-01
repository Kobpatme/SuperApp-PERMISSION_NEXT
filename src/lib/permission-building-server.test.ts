import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  selectResults: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({
  getDb: () => ({
    execute: mocks.execute,
    select: () => {
      const result = mocks.selectResults.shift() ?? [];
      const terminal = {
        then: (resolve: (value: unknown[]) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject),
        orderBy: () => Promise.resolve(result),
      };
      return { from: () => ({ where: () => terminal }) };
    },
  }),
}));
vi.mock("@/lib/authorization", () => ({ isAuthorized: () => true }));

import { BuildingScopeError, listPermissionBuildings, readScope } from "./permission-building-server";
import type { AccessContext } from "./access";
import type { BuildingQuery } from "./building-query";

const query: BuildingQuery = {
  query: "", buildingId: "", page: 1, limit: 20, after: "", before: "",
  status: "", group: "", type: "", installType: "", surveyType: "", area: "",
};
const access: AccessContext = {
  userId: "user-1", email: "test@example.com", displayName: "Test", permissions: ["building.record.read"],
  allowed: true, passwordChangeRequired: false, isDevelopmentSession: false,
  subject: {
    userId: "user-1", teamIds: [], isPlatformAdmin: false,
    grants: [{ permission: "building.record.read", scope: "ALL" }],
  },
};
const building = {
  id: "11111111-1111-4111-8111-111111111111", code: "B-001", nameTh: "อาคารหนึ่ง", nameEn: null, ownerTeamId: null,
  address: null, latitude: null, longitude: null, locationAccuracy: null, locationSource: null,
  locationVerified: false, locationUpdatedAt: null, subdistrict: null, district: null, postcode: null, longdoPlaceId: null,
};

describe("building filter index migration", () => {
  it("adds idempotent latest-version and expression indexes for every filtered JSON key", () => {
    const migration = readFileSync(join(process.cwd(), "supabase/migrations/0078_building_filter_indexes.sql"), "utf8").toLowerCase();
    expect(migration).toContain("create index if not exists building_condition_versions_building_version_desc_idx");
    expect(migration).toContain("(building_id, version desc)");
    for (const key of ["status", "group", "type", "install_type", "survey_type", "area"]) {
      expect(migration).toContain(`(conditions ->> '${key}')`);
    }
    expect(migration).not.toMatch(/\b(insert|update|delete|alter table|drop)\b/);
  });
});

describe("building read scope matrix", () => {
  const scopedAccess = (scope: "OWN" | "TEAM" | "SELECTED_TEAMS" | "ALL"): AccessContext => ({
    ...access,
    subject: { ...access.subject!, teamIds: ["team-1"], grants: [{ permission: "building.record.read", scope, selectedTeamId: scope === "SELECTED_TEAMS" ? "team-2" : undefined }] },
  });

  it.each(["TEAM", "SELECTED_TEAMS", "ALL"] as const)("builds a predicate for %s", (scope) => {
    expect(readScope(scopedAccess(scope))).toBeDefined();
  });

  it("rejects OWN because buildings have no canonical person owner", () => {
    try {
      readScope(scopedAccess("OWN"));
      throw new Error("expected scope rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(BuildingScopeError);
      expect((error as BuildingScopeError).code).toBe("BUILDING_OWN_SCOPE_UNSUPPORTED");
    }
  });
});

describe("listPermissionBuildings aggregate contract", () => {
  beforeEach(() => {
    process.env.DATABASE_URL = "postgres://test/test";
    mocks.execute.mockResolvedValue([{
      total: 250,
      statusCounts: { "Permission Confirmed": 160, MOU: 40, "Check Permission": 45, "อาคารปิดถาวร": 5 },
      hasCoordinates: 175,
      pageIds: [building.id],
    }]);
    mocks.selectResults = [[building], []];
  });
  afterEach(() => vi.clearAllMocks());

  it("returns status and coordinate aggregates for the full filtered set, independent of the page slice", async () => {
    const result = await listPermissionBuildings(query, access);

    expect(result.state).toBe("ready");
    expect(result.items).toHaveLength(1);
    expect(result.total).toBe(250);
    expect(result.aggregates).toEqual({
      statuses: { "Permission Confirmed": 160, MOU: 40, "Check Permission": 45, "อาคารปิดถาวร": 5 },
      hasCoordinates: 175,
    });
    expect(mocks.execute).toHaveBeenCalledTimes(1);
  });

  it("propagates OWN as a typed denial before any database query", async () => {
    await expect(listPermissionBuildings(query, {
      ...access,
      subject: { ...access.subject!, teamIds: ["team-1"], grants: [{ permission: "building.record.read", scope: "OWN" }] },
    })).rejects.toMatchObject({ name: "BuildingScopeError", code: "BUILDING_OWN_SCOPE_UNSUPPORTED" });
    expect(mocks.execute).not.toHaveBeenCalled();
  });
});
