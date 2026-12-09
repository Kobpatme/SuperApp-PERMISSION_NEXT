import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CarBookingWorkspace, getCarBookingTabs } from "./car-booking-workspace";

const labels = (admin: boolean) => getCarBookingTabs(admin).map((tab) => tab.id);

describe("car booking presentation contract", () => {
  it("keeps the ten approved workspace tabs while hiding admin tabs for regular users", () => {
    expect(labels(false)).toEqual(["book", "mine", "return", "calendar", "vehicles"]);
    expect(labels(true)).toEqual([
      "book", "mine", "return", "calendar", "vehicles", "admin", "all", "parking", "reports", "dashboard",
    ]);
  });

  it("keeps the workspace headerless so the route owns the canonical page header", () => {
    const user = renderToStaticMarkup(
      <CarBookingWorkspace userId="user-1" admin={false} canManageAccess={false} />,
    );
    const admin = renderToStaticMarkup(
      <CarBookingWorkspace userId="admin-1" admin={true} canManageAccess={true} />,
    );

    expect((user.match(/<header/g) ?? []).length).toBe(0);
    expect(user).not.toContain("ผู้ดูแลระบบจองรถ");
    expect(user).not.toContain("จัดการสิทธิ์จองรถ");
    expect(admin).toContain("งานผู้ดูแล");
    expect(admin).toContain("จัดสิทธิ์จองรถ");
    expect(admin).toContain('id="car-booking-admin-tabs" hidden=""');
    expect(admin).toContain("จัดการรถ");
    expect(admin).toContain("รายงาน OSP");
  });

  it("defines contained tab scrolling, intrinsic month scope, responsive reflow, and visible focus in module CSS", async () => {
    const css = await import("node:fs/promises").then((fs) => fs.readFile(new URL("./car-booking.css", import.meta.url), "utf8"));
    expect(css).toContain(".cb-tablist");
    expect(css).toContain("overflow-x:auto");
    expect(css).toContain(".cb-month-scope");
    expect(css).toContain("width:fit-content");
    expect(css).toContain("@media(max-width:700px)");
    expect(css).toContain(":focus-visible");
    expect(css).toContain("prefers-reduced-motion");
    expect(css).toContain("@container (max-width:901px)");
    expect(css).toContain("width:min(100%,960px)");
    expect(css).toContain("width:min(560px");
    expect(css).toContain(".cb-table-wrap thead th { position:sticky");
    expect(css).toContain(".cb-table-wrap tbody :is(th,td) { height:64px;font-size:var(--text-body-strong)");
  });
});
