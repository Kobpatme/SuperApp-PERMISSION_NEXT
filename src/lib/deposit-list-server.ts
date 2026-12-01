import "server-only";
import { and, asc, count, desc, sql, type SQL } from "drizzle-orm";
import { getDb, type DatabaseTransaction } from "@/db";
import { guaranteeWorkItems } from "@/db/schema";
import { getAccessContext, type AccessContext } from "./access";
import { depositRowToRecord, depositScopeCondition } from "./deposit-v2-server";
import { depositInstallationSqlPredicate, depositListSqlPredicate, depositWorkflowSql, depositMoneySql, depositRequestYearSql, type DepositListQuery, type DepositListCursor, depositKeysetSqlPredicate, encodeDepositListCursor } from "./deposit-list-query";

const PAGE_SIZE = 20;
const jsonText = (key: string) => sql`coalesce(btrim(${guaranteeWorkItems.data}->>${key}), '')`;
const cancelled = sql`(lower(btrim(${guaranteeWorkItems.status}))='cancel' or lower(${jsonText("status_final")})='cancel')`;
const installationRefunded = sql`(not ${cancelled} and ${depositMoneySql("deposit")}>0 and (lower(btrim(${guaranteeWorkItems.status}))='done' or lower(${jsonText("status_final")})='done'))`;
const removalRefunded = sql`(not ${cancelled} and ${depositMoneySql("demolish")}>0 and lower(${jsonText("demoReturn")})='yes')`;

