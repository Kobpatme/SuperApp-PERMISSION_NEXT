import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pageSource = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

describe("Admin shared presentation contract", () => {
  it("marks Admin as a canonical UI screen", () => {
    expect(pageSource).toContain('data-ui-screen="admin"');
  });

  it("groups tasks in the approved user-centered navigation hierarchy", () => {
    expect(pageSource).toContain(
      'const groupOrder = ["คนและตำแหน่ง", "สิทธิ์", "กติกางาน", "โมดูล", "ระบบ", "ตรวจสอบ"] as const;',
    );
    expect(pageSource).toContain('href={`/admin?section=${item.id}`}');
  });

  it("keeps permission-conditioned sections and application-level scope clear", () => {
    expect(pageSource).toContain('allowed:permissionsGranted.modules');
    expect(pageSource).toContain('allowed:access.permissions.includes("work.task.delete")');
    expect(pageSource).toContain("การจัดการภายในแอป");
    expect(pageSource).toContain("แสดงเฉพาะส่วนที่คุณมีสิทธิ์เข้าถึง");
    expect(pageSource).not.toMatch(/SQL console|database browser|raw DB/i);
  });

  it("groups overview task cards and retains descriptive scope/counts", () => {
    expect(pageSource).toContain("admin-overview-group");
    expect(pageSource).toContain("{item.description}");
    expect(pageSource).toContain("{item.count}");
  });
});
