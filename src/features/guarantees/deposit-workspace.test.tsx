import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { DepositWorkspace } from "./deposit-workspace";

const browser = vi.hoisted(() => ({ search: "", loading: false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/guarantees", useSearchParams: () => new URLSearchParams(browser.search) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/components/use-deposit-page", () => ({ useDepositPage: () => ({ data: undefined, loading: browser.loading, error: undefined, refresh: vi.fn() }) }));
const render = (installationTeamView = false) => renderToStaticMarkup(<DepositWorkspace items={[]} preview={false} state="ready" truncated={false} generatedAt="2026-01-01T00:00:00Z" canCreate={false} canPreview={false} installationTeamView={installationTeamView}/>);
afterEach(() => { browser.search = ""; browser.loading = false; });
it("preserves installation-team queue and its list subtab on shared URLs", () => {
  browser.search = "view=installation-team";
  expect(render(true)).toContain("งานที่ทีมติดตั้งต้องดำเนินการ");
  expect(render(true)).toContain('aria-pressed="true" class="active"');
  browser.search = "view=installation-team&tab=list";
  const html = render(true);
  expect(html).toContain("งานค้างทั้งหมด");
  expect(html).toContain("มุมมองนี้แสดงเฉพาะงานสถานะ");
  expect(html).toContain('class="deposit-table legacy-deposit-table"');
});
it("does not claim zero matches or financial totals while the server list is loading", () => {
  browser.search = "view=list";
  browser.loading = true;
  const html = render();
  expect(html).toContain("กำลังโหลดรายการ");
  expect(html).not.toContain("ไม่พบรายการที่ตรงกับเงื่อนไข");
  expect(html).not.toContain("฿0.00");
});
