import "server-only";
import { getAccessContext } from "@/lib/access";
import { getWorkReadModel } from "@/lib/work-read-model";
import { parseWorkFilters } from "@/lib/work-query";

export async function loadWorkPage(permission?: string, params: Record<string, string | string[] | undefined> = {}, personal = false, options?: { page?: number; pageSize?: number; sort?: "recent" | "due" | "title" }) {
  const access = await getAccessContext("work");
  if (!access.allowed || (permission && !access.permissions.includes(permission))) return null;
  try {
    const filters = parseWorkFilters(params);
    if (personal) filters.owner = access.userId;
    const report = permission === "work.report.read";
    const model = options
      ? await getWorkReadModel(access, filters, report ? permission : undefined, options)
      : await getWorkReadModel(access, filters, report ? permission : undefined);

    // Add KPI worker enabled status to source
    return {
      access,
      filters,
      model: {
        ...model,
        source: {
          ...model.source,
          workerEnabled: process.env.KPI_WORKER_ENABLED === "true",
        },
      },
    };
  } catch {
    return null;
  }
}
