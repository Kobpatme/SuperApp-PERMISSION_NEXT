import "server-only";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { buildingConditionVersions, buildings } from "@/db/schema";
import type { NasBuildingScope } from "@/lib/nas-bridge-access";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type NasBuildingRecord = NasBuildingScope & {
  nameTh: string;
  nameEn: string | null;
};
// `area` (inherited from NasBuildingScope) is the latest condition `area`: the value the NAS
// bridge uses to discriminate same-name folders. It is always present, possibly empty.

function latestConditionRecord(conditions: unknown) {
  return conditions && typeof conditions === "object" ? conditions as Record<string, unknown> : {};
}

/**
 * Resolve the building a bridge request is scoped to: owning team plus the canonical
 * nameTh/nameEn/area the NAS folder lookup must use. Returns null for anything that is
 * not an existing building, which makes the request "unmapped" for authorization.
 */
export async function loadNasBuilding(buildingId: string | null | undefined): Promise<NasBuildingRecord | null> {
  const id = String(buildingId ?? "").trim();
  if (!UUID_PATTERN.test(id) || !process.env.DATABASE_URL) return null;
  try {
    const db = getDb();
    const [row] = await db.select({
      id: buildings.id,
      nameTh: buildings.nameTh,
      nameEn: buildings.nameEn,
      ownerTeamId: buildings.ownerTeamId,
    }).from(buildings).where(eq(buildings.id, id)).limit(1);
    if (!row) return null;
    const [condition] = await db.select({ conditions: buildingConditionVersions.conditions })
      .from(buildingConditionVersions)
      .where(eq(buildingConditionVersions.buildingId, id))
      .orderBy(desc(buildingConditionVersions.version))
      .limit(1);
    const conditions = latestConditionRecord(condition?.conditions);
    return {
      id: row.id,
      teamId: row.ownerTeamId,
      ownerId: null,
      nameTh: row.nameTh,
      nameEn: row.nameEn,
      area: String(conditions.area ?? "").trim(),
    };
  } catch (error) {
    console.error("Unable to resolve the building scope for a NAS document request", error);
    return null;
  }
}
