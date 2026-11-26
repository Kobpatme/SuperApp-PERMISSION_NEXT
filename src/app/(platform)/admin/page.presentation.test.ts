import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(process.cwd(), "src/app/(platform)/admin/page.tsx"), "utf8");

describe("admin landing presentation contract", () => {
  it("uses the six owner-approved groups in order and omits the duplicate users entry", () => {
    expect(source).toContain(
      'const groupOrder = ["คนและตำแหน่ง", "สิทธิ์", "กติกางาน", "โมดูล", "ระบบ", "ตรวจสอบ"] as const;',
    );
    expect(source).not.toMatch(/\{ id:\s*"users"/);
  });

  it("keeps access requests in permissions outside the advanced roles disclosure", () => {
    expect(source).toMatch(/id:\s*"access-requests"[^\n]+group:\s*"สิทธิ์"/);
    expect(source).toContain('roleSection?.id === "roles"');
    expect(source).toContain("<summary>ขั้นสูง</summary>");
  });

  it("shows technical role maintenance only to platform admins", () => {
    expect(source).toMatch(/id:\s*"roles"[^\n]+allowed:\s*permissionsGranted\.roles\s*&&\s*access\.isPlatformAdmin/);
    expect(source).toContain("สำหรับดูแลทางเทคนิค: บทบาทและรหัสสิทธิ์");
  });
});
