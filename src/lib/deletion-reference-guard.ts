import { sql } from "drizzle-orm";
import type { DatabaseTransaction } from "@/db";

type EntityTable = "profiles" | "teams" | "positions";
export type DeletionReference = { table: string; column: string; count: number };

const attributionReferences: Record<EntityTable, readonly { table: string; column: string }[]> = {
  profiles: [
    { table: "attachments", column: "uploaded_by" },
    { table: "buildings", column: "location_verified_by" },
    { table: "building_condition_versions", column: "created_by" },
    { table: "building_source_mappings", column: "verified_by" },
    { table: "access_requests", column: "decided_by" },
    { table: "guarantee_work_items", column: "tl_assignee_id" },
    { table: "user_role_assignments", column: "created_by" },
  ],
  teams: [
    { table: "user_teams", column: "team_id" },
    { table: "user_role_assignments", column: "team_id" },
    { table: "data_scope_grants", column: "selected_team_id" },
    { table: "position_selected_teams", column: "team_id" },
    { table: "buildings", column: "owner_team_id" },
    { table: "activity_events", column: "team_id" },
    { table: "kpi_targets", column: "team_id" },
    { table: "tasks", column: "team_id" },
    { table: "kpi_facts", column: "team_id" },
    { table: "price_estimates", column: "team_id" },
    { table: "guarantee_cases", column: "team_id" },
    { table: "guarantee_deposits", column: "team_id" },
    { table: "guarantee_refund_requests", column: "team_id" },
    { table: "guarantee_refunds", column: "team_id" },
    { table: "guarantee_transitions", column: "team_id" },
    { table: "guarantee_work_items", column: "team_id" },
    { table: "guarantee_work_events", column: "team_id" },
    { table: "system_link_teams", column: "team_id" },
    { table: "kpi_score_snapshots", column: "team_id" },
    { table: "manual_work_entries", column: "team_id" },
    { table: "projects", column: "owner_team_id" },
  ],
  positions: [
    { table: "profiles", column: "position_id" },
  ],
};

function rows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  const resultRows = (result as { rows?: unknown } | null)?.rows;
  return Array.isArray(resultRows) ? resultRows as T[] : [];
}

async function countReference(tx: DatabaseTransaction, table: string, column: string, id: string) {
  const result = await tx.execute(sql`select count(*)::int as count from public.${sql.identifier(table)} where ${sql.identifier(column)} = ${id}::uuid`);
  return Number(rows<{ count: number }>(result)[0]?.count ?? 0);
}

/** Finds current no-action/restrict FKs from PostgreSQL catalogs and evidence-bearing set-null references. */
export async function getDeletionBlockingReferences(tx: DatabaseTransaction, parent: EntityTable, id: string): Promise<DeletionReference[]> {
  const catalog = await tx.execute(sql`select table_name, column_name, ref_count as count from public.permanent_delete_blockers(${parent}, ${id}::uuid)`);
  const references = new Map<string, DeletionReference>();
  for (const reference of rows<{ table_name: string; column_name: string; count: number }>(catalog)) {
    const key = `${reference.table_name}.${reference.column_name}`;
    references.set(key, { table: reference.table_name, column: reference.column_name, count: Number(reference.count) });
  }
  for (const reference of attributionReferences[parent]) {
    const key = `${reference.table}.${reference.column}`;
    if (references.has(key)) continue;
    const [privilege] = rows<{ allowed: boolean }>(await tx.execute(sql`select has_table_privilege(current_user, ${`public.${reference.table}`}, 'SELECT') as allowed`));
    if (!privilege?.allowed) throw new Error("DELETE_REFERENCE_CHECK_UNAVAILABLE");
    references.set(key, { ...reference, count: await countReference(tx, reference.table, reference.column, id) });
  }
  return [...references.values()].filter((reference) => reference.count > 0).sort((a, b) => a.table.localeCompare(b.table) || a.column.localeCompare(b.column));
}

export async function countAuditActorReferences(tx: DatabaseTransaction, id: string) {
  const result = await tx.execute(sql`select count(*)::int as count from public.audit_logs where actor_id = ${id}::uuid`);
  return Number(rows<{ count: number }>(result)[0]?.count ?? 0);
}

export function formatDeletionBlockers(references: readonly DeletionReference[]) {
  const summary = references.map(({ table, column, count }) => `${table}.${column} ${count} รายการ`).join(", ");
  return `ลบถาวรไม่ได้: ${summary} กรุณาใช้ ‘ปิดใช้งาน’ แทน`;
}

export function isForeignKeyViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "23503";
}
