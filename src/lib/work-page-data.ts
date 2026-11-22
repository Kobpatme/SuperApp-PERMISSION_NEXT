import "server-only";
import { getAccessContext } from "@/lib/access";
import { getWorkReadModel } from "@/lib/work-read-model";
import { parseWorkFilters } from "@/lib/work-query";
export async function loadWorkPage(permission?: string, params: Record<string, string | string[] | undefined> = {}, personal = false, options?: { page?: number; pageSize?: number; sort?: "recent" | "due" | "title" }) {
  const access = await getAccessContext("work");
  if (!access.allowed || (permission && !access.permissions.includes(permission))) return null;
  try { const filters = parseWorkFilters(params); if (personal) filters.owner = access.userId; const report = permission === "work.report.read"; return { access, filters, model: options ? await getWorkReadModel(access, filters, report ? permission : undefined, options) : await getWorkReadModel(access, filters, report ? permission : undefined) }; }
  catch { return null; }
}
