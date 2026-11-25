import type { DataScopeType } from "@/lib/authorization";
import { workCapabilities } from "@/lib/capabilities";
import type { ModuleCapability } from "@/lib/module-contract";

export const jobTemplateKeys = ["staff", "section", "manager"] as const;
export type JobTemplateKey = (typeof jobTemplateKeys)[number];

export type JobTemplateCapability = {
  code: string;
  scopeType: DataScopeType;
};

export type JobTemplatePreset = {
  key: JobTemplateKey;
  roleCode: string;
  nameTh: string;
  descriptionTh: string;
  visibilityTh: string;
  kpiRightsTh: string;
  defaultScopeType: DataScopeType;
  capabilities: readonly JobTemplateCapability[];
};

const own = (code: string): JobTemplateCapability => ({ code, scopeType: "OWN" });
const team = (code: string): JobTemplateCapability => ({ code, scopeType: "TEAM" });
const selectedTeams = (code: string): JobTemplateCapability => ({ code, scopeType: "SELECTED_TEAMS" });

/*
 * Job-template presets are UI presets only: selecting one pre-fills the admin
 * drawer, but the template itself is never enforced as a grant ceiling. The
 * effective grant is governed by the existing server containment checks
 * (roleAssignmentDenial + scopeContainmentDenial) in the admin server actions;
 * jobTemplateAssignmentDenial() expresses the same rule for callers/tests and is
 * not wired into the server actions.
 */
export const jobTemplatePresets: readonly JobTemplatePreset[] = [
  {
    key: "staff",
    roleCode: "work_staff",
    nameTh: "พนักงาน",
    descriptionTh: "ทำงานและติดตามงานของตนเอง โดยไม่เห็นงานของเพื่อนร่วมทีม",
    visibilityTh: "เห็นงานใคร: เฉพาะงานของตนเอง",
    kpiRightsTh: "KPI ของตนเองเท่านั้น",
    defaultScopeType: "OWN",
    capabilities: [
      own("work.task.read"), own("work.task.create"), own("work.task.update"),
      own("work.note.create"), own("kpi.score.read"),
    ],
  },
  {
    key: "section",
    roleCode: "work_section",
    nameTh: "หัวหน้าส่วน",
    descriptionTh: "ดูและมอบหมายงานของพนักงานในทีมตนเอง พร้อมดูภาพรวม KPI ทีม",
    visibilityTh: "เห็นงานใคร: พนักงานในทีมตนเอง",
    kpiRightsTh: "KPI ของตนเอง และ KPI ทีม",
    defaultScopeType: "TEAM",
    capabilities: [
      team("work.task.read"), team("work.task.create"), team("work.task.update"),
      team("work.note.create"), team("work.task.assign"), team("work.report.read"),
      own("kpi.score.read"), team("kpi.team.read"),
    ],
  },
  {
    key: "manager",
    roleCode: "work_manager",
    nameTh: "ผู้จัดการ",
    descriptionTh: "ดู มอบหมาย และรายงานงานของทุกทีมที่ได้รับมอบหมาย โดยรองรับหลายทีม",
    visibilityTh: "เห็นงานใคร: ทุกทีมที่ได้รับมอบหมาย",
    kpiRightsTh: "KPI ของตนเอง และ KPI ทีมที่ได้รับมอบหมาย",
    defaultScopeType: "SELECTED_TEAMS",
    capabilities: [
      selectedTeams("work.task.read"), selectedTeams("work.task.assign"),
      selectedTeams("work.report.read"), selectedTeams("kpi.team.read"),
      own("kpi.score.read"),
    ],
  },
] as const;

export function validateJobTemplatePresets(
  templates: readonly unknown[],
  catalog: ReadonlyMap<string, Pick<ModuleCapability, "allowedScopes">>,
): asserts templates is readonly JobTemplatePreset[] {
  const seenKeys = new Set<string>();
  const seenRoleCodes = new Set<string>();
  for (const value of templates) {
    if (!value || typeof value !== "object") throw new Error("INVALID_JOB_TEMPLATE");
    const template = value as Partial<JobTemplatePreset>;
    if (!template.key || !jobTemplateKeys.includes(template.key) || seenKeys.has(template.key)) throw new Error(`INVALID_JOB_TEMPLATE_KEY:${template.key}`);
    if (!template.roleCode || seenRoleCodes.has(template.roleCode)) throw new Error(`INVALID_JOB_TEMPLATE_ROLE:${template.roleCode}`);
    if (!template.defaultScopeType || !Array.isArray(template.capabilities)) throw new Error(`INVALID_JOB_TEMPLATE:${template.key}`);
    seenKeys.add(template.key);
    seenRoleCodes.add(template.roleCode);
    const seenCapabilities = new Set<string>();
    for (const grant of template.capabilities as readonly JobTemplateCapability[]) {
      const capability = catalog.get(grant.code);
      if (!capability) throw new Error(`UNKNOWN_JOB_TEMPLATE_CAPABILITY:${grant.code}`);
      if (seenCapabilities.has(grant.code)) throw new Error(`DUPLICATE_JOB_TEMPLATE_CAPABILITY:${grant.code}`);
      if (!capability.allowedScopes.includes(grant.scopeType)) throw new Error(`JOB_TEMPLATE_SCOPE_NOT_ALLOWED:${grant.code}:${grant.scopeType}`);
      seenCapabilities.add(grant.code);
    }
  }
}

const workCapabilityCatalog = new Map(workCapabilities.map((capability) => [capability.code, capability]));
validateJobTemplatePresets(jobTemplatePresets, workCapabilityCatalog);

export function findJobTemplatePreset(value: unknown) {
  return jobTemplatePresets.find((template) => template.key === value);
}

export function jobTemplateScopes(template: JobTemplatePreset): Record<string, DataScopeType> {
  return Object.fromEntries(template.capabilities.map((grant) => [grant.code, grant.scopeType]));
}
