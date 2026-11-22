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
