import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PermissionBuildingRow } from "@/lib/permission-building-server";
import { BuildingsWorkspace } from "./buildings-workspace";

vi.mock("next/navigation", () => ({
  usePathname: () => "/buildings",
  useRouter: () => ({ replace: vi.fn() }),
}));

const INPUT_ID = "permission-search-input";

const building = {
  id: "building-1", code: "B-001", nameTh: "อาคารทดสอบ", nameEn: "Test Building", ownerTeamId: null,
  status: "Permission Confirmed", group: "สำนักงาน", type: "อาคารสำนักงาน", surveyType: "สำรวจแล้ว", area: "กรุงเทพฯ", province: "กรุงเทพฯ",
  installType: "ภายในอาคาร", updateDate: "2026-10-01", location: "ชั้น 1", duration: "7", wmPoint: "WM-1", enclosure: "ตู้ 1",
  maxHorizontal: "10", address: "ถนนทดสอบ", remark: "", contact: "", phone: "", mobile: "", email: "", lat: null, lng: null,
  locationAccuracy: null, locationSource: null, locationVerified: false, locationUpdatedAt: null, subdistrict: "", district: "", postcode: "", longdoPlaceId: null,
  canUpdateLocation: true, conditionVersion: null, boq: null, feeReviewRequired: false, conditionEffectiveAt: null, feeReviewValues: [],
} satisfies PermissionBuildingRow;

const css = readFileSync(new URL("./permission-buildings.css", import.meta.url), "utf8");
const mapCss = readFileSync(new URL("../../../features/buildings/map/building-map.css", import.meta.url), "utf8");
const buildingsPage = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

function render(canCreate: boolean, scope?: { truncated: boolean; loadedCount: number; scopeCap: number; total: number }) {
  return renderToStaticMarkup(<BuildingsWorkspace buildings={[building]} total={scope?.total ?? 1} canCreate={canCreate} initialView={scope ? "map" : "list"} truncated={scope?.truncated} loadedCount={scope?.loadedCount} scopeCap={scope?.scopeCap} />);
}

