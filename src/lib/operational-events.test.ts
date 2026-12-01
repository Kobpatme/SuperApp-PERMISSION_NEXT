import { expect, it } from "vitest";
import { withOperationalEvents } from "./operational-events";
import type { MaterialChange } from "./material-change";
it("keeps actor and record-owner scope distinct without publishing private audit fields", () => {
  const change: MaterialChange = { audit: { actorId: "manager", moduleId: "guarantees", action: "guarantee.update", entityType: "guarantee_work_item", entityId: crypto.randomUUID(), requestId: crypto.randomUUID(),
    before: { status: "new", deposit: "10000" }, after: { status: "tl", version: 2, contact: "private contact", note: "private note" } } };
  const result = withOperationalEvents(change, "owner", "team");
  expect(result.activity).toMatchObject({ actorId: "manager", ownerId: "owner", teamId: "team", kpiEligible: false, eventType: "guarantee.work_item.updated.v1" });
  expect(result.activity?.payload).toEqual({ action: "guarantee.update", fromStatus: "new", toStatus: "tl", version: 2 });
  expect(JSON.stringify(result.outbox)).not.toMatch(/private|10000/);
  expect(result.audit).toBe(change.audit);
});
it.each(["po.receipt.record", "po.receipt.correct", "po.line.create", "po.line.update", "po.excel.create", "po.excel.update"])("emits versioned non-KPI events for %s", action => {
  const result = withOperationalEvents({ audit: { moduleId: "po-tracking", action, entityType: "po_line", entityId: crypto.randomUUID(), requestId: crypto.randomUUID() } }, "recorder");
  expect(result.activity?.eventType).toMatch(/^po\..*\.v1$/);
  expect(result.activity?.kpiEligible).toBe(false);
  expect(result.outbox?.topic).toBe(result.activity?.eventType);
});
