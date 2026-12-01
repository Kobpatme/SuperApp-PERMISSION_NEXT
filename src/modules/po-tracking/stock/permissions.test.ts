import { describe, expect, it } from "vitest";
import type { AuthorizationSubject } from "@/lib/authorization";
import {
  StockMutationAccessError,
  requireStockMutation,
  stockMutationPermissions,
  type StockMutation,
} from "./permissions";

function subject(
  permissions: readonly string[] = [],
  options: { isPlatformAdmin?: boolean } = {},
): AuthorizationSubject {
  return {
    userId: "user-1",
    teamIds: [],
    grants: permissions.map((permission) => ({ permission, scope: "ALL" as const })),
    isPlatformAdmin: options.isPlatformAdmin,
  };
}

const mutations = Object.keys(stockMutationPermissions) as StockMutation[];

describe("Stock mutation authorization", () => {
  it.each(mutations)("denies %s when the subject is missing", (mutation) => {
    expect(() => requireStockMutation(undefined, mutation)).toThrow(StockMutationAccessError);
  });

  it.each(mutations)("does not let Stock read access perform %s", (mutation) => {
    expect(() => requireStockMutation(subject(["po_tracking.po.read"]), mutation)).toThrow(
      StockMutationAccessError,
    );
  });

  it.each(mutations)("does not let PO management perform Stock %s", (mutation) => {
    expect(() => requireStockMutation(subject(["po_tracking.po.manage"]), mutation)).toThrow(
      StockMutationAccessError,
    );
  });

  it.each(mutations)("lets a user's effective Stock grant perform %s", (mutation) => {
    expect(() =>
      requireStockMutation(subject([stockMutationPermissions[mutation]]), mutation),
    ).not.toThrow();
  });

  it.each(mutations)("preserves platform_admin implicit access for %s", (mutation) => {
    expect(() => requireStockMutation(subject([], { isPlatformAdmin: true }), mutation)).not.toThrow();
  });

  it("does not let one Stock mutation grant confer another", () => {
    expect(() =>
      requireStockMutation(subject([stockMutationPermissions.importExcel]), "edit"),
    ).toThrow(StockMutationAccessError);
  });
});
