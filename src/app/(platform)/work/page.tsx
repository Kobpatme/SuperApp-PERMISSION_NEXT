import { copy } from "@/lib/copy";
import type { Metadata } from "next";
export const metadata: Metadata = { title: copy.pages.work_org_overview };
import { AccessDenied } from "@/components/access-denied";
import { getAccessContext } from "@/lib/access";
import { getWorkReadModel } from "@/lib/work-read-model";
import { OrgOverviewScreen } from "@/features/work/screens/org-overview";

export default async function ModulePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const access = await getAccessContext("work");
  if (!access.allowed) return <AccessDenied moduleName="งานและ KPI" />;
  const params = await searchParams;
  const record = typeof params.record === "string" ? params.record : undefined;
  const model = await getWorkReadModel(access, {}, undefined);
  return <OrgOverviewScreen model={model} subject={access.subject} userId={access.userId} detailId={record} />;
}
