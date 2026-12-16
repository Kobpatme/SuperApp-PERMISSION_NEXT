// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { AccessContext } from "./access";

process.env.DATABASE_URL = "postgresql://localhost:5432/permission_next_test";

const state = vi.hoisted(() => ({
  selectCalls: [] as unknown[][],
  whereCalls: [] as unknown[],
  limitCalls: [] as number[],
  offsetCalls: [] as number[],
  orderByCalls: [] as unknown[][],
  pageRows: [] as unknown[],
  countTotal: 0,
  currentIsCount: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({
  getDb: () => ({
    select: (...args: unknown[]) => {
      state.selectCalls.push(args);
      state.currentIsCount = Boolean(
        args[0] && typeof args[0] === "object" && args[0] !== null && "count" in (args[0] as Record<string, unknown>),
      );
      return link;
    },
  }),
}));
const link = {
  from: () => link,
  leftJoin: () => link,
  innerJoin: () => link,
  where: (sql: unknown) => { state.whereCalls.push(sql); return link; },
  orderBy: (...args: unknown[]) => { state.orderByCalls.push(args); return link; },
  limit: (value: number) => { state.limitCalls.push(value); return link; },
  offset: (value: number) => { state.offsetCalls.push(value); return link; },
  groupBy: () => link,
  then: (resolve: (value: unknown) => void) =>
    resolve(state.currentIsCount ? [{ count: state.countTotal }] : state.pageRows),
};

 vi.mock("./work-kpi-catalog", () => ({ readWorkKpiCatalog: vi.fn().mockResolvedValue([]) }));
 vi.mock("./work-report-server", () => ({
  readWorkScopeSummary: vi.fn().mockResolvedValue({
    people: [],
    taskSummary: { total: 0, queued: 0, blocked: 0, overdue: 0, completion: null },
    report: { taskCount: 0, overdue: 0, dueSoon: 0, completion: null, sla: null },
    statusCounts: {},
    weightedReport: { totalWeight: "0", completedWeight: "0", cancelledWeight: "0", sla: 100 },
  } as unknown as Awaited<ReturnType<typeof readWorkScopeSummary>>),
}));
import { activityFilterCondition, activitySourceHref, getWorkReadModel } from "./work-read-model";
import { readWorkScopeSummary } from "./work-report-server";
import { readWorkKpiCatalog } from "./work-kpi-catalog";
const readWorkScopeSummaryMock = vi.mocked(readWorkScopeSummary);
const readWorkKpiCatalogMock = vi.mocked(readWorkKpiCatalog);

const actorId = "00000000-0000-4000-8000-000000000001";
const access: AccessContext = { allowed: true, userId: actorId, email: "fixture@example.test", displayName: "Fixture", permissions: ["work.task.read"], passwordChangeRequired: false, isDevelopmentSession: false,
  subject: { userId: actorId, teamIds: [], grants: [{ permission: "work.task.read", scope: "OWN" }] } };

const taskRow = {
  id: "task-1", title: "ตรวจสอบคำขอ", description: null, status: "in_progress", priority: "normal",
  dueAt: null, completedAt: null, updatedAt: new Date("2026-10-25T00:00:00Z"), ownerId: actorId, teamId: null,
  ownerName: "Fixture", teamName: null, jobCode: "JOB-001", mainKpi: null, subKpi: null, note: null,
  kpiWeight: "1", version: 1, buildingName: null, slaRuleVersionId: null, workType: null, extraData: null,
};

function renderSql(sql: unknown): string { return new PgDialect().sqlToQuery(sql as SQL).sql; }

beforeEach(() => {
  vi.resetAllMocks();
  state.selectCalls = []; state.whereCalls = []; state.limitCalls = []; state.offsetCalls = []; state.orderByCalls = [];
  state.pageRows = []; state.countTotal = 0;
  readWorkScopeSummaryMock.mockResolvedValue({
    people: [],
    taskSummary: { total: 0, queued: 0, blocked: 0, overdue: 0, completion: null },
    report: { taskCount: 0, overdue: 0, dueSoon: 0, completion: null, sla: null },
    statusCounts: {},
    weightedReport: { totalWeight: "0", completedWeight: "0", cancelledWeight: "0", sla: 100 },
  } as unknown as Awaited<ReturnType<typeof readWorkScopeSummary>>);
  readWorkKpiCatalogMock.mockResolvedValue([]);
});

describe("getWorkReadModel server paging", () => {
  it("loads one page of 50 with the real total from the same predicate", async () => {
    state.pageRows = [taskRow]; state.countTotal = 7;
    const model = await getWorkReadModel(access, {}, undefined, { page: 1, pageSize: 50 });
    expect(model.total).toBe(7);
    expect(model.page).toBe(1);
    expect(model.pageSize).toBe(50);
    expect(model.tasks).toHaveLength(1);
    expect(model.tasks[0].title).toBe("ตรวจสอบคำขอ");
    expect(state.limitCalls).toContain(50);
    expect(state.offsetCalls).toContain(0);
    // The page query and the count query share exactly the same predicate object.
    expect(state.whereCalls.filter((w) => w === state.whereCalls[0])).toHaveLength(2);
    const countSelect = state.selectCalls.find((call) => "count" in ((call[0] ?? {}) as Record<string, unknown>));
    expect(countSelect).toBeDefined();
    expect(renderSql(state.whereCalls[0])).toContain('"tasks"."deleted_at" is null');
  });

  it("pages to the last partial page with an offset", async () => {
    state.pageRows = []; state.countTotal = 137;
    const model = await getWorkReadModel(access, { status: "queued" }, undefined, { page: 3, pageSize: 50, sort: "due" });
    expect(model.total).toBe(137);
    expect(model.page).toBe(3);
    expect(model.tasks).toHaveLength(0);
    expect(state.offsetCalls).toContain(100);
    // The count query uses the same predicate as the page query.
    expect(state.whereCalls.some((w) => renderSql(w) === renderSql(state.whereCalls[0]))).toBe(true);
    expect(renderSql(state.whereCalls[0])).toContain('"tasks"."status" = ');
  });

  it("orders due-date sort with null deadlines last", async () => {
    state.pageRows = [taskRow]; state.countTotal = 1;
    await getWorkReadModel(access, {}, undefined, { page: 1, pageSize: 50, sort: "due" });
    const sql = renderSql(state.orderByCalls[0][0]);
    expect(sql).toContain('"tasks"."due_at" is null');
    expect(renderSql(state.orderByCalls[0][1])).toContain('"tasks"."due_at" asc');
  });

  it("orders title sort by title ascending", async () => {
    state.pageRows = [taskRow]; state.countTotal = 1;
    await getWorkReadModel(access, {}, undefined, { page: 1, pageSize: 50, sort: "title" });
    expect(renderSql(state.orderByCalls[0][0])).toContain('"tasks"."title" asc');
  });

  it("keeps recent-first order by default", async () => {
    state.pageRows = [taskRow]; state.countTotal = 1;
    await getWorkReadModel(access, {}, undefined, { page: 1, pageSize: 50 });
    expect(renderSql(state.orderByCalls[0][0])).toContain('"tasks"."updated_at" desc');
  });

  it("stays unpaged without a page size: limit 500, no count query", async () => {
    state.pageRows = []; state.countTotal = 0;
    const model = await getWorkReadModel(access, {});
    expect(model.total).toBeUndefined();
    expect(model.page).toBeUndefined();
    expect(model.pageSize).toBeUndefined();
    expect(state.limitCalls).toContain(500);
    expect(state.offsetCalls).toHaveLength(0);
    expect(state.selectCalls.every((call) => !("count" in ((call[0] ?? {}) as Record<string, unknown>)))).toBe(true);
  });
});

describe("work activity security and filters", () => {
  it("builds owner and inclusive date predicates", () => {
    const sql = renderSql(activityFilterCondition({ owner: actorId, from: "2026-10-01", to: "2026-10-31" }));
    expect(sql).toContain('"activity_events"."owner_id" =');
    expect(sql).toContain('"activity_events"."occurred_at" >=');
    expect(sql).toContain('"activity_events"."occurred_at" <=');
  });

  it("links only task sources the subject can read", () => {
    const subject = { userId: actorId, teamIds: [], grants: [{ permission: "work.task.read", scope: "OWN" as const }] };
    expect(activitySourceHref({ entityType: "task", entityId: "task-1", sourceOwnerId: actorId, sourceTeamId: null }, subject)).toBe("/work?record=task-1");
    expect(activitySourceHref({ entityType: "task", entityId: "task-2", sourceOwnerId: "other", sourceTeamId: null }, subject)).toBeUndefined();
    expect(activitySourceHref({ entityType: "secret", entityId: "task-3", sourceOwnerId: actorId, sourceTeamId: null }, subject)).toBeUndefined();
  });
});
