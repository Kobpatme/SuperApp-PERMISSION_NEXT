import "server-only";
import { and, desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import { activityEvents, attachments, buildingConditionVersions, buildings, guaranteeCases, priceEstimates, tasks } from "@/db/schema";
import { getAccessContext } from "@/lib/access";
import { isAuthorized } from "@/lib/authorization";
import { canDeleteBuilding } from "@/lib/building-delete-policy";
import { listBuildingDepositItems } from "./deposit-v2-server";
import { taskQueryCondition } from "./work-query";
import type { AuthorizationSubject } from "./authorization";

function relatedScope(subject: AuthorizationSubject | undefined, permission: string, owner: PgColumn, team: PgColumn): SQL | undefined {
  if (!subject) return undefined;
  const grants = subject.grants.filter(g => g.permission === permission);
  if (subject.isPlatformAdmin || grants.some(g => g.scope === "ALL")) return sql`true`;
  const parts: SQL[] = [];
  if (grants.some(g => g.scope === "OWN")) parts.push(eq(owner, subject.userId));
  const teams = new Set(grants.some(g => g.scope === "TEAM") ? subject.teamIds : []);
  grants.forEach(g => { if (g.scope === "SELECTED_TEAMS" && g.selectedTeamId) teams.add(g.selectedTeamId); });
  if (teams.size) parts.push(inArray(team, [...teams]));
  return parts.length ? or(...parts) : undefined;
}

export async function getBuilding360(buildingId: string) {
  const access = await getAccessContext("buildings");
  if (!access.allowed || !process.env.DATABASE_URL) return null;
  const [building] = await getDb().select().from(buildings).where(eq(buildings.id, buildingId)).limit(1);
  if (!building || !isAuthorized(access.subject, "building.record.read", { teamId: building.ownerTeamId })) return null;
  const [workAccess, guaranteeAccess] = await Promise.all([getAccessContext("work"), getAccessContext("guarantees")]);
  const taskScope = workAccess.allowed ? taskQueryCondition(workAccess.subject) : undefined;
  const estimateScope = relatedScope(access.subject, "pricing.estimate.read", priceEstimates.ownerId, priceEstimates.teamId);
  const activityScope = relatedScope(access.subject, "activity.event.read", activityEvents.ownerId, activityEvents.teamId);
  const legacyGuaranteeScope = guaranteeAccess.allowed ? relatedScope(guaranteeAccess.subject, "guarantee.case.read", guaranteeCases.ownerId, guaranteeCases.teamId) : undefined;
  const [taskRows, guaranteeRows, estimateRows, activityRows, attachmentRows, conditionRows, legacyGuaranteeRows] = await Promise.all([
    taskScope ? getDb().select().from(tasks).where(and(eq(tasks.buildingId, buildingId), taskScope)).orderBy(desc(tasks.updatedAt), desc(tasks.id)).limit(50) : [],
    listBuildingDepositItems(buildingId),
    estimateScope ? getDb().select().from(priceEstimates).where(and(eq(priceEstimates.buildingId, buildingId), estimateScope)).orderBy(desc(priceEstimates.updatedAt)).limit(50) : [],
    activityScope ? getDb().select().from(activityEvents).where(and(eq(activityEvents.buildingId, buildingId), activityScope)).orderBy(desc(activityEvents.occurredAt)).limit(100) : [],
    getDb().select({ id: attachments.id, fileName: attachments.fileName, mediaType: attachments.mediaType, provider: attachments.provider,
      status: attachments.status, createdAt: attachments.createdAt }).from(attachments)
      .where(and(eq(attachments.entityId, buildingId), eq(attachments.entityType, "building"))).orderBy(desc(attachments.createdAt)).limit(50),
    getDb().select().from(buildingConditionVersions).where(eq(buildingConditionVersions.buildingId, buildingId)).orderBy(desc(buildingConditionVersions.version)).limit(1),
    legacyGuaranteeScope ? getDb().select().from(guaranteeCases).where(and(eq(guaranteeCases.buildingId, buildingId), legacyGuaranteeScope)).orderBy(desc(guaranteeCases.updatedAt)).limit(50) : [],
  ]);
  const imported = conditionRows[0]?.conditions && typeof conditionRows[0].conditions === "object" ? conditionRows[0].conditions as Record<string, unknown> : {};
  const importedLat = Number(imported.lat), importedLng = Number(imported.lng);
  const legacyLat = Number.isFinite(importedLat) && importedLat >= -90 && importedLat <= 90 ? importedLat : null;
  const legacyLng = Number.isFinite(importedLng) && importedLng >= -180 && importedLng <= 180 ? importedLng : null;
  const latitude = building.latitude === null ? legacyLat : Number(building.latitude);
  const longitude = building.longitude === null ? legacyLng : Number(building.longitude);
  return {
    building,
    canDelete: canDeleteBuilding(access, building.ownerTeamId),
    canCreateEstimate: isAuthorized(access.subject, "pricing.estimate.create", { ownerId: access.userId, teamId: building.ownerTeamId }),
    canManagePricingPolicy: Boolean(access.subject?.isPlatformAdmin),
    location: { latitude, longitude, accuracy: building.locationAccuracy === null ? null : Number(building.locationAccuracy),
      source: building.locationSource ?? (latitude !== null && longitude !== null ? "import" : null), verified: building.locationVerified,
      address: building.address ?? String(imported.address ?? ""), subdistrict: building.subdistrict ?? String(imported.subdistrict ?? ""),
      district: building.district ?? String(imported.district ?? ""), province: building.province ?? String(imported.province ?? ""),
      postcode: building.postcode ?? String(imported.postcode ?? ""), placeId: building.longdoPlaceId,
      canUpdate: isAuthorized(access.subject, "building.record.update", { teamId: building.ownerTeamId }) },
    tasks: taskRows.filter(row => isAuthorized(access.subject, "work.task.read", { ownerId: row.ownerId, teamId: row.teamId })),
    guarantees: guaranteeRows,
    legacyGuarantees: legacyGuaranteeRows,
    estimates: estimateRows.filter(row => isAuthorized(access.subject, "pricing.estimate.read", { ownerId: row.ownerId, teamId: row.teamId })),
    activities: activityRows.filter(row => isAuthorized(access.subject, "activity.event.read", { ownerId: row.ownerId, teamId: row.teamId })),
    attachments: isAuthorized(access.subject, "building.attachment.read", { teamId: building.ownerTeamId }) ? attachmentRows : [],
  };
}

