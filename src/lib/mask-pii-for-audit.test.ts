import { describe, expect, it } from "vitest";
import { maskPiiForAudit } from "./mask-pii-for-audit";

describe("maskPiiForAudit", () => {
  it("masks email and names, removes contact identifiers, and preserves traceable fields", () => {
    const raw = { id: "target-id", email: "target@example.test", displayName: "Target Person", status: "inactive",
      positionId: "position-id", phone: "+1-555-0100", address: "1 Example Road", nationalId: "123456789" };
    const result = maskPiiForAudit(raw);
    const json = JSON.stringify(result);
    expect(result).toMatchObject({ id: "target-id", email: "t***@example.test", displayName: "***", status: "inactive", positionId: "position-id" });
    expect(result.email).toMatch(/^[^@\s]\*{3}@[^@\s]+\.[a-z]{2,}$/i);
    expect(json).not.toContain("target@example.test");
    for (const pii of ["Target Person", "+1-555-0100", "1 Example Road", "123456789"]) expect(json).not.toContain(pii);
    expect(result).not.toHaveProperty("phone");
    expect(result).not.toHaveProperty("address");
    expect(result).not.toHaveProperty("nationalId");
  });
});
