import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { siteFacilityCapabilityAliases, siteFacilityCapabilityCodes } from "@/lib/capabilities";

const migration = () => readFileSync(join(process.cwd(), "supabase/migrations/0081_audit_csrf_capability_cleanup.sql"), "utf8");

describe("Site Facility capability compatibility", () => {
  it("maps every legacy shared code to the canonical MOD2 code", () => {
    expect(siteFacilityCapabilityAliases).toEqual({
      "permission_out.site.read": siteFacilityCapabilityCodes.siteRead,
      "permission_out.site.update": siteFacilityCapabilityCodes.siteUpdate,
      "permission_out.comment.create": siteFacilityCapabilityCodes.commentCreate,
      "permission_out.opex.read": siteFacilityCapabilityCodes.opexRead,
    });
  });

  it("copies legacy grants forward while canonical grants remain canonical", () => {
    const sql = migration().toLowerCase();
    expect(sql).toContain("site_facility_capability_aliases");
    expect(sql).toMatch(/insert into public\.role_permissions[\s\S]*join site_facility_capability_aliases/);
    expect(sql).toMatch(/insert into public\.data_scope_grants[\s\S]*aliases\.canonical_code/);
    expect(sql).not.toMatch(/select\s+rp\.role_id\s*,\s*aliases\.legacy_code/);
  });
});
