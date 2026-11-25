import { describe, expect, it } from "vitest";
import { workCapabilities } from "@/lib/capabilities";
import { jobTemplatePresets, validateJobTemplatePresets } from "@/lib/job-template-presets";

const byKey = (key: "staff" | "section" | "manager") => jobTemplatePresets.find((template) => template.key === key)!;

describe("job template presets", () => {
  it("keeps every capability scope inside the capability catalog contract", () => {
    const catalog = new Map(workCapabilities.map((capability) => [capability.code, capability]));
    expect(() => validateJobTemplatePresets(jobTemplatePresets, catalog)).not.toThrow();
    for (const template of jobTemplatePresets) {
      for (const grant of template.capabilities) {
        expect(catalog.get(grant.code)?.allowedScopes).toContain(grant.scopeType);
      }
    }
  });

  it("keeps staff KPI own-only without team KPI access", () => {
    const staff = byKey("staff");
    expect(staff.defaultScopeType).toBe("OWN");
    expect(staff.capabilities).toContainEqual({ code: "kpi.score.read", scopeType: "OWN" });
    expect(staff.capabilities.some((grant) => grant.code === "kpi.team.read")).toBe(false);
  });

  it("uses selected teams for manager work and team KPI while personal KPI stays own", () => {
    const manager = byKey("manager");
    expect(manager.defaultScopeType).toBe("SELECTED_TEAMS");
    expect(manager.capabilities).toEqual(expect.arrayContaining([
      { code: "work.task.read", scopeType: "SELECTED_TEAMS" },
      { code: "work.task.assign", scopeType: "SELECTED_TEAMS" },
      { code: "work.report.read", scopeType: "SELECTED_TEAMS" },
      { code: "kpi.team.read", scopeType: "SELECTED_TEAMS" },
      { code: "kpi.score.read", scopeType: "OWN" },
    ]));
  });

  it("rejects an unsupported scope instead of clamping it", () => {
    const catalog = new Map(workCapabilities.map((capability) => [capability.code, capability]));
    const invalid = [{ ...byKey("staff"), capabilities: [{ code: "work.task.read", scopeType: "INVALID" }] }];
    expect(() => validateJobTemplatePresets(invalid, catalog)).toThrow(/INVALID/);
  });
});
