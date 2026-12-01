import { boolean, check, date, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
};

/** Module lifecycle overrides created by migration 0036. */
export const coreModuleSettings = pgTable("core_module_settings", {
  moduleId: text("module_id").primaryKey(),
  enabled: boolean("enabled").notNull(),
  version: integer("version").notNull().default(1),
  changedBy: uuid("changed_by").references(() => profiles.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  check("core_module_settings_module_id_check", sql`${t.moduleId} ~ '^[a-z][a-z0-9-]*$'`),
  check("core_module_settings_version_check", sql`${t.version} > 0`),
]);

// Exclusion constraints, FORCE RLS, calendar projection and report view live in 0024.
export const carBookingCars = pgTable("car_booking_cars", {
  id: uuid("id").defaultRandom().primaryKey(), legacyId: integer("legacy_id"),
  licensePlate: text("license_plate").notNull(), parkingFloor: text("parking_floor"),
  latestMileage: numeric("latest_mileage").notNull().default("0"), isActive: boolean("is_active").notNull().default(true), ...timestamps,
}, t => [uniqueIndex("car_booking_cars_license_plate_key").on(t.licensePlate), uniqueIndex("car_booking_cars_legacy_id_key").on(t.legacyId)]);

export const carBookingBookings = pgTable("car_booking_bookings", {
  id: uuid("id").defaultRandom().primaryKey(), legacyId: text("legacy_id"),
  userId: uuid("user_id").notNull().references(() => profiles.id, { onDelete: "restrict" }), employeeName: text("employee_name").notNull(),
  carId: uuid("car_id").notNull().references(() => carBookingCars.id, { onDelete: "restrict" }), destination: text("destination").notNull(),
  startTime: timestamp("start_time", { withTimezone: true }).notNull(), endTime: timestamp("end_time", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("booked"), startMileage: numeric("start_mileage").notNull(),
  actualReturnTime: timestamp("actual_return_time", { withTimezone: true }), mileageOnReturn: numeric("mileage_on_return"),
  parkingFloor: text("parking_floor"), refueled: boolean("refueled").notNull().default(false),
  fuelMileage: numeric("fuel_mileage"), fuelLiters: numeric("fuel_liters"), fuelAmount: numeric("fuel_amount"),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }), cancelledBy: uuid("cancelled_by").references(() => profiles.id), ...timestamps,
}, t => [uniqueIndex("car_booking_bookings_legacy_id_key").on(t.legacyId), index("car_booking_car_start_idx").on(t.carId, t.startTime),
  index("car_booking_user_status_idx").on(t.userId, t.status), index("car_booking_status_start_idx").on(t.status, t.startTime), index("car_booking_start_idx").on(t.startTime)]);

export const carBookingLogs = pgTable("car_booking_logs", {
  id: uuid("id").defaultRandom().primaryKey(), legacyId: text("legacy_id"),
  bookingId: uuid("booking_id").notNull().references(() => carBookingBookings.id, { onDelete: "restrict" }),
  logTime: timestamp("log_time", { withTimezone: true }).notNull(), logType: text("log_type").notNull(), location: text("location").notNull(),
  mileage: numeric("mileage").notNull(), refueled: boolean("refueled").notNull().default(false), fuelLiters: numeric("fuel_liters"), fuelAmount: numeric("fuel_amount"),
  note: text("note").notNull().default(""), gpsLatitude: numeric("gps_latitude", { precision: 10, scale: 7 }),
  gpsLongitude: numeric("gps_longitude", { precision: 10, scale: 7 }), gpsAccuracyMeters: numeric("gps_accuracy_meters"),
  createdBy: uuid("created_by").notNull().references(() => profiles.id), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [uniqueIndex("car_booking_logs_legacy_id_key").on(t.legacyId), index("car_booking_log_booking_idx").on(t.bookingId, t.logTime, t.id)]);

export const carBookingSettings = pgTable("car_booking_settings", {
  id: integer("id").primaryKey(),
  parkingFloors: text("parking_floors").array().notNull(),
  acceptNewBookings: boolean("accept_new_bookings").notNull().default(true),
  version: integer("version").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [check("car_booking_settings_singleton_check", sql`${t.id} = 1`)]);

export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey(), employeeCode: text("employee_code"), email: text("email").notNull(),
  displayName: text("display_name"), positionId: uuid("position_id"), status: text("status").notNull().default("active"), ...timestamps,
}, (t) => [uniqueIndex("profiles_employee_code_idx").on(t.employeeCode), check("profiles_status_check", sql`${t.status} in ('active', 'inactive')`)]);

export const localCredentials = pgTable("local_credentials", {
  userId: uuid("user_id").primaryKey().references(() => profiles.id, { onDelete: "cascade" }),
  passwordHash: text("password_hash").notNull(), failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }), passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }).defaultNow().notNull(),
  mustChangePassword: boolean("must_change_password").notNull().default(false), ...timestamps,
}, (t) => [check("local_credentials_failed_attempts_check", sql`${t.failedAttempts} >= 0`)]);

export const passwordHistory = pgTable("password_history", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("password_history_user_idx").on(t.userId, t.createdAt)]);

export const authSessions = pgTable("auth_sessions", {
  id: uuid("id").defaultRandom().primaryKey(), userId: uuid("user_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(), ipAddress: text("ip_address"), userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }), revokedReason: text("revoked_reason"),
}, (t) => [uniqueIndex("auth_sessions_token_hash_idx").on(t.tokenHash), index("auth_sessions_user_idx").on(t.userId, t.expiresAt),
  index("auth_sessions_active_user_idx").on(t.userId).where(sql`${t.revokedAt} is null`),
  index("auth_sessions_revoked_at_idx").on(t.revokedAt).where(sql`${t.revokedAt} is not null`),
  check("auth_sessions_revocation_check", sql`(${t.revokedAt} is null and ${t.revokedReason} is null) or (${t.revokedAt} is not null and ${t.revokedReason} is not null and ${t.revokedReason} in ('superseded', 'admin_revoked', 'password_changed'))`),
]);

export const authRateLimits = pgTable("auth_rate_limits", {
  id: uuid("id").defaultRandom().primaryKey(), subjectType: text("subject_type").notNull(), subjectKey: text("subject_key").notNull(),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(), attempts: integer("attempts").notNull().default(0),
  blockedUntil: timestamp("blocked_until", { withTimezone: true }), updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("auth_rate_limits_subject_idx").on(t.subjectType, t.subjectKey), check("auth_rate_limits_type_check", sql`${t.subjectType} in ('email', 'ip')`), check("auth_rate_limits_attempts_check", sql`${t.attempts} >= 0`)]);

export const positions = pgTable("positions", {
  id: uuid("id").defaultRandom().primaryKey(), code: text("code").notNull(), name: text("name").notNull(),
  roleId: uuid("role_id").notNull(), scopeType: text("scope_type").notNull().default("OWN"), isActive: boolean("is_active").notNull().default(true), ...timestamps,
}, (t) => [uniqueIndex("positions_code_idx").on(t.code), check("positions_scope_check", sql`${t.scopeType} in ('OWN','TEAM','SELECTED_TEAMS','ALL')`)]);

export const teams = pgTable("teams", {
  id: uuid("id").defaultRandom().primaryKey(), code: text("code").notNull(), name: text("name").notNull(),
  isActive: boolean("is_active").notNull().default(true), ...timestamps,
}, (t) => [uniqueIndex("teams_code_idx").on(t.code)]);

export const userTeams = pgTable("user_teams", {
  userId: uuid("user_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  teamId: uuid("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
  isPrimary: boolean("is_primary").notNull().default(false), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.teamId] })]);

