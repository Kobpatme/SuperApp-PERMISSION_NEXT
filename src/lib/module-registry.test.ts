import { describe, expect, it } from "vitest";
import { capabilities, getModule, isModuleId, modules } from "@/lib/module-registry";

describe("module registry", () => {
  it("keeps identifiers, routes, and display numbers unique", () => {
    expect(new Set(modules.map((module) => module.id)).size).toBe(modules.length);
    expect(new Set(modules.map((module) => module.href)).size).toBe(modules.length);
    expect(new Set(modules.map((module) => module.number)).size).toBe(modules.length);
  });

  it("resolves only registered modules", () => {
    expect(isModuleId("buildings")).toBe(true);
    expect(isModuleId("unknown")).toBe(false);
    expect(getModule("guarantees")?.href).toBe("/guarantees");
  });

  it("sorts modules by order field", () => {
    const orders = modules.map((module) => module.order);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(modules.map((module) => module.id)).toEqual([
      "work", "buildings", "guarantees", "car-booking", "duct-rental", "po-tracking", "permission-out", "site-facility",
    ]);
  });

  it("exposes navigation metadata for guarantees, buildings, car-booking", () => {
    const guarantees = getModule("guarantees")!;
    expect(guarantees.navigationItems).toBeDefined();
    expect(guarantees.navigationItems?.some((item) => item.href === "/guarantees")).toBe(true);
    expect(guarantees.navigationItems?.some((item) => item.href === "/guarantees?view=installation-team")).toBe(true);
    expect(guarantees.navigationItems?.some((item) => item.activeMatch === "query")).toBe(true);

    const buildings = getModule("buildings")!;
    expect(buildings.navigationItems).toBeDefined();
    expect(buildings.navigationItems?.some((item) => item.href === "/buildings/new")).toBe(true);

    const carBooking = getModule("car-booking")!;
    expect(carBooking.navigationItems).toBeDefined();
    expect(carBooking.navigationItems?.some((item) => item.href === "/car-booking")).toBe(true);

    const po = getModule("po-tracking")!;
    expect(po.href).toBe("/po-tracking");
    expect(po.entryPermissions).toEqual(["po_tracking.po.read"]);
    expect(po.capabilities.map((capability) => capability.code)).toContain("po_tracking.price.read");
    expect(po.capabilities).toEqual(expect.arrayContaining([
      expect.objectContaining({
        code: "po_tracking.stock.import",
        labelTh: "นำเข้า Stock จาก Excel",
        risk: "administrative",
        allowedScopes: ["ALL"],
      }),
      expect.objectContaining({
        code: "po_tracking.stock.edit",
        labelTh: "แก้ไขข้อมูล Stock",
        risk: "sensitive",
        allowedScopes: ["ALL"],
      }),
      expect.objectContaining({
        code: "po_tracking.stock_photos.manage",
        labelTh: "จัดการรูปภาพ Stock",
        risk: "sensitive",
        allowedScopes: ["ALL"],
      }),
    ]));
    expect(capabilities.filter((capability) => capability.moduleId === "po-tracking")).toHaveLength(10);
  });
});
