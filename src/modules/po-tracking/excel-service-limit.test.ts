import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../../../scripts/po-tracking-xlsx.mjs", () => ({ readWorkbook: vi.fn() }));

import { readPoExcel } from "./excel-service";

const tenMegabytes = 10 * 1024 * 1024;

describe("PO import limits", () => {
  it.each(["xlsx", "csv"])("rejects a %s file only after the shared 10 MB cap", async (extension) => {
    const upload = new File([new Uint8Array(tenMegabytes + 1)], `too-large.${extension}`);
    await expect(readPoExcel(upload)).rejects.toThrow("ขนาดไฟล์ไม่เกิน 10 MB");
  });

  it("names the 20,000-row limit in Thai", async () => {
    const header = "PO No.,Material,Description,BUn,Order QTY,Actual GR,Unit Price,PO Amount,Stock,Outstanding,PO Rel.Date,LastGRdate,ETA,Project code,Vendor,Name";
    const row = "PO-1,MAT-1,fixture,PC,1,0,1,1,0,1,2026-11-01,2026-11-01,2026-11-02,PROJECT,VENDOR,Fixture";
    const upload = new File([[header, ...Array.from({ length: 20_001 }, () => row)].join("\n")], "too-many.csv");
    await expect(readPoExcel(upload)).rejects.toThrow("ไฟล์ต้องมีข้อมูลไม่เกิน 20,000 แถว");
  });
});