/** Explicit team list for positions whose scope is SELECTED_TEAMS; other scopes keep this table empty. */
export const positionSelectedTeams = pgTable("position_selected_teams", {
  positionId: uuid("position_id").notNull().references(() => positions.id, { onDelete: "cascade" }),
  teamId: uuid("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.positionId, t.teamId] })]);

export const roles = pgTable("roles", {
  id: uuid("id").defaultRandom().primaryKey(), code: text("code").notNull(), name: text("name").notNull(),
  description: text("description"), isSystem: boolean("is_system").notNull().default(false), ...timestamps,
}, (t) => [uniqueIndex("roles_code_idx").on(t.code)]);

export const permissions = pgTable("permissions", {
  code: text("code").primaryKey(), moduleId: text("module_id").notNull(), resource: text("resource").notNull(),
  action: text("action").notNull(), description: text("description"), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("permissions_parts_idx").on(t.moduleId, t.resource, t.action)]);

export const rolePermissions = pgTable("role_permissions", {
  roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
  permissionCode: text("permission_code").notNull().references(() => permissions.code, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.roleId, t.permissionCode] })]);

export const userRoleAssignments = pgTable("user_role_assignments", {
  id: uuid("id").defaultRandom().primaryKey(), userId: uuid("user_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
  teamId: uuid("team_id").references(() => teams.id, { onDelete: "cascade" }),
  source: text("source").notNull().default("position"),
  validFrom: timestamp("valid_from", { withTimezone: true }).defaultNow().notNull(), validUntil: timestamp("valid_until", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("user_role_assignments_user_idx").on(t.userId),
  check("user_role_assignments_source_check", sql`${t.source} in ('position', 'access_request', 'manual')`)]);

export const dataScopeGrants = pgTable("data_scope_grants", {
  id: uuid("id").defaultRandom().primaryKey(), assignmentId: uuid("assignment_id").notNull().references(() => userRoleAssignments.id, { onDelete: "cascade" }),
  permissionCode: text("permission_code").references(() => permissions.code, { onDelete: "cascade" }), scopeType: text("scope_type").notNull(),
  selectedTeamId: uuid("selected_team_id").references(() => teams.id, { onDelete: "cascade" }), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("data_scope_grants_assignment_idx").on(t.assignmentId), check("data_scope_grants_type_check", sql`${t.scopeType} in ('OWN', 'TEAM', 'SELECTED_TEAMS', 'ALL')`), check("data_scope_grants_selected_team_check", sql`(${t.scopeType} = 'SELECTED_TEAMS') = (${t.selectedTeamId} is not null)`)]);

/** A user's self-service ask for module access; the decision and grant are recorded together. */
export const accessRequests = pgTable("access_requests", {
  id: uuid("id").defaultRandom().primaryKey(), requesterId: uuid("requester_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  moduleId: text("module_id").notNull(), reason: text("reason").notNull(), status: text("status").notNull().default("pending"),
  decidedBy: uuid("decided_by").references(() => profiles.id, { onDelete: "set null" }), decidedAt: timestamp("decided_at", { withTimezone: true }),
  decisionNote: text("decision_note"), grantedRoleId: uuid("granted_role_id").references(() => roles.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("access_requests_queue_idx").on(t.status, t.createdAt),
  uniqueIndex("access_requests_one_pending_idx").on(t.requesterId, t.moduleId).where(sql`${t.status} = 'pending'`),
  check("access_requests_status_check", sql`${t.status} in ('pending', 'approved', 'rejected')`)]);

// Temporary read compatibility for the original shell. New grants use normalized RBAC above.
export const userRoles = pgTable("user_roles", {
  id: uuid("id").defaultRandom().primaryKey(), userId: uuid("user_id").notNull(), moduleId: text("module_id").notNull(),
  role: text("role").notNull(), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("user_roles_user_module_idx").on(t.userId, t.moduleId)]);

export const buildings = pgTable("buildings", {
  id: uuid("id").defaultRandom().primaryKey(), code: text("code").notNull(), nameTh: text("name_th").notNull(), nameEn: text("name_en"),
  status: text("status").notNull().default("active"), searchText: text("search_text").notNull(), ownerTeamId: uuid("owner_team_id").references(() => teams.id, { onDelete: "set null" }),
  latitude: numeric("latitude", { precision: 10, scale: 7 }), longitude: numeric("longitude", { precision: 11, scale: 7 }),
  locationAccuracy: numeric("location_accuracy", { precision: 10, scale: 2 }), locationSource: text("location_source"),
  locationVerified: boolean("location_verified").notNull().default(false), locationVerifiedAt: timestamp("location_verified_at", { withTimezone: true }),
  locationVerifiedBy: uuid("location_verified_by").references(() => profiles.id, { onDelete: "set null" }),
  locationUpdatedAt: timestamp("location_updated_at", { withTimezone: true }), address: text("address"), subdistrict: text("subdistrict"),
  district: text("district"), province: text("province"), postcode: text("postcode"), longdoPlaceId: text("longdo_place_id"),
  version: integer("version").notNull().default(1), ...timestamps,
}, (t) => [uniqueIndex("buildings_code_idx").on(t.code), index("buildings_search_idx").on(t.searchText),
  index("buildings_location_idx").on(t.latitude, t.longitude),
  check("buildings_location_coordinate_check", sql`(${t.latitude} is null and ${t.longitude} is null) or (${t.latitude} between -90 and 90 and ${t.longitude} between -180 and 180)`),
  check("buildings_location_accuracy_check", sql`${t.locationAccuracy} is null or ${t.locationAccuracy} >= 0`),
  check("buildings_location_source_check", sql`${t.locationSource} is null or ${t.locationSource} in ('gps','manual_pin','search','import')`),
  check("buildings_location_verification_check", sql`not ${t.locationVerified} or (${t.latitude} is not null and ${t.longitude} is not null and ${t.locationVerifiedAt} is not null and ${t.locationVerifiedBy} is not null)`),
  check("buildings_status_check", sql`${t.status} in ('active', 'inactive', 'merged')`), check("buildings_version_check", sql`${t.version} > 0`)]);

export const buildingAliases = pgTable("building_aliases", {
  id: uuid("id").defaultRandom().primaryKey(), buildingId: uuid("building_id").notNull().references(() => buildings.id, { onDelete: "cascade" }),
  normalizedAlias: text("normalized_alias").notNull(), displayAlias: text("display_alias").notNull(), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("building_aliases_normalized_idx").on(t.normalizedAlias)]);

export const buildingSourceMappings = pgTable("building_source_mappings", {
  id: uuid("id").defaultRandom().primaryKey(), buildingId: uuid("building_id").notNull().references(() => buildings.id, { onDelete: "restrict" }),
  sourceSystem: text("source_system").notNull(), sourceId: text("source_id").notNull(), rawName: text("raw_name"), verifiedAt: timestamp("verified_at", { withTimezone: true }),
  verifiedBy: uuid("verified_by").references(() => profiles.id, { onDelete: "set null" }), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("building_source_mappings_source_idx").on(t.sourceSystem, t.sourceId)]);

export const buildingContacts = pgTable("building_contacts", {
  id: uuid("id").defaultRandom().primaryKey(), buildingId: uuid("building_id").notNull().references(() => buildings.id, { onDelete: "cascade" }),
  name: text("name").notNull(), contactType: text("contact_type").notNull(), value: text("value").notNull(), isPrimary: boolean("is_primary").notNull().default(false), ...timestamps,
}, (t) => [index("building_contacts_building_idx").on(t.buildingId)]);

export const buildingConditionVersions = pgTable("building_condition_versions", {
  id: uuid("id").defaultRandom().primaryKey(), buildingId: uuid("building_id").notNull().references(() => buildings.id, { onDelete: "restrict" }),
  version: integer("version").notNull(), effectiveFrom: timestamp("effective_from", { withTimezone: true }).notNull(), effectiveUntil: timestamp("effective_until", { withTimezone: true }),
  conditions: jsonb("conditions").$type<Record<string, unknown>>().notNull(), reason: text("reason").notNull(), createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("building_condition_versions_idx").on(t.buildingId, t.version), check("building_condition_versions_positive_check", sql`${t.version} > 0`)]);

export const buildingConditionFees = pgTable("building_condition_fees", {
  id: uuid("id").defaultRandom().primaryKey(), conditionVersionId: uuid("condition_version_id").notNull().references(() => buildingConditionVersions.id, { onDelete: "cascade" }),
  sourceKey: text("source_key").notNull(), label: text("label").notNull(), category: text("category").notNull(), costType: text("cost_type").notNull(),
  calculationType: text("calculation_type").notNull().default("fixed"), amount: numeric("amount", { precision: 18, scale: 2 }),
  rate: numeric("rate", { precision: 18, scale: 4 }), unit: text("unit").notNull().default("ครั้ง"), revenuePeriod: text("revenue_period"),
  payable: boolean("payable").notNull().default(true), note: text("note"), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("building_condition_fees_source_idx").on(t.conditionVersionId, t.sourceKey),
  index("building_condition_fees_type_idx").on(t.costType, t.category),
  check("building_condition_fees_cost_type_check", sql`${t.costType} in ('CAPEX','OPEX','DEPOSIT','UNCLASSIFIED')`),
  check("building_condition_fees_calculation_check", sql`${t.calculationType} in ('fixed','revenue_share')`),
  check("building_condition_fees_nonnegative_check", sql`(${t.amount} is null or ${t.amount} >= 0) and (${t.rate} is null or ${t.rate} >= 0)`)]);

export const attachments = pgTable("attachments", {
  id: uuid("id").defaultRandom().primaryKey(), moduleId: text("module_id").notNull(), entityType: text("entity_type").notNull(), entityId: uuid("entity_id").notNull(),
  provider: text("provider").notNull(), storageKey: text("storage_key").notNull(), fileName: text("file_name").notNull(), mediaType: text("media_type").notNull(),
  sizeBytes: numeric("size_bytes", { precision: 20, scale: 0 }).notNull(), checksumSha256: text("checksum_sha256").notNull(), status: text("status").notNull().default("active"),
  uploadedBy: uuid("uploaded_by").references(() => profiles.id, { onDelete: "set null" }), ...timestamps,
}, (t) => [uniqueIndex("attachments_provider_key_idx").on(t.provider, t.storageKey), index("attachments_owner_idx").on(t.moduleId, t.entityType, t.entityId), check("attachments_provider_check", sql`${t.provider} in ('nas', 'sharepoint', 'local')`), check("attachments_status_check", sql`${t.status} in ('active', 'quarantined', 'deleted')`), check("attachments_size_check", sql`${t.sizeBytes} >= 0`)]);

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").defaultRandom().primaryKey(), actorId: uuid("actor_id"), moduleId: text("module_id").notNull(), action: text("action").notNull(),
  entityType: text("entity_type").notNull(), entityId: text("entity_id"), requestId: text("request_id").notNull(),
  before: jsonb("before").$type<Record<string, unknown> | null>(), after: jsonb("after").$type<Record<string, unknown> | null>(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}), sequence: integer("sequence"), prevHash: text("prev_hash"), hash: text("hash"), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("audit_logs_entity_idx").on(t.entityType, t.entityId, t.createdAt), uniqueIndex("audit_logs_sequence_idx").on(t.sequence)]);

export const pendingAuditLogs = pgTable("pending_audit_logs", {
  id: uuid("id").defaultRandom().primaryKey(), actorId: uuid("actor_id"), moduleId: text("module_id").notNull(), action: text("action").notNull(),
  entityType: text("entity_type").notNull(), entityId: text("entity_id"), requestId: text("request_id").notNull(),
  before: jsonb("before").$type<Record<string, unknown> | null>(), after: jsonb("after").$type<Record<string, unknown> | null>(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}), lastError: text("last_error").notNull(),
  attemptCount: integer("attempt_count").notNull().default(0), availableAt: timestamp("available_at", { withTimezone: true }).defaultNow().notNull(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("pending_audit_logs_pending_idx").on(t.resolvedAt, t.availableAt), index("pending_audit_logs_request_idx").on(t.requestId),
  uniqueIndex("pending_audit_logs_open_request_idx").on(t.requestId).where(sql`${t.resolvedAt} is null`)]);

export const activityEvents = pgTable("activity_events", {
  id: uuid("id").defaultRandom().primaryKey(), eventType: text("event_type").notNull(), eventVersion: integer("event_version").notNull(), actorId: uuid("actor_id"), ownerId: uuid("owner_id"),
  teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }), moduleId: text("module_id").notNull(), entityType: text("entity_type").notNull(), entityId: uuid("entity_id").notNull(),
  buildingId: uuid("building_id").references(() => buildings.id, { onDelete: "set null" }), projectId: uuid("project_id"), correctionOfEventId: uuid("correction_of_event_id"),
  kpiEligible: boolean("kpi_eligible").notNull().default(false), occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  sourceSystem: text("source_system").notNull(), sourceEventId: text("source_event_id").notNull(), correlationId: text("correlation_id").notNull(), payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("activity_events_source_idx").on(t.sourceSystem, t.sourceEventId), index("activity_events_timeline_idx").on(t.occurredAt, t.id), index("activity_events_owner_idx").on(t.ownerId, t.occurredAt), check("activity_events_version_check", sql`${t.eventVersion} > 0`)]);

