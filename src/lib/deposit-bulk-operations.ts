import { isAuthorized, type AuthorizationSubject } from "@/lib/authorization";

export type BulkBuildingScope = { teamId?: string | null };
export type BulkDepositScope = { ownerId?: string | null; teamId?: string | null };

export function canBulkTransitionBuildingRow(subject: AuthorizationSubject | null | undefined, row: BulkBuildingScope) {
  const resource = { teamId: row.teamId };
  return isAuthorized(subject, "building.record.read", resource) && isAuthorized(subject, "building.record.update", resource);
}

export function canBulkTransitionDepositRow(subject: AuthorizationSubject | null | undefined, row: BulkDepositScope) {
  const resource = { ownerId: row.ownerId, teamId: row.teamId };
  return isAuthorized(subject, "guarantee.case.read", resource) && (
    isAuthorized(subject, "guarantee.case.update", resource) || isAuthorized(subject, "guarantee.case.manage", resource)
  );
}

export function hasAnyBulkCapability(subject: AuthorizationSubject | null | undefined, capabilities: readonly string[]) {
  return Boolean(subject?.isPlatformAdmin || subject?.grants.some((grant) => capabilities.includes(grant.permission)));
}
