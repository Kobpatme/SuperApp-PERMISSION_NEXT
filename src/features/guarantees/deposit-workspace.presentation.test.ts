import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./deposit-workspace.tsx", import.meta.url), "utf8");

function block(start: string, end: string) {
  const startIndex = source.indexOf(start);
  const endIndex = source.indexOf(end, startIndex);
  expect(startIndex).toBeGreaterThanOrEqual(0);
  expect(endIndex).toBeGreaterThan(startIndex);
  return source.slice(startIndex, endIndex);
}

describe("guarantees workspace presentation contracts", () => {
  it("keeps export range controls inside the export surface without changing the request contract", () => {
    const exportPanel = block('<details className="deposit-export-panel">', "</details>");

    expect(exportPanel).toContain("ช่วงเวลาที่ใช้กับไฟล์ส่งออก");
    expect(exportPanel).toContain('aria-label="เดือนสำหรับส่งออก"');
    expect(exportPanel).toContain('aria-label="ปีสำหรับส่งออก"');
    expect(source).toContain('const params = new URLSearchParams(serverParams); params.set("year", exportYear); params.set("month", exportMonth);');
    expect(source).toContain('sessionFetch(`/api/guarantees/export?${params}`)');
    expect(source).toContain('const headers = ["CID", "NO.", "สถานะ", "อาคาร", "ลูกค้า", "เจ้าของงาน", "PR No.", "วันตั้งเบิก", "ยอดรวม", "ประกันติดตั้ง", "ประกันรื้อถอน", "ค่าธรรมเนียม", "ค่าใช้จ่ายอื่น", "พื้นที่"]');
  });

  it("shows three dashboard values and keeps the other four in the disclosure", () => {
    const prominent = block('<div className="deposit-personal-metrics"', '<details className="deposit-personal-more">');
    const additional = block('<details className="deposit-personal-more">', '<div className="deposit-personal-columns">');

    expect(prominent.match(/<article/g)).toHaveLength(3);
    expect(prominent).toContain("งานของฉัน");
    expect(prominent).toContain("งานที่ควรเร่ง");
    expect(prominent).toContain("ยอดประกันคงค้าง");
    expect(additional.match(/<article/g)).toHaveLength(4);
    for (const label of ["รอเอกสาร", "รอทีมติดตั้ง / TL", "กำลังคืนเงิน", "On Service"]) {
      expect(additional).toContain(label);
    }
  });

  it("keeps all six list summary values in one disclosure and renders the total once", () => {
    const summary = block('<details className="deposit-list-summary">', '<div className="legacy-filter-bar">');
    const listBranch = block('{(["list", "done"] as WorkspaceView[]).includes(view)', '{view === "on_service"');

    expect(summary.match(/className="tone-/g)).toHaveLength(6);
    for (const label of ["รายการทั้งหมด", "อยู่ระหว่างขอคืนเงิน", "เสร็จสิ้นแล้ว", "ค่าใช้จ่ายสุทธิ", "ประกันติดตั้ง", "ยอดประกันคงค้าง"]) {
      expect(summary).toContain(label);
    }
    expect(listBranch.match(/<AnimatedNumber value=\{filteredCount\}/g)).toHaveLength(1);
    expect(listBranch).not.toContain("จาก {filteredCount}");
  });
});
