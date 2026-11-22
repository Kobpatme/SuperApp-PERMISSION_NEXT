import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const guardedForms = [
  "src/features/buildings/building-editor-form.tsx",
  "src/modules/duct-rental/components/request-workspace.tsx",
  "src/components/work-create-form.tsx",
  "src/components/quotation-form.tsx",
  "src/components/deposit-editor.tsx",
  "src/features/po-tracking/po-forms.tsx",
];

describe("drafting form data-loss protection", () => {
  it.each(guardedForms)("uses the shared guard and product dialog in %s", sourcePath => {
    const source = readFileSync(sourcePath, "utf8");
    expect(source).toMatch(/use(?:Unsaved|Draft)Guard/);
    expect(source).toContain("<ConfirmDialog");
    expect(source).toMatch(/(?:\.reset|\breset)\(\)/);
  });

  it("keeps the duct compatibility hook as a thin shared-guard adapter", () => {
    const source = readFileSync("src/modules/duct-rental/components/use-draft-guard.ts", "utf8");
    expect(source).toContain('from "@/lib/use-unsaved-guard"');
    expect(source).not.toContain("window.confirm");
    expect(source).not.toContain("beforeunload");
  });

  it("removes bespoke unload handling from the building editor", () => {
    const source = readFileSync("src/features/buildings/building-editor-form.tsx", "utf8");
    expect(source).not.toContain("beforeunload");
    expect(source).not.toContain("leaveApproved");
  });
});
