import { describe, expect, it } from "vitest";
import { formatDeletionBlockers, getDeletionBlockingReferences, attributionReferences } from "@/lib/deletion-reference-guard";
import type { DatabaseTransaction } from "@/db";

describe("getDeletionBlockingReferences attribution references", () => {
  it("blocks declared set-null work references even when the catalog has no blockers", async () => {
    const tx = {
      execute: async (query: { queryChunks?: unknown[] }) => {
        const text = JSON.stringify(query);
        if (text.includes("permanent_delete_blockers")) return [];
        if (text.includes("permanent_delete_attribution_references")) {
          return Object.values(attributionReferences).flat().map(({ table, column }) => ({ table_name: table, column_name: column, count: 3 }));
        }
        return [{ count: 3 }];
      },
    } as unknown as DatabaseTransaction;

    const profiles = await getDeletionBlockingReferences(tx, "profiles", "00000000-0000-0000-0000-000000000001");
    const teams = await getDeletionBlockingReferences(tx, "teams", "00000000-0000-0000-0000-000000000001");

    expect(profiles).toEqual(expect.arrayContaining([
      { table: "guarantee_work_items", column: "tl_assignee_id", count: 3 },
      { table: "user_role_assignments", column: "created_by", count: 3 },
    ]));
    expect(teams).toEqual(expect.arrayContaining([
      { table: "kpi_score_snapshots", column: "team_id", count: 3 },
      { table: "manual_work_entries", column: "team_id", count: 3 },
      { table: "projects", column: "owner_team_id", count: 3 },
    ]));
    expect(profiles).not.toContainEqual(expect.objectContaining({ table: "audit_logs", column: "actor_id" }));
  });
});

describe("formatDeletionBlockers", () => {
  it("names each blocking table, count, and recommends deactivation", () => {
    expect(formatDeletionBlockers([
      { table: "tasks", column: "owner_id", count: 2 },
      { table: "attachments", column: "uploaded_by", count: 1 },
    ])).toBe("ลบถาวรไม่ได้: tasks.owner_id 2 รายการ, attachments.uploaded_by 1 รายการ กรุณาใช้ ‘ปิดใช้งาน’ แทน");
  });
});
