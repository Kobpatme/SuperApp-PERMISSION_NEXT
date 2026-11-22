import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/app-shell";
import NewPoPage from "@/app/(platform)/po-tracking/new/page";
import { RequestShell } from "@/modules/duct-rental/ui-request/RequestShell";

vi.mock("next/navigation", () => ({ usePathname: () => "/duct-rental/requests", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/access", () => ({ getAccessContext: vi.fn().mockResolvedValue({ allowed: true, userId: "user-1", subject: { grants: [] } }) }));
vi.mock("@/lib/authorization", () => ({ isAuthorized: () => true }));
vi.mock("@/modules/po-tracking/service", () => ({
  poPermissions: { manage: "po.manage", priceRead: "po.price.read", importManage: "po.import.manage" },
}));
vi.mock("@/features/po-tracking/po-excel-form", () => ({ PoCreateWorkspace: () => <section>สร้าง PO</section> }));
vi.mock("@/components/module-nav", () => ({ ModuleNav: () => <nav>เมนู</nav> }));
vi.mock("@/components/workspace-search", () => ({ WorkspaceSearch: () => null }));
vi.mock("@/components/workspace-theme-toggle", () => ({ WorkspaceThemeToggle: () => null }));
vi.mock("@/components/account-control", () => ({ AccountControl: () => null }));
vi.mock("@/modules/duct-rental/ui-shared", () => ({ DuctModuleNav: () => <nav>เมนูโมดูล</nav> }));
vi.mock("@/components/ui/page-header", () => ({ PageHeader: ({ title }: { title: string }) => <header><h1>{title}</h1></header> }));

describe("platform landmarks", () => {
  it("renders exactly one main landmark when a platform workspace is inside AppShell", () => {
    const html = renderToStaticMarkup(
      <AppShell allowedModuleIds={["duct-rental"]}>
        <RequestShell title="คำขอพาดสาย">รายการคำขอ</RequestShell>
      </AppShell>,
    );
    expect(html.match(/<main(?:\s|>)/g)).toHaveLength(1);
    expect(html).toContain('id="workspace-content"');
  });

  it("renders the PO new page without a nested main landmark", async () => {
    const html = renderToStaticMarkup(
      <AppShell allowedModuleIds={["po-tracking"]}>
        {await NewPoPage()}
      </AppShell>,
    );

    expect(html.match(/<main(?:\s|>)/g)).toHaveLength(1);
    expect(html).toContain('data-ui-screen="po-tracking-new"');
  });
});
