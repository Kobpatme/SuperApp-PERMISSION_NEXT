import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { buildings } from "@/db/schema";
import { getAccessContext } from "./access";
import { isAuthorized } from "./authorization";

export async function readGuaranteeBuildingLink(id: string) {
  if (!z.string().uuid().safeParse(id).success || !process.env.DATABASE_URL) return null;
  const access = await getAccessContext("buildings");
  if (!access.allowed) return null;
  const [row] = await getDb().select({ id: buildings.id, nameTh: buildings.nameTh, code: buildings.code, ownerTeamId: buildings.ownerTeamId })
    .from(buildings).where(eq(buildings.id, id)).limit(1);
  return row && isAuthorized(access.subject, "building.record.read", { teamId: row.ownerTeamId })
    ? { id: row.id, nameTh: row.nameTh, code: row.code } : null;
}

/** An omitted field preserves links in old clients. An unchanged link needs no new permission. */
export async function resolveGuaranteeBuildingLink(form: FormData, previous: string | null = null) {
  if (!form.has("buildingId")) return { ok: true as const, id: previous };
  const id = String(form.get("buildingId") ?? "").trim() || null;
  if (!id || id === previous) return { ok: true as const, id };
  return await readGuaranteeBuildingLink(id) ? { ok: true as const, id } : { ok: false as const, id: previous };
}
