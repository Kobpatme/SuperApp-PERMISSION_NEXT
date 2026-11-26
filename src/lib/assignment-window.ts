import { sql, type SQL } from "drizzle-orm";
import { userRoleAssignments } from "@/db/schema";

/**
 * One definition of "this role assignment is in force right now".
 *
 * `valid_from` was added long after `valid_until`, so queries that only checked
 * `valid_until is null` silently skipped time-boxed assignments and left those
 * users holding the old privilege until their token expired. Every read that
 * answers "who holds this role" must use this window instead.
 */
export function activeAssignmentWindow(now: Date): SQL {
  const timestamp = now.toISOString();
  return sql`${userRoleAssignments.validFrom} <= ${timestamp}::timestamptz and (${userRoleAssignments.validUntil} is null or ${userRoleAssignments.validUntil} > ${timestamp}::timestamptz)`;
}

/** Row-level twin of `activeAssignmentWindow` for tests and in-memory filtering. */
export function isAssignmentActiveAt(assignment: { validFrom: Date; validUntil: Date | null }, now: Date) {
  return assignment.validFrom.getTime() <= now.getTime() &&
    (assignment.validUntil === null || assignment.validUntil.getTime() > now.getTime());
}
