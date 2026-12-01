import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { tasks, teams, profiles, positions } from "@/db/schema";
import type { AccessContext } from "./access";
import { taskQueryCondition, type WorkFilters } from "./work-query";
import { presentWorkStatus } from "./work-presentation";
import { weightedReportFromTotals } from "./work-report";
import type { WorkPersonSummary } from "./work-read-model";

/** Full operational totals remain scoped to task-read, independently of report access. */
export async function readWorkScopeSummary(access: AccessContext, filters: WorkFilters) {
  const scope = taskQueryCondition(access.subject, filters);
  if (!access.allowed || !scope) throw new Error("WORK_FORBIDDEN");
  const now = new Date();
  const weight = sql`case when ${tasks.kpiWeight} > 0 then ${tasks.kpiWeight} else 1 end`;
  const rows = await getDb().select({
    ownerId: tasks.ownerId, name: profiles.displayName, teamName: teams.name, positionName: positions.name,
    status: tasks.status, count: sql<number>`count(*)::int`, weight: sql<string>`sum(${weight})::text`,
    onTimeWeight: sql<string>`coalesce(sum(${weight}) filter (where ${tasks.completedAt} <= ${tasks.dueAt}),0)::text`,
    overdue: sql<number>`count(*) filter (where ${tasks.status} not in ('completed','cancelled') and ${tasks.dueAt} < ${now.toISOString()}::timestamptz)::int`,
    dueSoon: sql<number>`count(*) filter (where ${tasks.status} not in ('completed','cancelled') and ${tasks.dueAt} >= ${now.toISOString()}::timestamptz and ${tasks.dueAt} <= ${new Date(now.getTime() + 3 * 86400000).toISOString()}::timestamptz)::int`,
  }).from(tasks).leftJoin(profiles, eq(profiles.id, tasks.ownerId)).leftJoin(teams, eq(teams.id, tasks.teamId))
    .leftJoin(positions, eq(positions.id, profiles.positionId)).where(scope)
    .groupBy(tasks.ownerId, profiles.displayName, teams.name, positions.name, tasks.status);
  const weightedReport = weightedReportFromTotals(rows);
  const statusCounts: Record<string, number> = {};
  const byOwner = new Map<string, typeof rows>();
  for (const row of rows) {
    const label = presentWorkStatus(row.status).label;
    statusCounts[label] = (statusCounts[label] ?? 0) + row.count;
    const group = byOwner.get(row.ownerId) ?? [];
    group.push(row); byOwner.set(row.ownerId, group);
  }
  const total = (status?: string) => rows.filter(row => !status || row.status === status).reduce((sum, row) => sum + row.count, 0);
  const overdue = rows.reduce((sum, row) => sum + row.overdue, 0);
  const people: WorkPersonSummary[] = [...byOwner].map(([id, group]) => {
    const first = group[0], count = (status: string) => group.filter(row => row.status === status).reduce((sum, row) => sum + row.count, 0);
    return { id, name: first.name ?? "ยังไม่ระบุชื่อ", teamName: first.teamName ?? "ยังไม่ระบุทีม", positionName: first.positionName ?? "สมาชิกทีม",
      total: group.reduce((sum, row) => sum + row.count, 0), pending: count("queued"), inProgress: count("in_progress"),
      onHold: count("blocked"), completed: count("completed"), overdue: group.reduce((sum, row) => sum + row.overdue, 0),
      weightedPerformance: weightedReportFromTotals(group).completion };
  });
  return { people, weightedReport, statusCounts,
    taskSummary: { ownerId: filters.owner, total: total(), queued: total("queued"), blocked: total("blocked"), overdue, completion: weightedReport.completion },
    report: { taskCount: total(), overdue, dueSoon: rows.reduce((sum, row) => sum + row.dueSoon, 0), completion: weightedReport.completion, sla: weightedReport.sla } };
}

/** Aggregate the entire authorized filter, never a paginated UI result. */
export async function readWorkReportSummary(access: AccessContext, filters: WorkFilters) {
  const read = taskQueryCondition(access.subject, filters);
  const report = taskQueryCondition(access.subject, filters, "work.report.read");
  if (!access.allowed || !read || !report) throw new Error("REPORT_FORBIDDEN");
  const weight = sql`case when ${tasks.kpiWeight} > 0 then ${tasks.kpiWeight} else 1 end`;
  const now = new Date();
  const rows = await getDb().select({
    status: tasks.status,
    count: sql<number>`count(*)::int`,
    weight: sql<string>`sum(${weight})::text`,
    onTimeWeight: sql<string>`coalesce(sum(${weight}) filter (where ${tasks.completedAt} <= ${tasks.dueAt}),0)::text`,
    overdue: sql<number>`count(*) filter (where ${tasks.status} not in ('completed','cancelled') and ${tasks.dueAt} < ${now.toISOString()}::timestamptz)::int`,
    dueSoon: sql<number>`count(*) filter (where ${tasks.status} not in ('completed','cancelled') and ${tasks.dueAt} >= ${now.toISOString()}::timestamptz and ${tasks.dueAt} <= ${new Date(now.getTime() + 3 * 86400000).toISOString()}::timestamptz)::int`,
  }).from(tasks).where(and(read, report)).groupBy(tasks.status);
  const weightedReport = weightedReportFromTotals(rows);
  const filterTeams = await getDb().select({ id: teams.id, name: teams.name }).from(tasks).innerJoin(teams, eq(teams.id, tasks.teamId)).where(and(read, report)).groupBy(teams.id, teams.name);
  return {
    filterTeams,
    weightedReport,
    statusCounts: Object.fromEntries(rows.map(row => [presentWorkStatus(row.status).label, row.count])),
    report: { taskCount: rows.reduce((sum, row) => sum + row.count, 0), overdue: rows.reduce((sum, row) => sum + row.overdue, 0), dueSoon: rows.reduce((sum, row) => sum + row.dueSoon, 0), completion: weightedReport.completion, sla: weightedReport.sla },
  };
}
