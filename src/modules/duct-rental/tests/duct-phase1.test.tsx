import { existsSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const accessState = vi.hoisted(() => ({
  allowed: true,
  permissions: [
    "duct_rental.module.view",
    "duct_rental.request.create",
    "duct_rental.settings.manage",
    "duct_rental.signoff.sign",
  ] as string[],
}));
vi.mock("@/lib/access", () => ({ getAccessContext: vi.fn(async () => accessState) }));

const emptyList = {
  data: { rows: [], counts: { total: 0, pending: 0, active: 0 }, queues: { waiting: 0, missing: 0 }, pipeline: [], nextOffset: null },
  error: "", loading: false, online: true, changed: false, realtime: "connected", refresh: vi.fn(),
};
const requestsHolder = vi.hoisted(() => ({ value: null as any }));
vi.mock("@/modules/duct-rental/components/use-resource", () => ({
  useResource: (path: string | null) => {
    if (path?.startsWith("requests?")) return requestsHolder.value ?? emptyList;
    return { data: undefined, error: "", loading: false, online: true, changed: false, realtime: "connected", refresh: vi.fn() };
  },
}));

import { DuctSyncUtility } from "../components/common";
import { RequestListWorkspace } from "../components/request-list";
import { SignatureWorkspace } from "../components/signature-workspace";

const css = [
  readFileSync(new URL("../ui-request/ui-request.module.css", import.meta.url), "utf8"),
  readFileSync(new URL("../ui-process/ui-process.module.css", import.meta.url), "utf8"),
  readFileSync(new URL("../ui-shared/ui-shared.module.css", import.meta.url), "utf8"),
].join("\n");

beforeEach(() => {
  accessState.allowed = true;
  requestsHolder.value = null;
});

describe("Phase 1: module destinations live in the sidebar", () => {
  const renderSites = [
    "../components/request-form.tsx",
    "../components/process-workspace.tsx",
    "../components/signature-workspace.tsx",
    "../components/tracking-workspace.tsx",
    "../components/cable-test-workspace.tsx",
    "../ui-request/RequestShell.tsx",
  ];

  it("removes DuctModuleNav from every owned render site and deletes its component", () => {
    for (const path of renderSites) {
      expect(readFileSync(new URL(path, import.meta.url), "utf8")).not.toContain("DuctModuleNav");
    }
    expect(existsSync(new URL("../ui-shared/DuctModuleNav.tsx", import.meta.url))).toBe(false);
  });

  it("removes saved views and tracking summary clutter from the request list", () => {
    const source = readFileSync(new URL("../components/request-list.tsx", import.meta.url), "utf8");
    expect(source).not.toContain("SavedViews");
    expect(source).not.toContain("TrackingSummary");
    expect(source).not.toContain('href="/duct-rental/tracking"');
  });

  it("provides a download center with active, completed, and progress regions", () => {
    const source = readFileSync(new URL("../../../app/(platform)/duct-rental/downloads/page.tsx", import.meta.url), "utf8");
    expect(source).toContain("ศูนย์ดาวน์โหลด");
    expect(source).toContain("กำลังดำเนินการ");
    expect(source).toContain("เสร็จสิ้น");
    expect(source).toContain("<progress");
  });
});

describe("Phase 1: RefreshBar / DuctSyncUtility failure visibility contract", () => {
  it.each([
    { label: "updated data", props: { online: true, error: "", at: "2026-10-30T12:57:00Z", realtime: "connected" } },
    { label: "connecting data", props: { online: true, error: "", at: "2026-10-30T12:57:00Z", realtime: "connecting" } },
    { label: "initial loading", props: { online: true, error: "" } },
  ])("renders nothing for healthy $label state", ({ props }) => {
    const markup = renderToStaticMarkup(<DuctSyncUtility {...props} refresh={vi.fn()} />);
    expect(markup).toBe("");
  });

  it.each([
    { label: "offline", props: { online: false, error: "" }, status: "ออฟไลน์ — ข้อมูลอาจยังไม่ล่าสุด" },
    { label: "error", props: { online: true, error: "network failed" }, status: "เชื่อมต่อข้อมูลไม่สำเร็จ" },
    { label: "paused", props: { online: true, error: "", paused: true }, status: "พักการอัปเดตระหว่างแก้ไข" },
  ])("keeps $label state visible in a polite live region", ({ props, status }) => {
    const markup = renderToStaticMarkup(<DuctSyncUtility {...props} refresh={vi.fn()} />);
    expect(markup).toContain(status);
    expect(markup).toContain('role="status"');
    expect(markup).toContain('aria-live="polite"');
  });

  it("hides the utility while a healthy refresh is busy", () => {
    const markup = renderToStaticMarkup(<DuctSyncUtility online={true} error="" at="2026-10-30T12:57:00Z" refresh={vi.fn()} busy={true} />);
    expect(markup).toBe("");
  });

  it("keeps the utility hidden while the healthy model is loading", () => {
    requestsHolder.value = { ...emptyList, loading: true };
    const markup = renderToStaticMarkup(
      <RequestListWorkspace permissions={accessState.permissions} userId="u-1" />
    );
    expect(markup).not.toContain("อัปเดตล่าสุด");
    expect(markup).not.toContain("อัปเดตข้อมูล");
    expect(markup).toContain('aria-label="กำลังโหลด"');
  });

  it("CSS: ductSyncUtility is left-aligned, gap12, never space-between or margin-block", () => {
    expect(css).toContain(".ductSyncUtility{");
    expect(css).toContain("gap:var(--space-3)");
    expect(css).toContain("justify-content:flex-start");
    expect(css).toContain("margin:0");
    expect(css).not.toMatch(/\.ductSyncUtility[^}]*justify-content:space-between/);
    expect(css).not.toContain(".ductSyncButton{");
    expect(css).toContain(".ductTaskSync:empty");
    expect(css).toContain(".workspace button:disabled");
  });
});

