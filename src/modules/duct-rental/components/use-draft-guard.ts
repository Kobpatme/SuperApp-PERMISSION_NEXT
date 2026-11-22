"use client";

import { useUnsavedGuard, type UseUnsavedGuardOptions } from "@/lib/use-unsaved-guard";

/** Compatibility adapter for duct-rental drafts using the product-wide guard. */
export function useDraftGuard(
  dirty: boolean,
  busy: boolean,
  onConfirm?: UseUnsavedGuardOptions["onConfirm"],
) {
  return useUnsavedGuard({ dirty, busy, onConfirm });
}
