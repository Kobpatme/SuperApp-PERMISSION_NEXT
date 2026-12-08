import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { copy } from "@/lib/copy";
import type { Metadata } from "next";
import { AccessDenied } from "@/components/access-denied";
import { loadWorkPage } from "@/lib/work-page-data";
import { MyTasksWorkspace } from "@/features/work/screens/my-tasks-workspace";
import { WorkFiltersForm } from "@/features/work/components/work-filters";

export const metadata: Metadata = { title: copy.pages.work_mine };

const MINE_PAGE_SIZE = 50;

function minePage(value: string | string[] | undefined): number {
  const text = Array.isArray(value) ? value[0] : value;
  const number = text === undefined || text === "" ? NaN : Number(text);
  return Number.isFinite(number) && number >= 1 ? Math.floor(number) : 1;
}

async function WorkMineContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const sort = typeof params.sort === "string" && ["recent", "due", "title"].includes(params.sort) ? params.sort as "recent" | "due" | "title" : "recent";
  const data = await loadWorkPage("work.task.read", params, true, { page: minePage(params.page), pageSize: MINE_PAGE_SIZE, sort });
  if (!data) return <AccessDenied moduleName="งานและ KPI" />;
  const model = data.model;
  return (
    <>
      <MyTasksWorkspace
        key={JSON.stringify(data.filters)}
        filters={<WorkFiltersForm filters={data.filters} model={data.model} appearance="workspace" compact />}
        model={data.model}
        subject={data.access.subject}
        userId={data.access.userId}
        canCreate={data.access.permissions.includes("work.task.create")}
        bulkCapabilities={{ copy: data.access.permissions.includes("work.task.update") }}
      />
      {Number(model.total ?? 0) === 0 && <p role="status">ยังไม่มีงานที่ตรงกับเงื่อนไข</p>}
    </>
  );
}

// Keep async route data inside a stable boundary so the outer route segment can resolve independently.
export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Suspense fallback={<PageSkeleton shape="table"/>}><WorkMineContent searchParams={searchParams}/></Suspense>;
}
