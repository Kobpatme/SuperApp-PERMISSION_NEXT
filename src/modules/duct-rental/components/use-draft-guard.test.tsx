// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { useDraftGuard } from "./use-draft-guard";
import type { UseUnsavedGuardReturn } from "@/lib/use-unsaved-guard";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("adapts duct drafts to the shared dirty and busy leave contract", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  let guard: UseUnsavedGuardReturn | undefined;
  function Fixture({ dirty, busy }: { dirty: boolean; busy: boolean }) {
    guard = useDraftGuard(dirty, busy);
    return null;
  }
  try {
    await act(async () => root.render(<Fixture dirty busy={false}/>));
    expect(guard?.mayLeave()).toBe(false);
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    await act(async () => root.render(<Fixture dirty={false} busy/>));
    expect(guard?.mayLeave()).toBe(false);
    await act(async () => root.render(<Fixture dirty={false} busy={false}/>));
    expect(guard?.mayLeave()).toBe(true);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
