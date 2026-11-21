import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sources = [
  "src/modules/permission-out/workspace.tsx",
  "src/modules/site-facility/workspace.tsx",
];

describe("map workspace destructive confirmations", () => {
  it.each(sources)("uses the product ConfirmDialog instead of window.confirm in %s", sourcePath => {
    const source = readFileSync(sourcePath, "utf8");
    expect(source).toMatch(/import\s*\{\s*ConfirmDialog\s*\}\s*from\s*"@\/components\/ui\/dialog"/);
    expect(source).toContain("<ConfirmDialog");
    expect(source).toContain("consequence=");
    expect(source).toContain("confirmLabel=");
    expect(source).toContain("pending=");
    expect(source).not.toContain("window.confirm");
  });
});
