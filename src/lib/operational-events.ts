import type { MaterialChange } from "./material-change";

const eventTypes: Record<string, string> = {
  "guarantee.create": "guarantee.work_item.created.v1",
  "guarantee.update": "guarantee.work_item.updated.v1",
  "guarantee.transition": "guarantee.work_item.status_changed.v1",
  "guarantee.off_service_requested": "guarantee.work_item.off_service_requested.v1",
  "guarantee.off_service_complete": "guarantee.work_item.off_service_completed.v1",
  "guarantee.document.upload": "guarantee.work_item.document_uploaded.v1",
  "po.receipt.record": "po.receipt.recorded.v1",
  "po.receipt.correct": "po.receipt.corrected.v1",
  "po.line.create": "po.line.created.v1",
  "po.line.update": "po.line.updated.v1",
  "po.excel.create": "po.line.imported.v1",
  "po.excel.update": "po.line.import_updated.v1",
};

/** Domain services supply the verified record scope, never client ownership claims. */
export function withOperationalEvents(change: MaterialChange, ownerId: string, teamId?: string | null, buildingId?: string | null): MaterialChange {
  const { audit } = change, eventType = eventTypes[audit.action];
  if (!eventType || !audit.entityId || !ownerId || !["guarantees", "po-tracking"].includes(audit.moduleId)) throw new Error("OPERATIONAL_EVENT_INVALID");
  const eventId = crypto.randomUUID(), now = new Date();
  // Audit retains its evidence. Central events deliberately omit finance, contacts and notes.
  const payload = { action: audit.action,
    ...(typeof audit.before?.status === "string" ? { fromStatus: audit.before.status } : {}),
    ...(typeof audit.after?.status === "string" ? { toStatus: audit.after.status } : {}),
    ...(typeof audit.after?.version === "number" ? { version: audit.after.version } : {}),
  };
  return { ...change,
    activity: change.activity ?? { eventType, eventVersion: 1, actorId: audit.actorId, ownerId, teamId: teamId ?? undefined,
      moduleId: audit.moduleId, entityType: audit.entityType, entityId: audit.entityId, buildingId: buildingId ?? undefined, occurredAt: now,
      sourceSystem: "permission_next", sourceEventId: eventId, correlationId: audit.requestId, kpiEligible: false, payload },
    outbox: change.outbox ?? { topic: eventType, idempotencyKey: `operational:${eventId}`, aggregateType: audit.entityType, aggregateId: audit.entityId, payload },
  };
}
