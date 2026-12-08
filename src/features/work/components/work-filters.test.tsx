import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WorkFiltersForm } from "./work-filters";

describe("WorkFiltersForm shared presentation", () => {
  it("uses canonical filter and button primitives in workspace mode", () => {
    const html = renderToStaticMarkup(<WorkFiltersForm appearance="workspace" resetHref="/work" />);

    expect(html).toContain("ui-filter");
    expect(html).toContain("ui-field-label");
    expect(html).toContain('name="q"');
    expect(html).toMatch(/<select name="team"[^>]*><option value=""[^>]*>ทุกทีม<\/option>/);
    expect(html).toContain('ui-field-control ui-building-field');
    expect(html).not.toContain("searchControl");
    expect(html).toContain('class="ui-button ui-button-primary"');
    expect(html).toContain('class="ui-button ui-button-secondary"');
  });

  it("keeps the GET search contract and an accessible compact advanced-filter entry", () => {
    const html = renderToStaticMarkup(<WorkFiltersForm appearance="workspace" compact resetHref="/work/mine" filters={{ q: "ด่วน", status: "in_progress" }} />);
    expect(html).toContain('data-compact="true"');
    expect(html).toContain('method="get"');
    expect(html).toContain('type="search"');
    expect(html).toContain('name="q"');
    expect(html).toContain('value="ด่วน"');
    expect(html).toContain("ค้นหาชื่องานหรือรหัสงาน");
    expect(html).toContain("ตัวกรองเพิ่มเติม · 1");
    expect(html).toContain('href="/work/mine"');
  });

  it("keeps existing workspace callers on the default non-compact presentation", () => {
    const html = renderToStaticMarkup(<WorkFiltersForm appearance="workspace" resetHref="/work/team" />);
    expect(html).not.toContain("data-compact");
    expect(html).toContain("ค้นหาชื่องานหรือรหัสงาน");
  });
});