function listScope(access: AccessContext, query: DepositListQuery): SQL {
  const accessScope = depositScopeCondition(access);
  if (!access.allowed || !accessScope) throw new Error("DEPOSIT_FORBIDDEN");
  return and(accessScope, depositInstallationSqlPredicate(query), depositListSqlPredicate(query))!;
}
function orderFor(query: DepositListQuery): SQL[] {
  if (query.sort !== "default") { const no = sql`nullif(${jsonText("no")}, '')`; return query.sort === "asc" ? [asc(no), desc(guaranteeWorkItems.id)] : [desc(no), desc(guaranteeWorkItems.id)]; }
  return [asc(sql`case when ${depositWorkflowSql}='done' then 0 when ${depositWorkflowSql}='on_service' then 1 else 2 end`), desc(guaranteeWorkItems.updatedAt), desc(guaranteeWorkItems.id)];
}
const numeric = (value: unknown) => Number(value ?? 0);
async function readSummary(tx: DatabaseTransaction, scope: SQL) {
  const [row] = await tx.select({ totalCount: count(), activeWorkCount: sql<number>`count(*) filter (where ${depositWorkflowSql} not in ('done','on_service','cancel'))::int`, completedCount: sql<number>`count(*) filter (where ${depositWorkflowSql} in ('done','on_service'))::int`, refundProcessCount: sql<number>`count(*) filter (where ${depositWorkflowSql}='refund_process')::int`, onServiceCount: sql<number>`count(*) filter (where ${depositWorkflowSql}='on_service')::int`, offServicePendingCount: sql<number>`count(*) filter (where ${depositWorkflowSql}='off_service_pending')::int`,
    feeAmount: sql<string>`coalesce(sum(${depositMoneySql("fee")}) filter (where not ${cancelled}),0)::text`, otherAmount: sql<string>`coalesce(sum(${depositMoneySql("other")}) filter (where not ${cancelled}),0)::text`, installationDepositAmount: sql<string>`coalesce(sum(${depositMoneySql("deposit")}) filter (where not ${cancelled}),0)::text`, onServiceRemovalAmount: sql<string>`coalesce(sum(${depositMoneySql("demolish")}) filter (where ${depositWorkflowSql}='on_service'),0)::text`,
    totalPaymentAmount: sql<string>`coalesce(sum(${depositMoneySql("deposit")}+${depositMoneySql("demolish")}+${depositMoneySql("fee")}+${depositMoneySql("other")}) filter (where not ${cancelled}),0)::text`, installationOutstandingAmount: sql<string>`coalesce(sum(${depositMoneySql("deposit")}) filter (where not ${cancelled} and not ${installationRefunded}),0)::text`, removalOutstandingAmount: sql<string>`coalesce(sum(${depositMoneySql("demolish")}) filter (where not ${cancelled} and not ${removalRefunded}),0)::text` }).from(guaranteeWorkItems).where(scope);
  const installationOutstandingAmount = numeric(row?.installationOutstandingAmount), removalOutstandingAmount = numeric(row?.removalOutstandingAmount), feeAmount = numeric(row?.feeAmount), otherAmount = numeric(row?.otherAmount);
  return { total: row?.totalCount ?? 0, kpis: { totalCount: row?.totalCount ?? 0, activeWorkCount: row?.activeWorkCount ?? 0, completedCount: row?.completedCount ?? 0, refundProcessCount: row?.refundProcessCount ?? 0, onServiceCount: row?.onServiceCount ?? 0, offServicePendingCount: row?.offServicePendingCount ?? 0, nonRefundableCostAmount: feeAmount + otherAmount, feeAmount, otherAmount, installationDepositAmount: numeric(row?.installationDepositAmount), onServiceRemovalAmount: numeric(row?.onServiceRemovalAmount) }, finance: { totalPaymentAmount: numeric(row?.totalPaymentAmount), installationOutstandingAmount, removalOutstandingAmount, totalOutstandingAmount: installationOutstandingAmount + removalOutstandingAmount } };
}
export function buildDepositFacetQueries(tx: Pick<DatabaseTransaction, "select">, scope: SQL) {
  const area = sql<string>`coalesce(nullif(btrim(${guaranteeWorkItems.area}),''),${jsonText("area")})`;
  const year = depositRequestYearSql(jsonText("dateReq"));
  return [tx.select({ value: jsonText("owner") }).from(guaranteeWorkItems).where(and(scope, sql`${jsonText("owner")}<>''`)).groupBy(sql`1`).orderBy(sql`1`), tx.select({ value: area }).from(guaranteeWorkItems).where(and(scope, sql`${area}<>''`)).groupBy(sql`1`).orderBy(sql`1`), tx.select({ value: year }).from(guaranteeWorkItems).where(and(scope, sql`${year} is not null`)).groupBy(sql`1`).orderBy(desc(sql`1`))] as const;
}
async function readFacets(tx: DatabaseTransaction, scope: SQL) {
  const [owners, areas, years] = await Promise.all(buildDepositFacetQueries(tx, scope));
  return { owners: owners.map(row => String(row.value)), areas: areas.map(row => row.value), years: years.map(row => row.value).filter(Boolean) };
}
/** Full filtered result for CSV export; all predicates execute in PostgreSQL. */
export async function readDepositList(query: DepositListQuery, providedAccess?: AccessContext) {
  const access = providedAccess ?? await getAccessContext("guarantees"), scope = listScope(access, query);
  return getDb().transaction(async tx => { const [rows, summary, facets] = await Promise.all([tx.select().from(guaranteeWorkItems).where(scope).orderBy(...orderFor(query)), readSummary(tx, scope), readFacets(tx, scope)]); return { filtered: rows.map(depositRowToRecord), ...facets, kpis: summary.kpis, finance: summary.finance }; }, { isolationLevel: "repeatable read", accessMode: "read only" });
}
export async function readDepositListPage(query: DepositListQuery) {
  const access = await getAccessContext("guarantees"), scope = listScope(access, query);
  return getDb().transaction(async tx => {
    const summary = await readSummary(tx, scope);
    const page = Math.min(query.page, Math.max(1, Math.ceil(summary.total / PAGE_SIZE)));
    let cursor: DepositListCursor | undefined;
    if (page > 1) {
      const offset = (page - 1) * PAGE_SIZE;
      const cursorRows = await tx.select({ workflowKey: depositWorkflowSql, updatedAt: guaranteeWorkItems.updatedAt, id: guaranteeWorkItems.id, no: jsonText("no") })
        .from(guaranteeWorkItems).where(scope).orderBy(...orderFor(query)).limit(offset).offset(offset - 1);
      cursor = encodeDepositListCursor(cursorRows[0] as unknown as { workflowKey?: string; updatedAt: string; id: string; no?: string } | undefined, query.sort);
    }
    const where = and(scope, cursor ? depositKeysetSqlPredicate(query.sort, cursor) : undefined);
    const [rows, facets] = await Promise.all([tx.select().from(guaranteeWorkItems).where(where).orderBy(...orderFor(query)).limit(PAGE_SIZE), readFacets(tx, scope)]);
    return { ...facets, ...summary, items: rows.map(depositRowToRecord), page };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}
export type DepositListPage = Awaited<ReturnType<typeof readDepositListPage>>;
