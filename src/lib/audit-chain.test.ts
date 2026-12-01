import { describe, expect, it } from "vitest";
import { createAuditChainHash, type AuditHashEvent } from "@/lib/audit-hash";
import { verifyAuditChain, type AuditChainRow } from "@/lib/audit-chain";

const secret = "s".repeat(32);
const event = (action: string): AuditHashEvent => ({ actorId: "actor", moduleId: "core", action, entityType: "thing", entityId: "id", requestId: action, before: null, after: { action }, metadata: {} });
function chain(actions: string[]): AuditChainRow[] {
  let previous: string | null = null;
  return actions.map((action, index) => {
    const base = event(action);
    const sequence = index + 1;
    const hash = createAuditChainHash(base, sequence, previous, secret);
    const row = { ...base, sequence, prevHash: previous, hash };
    previous = hash;
    return row;
  });
}

describe("audit hash chain", () => {
  it("accepts a continuous chain", () => expect(verifyAuditChain(chain(["one", "two"]), secret)).toEqual({ valid: true, failures: [] }));
  it("accepts legacy rows without sequence before the chain starts", () => {
    const legacy = { ...event("legacy"), sequence: null, prevHash: null, hash: null };
    expect(verifyAuditChain([legacy, ...chain(["one", "two"])], secret)).toEqual({ valid: true, failures: [] });
  });

  it("reports a deleted row as a sequence gap and broken predecessor", () => {
    const result = verifyAuditChain(chain(["one", "two", "three"]).filter((row) => row.sequence !== 2), secret);
    expect(result.valid).toBe(false);
    expect(result.failures.map((failure) => failure.reason)).toEqual(expect.arrayContaining(["sequence-gap", "prev-hash-mismatch"]));
  });
  it("reports swapped rows without accepting the reordered evidence", () => {
    const rows = chain(["one", "two"]);
    const result = verifyAuditChain([{ ...rows[0], ...rows[1], sequence: 1 }, { ...rows[1], ...rows[0], sequence: 2 }], secret);
    expect(result.valid).toBe(false);
    expect(result.failures.some((failure) => failure.reason === "hash-mismatch")).toBe(true);
  });
});
