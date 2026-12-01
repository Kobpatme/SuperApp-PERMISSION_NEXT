import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const servicePath = new URL("./service.ts", import.meta.url);
const source = readFileSync(servicePath, "utf8");

type AllowlistedCreationCheck = { functionName: string; action: string; reason: string };
const allowlistedCreationChecks: AllowlistedCreationCheck[] = [
  { functionName: "stageDataset", action: "dataset.manage", reason: "creation branch has no dataset object" },
  { functionName: "stageDataset", action: "opex.read", reason: "global capability checked while creating a dataset" },
  { functionName: "createFormula", action: "formula.manage", reason: "formula is created after the capability check" },
];

function functionAt(position: number) {
  const prefix = source.slice(0, position);
  return [...prefix.matchAll(/(?:export\s+)?(?:async\s+)?function\s+(\w+)\s*\(/g)].at(-1)?.[1] ?? "<module>";
}

describe("permission-out object authorization contract", () => {
  it("allows null-object permits only in explicitly documented creation paths", () => {
    const matches = [...source.matchAll(/permit\(\s*tx\s*,\s*actor\s*,\s*[\"']([^\"']+)[\"']\s*,\s*null\s*\)/g)];
    const findings = matches.map(match => ({
      functionName: functionAt(match.index ?? 0),
      action: match[1],
      documented: source.slice(Math.max(0, (match.index ?? 0) - 320), match.index ?? 0).includes("authz-contract: A"),
    }));
    expect(findings).toHaveLength(4);
    expect(findings.every(finding => finding.documented)).toBe(true);
    expect(findings.every(finding => allowlistedCreationChecks.some(
      allowed => allowed.functionName === finding.functionName && allowed.action === finding.action,
    ))).toBe(true);
  });

  it.each([
    ["publishDataset", "dataset.publish", "datasetId"],
    ["listVersions", "dataset.manage", "datasetId"],
    ["downloadSourceFile", "dataset.manage", "versionId"],
    ["stageDataset", "dataset.manage", "datasetId"],
  ])("requires a scoped pout_access predicate for %s", (functionName, capability, objectId) => {
    const start = source.indexOf(`export async function ${functionName}`);
    expect(start).toBeGreaterThanOrEqual(0);
    const end = source.indexOf("\nexport ", start + 8);
    const body = source.slice(start, end === -1 ? source.length : end);
    expect(body).toContain(objectId);
    expect(body).toContain("pout_access");
    expect(body).toContain(capability);
  });
});