export const outboxMessages = pgTable("outbox_messages", {
  id: uuid("id").defaultRandom().primaryKey(), topic: text("topic").notNull(), idempotencyKey: text("idempotency_key").notNull(), aggregateType: text("aggregate_type").notNull(), aggregateId: uuid("aggregate_id").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(), availableAt: timestamp("available_at", { withTimezone: true }).defaultNow().notNull(), publishedAt: timestamp("published_at", { withTimezone: true }),
  attemptCount: integer("attempt_count").notNull().default(0), lastError: text("last_error"), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("outbox_messages_idempotency_idx").on(t.idempotencyKey), index("outbox_messages_pending_idx").on(t.publishedAt, t.availableAt), check("outbox_messages_attempt_count_check", sql`${t.attemptCount} >= 0`)]);

export const notifications = pgTable("notifications", {
  id: uuid("id").defaultRandom().primaryKey(), recipientId: uuid("recipient_id").notNull().references(() => profiles.id, { onDelete: "cascade" }), type: text("type").notNull(),
  title: text("title").notNull(), body: text("body"), href: text("href"), priority: text("priority").notNull().default("normal"), deduplicationKey: text("deduplication_key"),
  readAt: timestamp("read_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("notifications_dedupe_idx").on(t.recipientId, t.deduplicationKey), index("notifications_inbox_idx").on(t.recipientId, t.readAt, t.createdAt), check("notifications_priority_check", sql`${t.priority} in ('low', 'normal', 'high', 'urgent')`)]);

export const projects = pgTable("projects", {
  id: uuid("id").defaultRandom().primaryKey(), code: text("code").notNull(), name: text("name").notNull(),
  buildingId: uuid("building_id").references(() => buildings.id, { onDelete: "set null" }), ownerTeamId: uuid("owner_team_id").references(() => teams.id, { onDelete: "set null" }),
  status: text("status").notNull().default("active"), ...timestamps,
}, (t) => [uniqueIndex("projects_code_idx").on(t.code), check("projects_status_check", sql`${t.status} in ('active', 'completed', 'cancelled')`)]);

export const tasks = pgTable("tasks", {
  id: uuid("id").defaultRandom().primaryKey(), projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }), buildingId: uuid("building_id").references(() => buildings.id, { onDelete: "set null" }),
  ownerId: uuid("owner_id").notNull().references(() => profiles.id, { onDelete: "restrict" }), teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  title: text("title").notNull(), description: text("description"), status: text("status").notNull().default("queued"), priority: text("priority").notNull().default("normal"),
  jobCode: text("job_code"), mainKpi: text("main_kpi"), subKpi: text("sub_kpi"), note: text("note"),
  sourceKind: text("source_kind").notNull().default("legacy"),
  workType: text("work_type"), extraData: jsonb("extra_data").$type<Record<string, unknown>>().notNull().default({}),
  slaRuleVersionId: uuid("sla_rule_version_id"), holdData: jsonb("hold_data").$type<Record<string, unknown>>().notNull().default({}),
  kpiWeight: numeric("kpi_weight", { precision: 18, scale: 6 }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }), deletedBy: uuid("deleted_by").references(() => profiles.id, { onDelete: "restrict" }),
  dueAt: timestamp("due_at", { withTimezone: true }), completedAt: timestamp("completed_at", { withTimezone: true }), version: integer("version").notNull().default(1), ...timestamps,
}, (t) => [index("tasks_my_work_idx").on(t.ownerId, t.status, t.dueAt), index("tasks_team_idx").on(t.teamId, t.status, t.dueAt), check("tasks_status_check", sql`${t.status} in ('queued', 'in_progress', 'blocked', 'completed', 'cancelled')`), check("tasks_priority_check", sql`${t.priority} in ('low', 'normal', 'high', 'urgent')`), check("tasks_version_check", sql`${t.version} > 0`)]);

