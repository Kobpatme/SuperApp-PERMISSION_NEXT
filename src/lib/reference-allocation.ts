/** Legacy `BLD-<id>` and sequenced `BLD-2026-000123` references are both valid opaque strings; never parse them. */
export type ReferenceKind = "building" | "quotation" | "duct_request";

type ReferenceRow = { reference: string };
type ReferenceExecutor = () => Promise<Iterable<ReferenceRow>>;

const fallbackPrefixes: Record<ReferenceKind, string> = {
  building: "BLD",
  quotation: "PN",
  duct_request: "RQ",
};

function isUndefinedFunction(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "42883");
}

export async function allocateReference(kind: ReferenceKind, rowId: string, execute: ReferenceExecutor) {
  try {
    const [allocated] = Array.from(await execute());
    if (!allocated?.reference) throw new Error("Reference allocation returned an empty value");
    return allocated.reference;
  } catch (error) {
    if (!isUndefinedFunction(error)) throw error;
    const stableId = rowId.replaceAll("-", "").toUpperCase();
    if (!/^[0-9A-F]{32}$/.test(stableId)) throw new Error("Reference fallback requires a UUID row id");
    return `${fallbackPrefixes[kind]}-F-${stableId}`;
  }
}