describe("BuildingsWorkspace rendered contract", () => {
  it("pairs Longdo layer text with theme surfaces", () => {
    const scope = '.permission-workspace[data-ui-screen="buildings"] .permission-unified-map-canvas .building-longdo-map-canvas .ldmap-menubar';
    expect(css).toContain(`${scope} { color:var(--color-text); background-color:var(--color-surface); }`);
    expect(css).toContain(`${scope} .ldmap-dropdown-body { color:var(--color-text); background-color:var(--color-surface); }`);
    expect(css).toContain(`${scope} :is(.ldmap-group,.ldmap-button:hover,.ldmap-button:focus-visible,.ldmap-option:hover,.ldmap-option:focus-visible) { color:var(--color-text); background-color:var(--color-surface-subtle); }`);
    expect(css).toContain(`${scope} :is(.ldmap-item-active,.ldmap-option-active) { color:var(--color-text); background-color:var(--color-brand-soft); }`);
    expect(css).toContain(`${scope} :is(.ldmap-item-active,.ldmap-option-active):is(:hover,:focus-visible) { color:var(--color-text); background-color:var(--color-brand-soft); }`);
  });
  it("renders one heading, search/filter controls, map action, and record fallback", () => {
    const html = render(false);
    expect((html.match(/<h1/g) ?? []).length).toBe(1);
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-label="ค้นหาอาคาร"');
    expect(html).toContain('aria-controls="permission-filters"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('aria-controls="permission-search-listbox"'); // listbox ปัด: aria-controls ต้องไม่ค้างอ้างอิง
    expect(html).not.toContain("aria-activedescendant");
    expect(html).not.toContain('role="listbox"');
    expect(html).toContain('<div class="permission-search">');
    expect(html).not.toContain('class="permission-search" role="combobox"');
    // คุณสมบัติ combobox/สถานะ/ตัวควบคุมต้องอยู่บน input ตัวจริง ไม่ใช่ wrapper div
    const inputTag = (html.match(/<input[^>]*>/g) ?? []).find((tag) => tag.includes(`id="${INPUT_ID}"`));
    expect(inputTag).not.toBeUndefined();
    expect(inputTag).toContain('role="combobox"');
    expect(inputTag).toContain('aria-expanded="false"');
    expect(inputTag).toContain('aria-haspopup="listbox"');
    expect(inputTag).not.toContain("aria-controls");
    expect(inputTag).not.toContain("aria-activedescendant");
    expect(html).toContain('aria-pressed="false">แผนที่');
    expect(html).toContain("รายการอาคาร");
    expect(html).toContain('href="/buildings/building-1"');
    expect(html).toContain('href="/buildings/building-1/edit"');
    expect(html).not.toContain('href="/buildings/new"');
  });

  it("renders the create action only when permission is granted", () => {
    expect(render(false)).not.toContain("เพิ่มอาคาร");
    expect(render(true)).toContain('href="/buildings/new"');
    expect(render(true)).toContain("เพิ่มอาคาร");
  });

  it("places the complete command bar in the page header action region", () => {
    const html = render(true);
    const pageHeader = html.match(/<header class="[^"]*page-heading[\s\S]*?<\/header>/)?.[0];
    expect(pageHeader).toBeDefined();
    expect(pageHeader).toContain("permission-commandbar");
    expect(pageHeader).toContain('role="combobox"');
    expect(pageHeader).toContain("permission-filter-toggle");
    expect(pageHeader).toContain("permission-view-toggle");
    expect(pageHeader).toContain('href="/buildings/new"');
    expect(html.indexOf("permission-commandbar")).toBeLessThan(html.indexOf("permission-overview-summary"));
  });

  it("renders server aggregate counts instead of counts from the loaded slice", () => {
    const html = renderToStaticMarkup(<BuildingsWorkspace
      buildings={[building]}
      total={925}
      aggregates={{ statuses: { "Permission Confirmed": 700, MOU: 125, "Check Permission": 90, "อาคารปิดถาวร": 10 }, hasCoordinates: 640 }}
      initialView="list"
    />);
    expect(html).toContain("700");
    expect(html).toContain("125");
    expect(html).toContain("640");
    expect(html).not.toContain("จาก 1 รายการที่โหลด");
  });

  it("labels loaded-slice counts honestly when server aggregates are absent", () => {
    const html = renderToStaticMarkup(<BuildingsWorkspace buildings={[building]} total={925} initialView="list" />);
    expect((html.match(/จาก 1 รายการที่โหลด/g) ?? []).length).toBe(5);
  });

  it("localises status filter option text while preserving enum values", () => {
    const html = renderToStaticMarkup(<BuildingsWorkspace buildings={[building]} total={1} initialView="list" initialFiltersOpen />);
    expect(html).toContain('<option value="Permission Confirmed">ยืนยันแล้ว</option>');
    expect(html).toContain('<option value="Check Permission">รอตรวจสอบ</option>');
  });

  it("keeps all six aggregate values in the disclosure body, outside summary", () => {
    const html = renderToStaticMarkup(<BuildingsWorkspace
      buildings={[building]}
      total={925}
      aggregates={{ statuses: { "Permission Confirmed": 158, MOU: 216, "Check Permission": 548, "อาคารปิดถาวร": 3 }, hasCoordinates: 1 }}
      initialView="list"
    />);
    const disclosure = html.match(/<details class="permission-overview-summary"[\s\S]*?<\/details>/)?.[0];
    const summary = disclosure?.match(/<summary>[\s\S]*?<\/summary>/)?.[0];
    expect(disclosure).toBeDefined();
    expect(summary).toBeDefined();
    expect(summary).not.toContain("permission-overview-summary-values");
    expect(disclosure).toMatch(/<\/summary><div class="permission-overview-summary-values"/);
    expect(summary).toContain("สรุปอาคาร");
    expect(summary).toContain("925 อาคาร · มีพิกัด 1");
    for (const label of ["อาคารทั้งหมด", "ยืนยันแล้ว", "MOU", "รอตรวจสอบ", "ปิดถาวร", "มีพิกัด"]) expect(html).toContain(label);
    for (const value of ["925", "158", "216", "548", "3", "1"]) expect(html).toContain(value);
    expect(html).not.toContain('aria-pressed="true">ยืนยันแล้ว');
    expect((html.match(/aria-label="กรองตามสถานะ"/g) ?? []).length).toBe(0);
  });

  it("orders the command bar and keeps saved views with map controls in the filter panel", () => {
    const html = renderToStaticMarkup(<BuildingsWorkspace
      buildings={[building]}
      total={925}
      initialView="map"
      initialProvince="กรุงเทพฯ"
      initialMode="heatmap"
      initialCategory="OPEX_MONTHLY"
      initialHeatMetric="amount"
      initialFromDate="2026-01-01"
      initialToDate="2026-12-31"
      initialFiltersOpen
      canCreate
    />);
    const closedHtml = renderToStaticMarkup(<BuildingsWorkspace buildings={[building]} total={925} initialView="map" />);
    expect(closedHtml).toContain('aria-expanded="false"');
    expect(closedHtml).not.toContain('class="permission-filterbar');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="permission-filters"');
    expect(html).toContain('class="permission-saved-views-section"');
    expect(html).toContain("มุมมองที่บันทึกไว้");
    expect((html.match(/aria-label="กรองตามสถานะ"/g) ?? []).length).toBe(1);
    const searchIndex = html.indexOf('class="permission-search"');
    const filterIndex = html.indexOf('class="permission-filter-toggle"');
    const modeIndex = html.indexOf('class="permission-view-toggle"');
    const createIndex = html.indexOf('href="/buildings/new"');
    const savedViewsIndex = html.indexOf('class="permission-saved-views-section"');
    expect(searchIndex).toBeLessThan(filterIndex);
    expect(filterIndex).toBeLessThan(modeIndex);
    expect(modeIndex).toBeLessThan(createIndex);
    expect(createIndex).toBeLessThan(savedViewsIndex);
    expect(html).toContain('aria-label="กรองตามจังหวัด"');
    expect(html).toContain('aria-label="เลือกมุมมองแผนที่"');
    expect(html).toContain('aria-label="กรองตามหมวดค่าใช้จ่าย"');
    expect(html).toContain('aria-label="เลือกตัวชี้วัดความหนาแน่น"');
    expect(html).toContain('aria-label="กรองวันที่เริ่มต้น"');
    expect(html).toContain('aria-label="กรองวันที่สิ้นสุด"');
    expect(html).toContain('value="2026-01-01"');
    expect(html).toContain('value="2026-12-31"');
  });

  it("states the actual loaded scope and cap instead of a hard-coded page size", () => {
    const html = render(false, { truncated: true, loadedCount: 8765, scopeCap: 10000, total: 12000 });
    expect(html).toContain("โหลดแล้ว 8,765 จาก 12,000 อาคารในขอบเขต");
    expect(html).toContain("สูงสุด 10,000 อาคารต่อการโหลดแผนที่");
    expect(html).not.toContain("สูงสุด 2,000 อาคาร");
  });


  it("uses deterministic toolbar and row grids at desktop and mobile widths", () => {
    const presentation = readFileSync(new URL("./buildings-presentation.css", import.meta.url), "utf8");
    expect(presentation).not.toContain(".permission-filter-toggle { grid-column:1 / -1");
    expect(presentation).toMatch(/\.permission-overview-toolbar[^}]*\.page-heading-row[^}]*flex-wrap:nowrap/);
    expect(presentation).toMatch(/\.permission-commandbar \{[^}]*grid-template-columns:minmax\(220px,1fr\) auto auto auto;[^}]*max-width:/);
    expect(presentation).toContain(".permission-overview-card { grid-template-columns:auto minmax(0,1.5fr) minmax(0,1fr) auto;");
    expect(presentation).toContain("@media(max-width:1100px)");
    expect(presentation).toContain("@media(max-width:640px)");
    expect(presentation).toContain(".permission-overview-card-actions { grid-column:1 / -1; grid-row:3; }");
  });

  it("keeps building controls, list rows and editor geometry within rollout targets", () => {
    const presentation = readFileSync(new URL("./buildings-presentation.css", import.meta.url), "utf8");
    const editor = readFileSync(new URL("../../../features/buildings/building-editor.css", import.meta.url), "utf8");
    const map = readFileSync(new URL("../../../features/buildings/map/building-map.css", import.meta.url), "utf8");
    expect(presentation).toContain(".permission-workspace .permission-overview-card { min-height:64px;");
    // Desktop forms use the full workspace after owner sign-off; no 1200px cap.
    expect(presentation).toContain(".building-form-page { max-inline-size:none; }");
    expect(presentation).toContain(".permission-drawer.ui-dialog { width:min(480px,100vw);");
    expect(editor).toContain("@container building-form (max-width:901px)");
    expect(editor).toContain("grid-template-columns:repeat(2,minmax(0,1fr))");
    expect(map).toContain(".building-map-page :is(button,a),.building-location-picker :is(button,a){min-height:var(--size-control-touch)}");
    for (const stylesheet of [css, presentation, editor, map]) {
      expect(stylesheet).not.toMatch(/(?:font-size|font):[^;}]*\b(?:8|10|11)px/);
    }
  });

  it("keeps the expanded summary full-width with responsive value tracks", () => {
    const presentation = readFileSync(new URL("./buildings-presentation.css", import.meta.url), "utf8");
    expect(presentation).toMatch(/\.permission-workspace \.permission-overview-summary \{[^}]*display:block;[^}]*grid-column:1 \/ -1;[^}]*width:100%/);
    expect(presentation).toContain("grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr))");
    for (const stylesheet of [css, presentation]) {
      expect(stylesheet).not.toMatch(/\.permission-overview-summary\s*\{[^}]*grid-template-columns:repeat\(6/);
    }
  });

  it("uses shared depth only on outer surfaces and keeps data rows flat", () => {
    const presentation = readFileSync(new URL("./buildings-presentation.css", import.meta.url), "utf8");
    expect(presentation).toContain("box-shadow:var(--shadow-raised)");
    expect(presentation).toContain("box-shadow:var(--shadow-inset)");
    expect(presentation).toMatch(/\.permission-workspace \.permission-overview-card \{[^}]*box-shadow:none/);
    expect(presentation).toContain("height:auto; overflow:visible");
    expect(presentation).not.toContain(":root");
  });

  it("จัดสีพื้น/inset ของช่องค้นหาและ focus ring ให้สอดคล้องกับ building-editor reference", () => {
    const presentation = readFileSync(new URL("./buildings-presentation.css", import.meta.url), "utf8");
    const base = readFileSync(new URL("./permission-buildings.css", import.meta.url), "utf8");
    expect(presentation).toContain("border:1px solid var(--color-border); border-radius:var(--radius-md); background:var(--color-surface-subtle); box-shadow:var(--shadow-inset);");
    expect(presentation).toContain(".permission-workspace .permission-search:focus-visible { outline:2px solid var(--color-brand); outline-offset:2px; }");
    expect(presentation).toContain("pointer-events:none");
    expect(base).toContain("min-height:var(--size-control-touch)");
  });

  it("leaves canonical shell geometry to the shared shell and allows content scrolling", () => {
    const presentation = readFileSync(new URL("./buildings-presentation.css", import.meta.url), "utf8");
    expect(css).not.toContain("[data-app-shell]:has(.permission-workspace) [data-shell-header]");
    expect(presentation).toContain("height:auto; overflow:visible");
    expect(presentation).toContain(".permission-workspace[data-ui-screen]");
    expect(css).toContain("position:relative;z-index:0;isolation:isolate");
  });

  it("loads the map component stylesheet and styles the real fullscreen control", () => {
    expect(buildingsPage).toContain('import "@/features/buildings/map/building-map.css";');
    expect(mapCss).toContain(".building-longdo-map-canvas{position:absolute;inset:0;width:100%;height:100%;min-height:280px}");
    expect(mapCss).toContain(".building-longdo-fullscreen{position:absolute");
    expect(mapCss).toContain("background:var(--color-surface)!important");
  });

  it("keeps map view full-width while list view remains the all-record fallback", () => {
    const mapHtml = render(false, { truncated: false, loadedCount: 1, scopeCap: 10000, total: 1 });
    expect(mapHtml).toContain('class="permission-unified-map-grid"');
    expect(mapHtml).not.toContain('class="permission-unified-map-list"');
    expect(mapHtml).toContain('aria-pressed="true">แผนที่');
    expect(mapHtml).toContain('aria-pressed="false">รายการ');
  });

  it("keeps the initial map fit contract in the Longdo canvas", () => {
    const canvas = readFileSync(new URL("../../../features/buildings/map/longdo-map-canvas.tsx", import.meta.url), "utf8");
    expect(canvas).toContain("initialFitDoneRef");
    expect(canvas).toContain("map.bound(bounds, undefined, true)");
    expect(canvas).toContain("map.zoom(Math.max(map.zoom(), 15))");
    expect(canvas).toContain("onFallbackToList");
  });
});