export const taskTransitions = pgTable("task_transitions", {
  id: uuid("id").defaultRandom().primaryKey(), taskId: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "restrict" }),
  fromStatus: text("from_status").notNull(), toStatus: text("to_status").notNull(), reason: text("reason"), actorId: uuid("actor_id").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  idempotencyKey: text("idempotency_key").notNull(), occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("task_transitions_idempotency_idx").on(t.idempotencyKey), index("task_transitions_task_idx").on(t.taskId, t.occurredAt)]);

export const taskNotes = pgTable("task_notes", {
  id: uuid("id").defaultRandom().primaryKey(), taskId: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "restrict" }),
  authorId: uuid("author_id").notNull().references(() => profiles.id, { onDelete: "restrict" }), body: text("body").notNull(),
  createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }), updatedBy: uuid("updated_by").notNull().references(() => profiles.id, { onDelete: "restrict" }), ...timestamps,
}, (t) => [index("task_notes_task_idx").on(t.taskId, t.createdAt)]);

export const workMutationReceipts = pgTable("work_mutation_receipts", {
  idempotencyKey: text("idempotency_key").primaryKey(), taskId: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "restrict" }),
  actorId: uuid("actor_id").notNull().references(() => profiles.id, { onDelete: "restrict" }), fingerprint: text("fingerprint").notNull(),
  resultVersion: integer("result_version").notNull(), createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by").notNull().references(() => profiles.id, { onDelete: "restrict" }), ...timestamps,
});

export const manualWorkEntries = pgTable("manual_work_entries", {
  id: uuid("id").defaultRandom().primaryKey(), ownerId: uuid("owner_id").notNull().references(() => profiles.id, { onDelete: "restrict" }), teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  buildingId: uuid("building_id").references(() => buildings.id, { onDelete: "set null" }), projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  title: text("title").notNull(), description: text("description").notNull(), reason: text("reason").notNull(), occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  idempotencyKey: text("idempotency_key").notNull(), status: text("status").notNull().default("recorded"), createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  ...timestamps,
}, (t) => [uniqueIndex("manual_work_entries_idempotency_idx").on(t.idempotencyKey), index("manual_work_entries_owner_idx").on(t.ownerId, t.occurredAt), check("manual_work_entries_status_check", sql`${t.status} in ('recorded', 'voided')`)]);

export const kpiMetrics = pgTable("kpi_metrics", {
  id: uuid("id").defaultRandom().primaryKey(), code: text("code").notNull(), name: text("name").notNull(), unit: text("unit").notNull(),
  direction: text("direction").notNull().default("higher_is_better"), isActive: boolean("is_active").notNull().default(true), ...timestamps,
}, (t) => [uniqueIndex("kpi_metrics_code_idx").on(t.code), check("kpi_metrics_direction_check", sql`${t.direction} in ('higher_is_better', 'lower_is_better')`)]);

