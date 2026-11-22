export type CapabilityGrantDiff = { added: string[]; removed: string[] };
export type AdminFieldDiff = { key: string; label: string; before: string; after: string };
export type AdminFormDiff = CapabilityGrantDiff & { fields: AdminFieldDiff[] };

const sortStrings = (values: Iterable<string>) => [...new Set(values)].sort((left, right) => left.localeCompare(right));

/** Compares saved and proposed grants in O(n log n), including output sorting. */
export function diffCapabilityGrants(before: Iterable<string>, after: Iterable<string>): CapabilityGrantDiff {
  const beforeSet = new Set(before);
  const afterSet = new Set(after);
  return {
    added: sortStrings([...afterSet].filter((code) => !beforeSet.has(code))),
    removed: sortStrings([...beforeSet].filter((code) => !afterSet.has(code))),
  };
}

function normalizeScalar(value: unknown): string {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") return String(value);
  const serialized = JSON.stringify(value);
  return serialized ?? String(value);
}

function normalizeFieldValue(value: unknown): string[] {
  if (Array.isArray(value)) return sortStrings(value.map(normalizeScalar).filter(Boolean));
  const scalar = normalizeScalar(value);
  return scalar ? [scalar] : [];
}

/**
 * Compares only keys present in `after`, which is the submitted field allow-list.
 * Empty scalar values are equivalent and arrays are compared as de-duplicated sets.
 */
export function diffFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  labels: Record<string, string> = {},
): AdminFieldDiff[] {
  return Object.keys(after).flatMap((key) => {
    const previous = normalizeFieldValue(before[key]);
    const next = normalizeFieldValue(after[key]);
    if (previous.length === next.length && previous.every((value, index) => value === next[index])) return [];
    return [{
      key,
      label: labels[key] ?? key,
      before: previous.filter(Boolean).join(", "),
      after: next.filter(Boolean).join(", "),
    }];
  });
}

export function summarizeAdminFormDiff(diff: AdminFormDiff): { summary: string; hasChanges: boolean } {
  const parts = [
    diff.added.length ? `เพิ่มสิทธิ์ ${diff.added.length} รายการ` : "",
    diff.removed.length ? `นำออก ${diff.removed.length} รายการ` : "",
    diff.fields.length ? `แก้ไขข้อมูล ${diff.fields.length} ช่อง` : "",
  ].filter(Boolean);
  return {
    summary: parts.join(" · ") || "ไม่มีการเปลี่ยนแปลง",
    hasChanges: parts.length > 0,
  };
}
