import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { ModuleUnavailable } from "@/components/access-denied";

describe("ModuleUnavailable", () => {
  it("explains that a disabled module is not a permission denial", () => {
    const html = renderToStaticMarkup(<ModuleUnavailable moduleName="เช่าท่อและพาดสาย" />);
    expect(html).toContain("ยังไม่เปิดใช้งาน");
    expect(html).toContain("ติดต่อผู้ดูแลระบบ");
    expect(html).toContain("ยังไม่มีสิทธิ์");
    expect(html).toContain("กลับหน้าภาพรวม");
  });
});
