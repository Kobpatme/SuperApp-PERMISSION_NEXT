import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const requestListSource = readFileSync(new URL("../components/request-list.tsx", import.meta.url), "utf8");

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/modules/duct-rental/components/use-resource", () => ({ useResource: () => ({ data: { rows: [], counts: { total: 0, pending: 0, active: 0 }, queues: { waiting: 0, missing: 0 }, pipeline: [], nextOffset: null }, error: "", loading: false, online: true, changed: false, realtime: "connected", refresh: vi.fn() }) }));
import { RequestListWorkspace } from "../components/request-list";

describe("Duct Rental request-list production composition", () => {
  it("renders the real workspace surface, filters, table, and allowed actions without tracking clutter", () => {
    const html = renderToStaticMarkup(createElement(RequestListWorkspace, { permissions: ["duct_rental.request.create", "duct_rental.settings.manage", "duct_rental.module.view"], userId: "user-1" }));
    expect(html.match(/<h1/g)?.length).toBe(1);
    expect(html).toContain("เช่าท่อร้อยสาย");
    expect(html).toContain('role="search"');
    expect(html).toContain("คำขอเช่าท่อร้อยสาย");
    expect(html).toContain("สร้างคำขอ");
    expect(html).toContain("ตั้งค่าผู้ประสานงาน");
    expect(html).not.toContain("ติดตามทั้งหมด");
    expect(html).toContain("ยังไม่มีคำขอเช่าท่อ");
    expect(html.match(/href="\/duct-rental\/new"/g)?.length).toBe(1);
    expect(html).not.toContain('role="tablist"');
    expect(html).not.toContain("<h2");
    expect(html).not.toContain("ขั้นตอนงาน · 10 ขั้นตอน");
    expect(html).not.toContain("📭");
  });

  it("uses one phase editor and keeps search secondary in the command bar", () => {
    expect(requestListSource.match(/filter\("phase",/g)?.length).toBe(1);
    expect(requestListSource).not.toContain("<PhaseTabs");
    expect(requestListSource).not.toContain("<RequestTabs");
    expect(requestListSource).toMatch(/<Button variant="secondary" type="submit">ค้นหา<\/Button>/);
    const commandBar = requestListSource.slice(requestListSource.indexOf("requestCommandBar"), requestListSource.indexOf("advancedOpen &&"));
    expect(commandBar.indexOf("ductFilterSearch")).toBeLessThan(commandBar.indexOf(">ตัวกรอง"));
    expect(commandBar.indexOf(">ตัวกรอง")).toBeLessThan(commandBar.indexOf('variant="primary" href="/duct-rental/new"'));
  });

  it("preserves the denied-role control surface in the real production component", () => {
    const html = renderToStaticMarkup(createElement(RequestListWorkspace, { permissions: [], userId: "user-1" }));
    expect(html).toContain("เช่าท่อร้อยสาย");
    expect(html).not.toContain("สร้างคำขอ</a>");
    expect(html).not.toContain("ตั้งค่าผู้ประสานงาน");
  });
});