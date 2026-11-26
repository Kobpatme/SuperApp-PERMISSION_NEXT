import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pageSource = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
const positionsTeamsPageSource = readFileSync(
  new URL("./positions-teams/page.tsx", import.meta.url),
  "utf8",
);
const modulesPageSource = readFileSync(
  new URL("./modules/page.tsx", import.meta.url),
  "utf8",
);

describe("Admin shared presentation contract", () => {
  it("marks Admin as a canonical UI screen", () => {
    expect(pageSource).toContain('data-ui-screen="admin"');
  });

  it("keeps the Admin landing page to three short primary entries", () => {
    const userEntry = 'href="/admin/users">ผู้ใช้</Link>';
    const positionsEntry = 'href="/admin/positions-teams">ตำแหน่งและทีม</Link>';
    const modulesEntry = 'href="/admin/modules">โมดูล</Link>';
    expect(pageSource).toContain(userEntry);
    expect(pageSource).toContain(positionsEntry);
    expect(pageSource).toContain(modulesEntry);
    expect(pageSource.indexOf(userEntry)).toBeLessThan(pageSource.indexOf(positionsEntry));
    expect(pageSource.indexOf(positionsEntry)).toBeLessThan(pageSource.indexOf(modulesEntry));
    expect(pageSource).not.toContain("admin-overview-group");
    expect(pageSource).not.toContain("{item.count}");
    expect(pageSource).not.toContain('aria-hidden="true">→');
  });

  it("moves every secondary control into one collapsed plain list", () => {
    expect(pageSource).toContain('<summary>ตั้งค่าเพิ่มเติม</summary>');
    expect(pageSource).not.toContain("<details open");
    for (const label of [
      "KPI และ SLA",
      "KPI รายบุคคล",
      "วันหยุด",
      "คำนวณงานใหม่",
      "การเปิดใช้โมดูล",
      "ประกาศ",
      "ลิงก์ระบบ",
      "กู้คืนงาน",
      "ประวัติการเปลี่ยนแปลง",
      "คำขอสิทธิ์",
      "บทบาทและรหัสสิทธิ์",
    ]) {
      expect(pageSource).toContain(`label:"${label}"`);
    }
  });

  it("keeps permission gates, including the platform-admin role gate", () => {
    expect(pageSource).toContain('allowed:permissionsGranted.modules');
    expect(pageSource).toContain('allowed:access.permissions.includes("work.task.delete")');
    expect(pageSource).toContain(
      "allowed:permissionsGranted.roles && access.isPlatformAdmin",
    );
    expect(pageSource).not.toMatch(/SQL console|database browser|raw DB/i);
  });

  it("provides the position/team page through the existing authorized renderer", () => {
    expect(positionsTeamsPageSource).toContain("positionsTeamsOnly");
    expect(pageSource).toContain('role="tablist"');
    expect(pageSource).toContain("ตำแหน่ง");
    expect(pageSource).toContain("ทีม");
    expect(pageSource).toContain("<AdminWorkspace");
  });

  it("lists module admin surfaces from the registry with an honest fallback", () => {
    expect(modulesPageSource).toContain("adminModulesOnly");
    expect(pageSource).toContain("modules.map");
    expect(pageSource).toContain("module.name");
    expect(pageSource).toContain("ยังไม่มีตั้งค่าในระบบ");
    for (const route of [
      "/admin/car-booking",
      "/admin?section=kpi",
      "/buildings/quotation-settings",
      "/guarantees",
      "/po-tracking/stock",
      "/permission-out",
      "/site-facility",
      "/duct-rental/settings",
    ]) {
      expect(pageSource).toContain(route);
    }
  });
});
