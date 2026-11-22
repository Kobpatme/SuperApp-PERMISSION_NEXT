// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { diffCapabilityGrants, summarizeAdminFormDiff } from "@/lib/admin-form-diff";
import { AdminCapabilityFilter, AdminChangeReview, filterCapabilities, type CapabilityFilterItem } from "./admin-capability-filter";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const rows: CapabilityFilterItem[] = [
  { code: "building.record.read", labelTh: "ดูข้อมูลอาคาร", descriptionTh: "อ่านอาคาร", moduleId: "buildings", moduleName: "ข้อมูลอาคาร" },
  { code: "building.record.update", labelTh: "แก้ไขข้อมูลอาคาร", descriptionTh: "แก้ไขอาคาร", moduleId: "buildings", moduleName: "ข้อมูลอาคาร" },
  { code: "guarantee.case.read", labelTh: "ดูเงินประกัน", descriptionTh: "อ่านเงินประกัน", moduleId: "guarantees", moduleName: "เงินประกัน" },
];

describe("filterCapabilities", () => {
  it("matches Thai labels, codes, descriptions, and module names case-insensitively", () => {
    expect(filterCapabilities(rows, { query: "UPDATE", moduleId: "", selection: "all" }, new Set()).map(row => row.code)).toEqual(["building.record.update"]);
    expect(filterCapabilities(rows, { query: "เงินประกัน", moduleId: "", selection: "all" }, new Set()).map(row => row.code)).toEqual(["guarantee.case.read"]);
  });

  it("combines module and selected-state filters", () => {
    const selected = new Set(["building.record.read"]);
    expect(filterCapabilities(rows, { query: "", moduleId: "buildings", selection: "unselected" }, selected).map(row => row.code)).toEqual([
      "building.record.read", "building.record.update",
    ]);
  });

  it("keeps selected grants visible even when other filters do not match", () => {
    const selected = new Set(["guarantee.case.read"]);
    expect(filterCapabilities(rows, { query: "แก้ไข", moduleId: "buildings", selection: "unselected" }, selected).map(row => row.code)).toEqual([
      "building.record.update", "guarantee.case.read",
    ]);
  });

  it("renders a keyboard-accessible picker and reports all 82 capabilities", () => {
    const capabilities = Array.from({ length: 82 }, (_, index) => ({
      code: `module.capability.${index}`, labelTh: `สิทธิ์ ${index}`, descriptionTh: `รายละเอียด ${index}`,
      moduleId: `module-${index % 4}`, moduleName: `กลุ่ม ${index % 4}`,
    }));
    const html = renderToStaticMarkup(<AdminCapabilityFilter capabilities={capabilities} initiallySelected={[capabilities[81].code]} disabled={false} entryCodes={new Set()}/>);
    expect(html).toContain('type="search"');
    expect(html).toContain("ตรงกับตัวกรอง 82 จาก 82 สิทธิ์");
    expect(html).toContain(`checked="" value="${capabilities[81].code}"`);
  });

  it("shows a live added-grant review and disables save when no grants changed", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const initiallySelected = ["building.record.read"];

    function RolePermissionReviewHarness() {
      const [selected, setSelected] = useState(initiallySelected);
      const capabilityDiff = diffCapabilityGrants(initiallySelected, selected);
      const review = summarizeAdminFormDiff({ ...capabilityDiff, fields: [] });
      return <>
        <AdminCapabilityFilter capabilities={rows} initiallySelected={initiallySelected} disabled={false} entryCodes={new Set()} onSelectionChange={setSelected}/>
        <AdminChangeReview capabilityDiff={capabilityDiff} capabilityLabels={new Map(rows.map((item) => [item.code, item.labelTh]))} fields={[]}/>
        <button type="submit" disabled={!review.hasChanges}>บันทึกบทบาทและสิทธิ์</button>
      </>;
    }

    await act(async () => { root.render(<RolePermissionReviewHarness/>); });
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    expect(host.textContent).toContain("ไม่มีการเปลี่ยนแปลง");

    await act(async () => {
      host.querySelector<HTMLInputElement>('input[value="building.record.update"]')!.click();
    });

    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
    const review = host.querySelector(".admin-change-review")!;
    expect(review.textContent).toContain("แก้ไขข้อมูลอาคาร");
    expect(review.textContent).toContain("เพิ่มสิทธิ์ 1 รายการ");
    expect(review.classList.contains("is-warning")).toBe(true);

    act(() => root.unmount());
    host.remove();
  });
});
