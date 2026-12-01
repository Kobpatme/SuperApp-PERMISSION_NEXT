import { requireApiIdentity } from "@/lib/request-context";
import { readQuotation } from "@/lib/quotation-server";
import { renderQuotationPrint } from "@/lib/quotation-print";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const identity = await requireApiIdentity(); if (!identity.ok) return identity.response;
  try {
    const { id } = await params, version = new URL(request.url).searchParams.get("version");
    const data = await readQuotation(id, version ? Number(version) : undefined);
    if (!data) return Response.json({ message: "ไม่พบใบเสนอราคา" }, { status: 404 });
    if (new URL(request.url).searchParams.get("format") === "html") return new Response(renderQuotationPrint(data), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
    // Export only the pricing projection, never raw imported conditions or attachment paths.
    const status = data.version.version === data.estimate.currentVersion ? data.estimate.status : data.approvals[0]?.decision ?? "superseded";
    return Response.json({ number: data.estimate.estimateNumber, version: data.version.version, status,
      policyId: data.version.policyId, conditionVersionId: data.version.conditionVersionId, calculation: data.calculation,
      subtotal: data.version.subtotal, tax: data.version.tax, total: data.version.total },
    { headers: { "Cache-Control": "private, no-store", "Content-Disposition": `attachment; filename="quotation-${data.estimate.id}-v${data.version.version}.json"` } });
  } catch { return Response.json({ message: "ไม่พบใบเสนอราคาหรือไม่มีสิทธิ์ส่งออก" }, { status: 404, headers: { "Cache-Control": "private, no-store" } }); }
}
