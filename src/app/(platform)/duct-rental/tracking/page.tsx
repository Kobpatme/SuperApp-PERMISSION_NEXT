import { getAccessContext } from "@/lib/access";
import { AccessDenied, DuctIdentityUnavailable } from "@/components/access-denied";
import { TrackingWorkspace } from "@/modules/duct-rental/components/tracking-workspace";
import { hasDuctRentalIdentity } from "@/modules/duct-rental/server/identity";
export default async function Page({ searchParams }: { searchParams: Promise<{ sla?: string }> }) {
  const access = await getAccessContext("duct-rental"), { sla } = await searchParams;
  const initialSla = ["Near Due", "Overdue", "Completed"].includes(sla ?? "") ? sla : "";
  if (!access.allowed) return <AccessDenied moduleName="ติดตามกระบวนการเช่าท่อ" />;
  if (!(await hasDuctRentalIdentity(access.userId))) return <DuctIdentityUnavailable moduleName="ติดตามกระบวนการเช่าท่อ" />;
  return <TrackingWorkspace key={initialSla} initialSla={initialSla} />;
}
