
import { taskQueryCondition, workScope, type WorkFilters } from "@/lib/work-query";
import { readWorkKpiCatalog } from "@/lib/work-kpi-catalog";
import { personalKpiVersions } from "@/db/work-admin-schema";
import { readWorkReportSummary, readWorkScopeSummary } from "@/lib/work-report-server";
import { copy } from "@/lib/copy";
import "server-only";

import { and, count, desc, eq, gte, inArray, isNull, or, asc, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { activityEvents, auditLogs, taskNotes, taskTransitions, buildings, kpiFacts, kpiMetrics, kpiScoreSnapshots, kpiTargets, positions, profiles, tasks, teams, userTeams } from "@/db/schema";
import type { AccessContext } from "@/lib/access";
import { isAuthorized } from "@/lib/authorization";
import type { DashboardItem, DashboardSource } from "@/lib/dashboard";
import { calculateWeightedWorkReport } from "@/lib/work-report";
import { groupTasksByJob } from "@/lib/work-sla";
import { presentWorkActivity, presentWorkStatus } from "@/lib/work-presentation";

export type WorkTaskRecord = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  statusLabel: string;
  priority: string;
  dueAt: string | null;
  completedAt: string | null;
  updatedAt: string;
  ownerId: string;
  ownerName: string;
  teamId: string | null;
  teamName: string;
  jobCode: string | null;
  mainKpi: string | null;
  subKpi: string | null;
  note: string | null;
  kpiWeight: string | null;
  version: number;
  notes?: Array<{ id: string; body: string; authorId: string; createdAt: string }>;
  timeline?: Array<{ id: string; label: string; reason: string | null; occurredAt: string }>;
  ownerOptions?: Array<{ id:string;name:string }>;
  kpiOptions?: Array<{ id:string;mainKpi:string;subKpi:string }>;
  slaRuleVersionId?: string | null;
  workType?: string | null;
  extraData?: Record<string,unknown>;
};

export type WorkPersonSummary = {
  id: string;
  name: string;
  teamName: string;
  positionName: string;
  total: number;
  pending: number;
  inProgress: number;
  onHold: number;
  completed: number;
  overdue: number;
  weightedPerformance: number | null;
};

export type WorkKpiCard = {
  id: string;
  metric: string;
  unit: string;
  weight: string | null;
  target: string | null;
  actual: string;
  progress: number | null;
  periodStart: string;
  periodEnd: string;
  calculatedAt: string;
  factCount: number;
};

export type WorkReadModel = {
  taskSummary?: { ownerId?: string; total: number; queued: number; blocked: number; overdue: number; completion: number | null };
  filterTeams?: Array<{ id: string; name: string }>;
  creationKey:string;
  kpiOptions:Array<{ id:string;metricId:string;teamId:string;mainKpi:string;subKpi:string;version:number }>;
  personalAssignments:Array<{name:string;weight:string;enabled:boolean;version:number}>;
  generatedAt: string;
  items: DashboardItem[];
  tasks: WorkTaskRecord[];
  activities: Array<{ id: string; eventLabel: string; occurredAt: string; entityId: string; ownerName: string; sourceHref?: string }>;
  weightedReport: ReturnType<typeof calculateWeightedWorkReport>;
  statusCounts: Record<string, number>;
  /** Total rows matching the same predicate as the current page (server paging only). */
  total?: number;
  /** Current page when server paging is active. */
  page?: number;
  /** Page size when server paging is active. */
  pageSize?: number;
  people: WorkPersonSummary[];
  jobGroups: Array<{ key: string; label: string; hasJobCode: boolean; tasks: WorkTaskRecord[] }>;
  assignmentOptions: Array<{ id: string; name: string; teamId: string | null; teamName: string; positionName: string }>;
  kpiCards: WorkKpiCard[];
  scores: Array<{ id: string; metric: string; unit: string; score: string; factCount: number; calculatedAt: string }>;
  facts: Array<{ id: string; metric: string; value: string; status: string; occurredAt: string; calculationVersion: number; activityEventId: string; ruleVersionId: string }>;
  report: { taskCount: number; overdue: number; dueSoon: number; completion: number | null; sla: number | null };
  source: DashboardSource;
};

function toIso(value: Date | null | undefined) {
  return value ? value.toISOString() : null;
}

