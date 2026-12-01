import type { ModuleCapability } from "@/lib/module-contract";
import { stockMutationPermissions } from "@/modules/po-tracking/stock/permissions";

const scopes = ["OWN", "TEAM", "SELECTED_TEAMS", "ALL"] as const;
function capability(code: string, labelTh: string, risk: ModuleCapability["risk"] = "normal", allowedScopes: ModuleCapability["allowedScopes"] = [...scopes]): ModuleCapability {
  return { code, labelTh, descriptionTh: labelTh, risk, allowedScopes };
}
export const siteFacilityCapabilityCodes = {
  moduleView: "site_facility.module.view",
  siteRead: "site_facility.site.read",
  siteUpdate: "site_facility.site.update",
  commentCreate: "site_facility.comment.create",
  reportExport: "site_facility.report.export",
  opexRead: "site_facility.opex.read",
  datasetManage: "site_facility.dataset.manage",
  datasetPublish: "site_facility.dataset.publish",
} as const;

/** Forward-only aliases copied by migration 0081; runtime checks use canonical MOD2 codes. */
export const siteFacilityCapabilityAliases = {
  "permission_out.site.read": siteFacilityCapabilityCodes.siteRead,
  "permission_out.site.update": siteFacilityCapabilityCodes.siteUpdate,
  "permission_out.comment.create": siteFacilityCapabilityCodes.commentCreate,
  "permission_out.opex.read": siteFacilityCapabilityCodes.opexRead,
} as const;

export const carBookingCapabilities = [
  capability("car_booking.module.use", "ใช้งานระบบจองรถ", "normal", ["OWN"]),
  capability("car_booking.module.admin", "ดูแลระบบจองรถ", "administrative", ["ALL"]),
];
export const workCapabilities = [
  capability("work.task.read", "ดูงาน"), capability("work.task.manage", "จัดการงาน", "sensitive"),
  capability("work.task.create", "เพิ่มงาน"), capability("work.task.update", "แก้ไขงาน"),
  capability("work.task.assign", "มอบหมายงาน", "sensitive"), capability("work.task.delete", "ลบและกู้คืนงาน", "sensitive"), capability("work.note.create", "เพิ่มบันทึกงาน"),
  capability("work.manual_entry.create", "บันทึกงานนอกระบบ"), capability("work.report.read", "ดูรายงานงาน"),
  capability("kpi.score.read", "ดูคะแนนและที่มาของ KPI"), capability("kpi.team.read", "ดู KPI ทีม"),
  capability("kpi.rule.manage", "จัดการกฎ KPI", "administrative"),
  capability("kpi.adjustment.request", "ขอปรับปรุง KPI", "sensitive"), capability("kpi.adjustment.approve", "อนุมัติการปรับปรุง KPI", "sensitive"),
];
export const buildingCapabilities = [
  capability("building.record.read", "ดูข้อมูลอาคาร", "normal", ["TEAM", "SELECTED_TEAMS", "ALL"]),
  capability("building.record.create", "เพิ่มอาคาร"), capability("building.record.update", "แก้ไขข้อมูลอาคาร"),
  capability("building.attachment.read", "ดูเอกสารอาคาร"), capability("building.attachment.upload", "อัปโหลดเอกสารอาคาร", "sensitive"),
  capability("pricing.estimate.read", "ดูใบเสนอราคา"), capability("pricing.estimate.create", "สร้างใบเสนอราคา"),
  capability("pricing.estimate.update", "แก้ไขใบเสนอราคา"), capability("pricing.estimate.submit", "ส่งตรวจใบเสนอราคา"),
  capability("pricing.estimate.approve", "อนุมัติใบเสนอราคา", "sensitive"),
];
export const guaranteeCapabilities = [
  capability("guarantee.case.read", "ดูเงินประกัน"), capability("guarantee.case.manage", "จัดการเวิร์กโฟลว์เงินประกัน", "sensitive"),
  capability("guarantee.case.create", "สร้างรายการเงินประกัน"), capability("guarantee.case.update", "แก้ไขรายการเงินประกัน", "sensitive"),
  capability("guarantee.refund.request", "ขอคืนเงินประกัน", "sensitive"), capability("guarantee.refund.approve", "อนุมัติคืนเงินประกัน", "sensitive"),
  capability("guarantee.refund.record", "บันทึกการคืนเงิน", "sensitive"), capability("guarantee.tl.work", "ดำเนินงานที่ได้รับมอบหมาย (TL)", "sensitive", ["OWN"]),
];
export const poTrackingCapabilities = [
  capability("po_tracking.po.read", "ดูรายการติดตาม PO", "normal", ["ALL"]),
  capability("po_tracking.po.manage", "แก้ไขสถานะ ETA และหมายเหตุ PO", "sensitive", ["ALL"]),
  capability("po_tracking.receipt.record", "บันทึกการรับของ", "sensitive", ["ALL"]),
  capability("po_tracking.receipt.correct", "แก้ไขการรับของด้วยการยกเลิกและบันทึกใหม่", "sensitive", ["ALL"]),
  capability("po_tracking.price.read", "ดูราคาและมูลค่า PO", "sensitive", ["ALL"]),
  capability("po_tracking.report.read", "ดูแดชบอร์ดและรายงาน PO", "normal", ["ALL"]),
  capability("po_tracking.import.manage", "ตรวจสอบการนำเข้าและกระทบยอด PO", "administrative", ["ALL"]),
  capability(stockMutationPermissions.importExcel, "นำเข้า Stock จาก Excel", "administrative", ["ALL"]),
  capability(stockMutationPermissions.edit, "แก้ไขข้อมูล Stock", "sensitive", ["ALL"]),
  capability(stockMutationPermissions.managePhotos, "จัดการรูปภาพ Stock", "sensitive", ["ALL"]),
];
export const coreCapabilities = [
  capability("core.holiday.manage", "จัดการวันหยุด", "administrative", ["ALL"]), capability("core.system_link.manage", "จัดการลิงก์ระบบ", "administrative", ["ALL"]), capability("core.announcement.manage", "จัดการประกาศ", "administrative", ["ALL"]),
  capability("core.profile.read", "ดูผู้ใช้", "administrative", ["ALL"]), capability("core.profile.update", "แก้ไขโปรไฟล์", "administrative", ["ALL"]),
  capability("core.user.manage", "จัดการบัญชีและความปลอดภัย", "administrative", ["ALL"]),
  capability("core.position.manage", "จัดการตำแหน่ง", "administrative", ["ALL"]),
  capability("core.team.read", "ดูทีม", "administrative", ["ALL"]), capability("core.team.manage", "จัดการทีม", "administrative", ["ALL"]),
  capability("core.role.manage", "จัดการบทบาทและสิทธิ์", "administrative", ["ALL"]),
  capability("core.access_request.approve", "พิจารณาคำขอสิทธิ์", "administrative", ["ALL"]), capability("core.audit.read", "ดูประวัติการตรวจสอบ", "administrative", ["ALL"]),
  capability("activity.event.read", "ดูกิจกรรม"), capability("activity.event.correct", "แก้ไขกิจกรรมด้วยรายการปรับปรุง", "sensitive"),
  capability("notification.inbox.read", "ดูการแจ้งเตือนของตนเอง", "normal", ["OWN", "ALL"]), capability("notification.inbox.update", "อ่านการแจ้งเตือนของตนเอง", "normal", ["OWN", "ALL"]),
];
