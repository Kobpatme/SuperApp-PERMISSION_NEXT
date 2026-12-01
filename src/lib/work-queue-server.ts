import "server-only";
import { asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { tasks, profiles } from "@/db/schema";
import type { AccessContext } from "./access";
import { taskQueryCondition } from "./work-query";
import { presentWorkStatus } from "./work-presentation";
import type { DashboardItem } from "./dashboard";
export async function readWorkQueue(access: AccessContext, query?: string): Promise<DashboardItem[]> {
  const scope = taskQueryCondition(access.subject, query ? { q: query.slice(0, 180) } : {});
  if (!access.allowed || !scope) return [];
  const order = query ? [desc(tasks.updatedAt), desc(tasks.id)] : [sql`case when ${tasks.priority} = 'urgent' then 0 when ${tasks.priority} = 'high' or ${tasks.status} = 'blocked' then 1 else 2 end`, sql`${tasks.dueAt} asc nulls last`, asc(tasks.title), asc(tasks.id)];
  const rows = await getDb().select({ id: tasks.id, title: tasks.title, jobCode: tasks.jobCode, status: tasks.status, priority: tasks.priority, dueAt: tasks.dueAt, updatedAt: tasks.updatedAt, ownerId: tasks.ownerId, ownerName: profiles.displayName }).from(tasks).leftJoin(profiles, eq(profiles.id, tasks.ownerId)).where(scope).orderBy(...order).limit(query ? 20 : 500);
  return rows.map(row => ({ id: row.id, moduleId: "work", kind: "task", title: row.title, code: row.jobCode ?? undefined, href: `/work?record=${row.id}`, statusLabel: presentWorkStatus(row.status).label, priority: row.priority === "urgent" ? "urgent" : row.priority === "high" || row.status === "blocked" ? "attention" : "normal", dueAt: row.dueAt?.toISOString(), updatedAt: row.updatedAt.toISOString(), ownerId: row.ownerId, ownerName: row.ownerName ?? undefined }));
}
