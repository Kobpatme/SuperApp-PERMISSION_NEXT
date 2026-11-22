import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type DatabaseTransaction } from "@/db";
import { buildings, buildingConditionVersions, buildingConditionFees, priceEstimates, priceEstimateVersions, priceApprovals, pricingPolicies } from "@/db/schema";
import { getAccessContext, type AccessContext } from "./access";
import { isAuthorized } from "./authorization";
import { runMaterialChange, type MaterialChange } from "./material-change";
import { calculateBuildingQuotation, pricingPolicySchema, quotationInputSchema } from "./permission-pricing";
import { assertIndependentApproval } from "./pricing-domain";
import { logEvent } from "./logger";

const uuid = z.string().uuid();
let missingReferenceFunctionLogged = false;
export async function allocateQuotationReference(tx: DatabaseTransaction, id: string) {
  try {
    const [allocated] = await tx.execute<{ reference: string }>(sql`select public.next_reference('quotation') as reference`);
    return allocated.reference;
  } catch (error) {
    if (!error || typeof error !== "object" || !("code" in error) || error.code !== "42883") throw error;
    if (!missingReferenceFunctionLogged) {
      missingReferenceFunctionLogged = true;
      logEvent("warn", "reference.next_reference.missing", { kind: "quotation", fallback: "legacy_id" });
    }
    return `PN-${id.slice(0, 12).toUpperCase()}`;
  }
}
function requireAccess(access: AccessContext) {
  if (!access.allowed || access.isDevelopmentSession || access.passwordChangeRequired || !process.env.DATABASE_URL) throw Error("ต้องเชื่อมบัญชีและฐานข้อมูลกลางก่อนดำเนินการ");
}
function permitted(access: AccessContext, permission: string, record: { ownerId?: string; teamId?: string | null }) {
  if (!isAuthorized(access.subject, permission, record)) throw Error("ไม่มีสิทธิ์ดำเนินการกับใบเสนอราคานี้");
}
async function readBuilding(tx: DatabaseTransaction | ReturnType<typeof getDb>, access: AccessContext, id: string) {
  const [building] = await tx.select().from(buildings).where(eq(buildings.id, uuid.parse(id))).limit(1);
  if (!building || !isAuthorized(access.subject, "building.record.read", { teamId: building.ownerTeamId })) throw Error("ไม่พบอาคารหรือไม่มีสิทธิ์ดูข้อมูล");
  return building;
}
function change(access: AccessContext, action: string, id: string, buildingId: string | undefined, ownerId: string, teamId: string | null, version: number): MaterialChange {
  const eventId = crypto.randomUUID(), eventType = `${action}.v1`;
  const payload = { version };
  return { audit: { actorId: access.userId, moduleId: "buildings", action, entityType: "price_estimate", entityId: id, requestId: eventId, after: payload },
    activity: { actorId: access.userId, ownerId, teamId: teamId ?? undefined, buildingId, moduleId: "buildings", entityType: "price_estimate", entityId: id,
      eventType, eventVersion: 1, occurredAt: new Date(), sourceSystem: "permission_next", sourceEventId: eventId, correlationId: eventId, kpiEligible: false, payload },
    outbox: { topic: eventType, aggregateType: "price_estimate", aggregateId: id, idempotencyKey: eventId, payload } };
}
export async function listPricingPolicies(access?: AccessContext) {
  const actor = access ?? await getAccessContext("buildings"); requireAccess(actor);
  return getDb().select().from(pricingPolicies).orderBy(desc(pricingPolicies.approvedAt), desc(pricingPolicies.id)).limit(50);
}
export async function getQuotationDraftContext(buildingId: string) {
  const access = await getAccessContext("buildings"); requireAccess(access);
  const building = await readBuilding(getDb(), access, buildingId);
  const resource = { ownerId: access.userId, teamId: building.ownerTeamId };
  permitted(access, "pricing.estimate.create", resource); permitted(access, "pricing.estimate.read", resource);
  return { building, policies: await listPricingPolicies(access) };
}
export async function approvePricingPolicy(raw: unknown) {
  const access = await getAccessContext("buildings"); requireAccess(access);
  if (!access.subject?.isPlatformAdmin) throw Error("เฉพาะผู้ดูแลระบบที่อนุมัติค่าตั้งใบเสนอราคาได้");
  const config = pricingPolicySchema.parse(raw), id = crypto.randomUUID();
  const event = change(access, "pricing.policy.approved", id, undefined, access.userId, null, 1);
  event.audit.entityType = "pricing_policy"; event.audit.after = config;
  event.activity!.entityType = "pricing_policy"; event.outbox!.aggregateType = "pricing_policy";
  await runMaterialChange(event, async tx => {
    await tx.insert(pricingPolicies).values({ id, approvedBy: access.userId, config });
  });
  return id;
}

