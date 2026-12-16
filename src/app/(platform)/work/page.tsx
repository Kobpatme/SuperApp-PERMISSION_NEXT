import { copy } from "@/lib/copy";
import type { Metadata } from "next";
export const metadata: Metadata = { title: copy.pages.work_org_overview };
import { AccessDenied } from "@/components/access-denied";
import { getAccessContext } from "@/lib/access";
import { getWorkReadModel } from "@/lib/work-read-model";
import type { WorkActivityFilters } from "@/lib/work-read-model";
import { OrgOverviewScreen } from "@/features/work/screens/org-overview";
import { WorkRoutePage } from "@/components/work-route-page";
import { isWorkView } from "@/lib/work-view";

export default async function ModulePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const view = typeof params.view === "string" ? params.view : undefined;
  if (view && isWorkView(view)) {
    const recordId = typeof params.record === "string" ? params.record : undefined;
    const activityFilters: WorkActivityFilters = {
      owner: typeof params.owner === "string" ? params.owner : undefined,
      from: typeof params.from === "string" ? params.from : undefined,
      to: typeof params.to === "string" ? params.to : undefined,
    };
    return <WorkRoutePage view={view} recordId={recordId} activityFilters={activityFilters} />;
  }

  const access = await getAccessContext("work");
  if (!access.allowed) return <AccessDenied moduleName="งานและ KPI" />;
  const record = typeof params.record === "string" ? params.record : undefined;
  const model = await getWorkReadModel(access, {}, undefined);
  return <OrgOverviewScreen model={model} subject={access.subject} userId={access.userId} detailId={record} />;
}