function buildEmptyModel(message: string, status: DashboardSource["status"] = "ready"): WorkReadModel {
  return {
    creationKey:crypto.randomUUID(),kpiOptions:[],personalAssignments:[],generatedAt: new Date().toISOString(), items: [], tasks: [], activities: [], weightedReport: calculateWeightedWorkReport([]), statusCounts: {}, people: [], jobGroups: [], assignmentOptions: [], kpiCards: [], scores: [], facts: [],
    report: { taskCount: 0, overdue: 0, dueSoon: 0, completion: null, sla: null },
    source: { moduleId: "work", status, itemCount: 0, message },
  };
}

export type WorkActivityFilters = { owner?: string; from?: string; to?: string };

function dateFilter(value: string | undefined, endOfDay = false) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function activityFilterCondition(filters: WorkActivityFilters = {}) {
  return and(
    filters.owner ? eq(activityEvents.ownerId, filters.owner) : undefined,
    dateFilter(filters.from) ? gte(activityEvents.occurredAt, dateFilter(filters.from)!) : undefined,
    dateFilter(filters.to, true) ? lte(activityEvents.occurredAt, dateFilter(filters.to, true)!) : undefined,
  );
}

function activityScope(subject: AccessContext["subject"]) {
  if (!subject) return undefined;
  const grants = subject.grants.filter((grant) => grant.permission === "activity.event.read");
  if (grants.some((grant) => grant.scope === "ALL")) return or(eq(activityEvents.ownerId, activityEvents.ownerId), isNull(activityEvents.ownerId));
  const parts = grants.some((grant) => grant.scope === "OWN") ? [eq(activityEvents.ownerId, subject.userId)] : [];
  const teamIds = new Set(grants.some((grant) => grant.scope === "TEAM") ? subject.teamIds : []);
  grants.forEach((grant) => { if (grant.scope === "SELECTED_TEAMS" && grant.selectedTeamId) teamIds.add(grant.selectedTeamId); });
  if (teamIds.size) parts.push(inArray(activityEvents.teamId, [...teamIds]));
  return parts.length ? or(...parts) : undefined;
}

export function activitySourceHref(row: { entityType: string; entityId: string; sourceOwnerId: string | null; sourceTeamId: string | null }, subject: AccessContext["subject"]) {
  return row.entityType === "task" && isAuthorized(subject, "work.task.read", { ownerId: row.sourceOwnerId, teamId: row.sourceTeamId })
    ? `/work?record=${row.entityId}`
    : undefined;
}

