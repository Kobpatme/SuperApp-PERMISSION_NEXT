import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("320 px shared layout contract", () => {
  it("keeps dialogs and the mobile drawer inside the viewport with reachable scrolling", () => {
    const ui = readFileSync("src/styles/ui.css", "utf8");
    const shell = readFileSync("src/styles/app-shell.module.css", "utf8");

    expect(ui).toMatch(/@media\(max-width:360px\)[\s\S]*\.ui-dialog\s*\{[^}]*width:calc\(100vw - 16px\)/);
    expect(ui).toMatch(/@media\(max-width:360px\)[\s\S]*\.ui-dialog-actions\s*>\s*\*\s*\{[^}]*width:100%/);
    expect(shell).toMatch(/\.drawer\[open\]\s*\{[^}]*display:flex[^}]*flex-direction:column/);
    expect(shell).toMatch(/\.drawer\s+:global\(\.ui-dialog-body\)\s*\{[^}]*min-height:0[^}]*overflow-y:auto/);
  });

  it("allows shell flex children to shrink instead of widening the page", () => {
    const shell = readFileSync("src/styles/app-shell.module.css", "utf8");
    expect(shell).toMatch(/\.shell\s*\{[^}]*min-width:0/);
    expect(shell).toMatch(/\.topbar\s*\{[^}]*min-width:0/);
    expect(shell).toMatch(/@media\(max-width:360px\)[\s\S]*\.brand\s*\{[^}]*display:none/);
  });
});
