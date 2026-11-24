import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  logEvent: vi.fn(),
  rows: [] as Record<string, unknown>[],
  queryError: undefined as Error | undefined,
  whereClause: undefined as SQL | undefined,
  joinClauses: [] as SQL[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ getDb: mocks.getDb }));
vi.mock("@/lib/logger", () => ({ logEvent: mocks.logEvent }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn(), getSessionFailureReason: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
import { AuthorizationGrantLoadError, getEffectiveGrants, summarizeEffectiveGrantRows } from "@/lib/access";

function effectiveGrantSelect() {
  return {
    from() { return this; },
    innerJoin(_table: unknown, clause: SQL) { mocks.joinClauses.push(clause); return this; },
    where(clause: SQL) {
      mocks.whereClause = clause;
      return mocks.queryError ? Promise.reject(mocks.queryError) : Promise.resolve(mocks.rows);
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DATABASE_URL", "postgres://fixture.invalid/test");
  mocks.rows = [];
  mocks.queryError = undefined;
  mocks.whereClause = undefined;
  mocks.joinClauses = [];
  mocks.getDb.mockReturnValue({ select: effectiveGrantSelect });
});

afterEach(() => vi.unstubAllEnvs());

describe("effective authorization summary", () => {
  it("deduplicates effective grants while retaining every provenance source", () => {
    const summary = summarizeEffectiveGrantRows([
      { assignmentId: "p1", source: "position", roleId: "r1", roleCode: "viewer", roleName: "Viewer", permission: "work.task.read", scope: "OWN", selectedTeamId: null },
      { assignmentId: "m1", source: "manual", roleId: "r2", roleCode: "manual_reader", roleName: "Manual reader", permission: "work.task.read", scope: "OWN", selectedTeamId: null },
      { assignmentId: "a1", source: "access_request", roleId: "r3", roleCode: "team_reader", roleName: "Team reader", permission: "work.task.read", scope: "SELECTED_TEAMS", selectedTeamId: "team-a" },
      { assignmentId: "a1", source: "access_request", roleId: "r3", roleCode: "team_reader", roleName: "Team reader", permission: "work.task.read", scope: "SELECTED_TEAMS", selectedTeamId: "team-a" },
    ]);
    expect(summary).toEqual([{ permission: "work.task.read", grants: [
      { scope: "OWN", selectedTeamId: null, provenance: [
        { assignmentId: "m1", source: "manual", roleId: "r2", roleCode: "manual_reader", roleName: "Manual reader" },
        { assignmentId: "p1", source: "position", roleId: "r1", roleCode: "viewer", roleName: "Viewer" },
      ] },
      { scope: "SELECTED_TEAMS", selectedTeamId: "team-a", provenance: [
        { assignmentId: "a1", source: "access_request", roleId: "r3", roleCode: "team_reader", roleName: "Team reader" },
      ] },
    ] }]);
  });

  it("does not include profile, price, or private fields in its typed output", () => {
    const [item] = summarizeEffectiveGrantRows([{ assignmentId: "p1", source: "position", roleId: "r1", roleCode: "viewer", roleName: "Viewer",
      permission: "building.record.read", scope: "ALL", selectedTeamId: null }]);
    expect(Object.keys(item)).toEqual(["permission", "grants"]);
  });

  it("fails closed with a typed availability error when database configuration is missing", async () => {
    vi.stubEnv("DATABASE_URL", "");

    await expect(getEffectiveGrants("user-1", "request-missing-config"))
      .rejects.toEqual(expect.objectContaining({
        name: "AuthorizationGrantLoadError",
        requestId: "request-missing-config",
        code: "AUTHORIZATION_GRANTS_UNAVAILABLE",
      }));
    expect(mocks.getDb).not.toHaveBeenCalled();
    expect(mocks.logEvent).toHaveBeenCalledWith("error", "authorization.grants.load_failed", expect.objectContaining({
      requestId: "request-missing-config",
      userId: "user-1",
    }));
  });

  it("wraps database query failures without exposing them as empty privileges", async () => {
    mocks.queryError = new Error("database offline");

    const failure = getEffectiveGrants("user-2", "request-db-failure");
    await expect(failure).rejects.toBeInstanceOf(AuthorizationGrantLoadError);
    await expect(failure).rejects.toEqual(expect.objectContaining({ requestId: "request-db-failure" }));
    expect(mocks.logEvent).toHaveBeenCalledWith("error", "authorization.grants.load_failed", expect.objectContaining({
      requestId: "request-db-failure",
      userId: "user-2",
      errorType: "Error",
    }));
  });

  it("returns a legitimate empty list when no active profile or assignment rows match", async () => {
    await expect(getEffectiveGrants("missing-or-inactive-user", "request-empty")).resolves.toEqual([]);

    expect(mocks.logEvent).not.toHaveBeenCalled();
    const renderedJoins = mocks.joinClauses.map((clause) => new PgDialect().sqlToQuery(clause));
    expect(renderedJoins.some((query) => query.sql.includes("status") && query.params.includes("active"))).toBe(true);
    const query = new PgDialect().sqlToQuery(mocks.whereClause!);
    const rendered = query.sql.replace(/\s+/g, " ");
    expect(rendered).toContain("user_id");
    expect(rendered).toContain("valid_from");
    expect(rendered).toContain("valid_until");
    expect(rendered).toContain("is null or");
    expect(rendered).toContain(">");
    expect(query.params).toContain("missing-or-inactive-user");
    const windowParameters = query.params.filter((parameter) => parameter !== "missing-or-inactive-user");
    expect(windowParameters).toHaveLength(2);
    expect(windowParameters[0]).toEqual(windowParameters[1]);
  });
});