export async function getWorkReadModel(access: AccessContext, filters: WorkFilters = {}, requiredPermission?: string, options?: { page?: number; pageSize?: number; sort?: "recent" | "due" | "title" }, activityFilters: WorkActivityFilters = {}): Promise<WorkReadModel> {
  if (!process.env.DATABASE_URL) return buildEmptyModel(copy.feedback.unavailable, "not_configured");
  const scope = taskQueryCondition(access.subject, filters);
  if (!scope) return buildEmptyModel("ยังไม่มีรายการงานในขอบเขตสิทธิ์ของคุณ");
  const extraScope = requiredPermission ? workScope(access.subject, requiredPermission) : undefined;
  if (requiredPermission && !extraScope) return buildEmptyModel("ยังไม่มีรายการงานในขอบเขตสิทธิ์ของคุณ");

  try {
    if (requiredPermission === "work.report.read") {
      const summary = await readWorkReportSummary(access, filters);
      return { ...buildEmptyModel("ข้อมูลรายงานครบตามขอบเขตสิทธิ์"), ...summary };
    }
    const pageSize = options?.pageSize ? Math.max(1, Math.floor(options.pageSize)) : 500;
    const page = options?.page ? Math.max(1, Math.floor(options.page)) : 1;
    const paged = options?.pageSize !== undefined;
    const sort = options?.sort ?? "recent";

    const where = and(scope, extraScope, isNull(tasks.deletedAt));
    const base = getDb().select({
      id: tasks.id, title: tasks.title, description: tasks.description, status: tasks.status, priority: tasks.priority,
      dueAt: tasks.dueAt, completedAt: tasks.completedAt, updatedAt: tasks.updatedAt, ownerId: tasks.ownerId, teamId: tasks.teamId,
      ownerName: profiles.displayName, teamName: teams.name, jobCode: tasks.jobCode, mainKpi: tasks.mainKpi, subKpi: tasks.subKpi,
      note: tasks.note, kpiWeight: tasks.kpiWeight, version: tasks.version, buildingName: buildings.nameTh,
      slaRuleVersionId:tasks.slaRuleVersionId,workType:tasks.workType,extraData:tasks.extraData,
    }).from(tasks)
      .leftJoin(profiles, eq(profiles.id, tasks.ownerId))
      .leftJoin(teams, eq(teams.id, tasks.teamId))
      .leftJoin(buildings, eq(buildings.id, tasks.buildingId))
      .where(where);

    const orderByArgs =
      sort === "due" ? [isNull(tasks.dueAt), asc(tasks.dueAt), asc(tasks.id)] :
      sort === "title" ? [asc(tasks.title)] :
      [desc(tasks.updatedAt), desc(tasks.id)];

    const rows = paged
      ? await base.orderBy(...orderByArgs).limit(pageSize).offset((page - 1) * pageSize)
      : await base.orderBy(desc(tasks.updatedAt), desc(tasks.id)).limit(500);

    const taskRecords: WorkTaskRecord[] = rows.filter((row) => isAuthorized(access.subject, "work.task.read", { ownerId: row.ownerId, teamId: row.teamId })).map((row) => ({
      id: row.id, title: row.title, description: row.description, status: row.status, statusLabel: presentWorkStatus(row.status).label,
      priority: row.priority, dueAt: toIso(row.dueAt), completedAt: toIso(row.completedAt), updatedAt: row.updatedAt.toISOString(), ownerId: row.ownerId,
      ownerName: row.ownerName ?? "ยังไม่ระบุชื่อ", teamId: row.teamId, teamName: row.teamName ?? "ยังไม่ระบุทีม", jobCode: row.jobCode,
      mainKpi: row.mainKpi, subKpi: row.subKpi, note: row.note, kpiWeight: row.kpiWeight, version: row.version,
      slaRuleVersionId:row.slaRuleVersionId,workType:row.workType,extraData:row.extraData,
    }));

    const taskIds = taskRecords.map(task => task.id);
    if (taskIds.length) {
      const [notes, transitions, edits] = await Promise.all([
        getDb().select().from(taskNotes).where(inArray(taskNotes.taskId, taskIds)).orderBy(desc(taskNotes.createdAt)).limit(2000),
        getDb().select().from(taskTransitions).where(inArray(taskTransitions.taskId, taskIds)).orderBy(desc(taskTransitions.occurredAt)).limit(2000),
        getDb().select({ id: auditLogs.id, entityId: auditLogs.entityId, action: auditLogs.action, createdAt: auditLogs.createdAt }).from(auditLogs).where(and(eq(auditLogs.moduleId, "work"), eq(auditLogs.entityType, "task"), inArray(auditLogs.entityId, taskIds))).orderBy(desc(auditLogs.createdAt)).limit(2000),
      ]);
      for (const task of taskRecords) {
        task.notes = notes.filter(row => row.taskId === task.id).map(row => ({ id: row.id, body: row.body, authorId: row.authorId, createdAt: row.createdAt.toISOString() }));
        task.timeline = [
          ...transitions.filter(row => row.taskId === task.id).map(row => ({ id: row.id, label: `${presentWorkStatus(row.fromStatus).label} → ${presentWorkStatus(row.toStatus).label}`, reason: row.reason, occurredAt: row.occurredAt.toISOString() })),
          ...edits.filter(row => row.entityId === task.id && row.action !== "task.transition").map(row => ({ id: row.id, label: row.action === "task.note" ? "เพิ่มบันทึก" : row.action === "task.edit" ? "แก้ไขงาน" : "ปรับปรุงงาน", reason: null, occurredAt: row.createdAt.toISOString() })),
        ].sort((a,b) => b.occurredAt.localeCompare(a.occurredAt));
      }
    }
    const summary = await readWorkScopeSummary(access, filters);
    const dashboardItems: DashboardItem[] = taskRecords.map((task) => {
      const presentation = presentWorkStatus(task.status);
      return {
        id: task.id, moduleId: "work", kind: "task", title: task.title, description: task.description ?? undefined, href: `/work?record=${task.id}`,
        statusLabel: task.statusLabel, priority: task.priority === "urgent" ? "urgent" : task.priority === "high" || task.status === "blocked" ? "attention" : "normal",
        dueAt: task.dueAt ?? undefined, updatedAt: task.updatedAt, ownerId: task.ownerId, ownerName: task.ownerName, buildingName: undefined, nextAction: presentation.nextAction,
        code: task.jobCode ?? undefined,
      };
    });

    const activityScopeCondition = activityScope(access.subject);
    const activityWhere = activityScopeCondition ? and(eq(activityEvents.moduleId, "work"), activityScopeCondition, activityFilterCondition(activityFilters)) : undefined;
    const activityRows = activityWhere ? await getDb().select({ id: activityEvents.id, eventType: activityEvents.eventType, entityType: activityEvents.entityType, occurredAt: activityEvents.occurredAt, entityId: activityEvents.entityId, ownerId: activityEvents.ownerId, teamId: activityEvents.teamId, ownerName: profiles.displayName, sourceOwnerId: tasks.ownerId, sourceTeamId: tasks.teamId })
      .from(activityEvents).leftJoin(profiles, eq(profiles.id, activityEvents.ownerId)).leftJoin(tasks, and(eq(tasks.id, activityEvents.entityId), eq(activityEvents.entityType, "task"), isNull(tasks.deletedAt))).where(activityWhere)
      .orderBy(desc(activityEvents.occurredAt), desc(activityEvents.id)).limit(120) : [];
    const activities = activityRows.filter((row) => isAuthorized(access.subject, "activity.event.read", { ownerId: row.ownerId, teamId: row.teamId })).map((row) => ({
      id: row.id, eventLabel: presentWorkActivity(row.eventType), entityId: row.entityId, occurredAt: row.occurredAt.toISOString(), ownerName: row.ownerName ?? "ผู้ใช้งาน",
      sourceHref: activitySourceHref(row, access.subject),
    }));

    const canReadKpi = isAuthorized(access.subject, "kpi.score.read", { ownerId: access.userId });
    const scoreRows = canReadKpi ? await getDb().select({ id: kpiScoreSnapshots.id, metricId: kpiScoreSnapshots.metricId, metric: kpiMetrics.name, unit: kpiMetrics.unit, score: kpiScoreSnapshots.score, factCount: kpiScoreSnapshots.factCount, calculatedAt: kpiScoreSnapshots.calculatedAt, periodStart: kpiScoreSnapshots.periodStart, periodEnd: kpiScoreSnapshots.periodEnd, teamId: kpiScoreSnapshots.teamId })
      .from(kpiScoreSnapshots).innerJoin(kpiMetrics, eq(kpiMetrics.id, kpiScoreSnapshots.metricId)).where(eq(kpiScoreSnapshots.ownerId, access.userId)).orderBy(desc(kpiScoreSnapshots.calculatedAt)).limit(24) : [];
    const targetRows = canReadKpi ? await getDb().select({ metricId: kpiTargets.metricId, targetValue: kpiTargets.targetValue, periodStart: kpiTargets.periodStart, periodEnd: kpiTargets.periodEnd, userId: kpiTargets.userId, teamId: kpiTargets.teamId })
      .from(kpiTargets).where(or(eq(kpiTargets.userId, access.userId), and(isNull(kpiTargets.userId), inArray(kpiTargets.teamId, access.subject?.teamIds ?? [])))).limit(100) : [];
    const targets = targetRows.filter((row) => isAuthorized(access.subject, "kpi.score.read", { ownerId: row.userId ?? access.userId, teamId: row.teamId }));
    const kpiCards: WorkKpiCard[] = scoreRows.map((row) => {
      const matchingTargets = targets.filter(candidate => candidate.metricId === row.metricId && candidate.periodStart.getTime() === row.periodStart.getTime() && candidate.periodEnd.getTime() === row.periodEnd.getTime());
      const target = matchingTargets.find(candidate => candidate.userId === access.userId) ?? matchingTargets.find(candidate => candidate.teamId === row.teamId);
      const targetValue = target?.targetValue ?? null;
      const progress = targetValue && Number(targetValue) !== 0 ? Math.round((Number(row.score) / Number(targetValue)) * 100) : null;
      return { id: row.id, metric: row.metric, unit: row.unit, weight: null, target: targetValue, actual: row.score, progress, periodStart: row.periodStart.toISOString(), periodEnd: row.periodEnd.toISOString(), calculatedAt: row.calculatedAt.toISOString(), factCount: row.factCount };
    });
    const factRows = canReadKpi ? await getDb().select({ id: kpiFacts.id, metric: kpiMetrics.name, value: kpiFacts.value, status: kpiFacts.status, occurredAt: kpiFacts.occurredAt, calculationVersion: kpiFacts.calculationVersion, activityEventId: kpiFacts.activityEventId, ruleVersionId: kpiFacts.ruleVersionId })
      .from(kpiFacts).innerJoin(kpiMetrics, eq(kpiMetrics.id, kpiFacts.metricId)).where(eq(kpiFacts.ownerId, access.userId)).orderBy(desc(kpiFacts.occurredAt), desc(kpiFacts.id)).limit(80) : [];
    const facts = factRows.map((row) => ({ ...row, occurredAt: row.occurredAt.toISOString() }));

    const assignmentRows = await getDb().select({ id: profiles.id, name: profiles.displayName, teamId: userTeams.teamId, teamName: teams.name, positionName: positions.name })
      .from(profiles).leftJoin(userTeams, eq(userTeams.userId, profiles.id)).leftJoin(teams, eq(teams.id, userTeams.teamId)).leftJoin(positions, eq(positions.id, profiles.positionId))
      .where(eq(profiles.status, "active")).limit(500);
    const assignmentOptions = assignmentRows.filter((row) => Boolean(row.name) && (isAuthorized(access.subject, "work.task.assign", { ownerId: row.id, teamId: row.teamId }) || (row.id === access.userId && isAuthorized(access.subject, "work.task.create", { ownerId: row.id, teamId: row.teamId })))).map((row) => ({ id: row.id, name: row.name ?? "ผู้ใช้งาน", teamId: row.teamId, teamName: row.teamName ?? "ไม่ระบุทีม", positionName: row.positionName ?? "สมาชิกทีม" }));

    const personMap = new Map(summary.people.map(person => [person.id, person]));
    const personalRows=canReadKpi ? await getDb().select().from(personalKpiVersions).where(eq(personalKpiVersions.userId,access.userId)).orderBy(desc(personalKpiVersions.version)) : [];
    const seenTeams=new Set<string>();
    const personalAssignments=personalRows.flatMap(p=>{if(seenTeams.has(p.teamId))return [];seenTeams.add(p.teamId);return p.assignments.map(a=>({name:a.metricId,weight:a.weight,enabled:a.enabled,version:p.version,metricId:a.metricId}));});
    const kpiOptions=(await readWorkKpiCatalog()).filter(r=>r.status==="active" && (isAuthorized(access.subject,"work.task.read",{ownerId:access.userId,teamId:r.config.teamId})||isAuthorized(access.subject,"work.task.assign",{teamId:r.config.teamId}))).map(r=>({id:r.id,metricId:r.metricId,version:r.version,...r.config}));
    for(const assignment of personalAssignments) {const option=kpiOptions.find(r=>r.metricId===assignment.metricId);assignment.name=option ? `${option.mainKpi} / ${option.subKpi}` : "KPI ที่ปิดใช้งาน";}
    for(const task of taskRecords){task.ownerOptions=assignmentOptions.filter(p=>p.teamId===task.teamId).map(p=>({id:p.id,name:p.name}));task.kpiOptions=kpiOptions.filter(r=>r.teamId===task.teamId);}
    for (const option of assignmentOptions) if (!personMap.has(option.id)) personMap.set(option.id, { id: option.id, name: option.name, teamName: option.teamName, positionName: option.positionName, total: 0, pending: 0, inProgress: 0, onHold: 0, completed: 0, overdue: 0, weightedPerformance: null });

    let total: number | undefined;
    if (paged) {
      const [{ count: counted }] = await getDb().select({ count: count() }).from(tasks).where(where);
      total = Number.isFinite(counted) ? counted : 0;
    }

    const jobGroups = groupTasksByJob(taskRecords.map((task) => ({ ...task, job: task.jobCode ?? task.title }))).map((group) => ({ key: group.key, label: group.tasks[0]?.jobCode || group.label, hasJobCode: group.tasks.some((task) => Boolean(task.jobCode)), tasks: group.tasks }));
    return {
      ...summary, creationKey:crypto.randomUUID(),kpiOptions,personalAssignments,generatedAt: new Date().toISOString(), items: dashboardItems, tasks: taskRecords, total, page: paged ? page : undefined, pageSize: paged ? pageSize : undefined, activities, people: [...personMap.values()], jobGroups, assignmentOptions, kpiCards,
      scores: scoreRows.map((row) => ({ id: row.id, metric: row.metric, unit: row.unit, score: row.score, factCount: row.factCount, calculatedAt: row.calculatedAt.toISOString() })), facts,
      source: { moduleId: "work", status: "ready", itemCount: taskRecords.length, message: taskRecords.length ? "ข้อมูลพร้อมใช้งาน" : "ยังไม่มีงานในขอบเขตสิทธิ์" },
    };
  } catch (error) {
    console.error("Unable to load native work read model", error);
    return buildEmptyModel("ไม่สามารถโหลดข้อมูลงานได้ในขณะนี้", "unavailable");
  }
}