/** Every save appends immutable evidence; there is no update/delete path for quotation versions. */
export async function saveQuotation(raw: { id?: string; requestId: string; buildingId: string; expectedVersion?: number; policyId?: string; input: unknown }) {
  const access = await getAccessContext("buildings"); requireAccess(access);
  const input = quotationInputSchema.parse(raw.input), requestId = uuid.parse(raw.requestId);
  return getDb().transaction(async tx => {
    const building = await readBuilding(tx, access, raw.buildingId);
    const id = raw.id ? uuid.parse(raw.id) : requestId;
    const [existing] = await tx.select().from(priceEstimates).where(eq(priceEstimates.id, id)).for("update").limit(1);
    if (existing && !raw.id) {
      if (existing.ownerId !== access.userId || existing.buildingId !== building.id) throw Error("ไม่สามารถใช้เลขคำขอนี้ได้");
      permitted(access, "pricing.estimate.read", existing); return id;
    }
    if (raw.id && !existing) throw Error("ไม่พบใบเสนอราคา");
    if (existing && (existing.buildingId !== building.id || existing.currentVersion !== raw.expectedVersion || !["draft", "revision_requested"].includes(existing.status))) throw Error("ข้อมูลเปลี่ยนแปลงหรือสถานะไม่อนุญาตให้แก้ไข กรุณาโหลดใหม่");
    const resource = existing ?? { ownerId: access.userId, teamId: building.ownerTeamId };
    permitted(access, existing ? "pricing.estimate.update" : "pricing.estimate.create", resource);
    if (existing) permitted(access, "pricing.estimate.read", existing);
    const [condition] = await tx.select().from(buildingConditionVersions).where(eq(buildingConditionVersions.buildingId, building.id)).orderBy(desc(buildingConditionVersions.version)).limit(1);
    if (!condition) throw Error("อาคารยังไม่มีเงื่อนไขที่บันทึกไว้ กรุณาบันทึกเงื่อนไขก่อน");
    const fees = await tx.select().from(buildingConditionFees).where(eq(buildingConditionFees.conditionVersionId, condition.id)).orderBy(asc(buildingConditionFees.sourceKey));
    const [policy] = raw.policyId ? await tx.select().from(pricingPolicies).where(eq(pricingPolicies.id, uuid.parse(raw.policyId))).limit(1) : [];
    if (raw.policyId && !policy) throw Error("ไม่พบค่าตั้งที่อนุมัติแล้ว");
    const calculation = calculateBuildingQuotation(condition.conditions, fees, input, policy?.config);
    const version = (existing?.currentVersion ?? 0) + 1;
    const event = change(access, existing ? "pricing.estimate.version_created" : "pricing.estimate.created", id, building.id, resource.ownerId, resource.teamId, version);
    event.audit.after = { ...event.audit.after, conditionVersionId: condition.id, policyId: policy?.id ?? null, total: calculation.total };
    const reference = !existing ? await allocateQuotationReference(tx, id) : undefined;
    await runMaterialChange(event, async transaction => {
      if (!existing) await transaction.insert(priceEstimates).values({ id, estimateNumber: reference!, buildingId: building.id, ownerId: access.userId, teamId: building.ownerTeamId });
      else await transaction.update(priceEstimates).set({ currentVersion: version, status: "draft", submittedBy: null, updatedAt: new Date() }).where(eq(priceEstimates.id, id));
      await transaction.insert(priceEstimateVersions).values({ estimateId: id, version, conditionVersionId: condition.id, policyId: policy?.id ?? null,
        conditionSnapshot: { conditions: condition.conditions, fees, calculation, building: { id: building.id, code: building.code, nameTh: building.nameTh } },
        subtotal: calculation.subtotal, tax: calculation.tax, total: calculation.total, notes: input.notes, createdBy: access.userId });
    }, tx);
    return id;
  });
}

