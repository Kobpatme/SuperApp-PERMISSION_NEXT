"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type LeaveIntent = "cancel" | "reload" | "navigate";

export interface UseUnsavedGuardOptions {
  dirty: boolean;
  busy?: boolean;
  /** Fired after the user confirms leaving, with the intended action and optional URL. */
  onConfirm?: (intent: LeaveIntent, target: string | null) => void;
}

export interface UseUnsavedGuardReturn {
  isDirty: boolean;
  /** True when leaving is allowed right now: clean, not saving, or already approved. */
  mayLeave: () => boolean;
  /** Pending leave operation while a product confirmation is open, otherwise null. */
  leaveIntent: LeaveIntent | null;
  /** URL of a same-origin link the user tried to follow, or null (popstate stays put). */
  interceptedTarget: string | null;
  /** Call when the user triggers navigation while dirty: opens the confirm dialog. */
  requestLeave: (intent: LeaveIntent, target?: string) => void;
  /** User confirmed: approves the pending leave and runs onConfirm. */
  confirmLeave: () => void;
  cancelLeave: () => void;
  /** Clear pending leave state. Call after a successful submit so a saved form never prompts. */
  reset: () => void;
}

/**
 * Single unsaved-changes guard shared by every drafting form.
 *
 * - beforeunload is registered only while dirty.
 * - browser back (popstate) and same-origin anchor clicks are intercepted while
 *   dirty: navigation is cancelled and leaveIntent is set so the caller renders
 *   the product ConfirmDialog.
 * - confirmLeave() approves the pending leave and runs onConfirm; the caller
 *   navigates afterwards. reset() clears the leave state after a successful submit.
 *
 * Safe under React 19: listeners are subscribed once per dirty/busy change and
 * the dialog is controlled by one leaveIntent state, so no double prompts occur.
 */
export function useUnsavedGuard({
  dirty,
  busy = false,
  onConfirm,
}: UseUnsavedGuardOptions): UseUnsavedGuardReturn {
  const [leaveIntentState, setLeaveIntentState] = useState<LeaveIntent | null>(null);
  const [interceptedTargetState, setInterceptedTargetState] = useState<string | null>(null);
  const leaveApproved = useRef(false);
  const leavePending = useRef(false);
  const confirming = useRef(false);
  const onConfirmRef = useRef(onConfirm);
  useEffect(() => {
    onConfirmRef.current = onConfirm;
  }, [onConfirm]);

  const mayLeave = useCallback(() => !busy && (!dirty || leaveApproved.current), [dirty, busy]);

  // Leave state must not outlive the dirty state: a saved/reset form never prompts.
  useEffect(() => {
    if (!dirty) {
      leaveApproved.current = false;
      leavePending.current = false;
      confirming.current = false;
    }
  }, [dirty]);

  const leaveIntent = dirty ? leaveIntentState : null;
  const interceptedTarget = dirty ? interceptedTargetState : null;

  // beforeunload: armed only while there are unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      if (leaveApproved.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  // in-app navigation: browser back and same-origin anchor clicks
  useEffect(() => {
    if (!dirty || busy) return;
    const savedUrl = window.location.href;
    const savedState = window.history.state;
    const openLeaveDialog = (intent: LeaveIntent, target: string | null) => {
      if (leaveApproved.current || leavePending.current) return;
      leavePending.current = true;
      confirming.current = false;
      setLeaveIntentState(intent);
      setInterceptedTargetState(target);
    };
    const onPopState = (event: PopStateEvent) => {
      if (mayLeave()) return;
      const target = window.location.href;
      event.stopImmediatePropagation();
      window.history.pushState(savedState, "", savedUrl);
      openLeaveDialog("navigate", target);
    };
    const onClick = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (
        anchor.target === "_blank" ||
        anchor.hasAttribute("download") ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      )
        return;
      const target = new URL(anchor.href, window.location.href);
      if (target.origin !== window.location.origin) return;
      if (
        target.href === window.location.href ||
        (target.pathname === window.location.pathname && target.search === window.location.search)
      )
        return;
      if (!mayLeave()) {
        event.preventDefault();
        event.stopPropagation();
        openLeaveDialog("navigate", target.href);
      }
    };
    window.addEventListener("popstate", onPopState, true);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("popstate", onPopState, true);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, busy, mayLeave]);

  const requestLeave = useCallback((intent: LeaveIntent, target?: string) => {
    if (leaveApproved.current || leavePending.current || busy) return;
    leavePending.current = true;
    confirming.current = false;
    setLeaveIntentState(intent);
    setInterceptedTargetState(target ?? null);
  }, [busy]);

  const confirmLeave = useCallback(() => {
    if (confirming.current || !leavePending.current || !leaveIntentState) return;
    confirming.current = true;
    leaveApproved.current = true;
    leavePending.current = false;
    const intent = leaveIntentState;
    const target = interceptedTargetState;
    setLeaveIntentState(null);
    setInterceptedTargetState(null);
    onConfirmRef.current?.(intent, target);
  }, [leaveIntentState, interceptedTargetState]);

  const cancelLeave = useCallback(() => {
    leaveApproved.current = false;
    leavePending.current = false;
    confirming.current = false;
    setLeaveIntentState(null);
    setInterceptedTargetState(null);
  }, []);

  const reset = useCallback(() => {
    leaveApproved.current = false;
    leavePending.current = false;
    confirming.current = false;
    setLeaveIntentState(null);
    setInterceptedTargetState(null);
  }, []);

  return {
    isDirty: dirty,
    mayLeave,
    leaveIntent,
    interceptedTarget,
    requestLeave,
    confirmLeave,
    cancelLeave,
    reset,
  };
}
