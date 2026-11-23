import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PageHeader } from "./page-header";

function breadcrumbMarkup(html: string) {
  return html.match(/<nav[^>]*class="[^"]*page-heading-breadcrumb[^"]*"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? "";
}

describe("PageHeader breadcrumbs", () => {
  it("keeps only the parent destination for an opted-in detail header", () => {
    const html = renderToStaticMarkup(
      <PageHeader
        title="PO 4500012345"
        parent={{ label: "ติดตาม PO", href: "/po-tracking" }}
        breadcrumbMode="parent-only"
      />,
    );

    const breadcrumb = breadcrumbMarkup(html);
    expect(breadcrumb).toContain('href="/po-tracking"');
    expect(breadcrumb).toContain("ติดตาม PO");
    expect(breadcrumb).not.toContain("PO 4500012345");
    expect(html).toContain("PO 4500012345");
  });

  it("hides the breadcrumb for an opted-in top-level list", () => {
    const html = renderToStaticMarkup(
      <PageHeader
        title="ข้อมูลอาคาร"
        parent={{ label: "ภาพรวม", href: "/" }}
        breadcrumbMode="hidden"
      />,
    );

    expect(breadcrumbMarkup(html)).toBe("");
    expect(html).toContain("ข้อมูลอาคาร");
  });

  it("preserves the full breadcrumb when the caller does not opt in", () => {
    const html = renderToStaticMarkup(
      <PageHeader title="การแจ้งเตือน" parent={{ label: "ภาพรวม", href: "/" }} />,
    );

    const breadcrumb = breadcrumbMarkup(html);
    expect(breadcrumb).toBe('<nav aria-label="เส้นทางนำทาง" class="page-heading-breadcrumb flex items-center gap-1 text-xs text-[var(--color-text-muted)]"><a class="underline-offset-4 hover:text-[var(--color-brand)] hover:underline" href="/">ภาพรวม</a><span aria-hidden="true"> / </span><span aria-current="page" class="font-semibold text-[var(--color-text)]">การแจ้งเตือน</span></nav>');
  });
});