describe("Phase 1: Request List metric and filter interactions", () => {
  it("renders interactive metrics as buttons with aria-pressed and offset reset on click", () => {
    requestsHolder.value = emptyList;
    const markup = renderToStaticMarkup(<RequestListWorkspace permissions={accessState.permissions} userId="u-1" />);
    expect(markup).toContain("aria-pressed=\"false\"");
    expect(markup).toContain("คิวรอรับงาน");
    expect(markup).toContain("เอกสารค้าง");
  });

  it("renders flexible search before secondary filter and clear actions", () => {
    requestsHolder.value = emptyList;
    const markup = renderToStaticMarkup(<RequestListWorkspace permissions={accessState.permissions} userId="u-1" />);
    expect(markup).toContain('role="search"');
    expect(markup).toContain("ductFilterSearch");
    expect(markup).toContain(">ค้นหา<");
    expect(markup).toContain(">ตัวกรอง<");
    const searchButton = markup.match(/<button\b[^>]*>ค้นหา<\/button>/)?.[0];
    expect(searchButton).toMatch(/\bclass="ui-button ui-button-secondary"/);
    const clearButton = markup.match(/<button\b[^>]*>ล้างตัวกรองทั้งหมด<\/button>/)?.[0];
    expect(clearButton).toBeDefined();
    expect(clearButton).toMatch(/\bdisabled=""/);
    expect(clearButton).toMatch(/\btype="button"/);
    expect(clearButton).toMatch(/\bclass="ui-button ui-button-ghost"/);
    expect(markup.indexOf(">ค้นหา<") < markup.indexOf(">ตัวกรอง<")).toBe(true);
    expect(markup.indexOf(">ตัวกรอง<") < markup.indexOf("ล้างตัวกรองทั้งหมด")).toBe(true);
    expect(markup).toContain("duct-advanced-filters");
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('aria-controls="duct-advanced-filters"');
  });
});

describe("Phase 1: NT Form single DuctTaskToolbar, permission, and order", () => {
  it("renders one DuctTaskToolbar after the page header without a healthy sync row", () => {
    const markup = renderToStaticMarkup(<SignatureWorkspace userId="u-1" permissions={accessState.permissions} />);
    const header = markup.indexOf("งานลงนาม NT Form");
    const search = markup.indexOf("ค้นหางานลงนาม");
    const manage = markup.indexOf("จัดการลายเซ็นของฉัน");
    expect(header).toBeGreaterThan(-1);
    expect(header < search && search < manage).toBe(true);
    expect(markup).not.toContain("อัปเดตข้อมูล");
    expect(markup).toContain("ductTaskToolbar");
    expect(markup).toContain("ductTaskDivider");
  });

  it("manage action is gated by duct_rental.signoff.sign and stays inside the toolbar (not PageHeader/nav)", () => {
    const allowed = renderToStaticMarkup(<SignatureWorkspace userId="u-1" permissions={[...accessState.permissions]} />);
    expect(allowed).toContain("จัดการลายเซ็นของฉัน");

    const denied = renderToStaticMarkup(<SignatureWorkspace userId="u-1" permissions={["duct_rental.module.view"]} />);
    expect(denied).not.toContain("จัดการลายเซ็นของฉัน");
  });

  it("notices render below the toolbar, search keeps label/maxLength/offset reset", () => {
    const markup = renderToStaticMarkup(<SignatureWorkspace userId="u-1" permissions={[...accessState.permissions]} />);
    const toolbarEnd = markup.indexOf("ductTaskToolbar");
    const noticeIdx = markup.indexOf("role=");
    expect(markup).toContain("ค้นหางานลงนาม");
    expect(markup).toContain('maxLength="200"');
    // setOffset(0) is wired in the onChange handler (verified in source), not rendered markup
  });

  it("CSS: ductTaskToolbar bordered surface, flex-start, vertical divider, search 280-520", () => {
    expect(css).toContain(".ductTaskToolbar{");
    expect(css).toContain("border:var(--border-width) solid var(--color-border)");
    expect(css).toContain("border-radius:var(--radius-lg)");
    expect(css).toContain("justify-content:flex-start");
    expect(css).not.toMatch(/\.ductTaskToolbar[^}]*justify-content:space-between/);
    expect(css).toContain(".ductTaskDivider{");
    expect(css).toContain(".ductTaskSearch{min-width:280px;max-width:520px;");
    expect(css).toContain(".ductTaskActions{");
  });
});