export const kpiRuleVersions = pgTable("kpi_rule_versions", {
  id: uuid("id").defaultRandom().primaryKey(), metricId: uuid("metric_id").notNull().references(() => kpiMetrics.id, { onDelete: "restrict" }), version: integer("version").notNull(),
  eventType: text("event_type").notNull(), status: text("status").notNull().default("draft"), effectiveFrom: timestamp("effective_from", { withTimezone: true }).notNull(), effectiveUntil: timestamp("effective_until", { withTimezone: true }),
  calculationVersion: integer("calculation_version").notNull().default(1), rule: jsonb("rule").$type<Record<string, unknown>>().notNull(), createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }), ...timestamps,
}, (t) => [uniqueIndex("kpi_rule_versions_metric_version_idx").on(t.metricId, t.version), index("kpi_rule_versions_event_idx").on(t.eventType, t.status, t.effectiveFrom), check("kpi_rule_versions_status_check", sql`${t.status} in ('draft', 'active', 'retired')`), check("kpi_rule_versions_positive_check", sql`${t.version} > 0 and ${t.calculationVersion} > 0`)]);

export const kpiTargets = pgTable("kpi_targets", {
  id: uuid("id").defaultRandom().primaryKey(), metricId: uuid("metric_id").notNull().references(() => kpiMetrics.id, { onDelete: "restrict" }),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }), teamId: uuid("team_id").references(() => teams.id, { onDelete: "cascade" }),
  periodStart: timestamp("period_start", { withTimezone: true }).notNull(), periodEnd: timestamp("period_end", { withTimezone: true }).notNull(), targetValue: numeric("target_value", { precision: 24, scale: 6 }).notNull(),
  createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }), ...timestamps,
}, (t) => [index("kpi_targets_period_idx").on(t.periodStart, t.periodEnd), check("kpi_targets_owner_check", sql`num_nonnulls(${t.userId}, ${t.teamId}) = 1`), check("kpi_targets_period_check", sql`${t.periodEnd} > ${t.periodStart}`)]);

export const kpiFacts = pgTable("kpi_facts", {
  id: uuid("id").defaultRandom().primaryKey(), activityEventId: uuid("activity_event_id").notNull().references(() => activityEvents.id, { onDelete: "restrict" }),
  ruleVersionId: uuid("rule_version_id").notNull().references(() => kpiRuleVersions.id, { onDelete: "restrict" }), metricId: uuid("metric_id").notNull().references(() => kpiMetrics.id, { onDelete: "restrict" }),
  ownerId: uuid("owner_id").notNull().references(() => profiles.id, { onDelete: "restrict" }), teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  value: numeric("value", { precision: 24, scale: 6 }).notNull(), calculationVersion: integer("calculation_version").notNull(), trace: jsonb("trace").$type<Record<string, unknown>>().notNull(),
  status: text("status").notNull().default("applied"), occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("kpi_facts_replay_idx").on(t.activityEventId, t.ruleVersionId, t.calculationVersion), index("kpi_facts_owner_period_idx").on(t.ownerId, t.occurredAt), check("kpi_facts_status_check", sql`${t.status} in ('applied', 'reversed')`)]);

