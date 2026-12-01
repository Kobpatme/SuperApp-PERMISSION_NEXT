"use client";
import { CABLE_TYPE_OPTIONS, OWNER_DUCT_OPTIONS, REQUEST_TYPE_OPTIONS, JOB_TYPE_OPTIONS, SERVICE_CENTER_OPTIONS, getDiameterForCable, getFiberTypeOptions } from "../schemas/design";
import { Field } from "./common";
import styles from "../ui-request/ui-request.module.css";
export type DesignValues = Record<string, string | number>;
const jobLabels: Record<string, string> = { Network: "งานโครงข่าย", Access: "งานเชื่อมต่อ", Regulatory: "งานกำกับดูแล" };
export function designValueLabel(name: string, value: string | number | undefined) {
  if (value == null || value === "") return "—";
  if (name === "requestType") return REQUEST_TYPE_OPTIONS.find(item => item.value === value)?.label ?? "ประเภทคำขอจากข้อมูลเดิม";
  if (name === "jobType") return jobLabels[String(value)] ?? "ประเภทงานจากข้อมูลเดิม";
  return String(value);
}
export function designFieldError(name: string, message?: string) {
  return !message ? undefined : /[ก-๙]/.test(message) ? message : `กรุณาตรวจ${designFieldLabels[name] ?? "ข้อมูลช่องนี้"}`;
}
export const designSections: { title: string; fields: { name: string; label: string; options?: readonly string[]; area?: boolean; number?: boolean; optional?: boolean }[] }[] = [
 { title: "ข้อมูลโครงการและประเภทคำขอ", fields: [{ name: "requestType", label: "ประเภทคำขอ", options: REQUEST_TYPE_OPTIONS.map(item => item.value) }, { name: "projectName", label: "ชื่อโครงการ" }, { name: "routeName", label: "ชื่อเส้นทาง / ถนน" }, { name: "ownerDuct", label: "เจ้าของท่อ", options: OWNER_DUCT_OPTIONS }, { name: "memoNumber", label: "เลขที่บันทึกข้อความ", optional: true }, { name: "routeDetail", label: "รายละเอียดเส้นทาง", area: true }, { name: "jobType", label: "ประเภทของงาน", options: JOB_TYPE_OPTIONS }, { name: "serviceCenter", label: "ศูนย์บริการ", options: SERVICE_CENTER_OPTIONS }, { name: "supportInfo", label: "ข้อมูลรองรับ", optional: true }] },
 { title: "รายละเอียดสายและพิกัด", fields: [{ name: "cableType", label: "ชนิดสาย", options: CABLE_TYPE_OPTIONS }, { name: "fiberType", label: "ชนิดเส้นใยนำแสง", options: [] }, { name: "cableCount", label: "จำนวนสาย (เส้น)", number: true, optional: true }, { name: "diameter", label: "เส้นผ่านศูนย์กลาง (มม.)", number: true }, { name: "distance", label: "ระยะทาง (เมตร)", number: true }, { name: "startCoords", label: "พิกัดต้นทาง" }, { name: "endCoords", label: "พิกัดปลายทาง" }, { name: "subDistrict", label: "ตำบล", optional: true }, { name: "district", label: "อำเภอ / เขต" }, { name: "province", label: "จังหวัด" }, { name: "postalCode", label: "รหัสไปรษณีย์", optional: true }, { name: "uihArea", label: "พื้นที่ / สัญญา UIH", optional: true }, { name: "permissionRequestNumber", label: "เลขที่คำขอใช้บริการท่อ", optional: true }] },
 { title: "ผู้ประสานงานออกแบบ", fields: [{ name: "designContactName", label: "ชื่อ-สกุลผู้ประสานงานออกแบบ", optional: true }, { name: "designContactPhone", label: "โทรศัพท์ผู้ประสานงานออกแบบ", optional: true }, { name: "designContactEmail", label: "อีเมลผู้ประสานงานออกแบบ", optional: true }] },
 { title: "ผู้ประสานหน้างาน", fields: [{ name: "installContactName", label: "ชื่อ-สกุลผู้ประสานหน้างาน", optional: true }, { name: "installContactPhone", label: "โทรศัพท์ผู้ประสานหน้างาน", optional: true }, { name: "installContactEmail", label: "อีเมลผู้ประสานหน้างาน", optional: true }] },
];
export const designFieldLabels: Record<string, string> = Object.fromEntries(designSections.flatMap(section => section.fields.map(field => [field.name, field.label])));
export function DesignEditor({ values, change, errors = {}, readonly = false }: { values: DesignValues; change: (values: DesignValues) => void; errors?: Record<string, string>; readonly?: boolean }) {
  if (readonly) return <>{designSections.map(section => <section key={section.title}><h3>{section.title}</h3><dl className={styles.details}>{section.fields.map(field => <div key={field.name}><dt>{field.label}</dt><dd>{designValueLabel(field.name, values[field.name])}</dd></div>)}</dl></section>)}</>;
  const set = (name: string, value: string) => {
    if (name === "cableType") change({ ...values, cableType: value, fiberType: "", diameter: "" });
    else if (name === "fiberType") change({ ...values, fiberType: value, diameter: getDiameterForCable(String(values.cableType), value) ?? "" });
    else change({ ...values, [name]: value });
  };
  return <>{designSections.map((section, index) => <details key={section.title} className={styles.panel} open={index < 2}><summary>{section.title}</summary><div className={styles.grid}>{section.fields.map(field => <Field key={field.name} label={`${field.label}${field.optional ? "" : " *"}`} full={field.area} error={designFieldError(field.name, errors[field.name])}>
    {field.area ? <textarea name={field.name} value={values[field.name] ?? ""} readOnly={readonly} onChange={event => set(field.name, event.target.value)} /> : field.options ? <select name={field.name} value={values[field.name] ?? ""} disabled={readonly} aria-invalid={!!errors[field.name]} onChange={event => set(field.name, event.target.value)}><option value="">เลือก{field.label}</option>{(field.name === "fiberType" ? getFiberTypeOptions(String(values.cableType ?? "")).map(item => item.fiberType) : field.options).map(value => <option key={value} value={value}>{designValueLabel(field.name, value)}</option>)}</select> : <input name={field.name} type={field.number ? "number" : "text"} step={field.name === "cableCount" ? "1" : "any"} onBlur={event => { if (field.name === "distance" && event.target.value !== "" && Number.isFinite(Number(event.target.value))) set(field.name, Number(event.target.value).toFixed(2)); }} value={values[field.name] ?? ""} readOnly={readonly || field.name === "diameter"} aria-invalid={!!errors[field.name]} onChange={event => set(field.name, event.target.value)} />}
  </Field>)}</div></details>)}</>;
}
