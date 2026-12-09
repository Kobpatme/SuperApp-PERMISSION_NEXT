import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader } from "@/components/ui/page-header";
import { getAccessContext } from "@/lib/access";
import { getStockDetail } from "@/modules/po-tracking/stock/service";
import { StockDetail } from "@/features/po-tracking/stock/stock-view";
import "@/features/po-tracking/stock/stock.css";

export const metadata: Metadata = { title: "รายละเอียดสต็อกวัสดุ" };

export default async function StockDetailPage({ params, searchParams }: {
  params: Promise<{ material: string }>;
  searchParams: Promise<{ unit?: string | string[] }>;
}) {
  const access = await getAccessContext("po-tracking");
  if (!access.allowed) return <AccessDenied moduleName="สต็อกวัสดุ" />;

  const [{ material }, query] = await Promise.all([params, searchParams]);
  const unit = Array.isArray(query.unit) ? query.unit[0] : query.unit;
  if (!unit) notFound();

  const code = decodeURIComponent(material);
  const data = await getStockDetail({ userId: access.userId, subject: access.subject }, code, unit);
  if (!data) notFound();

  return <div data-ui-screen="po-tracking-stock-detail">
    <PageHeader
      title={`สต็อกวัสดุ ${data.materialCode}`}
      description={`${data.description} · หน่วย ${data.unit}`}
      parent={{ label: "สต็อกวัสดุ", href: "/po-tracking/stock" }}
      breadcrumbMode="parent-only"
    />
    <StockDetail data={data} />
  </div>;
}
