import { isAuthorized, type AuthorizationSubject } from "@/lib/authorization";

export const stockMutationPermissions = {
  importExcel: "po_tracking.stock.import",
  edit: "po_tracking.stock.edit",
  managePhotos: "po_tracking.stock_photos.manage",
} as const;

export type StockMutation = keyof typeof stockMutationPermissions;

export class StockMutationAccessError extends Error {
  readonly code = "FORBIDDEN";
  readonly status = 403;

  constructor(readonly permission: (typeof stockMutationPermissions)[StockMutation]) {
    super(`Permission denied: ${permission}`);
    this.name = "StockMutationAccessError";
  }
}

/**
 * Authorizes one Stock mutation capability only. PO read/manage grants never
 * substitute for a Stock mutation grant. The shared authorization policy keeps
 * the existing platform_admin implicit-access contract.
 */
export function requireStockMutation(
  subject: AuthorizationSubject | null | undefined,
  mutation: StockMutation,
): void {
  const permission = stockMutationPermissions[mutation];
  if (!isAuthorized(subject, permission)) throw new StockMutationAccessError(permission);
}
