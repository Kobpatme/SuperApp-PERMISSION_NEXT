import type { Metadata } from "next";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader } from "@/components/ui/page-header";
import { getAccessContext } from "@/lib/access";
import { isAuthorized } from "@/lib/authorization";
import { poListQuerySchema, toPoLineViewDto } from "@/modules/po-tracking/domain";
import { getPoReport, listPoLines, poPermissions } from "@/modules/po-tracking/service";
import { PoTrackingList, PoTrackingReport } from "@/features/po-tracking/po-tracking-list";
import "@/features/po-tracking/po-tracking.css";

export const metadata: Metadata = { title: "ติดตามใบสั่งซื้อ" };

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function PoTrackingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const access = await getAccessContext("po-tracking");
  if (!access.allowed) return <AccessDenied moduleName="ติดตาม PO" />;
  const params = await searchParams;
  const actor = { userId: access.userId, subject: access.subject };
  const parsed = poListQuerySchema.safeParse({
    q: first(params.q) ?? "", unit: first(params.unit) ?? "", status: first(params.status) ?? "",
    delivery: first(params.delivery) ?? "", order: first(params.order) ?? "", page: first(params.page) ?? "1",
  });
  const query = parsed.success ? parsed.data : poListQuerySchema.parse({});
  const canReport = isAuthorized(access.subject, poPermissions.reportRead);
  const canCreate = isAuthorized(access.subject, poPermissions.manage) && isAuthorized(access.subject, poPermissions.priceRead);
  const wantsReport = first(params.view) === "report";
  const after=first(params.after),before=first(params.before);
  const [data, report] = await Promise.all([
    listPoLines(actor, {...query,...(after?{after}:{}),...(before?{before}:{})}),
    canReport ? getPoReport(actor) : Promise.resolve(null),
  ]);
  const clientData = { ...data, rows: data.rows.map(toPoLineViewDto) };
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
  return <div data-ui-screen="po-tracking">
    <PageHeader title="ติดตามใบสั่งซื้อ" description="ติดตามใบสั่งซื้อ การรับของ ยอดคงค้าง และกำหนดรับของจากข้อมูลใบสั่งซื้อค้างส่ง"
      parent={{ label: "ภาพรวม", href: "/" }} breadcrumbMode="hidden" />
    {wantsReport && report
      ? <PoTrackingReport report={report} canManage={canCreate} />
      : <PoTrackingList data={clientData} report={report} today={today} canManage={canCreate} />}
  </div>;
}
