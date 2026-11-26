import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { activeAssignmentWindow, isAssignmentActiveAt } from "@/lib/assignment-window";

const now = new Date("2026-11-21T12:00:00.000Z");

describe("role assignment active window", () => {
  it("renders both bounds so time-boxed assignments are included", () => {
    const query = new PgDialect().sqlToQuery(activeAssignmentWindow(now));
    const rendered = query.sql.replace(/\s+/g, " ");
    expect(rendered).toContain("valid_from");
    expect(rendered).toContain("valid_until");
    // The old query only rendered `valid_until is null`; both alternatives are required.
    expect(rendered).toContain("is null or");
    expect(rendered).toContain(">");
    expect(rendered.match(/::timestamptz/g)).toHaveLength(2);
    expect(query.params).toEqual([now.toISOString(), now.toISOString()]);
    expect(query.params.some((param) => param instanceof Date)).toBe(false);
  });

  it("matches the row-level predicate used in tests and reports", () => {
    const start = new Date("2026-11-01T00:00:00.000Z");
    expect(isAssignmentActiveAt({ validFrom: start, validUntil: null }, now)).toBe(true);
    expect(isAssignmentActiveAt({ validFrom: start, validUntil: new Date("2026-11-30T00:00:00.000Z") }, now)).toBe(true);
    expect(isAssignmentActiveAt({ validFrom: start, validUntil: new Date("2026-11-21T12:00:00.000Z") }, now)).toBe(false);
    expect(isAssignmentActiveAt({ validFrom: start, validUntil: new Date("2026-11-20T00:00:00.000Z") }, now)).toBe(false);
    expect(isAssignmentActiveAt({ validFrom: new Date("2026-12-01T00:00:00.000Z"), validUntil: null }, now)).toBe(false);
  });
});