export async function readQuotation(id: string, requestedVersion?: number) {
  const access = await getAccessContext("buildings"); requireAccess(access);
  const [estimate] = await getDb().select().from(priceEstimates).where(eq(priceEstimates.id, uuid.parse(id))).limit(1);
  if (!estimate) return null;
  permitted(access, "pricing.estimate.read", estimate);
  const building = await readBuilding(getDb(), access, estimate.buildingId);
  const selected = requestedVersion ?? estimate.currentVersion;
  if (!Number.isSafeInteger(selected) || selected < 1 || selected > estimate.currentVersion) return null;
  const [version] = await getDb().select().from(priceEstimateVersions).where(and(eq(priceEstimateVersions.estimateId, id), eq(priceEstimateVersions.version, selected))).limit(1);
  if (!version) return null;
  const calculation = version.conditionSnapshot.calculation as ReturnType<typeof calculateBuildingQuotation> | undefined;
  const approvals = await getDb().select().from(priceApprovals).where(eq(priceApprovals.estimateVersionId, version.id)).orderBy(desc(priceApprovals.decidedAt));
  return { estimate, version, calculation, building, approvals,
    canEdit: ["draft", "revision_requested"].includes(estimate.status) && isAuthorized(access.subject, "pricing.estimate.update", estimate),
    canSubmit: estimate.status === "draft" && isAuthorized(access.subject, "pricing.estimate.submit", estimate),
    canApprove: estimate.status === "submitted" && access.userId !== estimate.ownerId && access.userId !== estimate.submittedBy && isAuthorized(access.subject, "pricing.estimate.approve", estimate) };
}

export async function transitionQuotation(raw: { id: string; expectedVersion: number; target: "submitted" | "approved" | "revision_requested" | "cancelled"; reason?: string }) {
  const access = await getAccessContext("buildings"); requireAccess(access);
  return getDb().transaction(async tx => {
    const [estimate] = await tx.select().from(priceEstimates).where(eq(priceEstimates.id, uuid.parse(raw.id))).for("update").limit(1);
    if (!estimate) throw Error("ไม่พบใบเสนอราคา");
    await readBuilding(tx, access, estimate.buildingId); permitted(access, "pricing.estimate.read", estimate);
    if (estimate.currentVersion !== raw.expectedVersion) throw Error("ข้อมูลเปลี่ยนแปลง กรุณาโหลดใหม่");
    const decision = ["approved", "revision_requested"].includes(raw.target);
    permitted(access, decision ? "pricing.estimate.approve" : raw.target === "submitted" ? "pricing.estimate.submit" : "pricing.estimate.update", estimate);
    if (decision ? estimate.status !== "submitted" : raw.target === "submitted" ? estimate.status !== "draft" : !["draft", "revision_requested"].includes(estimate.status)) throw Error("ไม่สามารถดำเนินการจากสถานะนี้ได้");
    const [version] = await tx.select().from(priceEstimateVersions).where(and(eq(priceEstimateVersions.estimateId, estimate.id), eq(priceEstimateVersions.version, estimate.currentVersion))).limit(1);
    if (!version) throw Error("ไม่พบเวอร์ชันใบเสนอราคา");
    if (raw.target === "submitted") {
      const calculation = version.conditionSnapshot.calculation as ReturnType<typeof calculateBuildingQuotation> | undefined;
      if (!version.policyId || version.total === null || !calculation?.policy) throw Error("ยังไม่มีค่าตั้งภาษีและการปัดเศษที่อนุมัติ กรุณาเลือกค่าตั้งแล้วบันทึกเวอร์ชันใหม่");
      if (calculation.issues.length || calculation.warnings.length) throw Error("ต้องตรวจทานเงื่อนไขหรือระยะสายที่แจ้งเตือนก่อนส่งอนุมัติ");
    }
    if (decision) {
      assertIndependentApproval(estimate.ownerId, access.userId);
      if (estimate.submittedBy === access.userId) throw Error("ผู้ส่งตรวจไม่สามารถอนุมัติรายการตนเองได้");
      if (raw.target === "revision_requested" && (raw.reason?.trim().length ?? 0) < 5) throw Error("กรุณาระบุเหตุผลส่งกลับอย่างน้อย 5 ตัวอักษร");
    }
    const event = change(access, `pricing.estimate.${raw.target}`, estimate.id, estimate.buildingId, estimate.ownerId, estimate.teamId, estimate.currentVersion);
    event.audit.before = { status: estimate.status }; event.audit.after = { status: raw.target, version: estimate.currentVersion, reason: raw.reason?.trim().slice(0, 500) };
    await runMaterialChange(event, async transaction => {
      if (decision) await transaction.insert(priceApprovals).values({ estimateVersionId: version.id, requestedBy: estimate.ownerId, decidedBy: access.userId,
        decision: raw.target, reason: raw.reason?.trim().slice(0, 500), decidedAt: new Date(), idempotencyKey: `${version.id}:${raw.target}` });
      await transaction.update(priceEstimates).set({ status: raw.target, ...(raw.target === "submitted" ? { submittedBy: access.userId } : {}), updatedAt: new Date() }).where(eq(priceEstimates.id, estimate.id));
    }, tx);
  });
}
