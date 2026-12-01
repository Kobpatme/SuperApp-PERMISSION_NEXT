// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { workspaceErrorCopy } from "@/lib/workspace-error-copy";
import { FormField } from "@/components/ui/form";
import { DesignEditor, designFieldLabels, designValueLabel } from "@/modules/duct-rental/components/design-editor";
import { RequestForm } from "@/modules/duct-rental/components/request-form";
import { AuthShell } from "@/components/auth/auth-shell";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => <span data-test-image={props.src} /> }));
vi.mock("@/components/auth/logo-motion", () => ({ LogoMotion: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/modules/duct-rental/components/use-resource", () => ({ useResource: () => ({ data: { teams: [], coordinators: [] }, error: "", loading: false }) }));
const roots: ReturnType<typeof createRoot>[] = [];
afterEach(() => { act(() => roots.splice(0).forEach(root => root.unmount())); document.body.innerHTML = ""; });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("W3b presentation quick wins", () => {
  it("F01 gives a safe next step without inventing a contact address", () => {
    const html = renderToStaticMarkup(<AuthShell title="เข้าสู่ระบบ"><span>ฟอร์ม</span></AuthShell>);
    expect(html).toContain("หัวหน้าทีมหรือผู้ประสานงาน");
    expect(html).toContain("ไม่ต้องส่งรหัสผ่าน");
    expect(renderToStaticMarkup(<AuthShell title="เข้าสู่ระบบ" contactText="ศูนย์ช่วยเหลือภายใน"><span /></AuthShell>)).toContain("ศูนย์ช่วยเหลือภายใน");
  });
  it("F02 shared FormField applies field skin without replacing domain classes or toggle skin", () => {
    expect(renderToStaticMarkup(<FormField label="ชื่อ"><input className="domain" /></FormField>)).toContain('class="domain ui-field-control"');
    expect(renderToStaticMarkup(<FormField label="เลือก"><input type="checkbox" /></FormField>)).not.toContain("ui-field-control");
  });
  it.each([
    [401, "เข้าสู่ระบบอีกครั้ง"], [403, "ขอสิทธิ์"], [409, "โหลดข้อมูลล่าสุด"], [422, "ตรวจช่องที่กรอก"], [503, "ตรวจการเชื่อมต่อ"],
  ])("F22 maps status %s into actionable Thai without upstream details", (status, expected) => {
    const text = workspaceErrorCopy({ info: { status, requestId: "ref-test-1" }, message: "SELECT secret FROM internal" });
    expect(text).toContain(expected); expect(text).toContain("ref-test-1"); expect(text).not.toContain("SELECT");
  });
  it("F22 never leaks arbitrary network messages or unsafe reference strings", () => {
    expect(workspaceErrorCopy(new Error("Failed to fetch SECRET"))).not.toContain("SECRET");
    expect(workspaceErrorCopy({ requestId: "SELECT * FROM internal" })).not.toContain("SELECT");
    for (const path of ["site-facility", "permission-out"]) {
      const source = readFileSync(`src/modules/${path}/workspace.tsx`, "utf8");
      expect(source).not.toMatch(/setError\([^;]*\.message/);
    }
    expect(readFileSync("src/components/map-workspace/dataset-workspace.tsx", "utf8")).not.toMatch(/setError\([^;]*\.message/);
  });
  it("W3-fix2 dataset reads enforce object scope in one SQL predicate", () => {
    const source = readFileSync("src/modules/permission-out/service.ts", "utf8");
    expect(source).toContain("public.pout_access(${capability(actor,\"dataset.manage\")},d.owner_id,d.team_id)");
    expect(source).toMatch(/listVersions[\s\S]*join public\.pout_datasets d[\s\S]*pout_access/);
    expect(source).toMatch(/downloadSourceFile[\s\S]*join public\.pout_datasets d[\s\S]*pout_access/);
    expect(source).toMatch(/if \(values\.datasetId\)[\s\S]*pout_access[\s\S]*if \(!dataset\) throw new PermissionOutError/);
  });
  it("F25 editor and review share Thai labels and display-only enum translation", () => {
    expect(designFieldLabels.projectName).toBe("ชื่อโครงการ");
    expect(designFieldLabels.ownerDuct).toBe("เจ้าของท่อ");
    expect(designValueLabel("jobType", "Network")).toBe("งานโครงข่าย");
    const html = renderToStaticMarkup(<DesignEditor values={{ jobType: "Network" }} errors={{ ownerDuct: "Invalid option: NT" }} change={() => {}} />);
    expect(html).toContain('value="Network"'); expect(html).toContain("งานโครงข่าย");
    expect(html).not.toContain("Invalid option");
  });
  it("F25 create form opens review with Thai field names, never field keys", () => {
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host); roots.push(root);
    act(() => root.render(<RequestForm user={{ id: "TEST", displayName: "ผู้ทดสอบ", email: "test@example.invalid" }} permissions={["duct_rental.request.create"]} />));
    const review = [...host.querySelectorAll("button")].find(button => button.textContent === "ตรวจทาน");
    expect(review).toBeDefined(); act(() => review!.click());
    expect(host.textContent).toContain("ชื่อโครงการ"); expect(host.textContent).toContain("เจ้าของท่อ");
    expect(host.textContent).not.toContain("projectName"); expect(host.textContent).not.toContain("ownerDuct");
    expect(host.textContent).not.toContain("Network");
  });
  it("F17 full material code is always visible without hover (shared CSS contract)", () => {
    const css = readFileSync("src/styles/ui.css", "utf8");
    expect(css).toMatch(/\.po-table td\.po-material-code\s*\{[^}]*white-space:normal;[^}]*overflow:visible;[^}]*overflow-wrap:anywhere;/);
  });
  it("F30 root legacy specification points to one current owner without removing history", () => {
    const old = readFileSync("DESIGN_SYSTEM.md", "utf8");
    expect(old).toContain("HISTORICAL"); expect(old).toContain("docs/product/design-system.md");
    expect(old).toContain("260px/80px");
    expect(readFileSync("docs/product/design-system.md", "utf8")).toContain("Owner: UX/UI (`hermes-ux-ui`)");
  });
});
