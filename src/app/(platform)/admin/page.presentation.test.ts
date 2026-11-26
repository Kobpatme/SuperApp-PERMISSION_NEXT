import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(process.cwd(), "src/app/(platform)/admin/page.tsx"), "utf8");

function requireBlock(pattern: RegExp, label: string) {
  const match = source.match(pattern);
  expect(match, `${label} must exist`).not.toBeNull();
  return match![1];
}

const sectionsBlock = requireBlock(
  /const sections = \[([\s\S]*?)\n  \]\.filter/,
  "admin sections",
);
const sections = [...sectionsBlock.matchAll(
  /\{ id:"([^"]+)", label:"([^"]+)", allowed:([^,]+), description:/g,
)].map(([, id, label, allowed]) => ({ id, label, allowed: allowed.trim() }));

describe("admin landing presentation contract", () => {
  it("renders exactly three primary entries in the approved order", () => {
    const primaryMenu = requireBlock(
      /<nav className="admin-primary-menu"[^>]*>([\s\S]*?)<\/nav>/,
      "primary admin menu",
    );
    const entries = [...primaryMenu.matchAll(
      /<Link href="([^"]+)">([^<]+)<\/Link>/g,
    )].map(([, href, label]) => ({ label, href }));

    expect(entries).toEqual([
      { label: "ผู้ใช้", href: "/admin/users" },
      { label: "ตำแหน่งและทีม", href: "/admin/positions-teams" },
      { label: "โมดูล", href: "/admin/modules" },
    ]);
  });

  it("keeps all secondary settings in one disclosure collapsed by default", () => {
    const disclosure = source.match(
      /<details className="admin-more"([^>]*)>([\s\S]*?)<\/details>/,
    );
    expect(disclosure, "additional settings disclosure must exist").not.toBeNull();
    expect(disclosure![1]).not.toMatch(/\bopen(?:\s|=|$)/);
    expect(disclosure![2]).toMatch(/<summary>ตั้งค่าเพิ่มเติม<\/summary>/);
    expect(disclosure![2]).toMatch(
      /<ul>[\s\S]*additionalSections\.map[\s\S]*href=\{`\/admin\?section=\$\{item\.id\}`\}[\s\S]*\{item\.label\}[\s\S]*<\/ul>/,
    );

    const additionalSettings = sections
      .filter(({ id }) => !["overview", "positions", "teams"].includes(id))
      .map(({ id, label }) => ({ id, label }));
    expect(additionalSettings).toEqual([
      { id: "access-requests", label: "คำขอสิทธิ์" },
      { id: "roles", label: "บทบาทและรหัสสิทธิ์" },
      { id: "kpi", label: "KPI และ SLA" },
      { id: "personal-kpi", label: "KPI รายบุคคล" },
      { id: "calendar", label: "วันหยุด" },
      { id: "recalculate", label: "คำนวณงานใหม่" },
      { id: "modules", label: "การเปิดใช้โมดูล" },
      { id: "announcement", label: "ประกาศ" },
      { id: "systems", label: "ลิงก์ระบบ" },
      { id: "restore", label: "กู้คืนงาน" },
      { id: "audit", label: "ประวัติการเปลี่ยนแปลง" },
    ]);
  });

  it("keeps role and capability maintenance gated inside additional settings", () => {
    const roleSection = sections.find(({ id }) => id === "roles");
    expect(roleSection).toEqual(expect.objectContaining({
      label: "บทบาทและรหัสสิทธิ์",
      allowed: "permissionsGranted.roles && access.isPlatformAdmin",
    }));

    const additionalFilter = requireBlock(
      /const additionalSections = sections\.filter\(\(item\) => ([^;]+);/,
      "additional settings filter",
    );
    expect(additionalFilter).toBe('!["overview", "positions", "teams"].includes(item.id))');
    expect(["overview", "positions", "teams"]).not.toContain(roleSection?.id);
  });
});
