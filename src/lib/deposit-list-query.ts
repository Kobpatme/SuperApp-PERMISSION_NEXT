import { and, eq, sql, type SQL } from "drizzle-orm";
import { guaranteeWorkItems } from "@/db/schema";
import { z } from "zod";
import { getWorkflowStatusKey, sortCompletedLast, type DepositItem } from "./deposit-v2-domain";

export const depositListQuery = z.object({
  q: z.string().trim().max(200).default(""),
  status: z.string().max(60).default(""),
  owner: z.string().max(200).default(""),
  area: z.string().max(200).default(""),
  view: z.enum(["dashboard", "queue", "list", "on_service", "done", "analytics"]).default("list"),
  sort: z.enum(["default", "asc", "desc"]).default("default"),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  team: z.string().uuid().optional(),
  installation: z.enum(["0", "1"]).default("0"),
  year: z.string().regex(/^\d{4}$/).or(z.literal("")).default(""),
  month: z.string().regex(/^(?:[0-9]|1[01])$/).or(z.literal("")).default(""),
});
export type DepositListQuery = z.infer<typeof depositListQuery>;

const normalized = (value: unknown) => String(value ?? "").trim().toLocaleLowerCase("th-TH");
export function filterDepositList<T extends DepositItem>(items: T[], query: DepositListQuery) {
  const rows = items.filter(item => {
    const workflow = getWorkflowStatusKey(item);
    return (!query.status || workflow === query.status) && (!query.owner || item.owner === query.owner) && (!query.area || item.area === query.area)
      && (query.view !== "on_service" || ["on_service", "off_service_pending"].includes(workflow)) && (query.view !== "done" || workflow === "done")
      && [item.cid, item.no, item.place, item.customer, item.owner, item.pr, item.area].map(normalized).join(" ").includes(normalized(query.q));
  });
  if (query.sort !== "default") return rows.sort((a, b) => String(a.no || "").localeCompare(String(b.no || ""), "th", { numeric: true }) * (query.sort === "asc" ? 1 : -1));
  return sortCompletedLast(rows, (a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")) || String(b.id).localeCompare(String(a.id)));
}

/** JSON extraction helper: btrim -> JSON text */
const jsonText = (key: string) => sql`coalesce(btrim(${guaranteeWorkItems.data}->>${key}), '')`;

/** Request year as SQL (supports ISO and d/m/yyyy, including Buddhist Era years). */
export function depositRequestYearSql(dateReq: SQL): SQL<number> {
  return sql<number>`case
    when ${dateReq} ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' then left(${dateReq},4)::int
    when ${dateReq} ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' then case
      when substring(${dateReq} from '^[0-9]{1,2}/[0-9]{1,2}/([0-9]{4})')::int>2400
        then substring(${dateReq} from '^[0-9]{1,2}/[0-9]{1,2}/([0-9]{4})')::int-543
      else substring(${dateReq} from '^[0-9]{1,2}/[0-9]{1,2}/([0-9]{4})')::int
    end
  end`;
}

/** Money helper: trim, normalize Thai/full-width digits, reject scientific notation, cast to numeric */
const money = (key: string) => sql<number>`
  case
    when replace(translate(btrim(${guaranteeWorkItems.data}->>${key}), '๐๑๒๓๔๕๖๗๘๙０１２３４５６７８９', '01234567890123456789'), ',', '') ~ '^[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)$'
    then greatest(replace(translate(btrim(${guaranteeWorkItems.data}->>${key}), '๐๑๒๓๔๕๖๗๘๙０１２３４５６７８９', '01234567890123456789'), ',', '')::numeric, 0)
    else 0
  end`;

/** Workflow status key as SQL expression (mirrors getWorkflowStatusKey exactly) */
export const depositWorkflowSql = sql<string>`case
  when lower(btrim(${guaranteeWorkItems.status}))='cancel' or lower(${jsonText("status_final")})='cancel' then 'cancel'
  when ${money("demolish")}>0 and (
    (lower(btrim(${guaranteeWorkItems.status}))='done' or lower(${jsonText("status_final")})='done')
    or ((lower(btrim(${guaranteeWorkItems.status}))='clo' or lower(${jsonText("status_final")})='clo')
        and (lower(${jsonText("inspected_by")})='building dept' or ${jsonText("pdf_user_final")}<>''))
  ) and lower(${jsonText("demoReturn")})<>'yes'
    and (lower(${jsonText("off_service_status")})='pending' or lower(${jsonText("off_service_requested")}) in ('true','1','yes') or ${jsonText("service_cancel_date")}<>'')
    then 'off_service_pending'
  when ${money("demolish")}>0 and (
    (lower(btrim(${guaranteeWorkItems.status}))='done' or lower(${jsonText("status_final")})='done')
    or ((lower(btrim(${guaranteeWorkItems.status}))='clo' or lower(${jsonText("status_final")})='clo')
        and (lower(${jsonText("inspected_by")})='building dept' or ${jsonText("pdf_user_final")}<>''))
  ) and lower(${jsonText("demoReturn")})<>'yes'
    then 'on_service'
  when lower(btrim(${guaranteeWorkItems.status})) in ('done','ret','clo','att','fin') then lower(btrim(${guaranteeWorkItems.status}))
  when lower(btrim(${guaranteeWorkItems.status}))='tl' then case when lower(${jsonText("complete_tl")})='on process' then 'tl_process' else 'tl_wait' end
  when lower(btrim(${guaranteeWorkItems.status}))='on process' then case when lower(${jsonText("complete_tl")})='on process' then 'tl_process' else 'refund_process' end
  when lower(${jsonText("complete_tl")})='on process' then 'tl_process' else 'new' end`;

/** Scope + filter predicates for general list queries */
export function depositListSqlPredicate(query: DepositListQuery): SQL | undefined {
  const conditions: SQL[] = [];
  if (query.status) conditions.push(sql`${depositWorkflowSql}=${query.status}`);
  if (query.owner) conditions.push(sql`${jsonText("owner")}=${query.owner}`);
  if (query.area) conditions.push(sql`coalesce(nullif(btrim(${guaranteeWorkItems.area}),''),${jsonText("area")})=${query.area}`);
  if (query.view === "on_service") conditions.push(sql`${depositWorkflowSql} in ('on_service','off_service_pending')`);
  if (query.view === "done") conditions.push(sql`${depositWorkflowSql}='done'`);
  if (query.q) {
    const escaped = query.q.trim().toLocaleLowerCase("th-TH").replace(/[%_]/g, "\\$&");
    conditions.push(sql`lower(concat_ws(' ',${jsonText("cid")},${jsonText("no")},btrim(${guaranteeWorkItems.place}),${jsonText("customer")},${jsonText("owner")},${jsonText("pr")},coalesce(nullif(btrim(${guaranteeWorkItems.area}),''),${jsonText("area")}))) like ${`%${escaped}%`} escape '\\'`);
  }
  return conditions.length ? and(...conditions) : undefined;
}

/** Legacy installation-team membership, reproduced exactly in SQL.
 *  Old code (case-sensitive, exact match, no demolish/demoReturn/cancel filters):
 *  raw.status === 'tl'
 *  OR (raw.status === 'On Process' AND raw.data->>'complete_tl' === 'on process')
 *  OR (raw.status === 'done' AND raw.data->>'off_service_status' === 'pending')
 *  Stored values are btrimmed before comparing; text fields coalesce to ''.
 *  'TL' / 'Tl' stay OUT — an upper-case status was out before and stays out. */
const installationTeamSql = sql`(btrim(${guaranteeWorkItems.status}) = 'tl'
  or (btrim(${guaranteeWorkItems.status}) = 'On Process' and ${jsonText("complete_tl")} = 'on process')
  or (btrim(${guaranteeWorkItems.status}) = 'done' and ${jsonText("off_service_status")} = 'pending'))`;

export function depositInstallationSqlPredicate(query: DepositListQuery): SQL | undefined {
  if (query.team && query.installation === "1") return and(eq(guaranteeWorkItems.teamId, query.team), installationTeamSql);
  if (query.team) return eq(guaranteeWorkItems.teamId, query.team);
  return query.installation === "1" ? installationTeamSql : undefined;
}

/** Keyset pagination: encode/decode cursor for stable paging across live inserts.
 * Sort order matches orderFor(query) in deposit-list-server:
 * - default: completed-last rank (0=done,1=on_service,2=rest), updated_at DESC, id DESC
 * - asc/desc: no ASC|DESC, id DESC */
export type DepositListCursor = { rank?: number; updatedAt: string; id: string; no?: string } | null;
export function encodeDepositListCursor(row: { workflowKey?: string; updatedAt: string; id: string; no?: string } | undefined, sort: DepositListQuery["sort"]): DepositListCursor {
  if (!row) return null;
  if (sort !== "default") return { rank: 0, updatedAt: row.updatedAt, id: row.id, no: row.no };
  const rank = row.workflowKey === "done" ? 0 : row.workflowKey === "on_service" ? 1 : 2;
  return { rank, updatedAt: row.updatedAt, id: row.id };
}
export function decodeDepositListCursor(cursor: DepositListCursor): DepositListCursor {
  return cursor;
}
export function compareDepositListRows(a: { workflowKey?: string; updatedAt: string; id: string; no?: string } | null, b: { workflowKey?: string; updatedAt: string; id: string; no?: string } | null, sort: DepositListQuery["sort"]): number {
  if (!a || !b) return 0;
  if (sort !== "default") {
    const noA = String(a.no ?? ""), noB = String(b.no ?? "");
    return sort === "asc" ? noA.localeCompare(noB, "th", { numeric: true }) || a.id.localeCompare(b.id) : noB.localeCompare(noA, "th", { numeric: true }) || a.id.localeCompare(b.id);
  }
  const rankA = a.workflowKey === "done" ? 0 : a.workflowKey === "on_service" ? 1 : 2;
  const rankB = b.workflowKey === "done" ? 0 : b.workflowKey === "on_service" ? 1 : 2;
  return rankA - rankB || String(b.updatedAt).localeCompare(String(a.updatedAt)) || String(b.id).localeCompare(String(a.id));
}
export function depositKeysetSqlPredicate(sort: DepositListQuery["sort"], cursor: DepositListCursor): SQL | undefined {
  if (!cursor || (cursor.rank == null && sort === "default")) return undefined;
  if (sort !== "default") {
    const no = sql`nullif(${jsonText("no")}, '')`;
    return sort === "asc"
      ? sql`(${no} > ${cursor.no ?? ''} or (${no} = ${cursor.no ?? ''} and ${guaranteeWorkItems.id} > ${cursor.id}))`
      : sql`(${no} < ${cursor.no ?? ''} or (${no} = ${cursor.no ?? ''} and ${guaranteeWorkItems.id} > ${cursor.id}))`;
  }
  return sql`(${cursor.rank} < ${sql`case when ${depositWorkflowSql}='done' then 0 when ${depositWorkflowSql}='on_service' then 1 else 2 end`} or (${cursor.rank} = ${sql`case when ${depositWorkflowSql}='done' then 0 when ${depositWorkflowSql}='on_service' then 1 else 2 end`} and ${guaranteeWorkItems.updatedAt} < ${cursor.updatedAt}) or (${cursor.rank} = ${sql`case when ${depositWorkflowSql}='done' then 0 when ${depositWorkflowSql}='on_service' then 1 else 2 end`} and ${guaranteeWorkItems.updatedAt} = ${cursor.updatedAt} and ${guaranteeWorkItems.id} > ${cursor.id}))`;
}

export const depositMoneySql = money;
