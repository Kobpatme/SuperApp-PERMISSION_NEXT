import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const tableSource = readFileSync(new URL("./task-table.tsx", import.meta.url), "utf8");
const listCss = readFileSync(new URL("../screens/work-list.module.css", import.meta.url), "utf8");

describe("/work/mine table presentation contract", () => {
  it("defines all seven columns explicitly", () => {
    expect(tableSource).toContain("<colgroup>");
    expect(tableSource.match(/<col className=/g)).toHaveLength(7);
    expect(listCss).toContain(".columnJob");
    expect(listCss).toContain(".columnStatus");
    expect(listCss).toContain(".columnActions");
  });

  it("keeps status and actions self-contained", () => {
    expect(listCss).toMatch(/\.table td:nth-child\(6\)[^{]*\{[^}]*white-space:nowrap/);
    expect(listCss).toMatch(/\.table td:last-child[^{]*\{[^}]*overflow:hidden/);
    expect(listCss).toMatch(/\.table td:last-child :global\(\.work-action-row\)[^{]*\{[^}]*flex-wrap:wrap/);
  });

  it("visually demotes the workspace search submit", () => {
    expect(listCss).toMatch(/\.filters :global\(\.ui-button-primary\)[^{]*\{/);
  });
});
