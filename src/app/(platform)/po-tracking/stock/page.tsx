import type { Metadata } from "next";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { getAccessContext } from "@/lib/access";
import { stockListQuerySchema } from "@/modules/po-tracking/stock/domain";
import { listStock } from "@/modules/po-tracking/stock/service";
import { StockWorkspace } from "@/features/po-tracking/stock/stock-workspace";
import { StockListControls } from "@/features/po-tracking/stock/stock-view";
import "@/features/po-tracking/stock/stock.css";

export const metadata: Metadata = { title: "สต็อกวัสดุ" };

const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;

export default async function StockPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const access = await getAccessContext("po-tracking");
  if (!access.allowed) return <AccessDenied moduleName="สต็อกวัสดุ" />;

  const params = await searchParams;
  const parsed = stockListQuerySchema.safeParse({
    q: first(params.q) ?? "",
    plant: first(params.plant) ?? "",
    sloc: first(params.sloc) ?? "",
    materialGroup: first(params.materialGroup) ?? "",
    unit: first(params.unit) ?? "",
    page: first(params.page) ?? "1",
  });
  const query = parsed.success ? parsed.data : stockListQuerySchema.parse({});
  const data = await listStock({ userId: access.userId, subject: access.subject }, query);

  return <div data-ui-screen="po-tracking-stock">
    <PageHeader
      className="stock-page-header"
      title="สต็อกวัสดุ"
      description="ตรวจสอบจำนวนวัสดุแยกตามวันที่ข้อมูล โรงงาน และสถานที่จัดเก็บ"
      parent={{ label: "ติดตามใบสั่งซื้อ", href: "/po-tracking" }}
      breadcrumbMode="parent-only"
      actions={data ? <StockListControls data={data} /> : undefined}
    />
    {data
      ? <StockWorkspace data={data} controlsInHeader />
      : <EmptyState title="ยังไม่มีข้อมูลสต็อกวัสดุ" description="กรุณาติดต่อผู้ดูแลเพื่อเตรียมข้อมูลสต็อกวัสดุ" />}
  </div>;
}