export const kpiAdjustments = pgTable("kpi_adjustments", {
  id: uuid("id").defaultRandom().primaryKey(), factId: uuid("fact_id").notNull().references(() => kpiFacts.id, { onDelete: "restrict" }),
  requestedBy: uuid("requested_by").notNull().references(() => profiles.id, { onDelete: "restrict" }), approvedBy: uuid("approved_by").references(() => profiles.id, { onDelete: "restrict" }),
  reason: text("reason").notNull(), oldValue: numeric("old_value", { precision: 24, scale: 6 }).notNull(), newValue: numeric("new_value", { precision: 24, scale: 6 }).notNull(),
  status: text("status").notNull().default("pending"), decidedAt: timestamp("decided_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("kpi_adjustments_status_idx").on(t.status, t.createdAt), check("kpi_adjustments_status_check", sql`${t.status} in ('pending', 'approved', 'rejected')`), check("kpi_adjustments_separation_check", sql`${t.approvedBy} is null or ${t.approvedBy} <> ${t.requestedBy}`)]);

export const kpiCalculationRuns = pgTable("kpi_calculation_runs", {
  id: uuid("id").defaultRandom().primaryKey(), calculationVersion: integer("calculation_version").notNull(), startedAt: timestamp("started_at", { withTimezone: true }).notNull(), finishedAt: timestamp("finished_at", { withTimezone: true }),
  eventCount: integer("event_count").notNull().default(0), factCount: integer("fact_count").notNull().default(0), errorCount: integer("error_count").notNull().default(0), traceId: text("trace_id").notNull(), status: text("status").notNull().default("running"), errors: jsonb("errors").$type<Record<string, unknown>[]>().notNull().default([]),
}, (t) => [uniqueIndex("kpi_calculation_runs_trace_idx").on(t.traceId), check("kpi_calculation_runs_status_check", sql`${t.status} in ('running', 'completed', 'failed')`)]);

export const kpiEventJobs = pgTable("kpi_event_jobs", {
  id: uuid("id").defaultRandom().primaryKey(),
  outboxMessageId: uuid("outbox_message_id").notNull().references(() => outboxMessages.id, { onDelete: "restrict" }),
  activityEventId: uuid("activity_event_id").notNull().references(() => activityEvents.id, { onDelete: "restrict" }),
  status: text("status").notNull().default("pending"), attemptCount: integer("attempt_count").notNull().default(0),
  availableAt: timestamp("available_at", { withTimezone: true }).defaultNow().notNull(), lastError: text("last_error"),
  completedAt: timestamp("completed_at", { withTimezone: true }), ...timestamps,
}, t => [uniqueIndex("kpi_event_jobs_outbox_idx").on(t.outboxMessageId), uniqueIndex("kpi_event_jobs_event_idx").on(t.activityEventId),
  index("kpi_event_jobs_pending_idx").on(t.status, t.availableAt), check("kpi_event_jobs_status_check", sql`${t.status} in ('pending','failed','completed')`), check("kpi_event_jobs_attempt_count_check", sql`${t.attemptCount} >= 0`)]);

export const kpiScoreSnapshots = pgTable("kpi_score_snapshots", {
  id: uuid("id").defaultRandom().primaryKey(), ownerId: uuid("owner_id").notNull().references(() => profiles.id, { onDelete: "restrict" }), teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  metricId: uuid("metric_id").notNull().references(() => kpiMetrics.id, { onDelete: "restrict" }), periodStart: timestamp("period_start", { withTimezone: true }).notNull(), periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
  score: numeric("score", { precision: 24, scale: 6 }).notNull(), factCount: integer("fact_count").notNull(), calculationVersion: integer("calculation_version").notNull(), calculatedAt: timestamp("calculated_at", { withTimezone: true }).notNull(),
}, (t) => [uniqueIndex("kpi_score_snapshots_version_idx").on(t.ownerId, t.metricId, t.periodStart, t.periodEnd, t.calculationVersion)]);

export const guaranteeCases = pgTable("guarantee_cases", {
  id: uuid("id").defaultRandom().primaryKey(), caseNumber: text("case_number").notNull(), buildingId: uuid("building_id").notNull().references(() => buildings.id, { onDelete: "restrict" }),
  ownerId: uuid("owner_id").notNull().references(() => profiles.id, { onDelete: "restrict" }), teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  status: text("status").notNull().default("draft"), expectedDeposit: numeric("expected_deposit", { precision: 18, scale: 2 }).notNull().default("0"),
  version: integer("version").notNull().default(1), openedAt: timestamp("opened_at", { withTimezone: true }).defaultNow().notNull(), closedAt: timestamp("closed_at", { withTimezone: true }), ...timestamps,
}, (t) => [uniqueIndex("guarantee_cases_number_idx").on(t.caseNumber), index("guarantee_cases_queue_idx").on(t.teamId, t.status, t.updatedAt), check("guarantee_cases_status_check", sql`${t.status} in ('draft','evidence_pending','submitted','finance_review','transfer_pending','partially_refunded','refunded','cancelled')`), check("guarantee_cases_amount_check", sql`${t.expectedDeposit} >= 0`), check("guarantee_cases_version_check", sql`${t.version} > 0`)]);

export const guaranteeDeposits = pgTable("guarantee_deposits", {
  id: uuid("id").defaultRandom().primaryKey(), caseId: uuid("case_id").notNull().references(() => guaranteeCases.id, { onDelete: "restrict" }),
  amount: numeric("amount", { precision: 18, scale: 2 }).notNull(), paidAt: timestamp("paid_at", { withTimezone: true }).notNull(), reference: text("reference").notNull(),
  recordedBy: uuid("recorded_by").notNull().references(() => profiles.id, { onDelete: "restrict" }), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("guarantee_deposits_reference_idx").on(t.reference), index("guarantee_deposits_case_idx").on(t.caseId), check("guarantee_deposits_amount_check", sql`${t.amount} > 0`)]);

export const guaranteeRefundRequests = pgTable("guarantee_refund_requests", {
  id: uuid("id").defaultRandom().primaryKey(), caseId: uuid("case_id").notNull().references(() => guaranteeCases.id, { onDelete: "restrict" }), amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
  status: text("status").notNull().default("pending"), reason: text("reason").notNull(), requestedBy: uuid("requested_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  approvedBy: uuid("approved_by").references(() => profiles.id, { onDelete: "restrict" }), decidedAt: timestamp("decided_at", { withTimezone: true }), idempotencyKey: text("idempotency_key").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("guarantee_refund_requests_idempotency_idx").on(t.idempotencyKey), index("guarantee_refund_requests_status_idx").on(t.status, t.createdAt), check("guarantee_refund_requests_amount_check", sql`${t.amount} > 0`), check("guarantee_refund_requests_status_check", sql`${t.status} in ('pending','approved','rejected','cancelled')`), check("guarantee_refund_requests_separation_check", sql`${t.approvedBy} is null or ${t.approvedBy} <> ${t.requestedBy}`)]);

export const guaranteeRefunds = pgTable("guarantee_refunds", {
  id: uuid("id").defaultRandom().primaryKey(), caseId: uuid("case_id").notNull().references(() => guaranteeCases.id, { onDelete: "restrict" }), refundRequestId: uuid("refund_request_id").notNull().references(() => guaranteeRefundRequests.id, { onDelete: "restrict" }),
  amount: numeric("amount", { precision: 18, scale: 2 }).notNull(), receivedAt: timestamp("received_at", { withTimezone: true }).notNull(), reference: text("reference").notNull(),
  recordedBy: uuid("recorded_by").notNull().references(() => profiles.id, { onDelete: "restrict" }), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("guarantee_refunds_reference_idx").on(t.reference), index("guarantee_refunds_case_idx").on(t.caseId), check("guarantee_refunds_amount_check", sql`${t.amount} > 0`)]);

export const guaranteeTransitions = pgTable("guarantee_transitions", {
  id: uuid("id").defaultRandom().primaryKey(), caseId: uuid("case_id").notNull().references(() => guaranteeCases.id, { onDelete: "restrict" }), fromStatus: text("from_status").notNull(), toStatus: text("to_status").notNull(),
  reason: text("reason"), actorId: uuid("actor_id").notNull().references(() => profiles.id, { onDelete: "restrict" }), idempotencyKey: text("idempotency_key").notNull(), occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("guarantee_transitions_idempotency_idx").on(t.idempotencyKey), index("guarantee_transitions_case_idx").on(t.caseId, t.occurredAt)]);

/** Operational V2 workflow records. Source-specific fields are retained in data
 * while identity, scope, status and concurrency control remain relational. */
export const guaranteeWorkItems = pgTable("guarantee_work_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  buildingId: uuid("building_id").references(() => buildings.id, { onDelete: "restrict" }),
  ownerId: uuid("owner_id").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  tlAssigneeId: uuid("tl_assignee_id").references(() => profiles.id, { onDelete: "set null" }),
  status: text("status").notNull().default("new"),
  place: text("place").notNull(),
  area: text("area"),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  version: integer("version").notNull().default(1),
  ...timestamps,
}, (t) => [index("guarantee_work_items_queue_idx").on(t.teamId, t.status, t.updatedAt),
  index("guarantee_work_items_tl_idx").on(t.tlAssigneeId, t.status, t.updatedAt),
  index("guarantee_work_items_place_idx").on(t.place),
  index("guarantee_work_items_building_idx").on(t.buildingId, t.updatedAt),
  check("guarantee_work_items_status_check", sql`${t.status} in ('new','fin','att','tl','On Process','ret','clo','done','Cancel')`),
  check("guarantee_work_items_version_check", sql`${t.version} > 0`)]);

export const guaranteeWorkEvents = pgTable("guarantee_work_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  itemId: uuid("item_id").notNull().references(() => guaranteeWorkItems.id, { onDelete: "restrict" }),
  actorId: uuid("actor_id").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  action: text("action").notNull(),
  fromStatus: text("from_status"),
  toStatus: text("to_status"),
  reason: text("reason"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("guarantee_work_events_item_idx").on(t.itemId, t.occurredAt)]);

export const pricingPolicies = pgTable("pricing_policies", {
  id: uuid("id").defaultRandom().primaryKey(), config: jsonb("config").$type<Record<string, unknown>>().notNull(),
  approvedBy: uuid("approved_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  approvedAt: timestamp("approved_at", { withTimezone: true }).defaultNow().notNull(),
});
export const priceEstimates = pgTable("price_estimates", {
  id: uuid("id").defaultRandom().primaryKey(), estimateNumber: text("estimate_number").notNull(), buildingId: uuid("building_id").notNull().references(() => buildings.id, { onDelete: "restrict" }),
  ownerId: uuid("owner_id").notNull().references(() => profiles.id, { onDelete: "restrict" }), teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  submittedBy: uuid("submitted_by").references(() => profiles.id, { onDelete: "restrict" }),
  status: text("status").notNull().default("draft"), currentVersion: integer("current_version").notNull().default(1), ...timestamps,
}, (t) => [uniqueIndex("price_estimates_number_idx").on(t.estimateNumber), index("price_estimates_queue_idx").on(t.teamId, t.status, t.updatedAt), check("price_estimates_status_check", sql`${t.status} in ('draft','submitted','revision_requested','approved','cancelled')`), check("price_estimates_version_check", sql`${t.currentVersion} > 0`)]);

export const priceEstimateVersions = pgTable("price_estimate_versions", {
  id: uuid("id").defaultRandom().primaryKey(), estimateId: uuid("estimate_id").notNull().references(() => priceEstimates.id, { onDelete: "restrict" }), version: integer("version").notNull(),
  conditionVersionId: uuid("condition_version_id").notNull().references(() => buildingConditionVersions.id, { onDelete: "restrict" }), conditionSnapshot: jsonb("condition_snapshot").$type<Record<string, unknown>>().notNull(),
  policyId: uuid("policy_id").references(() => pricingPolicies.id, { onDelete: "restrict" }),
  subtotal: numeric("subtotal", { precision: 18, scale: 2 }), tax: numeric("tax", { precision: 18, scale: 2 }), total: numeric("total", { precision: 18, scale: 2 }),
  status: text("status").notNull().default("draft"), notes: text("notes"), createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("price_estimate_versions_idx").on(t.estimateId, t.version), check("price_estimate_versions_amount_check", sql`${t.subtotal} >= 0 and ${t.tax} >= 0 and ${t.total} = ${t.subtotal} + ${t.tax}`), check("price_estimate_versions_status_check", sql`${t.status} in ('draft','submitted','revision_requested','approved','superseded')`)]);

export const priceEstimateItems = pgTable("price_estimate_items", {
  id: uuid("id").defaultRandom().primaryKey(), estimateVersionId: uuid("estimate_version_id").notNull().references(() => priceEstimateVersions.id, { onDelete: "restrict" }),
  sequence: integer("sequence").notNull(), description: text("description").notNull(), quantity: numeric("quantity", { precision: 18, scale: 4 }).notNull(), unit: text("unit").notNull(),
  unitPrice: numeric("unit_price", { precision: 18, scale: 4 }).notNull(), amount: numeric("amount", { precision: 18, scale: 2 }).notNull(), metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
}, (t) => [uniqueIndex("price_estimate_items_sequence_idx").on(t.estimateVersionId, t.sequence), check("price_estimate_items_values_check", sql`${t.sequence} > 0 and ${t.quantity} > 0 and ${t.unitPrice} >= 0 and ${t.amount} >= 0`)]);

export const priceApprovals = pgTable("price_approvals", {
  id: uuid("id").defaultRandom().primaryKey(), estimateVersionId: uuid("estimate_version_id").notNull().references(() => priceEstimateVersions.id, { onDelete: "restrict" }),
  requestedBy: uuid("requested_by").notNull().references(() => profiles.id, { onDelete: "restrict" }), decidedBy: uuid("decided_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  decision: text("decision").notNull(), reason: text("reason"), idempotencyKey: text("idempotency_key").notNull(), decidedAt: timestamp("decided_at", { withTimezone: true }).notNull(),
}, (t) => [uniqueIndex("price_approvals_idempotency_idx").on(t.idempotencyKey), index("price_approvals_version_idx").on(t.estimateVersionId, t.decidedAt), check("price_approvals_decision_check", sql`${t.decision} in ('approved','revision_requested')`), check("price_approvals_separation_check", sql`${t.decidedBy} <> ${t.requestedBy}`)]);

export const automationRules = pgTable("automation_rules", {
  id: uuid("id").defaultRandom().primaryKey(), name: text("name").notNull(), version: integer("version").notNull(), eventType: text("event_type").notNull(),
  status: text("status").notNull().default("draft"), conditions: jsonb("conditions").$type<Record<string, unknown>[]>().notNull().default([]), actions: jsonb("actions").$type<Record<string, unknown>[]>().notNull(),
  createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }), ...timestamps,
}, (t) => [uniqueIndex("automation_rules_name_version_idx").on(t.name, t.version), index("automation_rules_event_idx").on(t.eventType, t.status), check("automation_rules_status_check", sql`${t.status} in ('draft','active','paused','retired')`)]);

export const automationExecutions = pgTable("automation_executions", {
  id: uuid("id").defaultRandom().primaryKey(), ruleId: uuid("rule_id").notNull().references(() => automationRules.id, { onDelete: "restrict" }), activityEventId: uuid("activity_event_id").notNull().references(() => activityEvents.id, { onDelete: "restrict" }),
  status: text("status").notNull().default("pending"), idempotencyKey: text("idempotency_key").notNull(), attemptCount: integer("attempt_count").notNull().default(0), availableAt: timestamp("available_at", { withTimezone: true }).defaultNow().notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }), finishedAt: timestamp("finished_at", { withTimezone: true }), lastError: text("last_error"), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("automation_executions_idempotency_idx").on(t.idempotencyKey), index("automation_executions_pending_idx").on(t.status, t.availableAt), check("automation_executions_status_check", sql`${t.status} in ('pending','running','completed','failed','dead_letter')`), check("automation_executions_attempt_check", sql`${t.attemptCount} >= 0`)]);

export const automationActionResults = pgTable("automation_action_results", {
  id: uuid("id").defaultRandom().primaryKey(), executionId: uuid("execution_id").notNull().references(() => automationExecutions.id, { onDelete: "restrict" }), sequence: integer("sequence").notNull(), actionType: text("action_type").notNull(),
  status: text("status").notNull(), idempotencyKey: text("idempotency_key").notNull(), output: jsonb("output").$type<Record<string, unknown>>(), error: text("error"), startedAt: timestamp("started_at", { withTimezone: true }).notNull(), finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [uniqueIndex("automation_action_results_idempotency_idx").on(t.idempotencyKey), uniqueIndex("automation_action_results_sequence_idx").on(t.executionId, t.sequence), check("automation_action_results_status_check", sql`${t.status} in ('running','completed','failed','skipped')`)]);

export const sourceImportRuns = pgTable("source_import_runs", {
  id: uuid("id").defaultRandom().primaryKey(), sourceSystem: text("source_system").notNull(), entityType: text("entity_type").notNull(), sourceSnapshot: text("source_snapshot").notNull(),
  status: text("status").notNull().default("pending"), sourceCount: integer("source_count").notNull().default(0), importedCount: integer("imported_count").notNull().default(0), anomalyCount: integer("anomaly_count").notNull().default(0),
  checksum: text("checksum").notNull(), startedAt: timestamp("started_at", { withTimezone: true }), finishedAt: timestamp("finished_at", { withTimezone: true }), approvedBy: uuid("approved_by").references(() => profiles.id, { onDelete: "restrict" }), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("source_import_runs_snapshot_idx").on(t.sourceSystem, t.entityType, t.sourceSnapshot), check("source_import_runs_status_check", sql`${t.status} in ('pending','running','reconciled','approved','failed','rolled_back')`), check("source_import_runs_counts_check", sql`${t.sourceCount} >= 0 and ${t.importedCount} >= 0 and ${t.anomalyCount} >= 0`)]);

export const sourceImportRows = pgTable("source_import_rows", {
  id: uuid("id").defaultRandom().primaryKey(), runId: uuid("run_id").notNull().references(() => sourceImportRuns.id, { onDelete: "restrict" }), sourceId: text("source_id").notNull(), sourceChecksum: text("source_checksum").notNull(),
  status: text("status").notNull(), targetEntityType: text("target_entity_type"), targetEntityId: uuid("target_entity_id"), rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().notNull(), anomalyCode: text("anomaly_code"), anomalyDetail: text("anomaly_detail"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("source_import_rows_source_idx").on(t.runId, t.sourceId), index("source_import_rows_status_idx").on(t.runId, t.status), check("source_import_rows_status_check", sql`${t.status} in ('pending','imported','skipped','anomaly','failed')`)]);

/** Imported PO lines. Source columns are immutable (enforced by trigger); only
 * ETA, status, note and version change after import. */
export const poLines = pgTable("po_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  importRunId: uuid("import_run_id").references(() => sourceImportRuns.id, { onDelete: "restrict" }),
  sourceId: text("source_id"),
  sourceRowNumber: integer("source_row_number"),
  origin: text("origin").notNull().default("import"),
  poNumber: text("po_number").notNull(), materialCode: text("material_code").notNull(),
  description: text("description").notNull(), unit: text("unit").notNull(),
  orderedQty: numeric("ordered_qty", { precision: 18, scale: 4 }), initialReceivedQty: numeric("initial_received_qty", { precision: 18, scale: 4 }),
  unitPrice: numeric("unit_price", { precision: 18, scale: 4 }), poAmount: numeric("po_amount", { precision: 18, scale: 2 }),
  stockQty: numeric("stock_qty", { precision: 18, scale: 4 }), sourceOutstandingQty: numeric("source_outstanding_qty", { precision: 18, scale: 4 }),
  poReleaseDate: date("po_release_date").notNull(), lastGrDate: date("last_gr_date"),
  etaDate: date("eta_date"), etaText: text("eta_text"), orderCode: text("order_code"),
  vendorCode: text("vendor_code"), vendorName: text("vendor_name"),
  status: text("status").notNull().default("open"), note: text("note").notNull().default(""),
  version: integer("version").notNull().default(1), ...timestamps,
}, t => [uniqueIndex("po_lines_import_source_key").on(t.importRunId, t.sourceId), uniqueIndex("po_lines_source_key").on(t.sourceId), index("po_lines_po_idx").on(t.poNumber),
  index("po_lines_material_idx").on(t.materialCode), index("po_lines_order_idx").on(t.orderCode), index("po_lines_status_idx").on(t.status, t.etaDate),
  check("po_lines_unit_check", sql`${t.unit} in ('M','PC','SET','EA')`), check("po_lines_status_check", sql`${t.status} in ('open','on_hold','closed')`),
  check("po_lines_origin_check", sql`${t.origin} in ('import','manual')`),
  check("po_lines_qty_check", sql`(${t.orderedQty} is null or ${t.orderedQty} >= 0) and (${t.initialReceivedQty} is null or ${t.initialReceivedQty} >= 0)`),
  check("po_lines_price_check", sql`${t.unitPrice} >= 0 and (${t.poAmount} is null or ${t.poAmount} >= 0)`), check("po_lines_version_check", sql`${t.version} > 0`)]);

/** Append-only receipt events. Corrections void the original and insert a
 * replacement that points at it; rows are never updated in place or deleted. */
export const poReceipts = pgTable("po_receipts", {
  id: uuid("id").defaultRandom().primaryKey(),
  lineId: uuid("line_id").notNull().references(() => poLines.id, { onDelete: "restrict" }),
  receivedOn: date("received_on").notNull(), quantity: numeric("quantity", { precision: 18, scale: 4 }).notNull(),
  reference: text("reference").notNull(), note: text("note").notNull().default(""),
  recordedBy: uuid("recorded_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  replacesReceiptId: uuid("replaces_receipt_id").references((): AnyPgColumn => poReceipts.id, { onDelete: "restrict" }),
  voidedAt: timestamp("voided_at", { withTimezone: true }), voidedBy: uuid("voided_by").references(() => profiles.id, { onDelete: "restrict" }),
  voidReason: text("void_reason"), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [index("po_receipts_line_idx").on(t.lineId, t.receivedOn, t.createdAt),
  check("po_receipts_quantity_check", sql`${t.quantity} > 0`),
  check("po_receipts_void_check", sql`(${t.voidedAt} is null and ${t.voidedBy} is null and ${t.voidReason} is null) or (${t.voidedAt} is not null and ${t.voidedBy} is not null and ${t.voidReason} is not null)`)]);

export const stockImportRuns = pgTable("stock_import_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  sourceSystem: text("source_system").notNull(), entityType: text("entity_type").notNull(),
  sourceFilename: text("source_filename").notNull(), sourceSheet: text("source_sheet").notNull(), fileHash: text("file_hash").notNull(),
  businessSnapshotDate: date("business_snapshot_date").notNull(), status: text("status").notNull().default("pending"),
  sourceRowCount: integer("source_row_count").notNull().default(0), importedRowCount: integer("imported_row_count").notNull().default(0),
  rejectedRowCount: integer("rejected_row_count").notNull().default(0), duplicateRowCount: integer("duplicate_row_count").notNull().default(0),
  totalsByUnit: jsonb("totals_by_unit").$type<Record<string, string>>().notNull().default({}), approvedBy: text("approved_by").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }), importedAt: timestamp("imported_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [uniqueIndex("stock_import_runs_identity_key").on(t.fileHash, t.sourceSheet, t.businessSnapshotDate),
  check("stock_import_runs_sheet_check", sql`${t.sourceSheet} = 'Data'`)]);

export const stockLocationBalances = pgTable("stock_location_balances", {
  id: uuid("id").defaultRandom().primaryKey(), importRunId: uuid("import_run_id").notNull().references(() => stockImportRuns.id, { onDelete: "restrict" }),
  sourceRowNumber: integer("source_row_number").notNull(), sourceId: text("source_id").notNull(), sourceChecksum: text("source_checksum").notNull(),
  materialCode: text("material_code").notNull(), materialDescription: text("material_description").notNull(), plant: text("plant").notNull(),
  unrestrictedQty: numeric("unrestricted_qty", { precision: 18, scale: 4 }), unit: text("unit").notNull(), sloc: text("sloc").notNull(),
  locationDescription: text("location_description"), materialGroup: text("material_group"), type: text("type"),
  rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().notNull(), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [uniqueIndex("stock_location_balances_source_key").on(t.importRunId, t.sourceRowNumber),
  uniqueIndex("stock_location_balances_natural_key").on(t.importRunId, t.materialCode, t.plant, t.sloc, t.unit),
  index("stock_location_balances_list_idx").on(t.importRunId, t.materialCode, t.unit),
  index("stock_location_balances_plant_idx").on(t.importRunId, t.plant, t.sloc),
  index("stock_location_balances_group_idx").on(t.importRunId, t.materialGroup)]);

export type PoLineRow = typeof poLines.$inferSelect;
export type PoReceiptRow = typeof poReceipts.$inferSelect;
