import { beforeEach, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { AccessContext } from "./access";
vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], where: vi.fn(), select: vi.fn() }));
vi.mock("@/db", () => ({ getDb: () => ({ select: state.select }) }));
import { readWorkScopeSummary } from "./work-report-server";
const actorId = "00000000-0000-4000-8000-000000000001";
const access: AccessContext = { allowed: true, userId: actorId, email: "fixture@example.test", displayName: "Fixture", permissions: ["work.task.read"], passwordChangeRequired: false, isDevelopmentSession: false,
  subject: { userId: actorId, teamIds: [], grants: [{ permission: "work.task.read", scope: "OWN" }] } };
beforeEach(() => {
  vi.resetAllMocks();
  const query = { from: () => query, leftJoin: () => query, where: state.where, groupBy: async () => state.rows };
  state.where.mockReturnValue(query); state.select.mockReturnValue(query);
  state.rows = [
    { ownerId: actorId, name: "Fixture", teamName: "Team", positionName: "Staff", status: "completed", count: 400, weight: "400", onTimeWeight: "400", overdue: 0, dueSoon: 0 },
    { ownerId: actorId, name: "Fixture", teamName: "Team", positionName: "Staff", status: "queued", count: 200, weight: "400", onTimeWeight: "0", overdue: 200, dueSoon: 0 },
    { ownerId: actorId, name: "Fixture", teamName: "Team", positionName: "Staff", status: "cancelled", count: 20, weight: "200", onTimeWeight: "0", overdue: 0, dueSoon: 0 },
  ];
});
it("keeps 620-task totals, cancellation weighting and person totals independent of visible rows", async () => {
  const result = await readWorkScopeSummary(access, { owner: actorId });
  expect(result.taskSummary).toMatchObject({ total: 620, queued: 200, overdue: 200, completion: 50 });
  expect(result.weightedReport).toMatchObject({ totalWeight: "800.000000", completedWeight: "400.000000", cancelledWeight: "200.000000", sla: 100 });
  expect(result.people[0]).toMatchObject({ id: actorId, total: 620, completed: 400, pending: 200, weightedPerformance: 50 });
});
it("applies OWN and soft-delete constraints without requiring report permission", async () => {
  await readWorkScopeSummary(access, {});
  const query = new PgDialect().sqlToQuery(state.where.mock.calls[0][0] as SQL);
  expect(query.sql).toContain('"tasks"."owner_id"');
  expect(query.sql).toContain('"tasks"."deleted_at" is null');
  expect(query.params).toContain(actorId);
});
it("does not query when entry or task-read access is missing", async () => {
  await expect(readWorkScopeSummary({ ...access, allowed: false }, {})).rejects.toThrow("WORK_FORBIDDEN");
  await expect(readWorkScopeSummary({ ...access, subject: { ...access.subject!, grants: [] } }, {})).rejects.toThrow("WORK_FORBIDDEN");
  expect(state.select).not.toHaveBeenCalled();
});