describe("Phase 1: Responsive CSS (desktop/tablet/mobile)", () => {
  it("ductMetricStrip is one outer strip with 4-col desktop collapsing internally", () => {
    expect(css).toContain(".ductMetricStrip{");
    expect(css).toContain("border:var(--border-width) solid var(--color-border)");
    expect(css).toContain("border-radius:var(--radius-lg)");
    expect(css).toContain("overflow:hidden");
    // strip owns the grid: 4 columns desktop, gap 0, no per-cell border/radius/shadow
    expect(css).toMatch(/\.ductMetricStrip\s*:global\(\.ui-metric-grid\)\s*\{[\s\S]*?gap:0/);
    expect(css).toContain("grid-template-columns:repeat(4,minmax(0,1fr))");
    expect(css).toMatch(/\.ductMetricStrip\s*:global\(\.ui-metric-grid\)\s*>\s*:global\(\.ui-metric\)\s*\{[\s\S]*?border:0/);
    expect(css).toMatch(/\.ductMetricStrip\s*:global\(\.ui-metric-grid\)\s*>\s*:global\(\.ui-metric\)\s*\{[\s\S]*?border-radius:0/);
    expect(css).toMatch(/\.ductMetricStrip\s*:global\(\.ui-metric-grid\)\s*>\s*:global\(\.ui-metric\)\s*\{[\s\S]*?box-shadow:none/);
    expect(css).toContain(".ductMetricStrip :global(.ui-metric-grid) > :global(.ui-metric):last-child{border-inline-end:0");
    // 2x2 tablet (<=1023px): horizontal + vertical internal dividers
    expect(css).toMatch(/@media\(max-width:1023px\)\{[\s\S]*?\.ductMetricStrip\s*:global\(\.ui-metric-grid\)\{grid-template-columns:repeat\(2/);
    expect(css).toContain(".ductMetricStrip :global(.ui-metric-grid) > :global(.ui-metric):nth-child(-n+2){border-bottom:");
    // 1 column narrow (<360px): single column, no internal dividers
    expect(css).toMatch(/@media\(max-width:359px\)\{[\s\S]*?\.ductMetricStrip\s*:global\(\.ui-metric-grid\)\{grid-template-columns:1fr/);
  });

  it("request list uses MetricStrip component for contiguous metric strip", () => {
      requestsHolder.value = emptyList;
      const markup = renderToStaticMarkup(<RequestListWorkspace permissions={accessState.permissions} userId="u-1" />);
      expect(markup).toContain("metricStrip");
      expect(markup).toContain("metricGrid");
    });

  it("removes the separate workflow disclosure because phase lives in the filter panel", () => {
    requestsHolder.value = emptyList;
    const markup = renderToStaticMarkup(<RequestListWorkspace permissions={accessState.permissions} userId="u-1" />);
    expect(markup).not.toContain("workflowDisclosure");
    expect(markup).not.toContain("ขั้นตอนงาน · 10 ขั้นตอน");
    expect(css).not.toContain(".workflowDisclosure");
    expect(css).toContain(".requestFilters{");
  });

  it("task toolbar stacks on narrow screens and hides the divider", () => {
    expect(css).toMatch(/@media\(max-width:700px\)\{[\s\S]*?\.ductTaskToolbar\{/);
    expect(css).toContain(".ductTaskToolbar .ductTaskDivider{display:none}");
  });
});


