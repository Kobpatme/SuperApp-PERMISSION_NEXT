import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { siteFacilityManifest } from "@/modules/site-facility/manifest";
import { copy, loginReason } from "./copy";

const thai = /[\u0E00-\u0E7F]/;

function exportedStrings(value: unknown, path = "copy"): Array<[string, string]> {
  if (typeof value === "string") return [[path, value]];
  if (typeof value === "function") {
    const result = value(61);
    return typeof result === "string" ? [[`${path}()`, result]] : [];
  }
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) => exportedStrings(child, `${path}.${key}`));
}

describe("Thai-first product copy", () => {
  it("keeps every exported label non-empty and Thai-first", () => {
    const labels = exportedStrings(copy);
    expect(labels.length).toBeGreaterThan(0);
    for (const [path, label] of labels) {
      expect(label.trim(), path).not.toBe("");
      expect(label, path).toMatch(thai);
    }
  });

  it("uses glossary values in changed manifests and route labels", () => {
    expect(siteFacilityManifest.name).toBe(copy.glossary.siteFacilityDesign);
    expect(siteFacilityManifest.shortLabel).toBe(copy.glossary.siteFacility);
    expect(copy.glossary.projectCode).toContain("Project code");
    expect(copy.glossary.changeNew).toMatch(thai);
  });

  it("keeps audited glossary entries bilingual and Thai-first", () => {
    const audited = {
      jobTracker: "Job Tracker",
      siteFacilityDesign: "Site Facility & Design",
      siteFacility: "Site Facility",
      typeOfDigit: "Type of Digit",
      siteType: "Site Type",
      changeNew: "New",
      changeSame: "Same",
      changeRemove: "Remove",
      projectCode: "Project code",
    } as const;

    for (const [key, english] of Object.entries(audited)) {
      const label = copy.glossary[key as keyof typeof audited];
      expect(label, key).toMatch(thai);
      expect(label, key).toContain(english);
    }
  });

  it("routes audited English-first labels through the glossary", () => {
    const sources = {
      sitePage: readFileSync("src/app/(platform)/site-facility/[[...view]]/page.tsx", "utf8"),
      siteWorkspace: readFileSync("src/modules/site-facility/workspace.tsx", "utf8"),
      permissionWorkspace: readFileSync("src/modules/permission-out/workspace.tsx", "utf8"),
      networkMap: readFileSync("src/components/map-workspace/network-map.tsx", "utf8"),
      jobTracker: readFileSync("src/features/work/screens/job-tracker.tsx", "utf8"),
    };

    expect(sources.sitePage).toContain("copy.glossary.siteFacilityDesign");
    expect(sources.siteWorkspace).toContain("copy.glossary.siteFacilityDesign");
    expect(sources.siteWorkspace).toContain("copy.glossary.typeOfDigit");
    expect(sources.siteWorkspace).toContain("copy.glossary.siteType");
    expect(sources.permissionWorkspace).toContain("copy.glossary.changeNew");
    expect(sources.permissionWorkspace).toContain("copy.glossary.changeSame");
    expect(sources.permissionWorkspace).toContain("copy.glossary.changeRemove");
    expect(sources.networkMap).toContain("copy.glossary.changeNew");
    expect(sources.networkMap).toContain("copy.glossary.changeSame");
    expect(sources.networkMap).toContain("copy.glossary.changeRemove");
    expect(sources.jobTracker).toContain("copy.glossary.jobTracker");
  });
});

describe("auth feedback", () => {
  it("maps only approved reasons", () => {
    expect(loginReason("expired")).toBe(copy.auth.expired);
    expect(loginReason("signed-out")).toBe(copy.auth.signedOut);
    for (const value of [undefined, "database-error", "<script>", "unknown"]) expect(loginReason(value)).toBeUndefined();
  });

  it("rounds wait time up without displaying counters", () => {
    expect(copy.auth.rateLimited(1)).toContain("1 นาที");
    expect(copy.auth.rateLimited(61)).toContain("2 นาที");
  });
});
