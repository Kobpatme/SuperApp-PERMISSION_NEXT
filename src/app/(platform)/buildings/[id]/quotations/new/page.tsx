import { AccessDenied } from "@/components/access-denied";
import { PageHeader } from "@/components/ui/page-header";
import { QuotationForm } from "@/components/quotation-form";
import { getQuotationDraftContext } from "@/lib/quotation-server";
export const metadata = { title: "สร้างใบเสนอราคา" };
export default async function NewQuotationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await getQuotationDraftContext(id).catch(() => null);
  if (!context) return <AccessDenied moduleName="สร้างใบเสนอราคา"/>;
  return <div><PageHeader title="สร้างใบเสนอราคา" description={context.building.nameTh} parent={{ href: `/buildings/${id}`, label: "ข้อมูลอาคาร" }}/>
    <section className="ui-panel"><QuotationForm buildingId={id} requestId={crypto.randomUUID()} policies={context.policies.map(row => ({ id: row.id, label: `${row.approvedAt.toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })} · ${String(row.config.reason)}` }))}/></section></div>;
}
