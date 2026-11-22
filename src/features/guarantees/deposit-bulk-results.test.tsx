import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DepositBulkResults } from "./deposit-bulk-results";

it("renders every failed guarantee row with its identifier and reason", () => {
  const html = renderToStaticMarkup(<DepositBulkResults result={{
    successful: 1,
    failedKeys: ["CID-2", "CID-3"],
    rows: [
      { id: "1", key: "CID-1", outcome: "succeeded" },
      { id: "2", key: "CID-2", outcome: "failed", reason: "ไม่มีสิทธิ์แก้ไขรายการนี้" },
      { id: "3", key: "CID-3", outcome: "failed", reason: "เปลี่ยนได้เฉพาะรายการสถานะข้อมูลทั่วไป" },
    ],
    message: "1 สำเร็จ, 2 ไม่สำเร็จ",
  }}/>);
  expect(html).toContain('role="status"');
  expect(html).toContain("1 สำเร็จ, 2 ไม่สำเร็จ");
  expect(html).toContain("CID-2");
  expect(html).toContain("ไม่มีสิทธิ์แก้ไขรายการนี้");
  expect(html).toContain("CID-3");
  expect(html).toContain("เปลี่ยนได้เฉพาะรายการสถานะข้อมูลทั่วไป");
});
