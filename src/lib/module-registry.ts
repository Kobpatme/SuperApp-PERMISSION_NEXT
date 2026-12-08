import { defineModuleRegistry, capabilityCatalog } from "@/lib/module-contract";
import { buildingCapabilities, carBookingCapabilities, coreCapabilities, guaranteeCapabilities, poTrackingCapabilities, workCapabilities } from "@/lib/capabilities";
import { ductRentalManifest } from "@/modules/duct-rental/manifest";
import { moduleLifecycleCapability } from "@/lib/module-lifecycle-contract";
import { permissionOutManifest } from "@/modules/permission-out/manifest";
import { siteFacilityManifest } from "@/modules/site-facility/manifest";

export const modules = defineModuleRegistry([
  permissionOutManifest,
  siteFacilityManifest,
  ductRentalManifest,
  {
    id: "car-booking", version: "1.0.0", owner: "Operations", icon: "car", group: "operations", order: 40,
    lifecycle: "active", enabledByDefault: true, capabilities: carBookingCapabilities,
    entryPermissions: ["car_booking.module.use", "car_booking.module.admin"],
    number: 4, href: "/car-booking", name: "ระบบจองรถ", shortLabel: "จองรถ",
    description: "จองและคืนรถ บันทึกระหว่างทาง และรายงานการใช้รถ OSP",
    purpose: "การใช้รถของทีม", repository: "docs/legacy-car-booking",
    accent: "blue", searchTerms: ["จองรถ", "คืนรถ", "OSP"],
    navigationItems: [
      { href: "/car-booking", label: "ระบบจองรถ", icon: "car", activeMatch: "prefix" },
    ],
  },
  {
    id: "work",
    version: "1.0.0", owner: "Operations", icon: "work", group: "work", order: 10,
    lifecycle: "active", enabledByDefault: true, capabilities: workCapabilities,
    entryPermissions: ["work.task.read"], dashboardProvider: "work", searchProvider: "work",
    number: 1,
    href: "/work",
    name: "งานและ KPI",
    shortLabel: "งาน",
    description: "จัดการงาน ติดตามผล และตรวจสอบความคืบหน้าของทีม",
    purpose: "งานและผลการดำเนินงาน",
    repository: "Kobpatme/maxiwa_KPI",
    accent: "violet",
    searchTerms: ["maxiwa", "kpi", "งาน", "sla", "performance"],
  },
  {
    id: "buildings",
    version: "1.0.0", owner: "Operations", icon: "buildings", group: "operations", order: 20,
    lifecycle: "active", enabledByDefault: true, capabilities: buildingCapabilities,
    entryPermissions: ["building.record.read"], dashboardProvider: "buildings", searchProvider: "buildings",
    number: 2,
    href: "/buildings",
    name: "ข้อมูลอาคาร",
    shortLabel: "อาคาร",
    description: "ค้นหาข้อมูลอาคาร ค่าใช้จ่าย ใบเสนอราคา และเอกสารภายใน",
    purpose: "อาคารและเอกสาร",
    repository: "Kobpatme/Permission_Next",
    accent: "blue",
    searchTerms: ["permission", "อาคาร", "ค่าใช้จ่าย", "เอกสาร", "nas", "drawing"],
    navigationItems: [
      { href: "/buildings", label: "ข้อมูลอาคาร", icon: "buildings", activeMatch: "prefix" },
      { href: "/buildings/new", label: "เพิ่มอาคาร", icon: "info", activeMatch: "exact" },
    ],
  },
  {
    id: "guarantees",
    version: "1.0.0", owner: "Operations", icon: "guarantees", group: "operations", order: 30,
    lifecycle: "active", enabledByDefault: true, capabilities: guaranteeCapabilities,
    entryPermissions: ["guarantee.case.read", "guarantee.tl.work"], dashboardProvider: "guarantees", searchProvider: "guarantees",
    number: 3,
    href: "/guarantees",
    name: "เงินประกัน",
    shortLabel: "เงินประกัน",
    description: "ติดตามเอกสาร ขั้นตอน และสถานะการขอคืนเงินประกัน",
    purpose: "เงินประกันและการติดตาม",
    repository: "Kobpatme/maxiwa",
    accent: "amber",
    searchTerms: ["คืนเงิน", "ประกัน", "อาคาร", "ติดตาม", "เอกสาร"],
    navigationItems: [
      { href: "/guarantees", label: "ภาพรวมเงินประกัน", icon: "check", activeMatch: "prefix" },
      { href: "/guarantees?view=installation-team", label: "ทีมติดตั้ง", icon: "team", activeMatch: "query" },
    ],
  },
  {
    id: "po-tracking", version: "1.0.0", owner: "Operations", icon: "work", group: "operations", order: 50,
    lifecycle: "active", enabledByDefault: true, capabilities: poTrackingCapabilities,
    entryPermissions: ["po_tracking.po.read"],
    number: 5, href: "/po-tracking", name: "ติดตามใบสั่งซื้อ", shortLabel: "ใบสั่งซื้อ",
    description: "ติดตามใบสั่งซื้อ การรับของ ยอดคงค้าง และกำหนดรับของจากข้อมูลใบสั่งซื้อค้างส่ง",
    purpose: "ติดตามการจัดซื้อและรับของ", repository: "ข้อมูล/PO Pending Max.xlsx",
    accent: "blue", searchTerms: ["po", "pending", "รับของ", "จัดซื้อ", "vendor", "eta"],
    navigationItems: [
      { href: "/po-tracking", label: "ติดตามใบสั่งซื้อ", icon: "work", activeMatch: "exact" },
      { href: "/po-tracking/stock", label: "สต็อกวัสดุ", icon: "info", activeMatch: "prefix" },
    ],
  },
]);

export const capabilities = [...[...coreCapabilities, moduleLifecycleCapability].map(capability => ({ ...capability, moduleId: "core", moduleName: "ระบบกลาง" })), ...capabilityCatalog(modules)];

export const overviewDestination = {
  id: "overview",
  href: "/",
  name: "ภาพรวม",
  shortLabel: "HOME",
  description: "งานเร่งด่วนและรายการที่ต้องติดตามจากทุกระบบ",
  searchTerms: ["home", "หน้าหลัก", "ภาพรวม", "workspace"],
} as const;

export type ModuleId = (typeof modules)[number]["id"];

export function getModule(id: string) {
  return modules.find((module) => module.id === id);
}

export function getModuleIcon(id: string) {
  return getModule(id)?.icon ?? "work";
}

export function isModuleId(value: string): value is ModuleId {
  return modules.some((module) => module.id === value);
}
