import { copy } from "@/lib/copy";
import type { Metadata } from "next";
export const metadata: Metadata = { title: copy.pages.guarantees };
import { AccessDenied } from "@/components/access-denied";
import { DepositWorkspace } from "@/features/guarantees/deposit-workspace";
import { getAccessContext } from "@/lib/access";
import { isAuthorized } from "@/lib/authorization";
import { isInstallationTeamPending } from "@/lib/deposit-v2-domain";
import { depositPreviewItems } from "@/lib/deposit-v2-preview";
import { canCreateDepositWorkItem, listDepositWorkItems } from "@/lib/deposit-v2-server";
import { hasAnyBulkCapability } from "@/lib/deposit-bulk-operations";
import { sendGuaranteesToFinance } from "./bulk-actions";
import "./deposit.css";

export default async function GuaranteesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [params, access] = await Promise.all([searchParams, getAccessContext("guarantees")]);
  if (!access.allowed) return <AccessDenied moduleName="เงินประกันอาคาร" />;
  const preview = process.env.NODE_ENV === "development" && access.isDevelopmentSession && params.preview === "1";
  const requestedTeamId = typeof params.team === "string" ? params.team : undefined;
  const requestedView = Array.isArray(params.view) ? params.view[0] : params.view;
  const installationTeamView = requestedView === "installation-team";
  const canViewTlWorkspace = isAuthorized(access.subject, "guarantee.tl.work", { ownerId: access.userId }) ||
    isAuthorized(access.subject, "guarantee.case.manage") ||
    (access.subject?.teamIds ?? []).some((teamId) => isAuthorized(access.subject, "guarantee.case.manage", { ownerId: access.userId, teamId }));
  const data = preview ? { items: installationTeamView ? depositPreviewItems.filter(isInstallationTeamPending) : depositPreviewItems, state: "ready" as const, truncated: false, generatedAt: "2026-09-29T00:00:00.000Z" } : await listDepositWorkItems(500, requestedTeamId, installationTeamView);
  return <div data-ui-screen="guarantees">
    <DepositWorkspace items={data.items} preview={preview} state={data.state} truncated={data.truncated}
      generatedAt={data.generatedAt}
      canCreate={canCreateDepositWorkItem(access)}
      canBulkFinance={hasAnyBulkCapability(access.subject, ["guarantee.case.update", "guarantee.case.manage"])}
      bulkAction={sendGuaranteesToFinance}
      personalUserId={access.userId}
      requestedTeamId={requestedTeamId}
      canViewTlWorkspace={canViewTlWorkspace}
      installationTeamView={installationTeamView}
      canPreview={process.env.NODE_ENV === "development" && access.isDevelopmentSession} />
  </div>;
}
