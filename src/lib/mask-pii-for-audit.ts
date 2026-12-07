/** Mask personal data in permanent-delete snapshots; retain identifiers for PDPA accountability. */
export function maskPiiForAudit(snapshot: Record<string, unknown>): Record<string, unknown> {
  const masked: Record<string, unknown> = { ...snapshot };
  if (typeof masked.email === "string") {
    const [local, ...domain] = masked.email.split("@");
    masked.email = domain.length && local ? `${local[0]}***@${domain.join("@")}` : "***";
  }
  for (const key of ["displayName", "display_name"]) {
    if (key in masked) masked[key] = "***";
  }
  for (const key of Object.keys(masked)) {
    if (/(phone|mobile|address|national.?id|citizen.?id|passport)/i.test(key)) delete masked[key];
  }
  return masked;
}
