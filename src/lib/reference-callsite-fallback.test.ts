import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ log: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logEvent: mocks.log }));

import { allocateBuildingReference } from "@/lib/building-editor-server";
import { allocateQuotationReference } from "@/lib/quotation-server";
import { allocateDuctRequestReference } from "@/modules/duct-rental/server/requests";

const id = "12345678-90ab-4cde-8f01-234567890abc";
const missing = Object.assign(new Error("next_reference does not exist"), { code: "42883" });
const tx = (execute: () => Promise<unknown>) => ({ execute }) as never;

describe("next_reference deployment fallback", () => {
  it("keeps database references when migration 0083 is present", async () => {
    await expect(allocateBuildingReference(tx(async () => [{ reference: "BLD-2026-000001" }]), id)).resolves.toBe("BLD-2026-000001");
    await expect(allocateQuotationReference(tx(async () => [{ reference: "PN-2026-000001" }]), id)).resolves.toBe("PN-2026-000001");
    await expect(allocateDuctRequestReference(tx(async () => [{ reference: "RQ-2026-000001" }]), id)).resolves.toBe("RQ-2026-000001");
  });

  it("uses each legacy id format and logs only once per call site for SQLSTATE 42883", async () => {
    await expect(allocateBuildingReference(tx(async () => { throw missing; }), id)).resolves.toBe("BLD-12345678-90a");
    await expect(allocateBuildingReference(tx(async () => { throw missing; }), id)).resolves.toBe("BLD-12345678-90a");
    await expect(allocateQuotationReference(tx(async () => { throw missing; }), id)).resolves.toBe("PN-12345678-90A");
    await expect(allocateQuotationReference(tx(async () => { throw missing; }), id)).resolves.toBe("PN-12345678-90A");
    await expect(allocateDuctRequestReference(tx(async () => { throw missing; }), id)).resolves.toMatch(/^RQ-\d{4}-12345678$/);
    await expect(allocateDuctRequestReference(tx(async () => { throw missing; }), id)).resolves.toMatch(/^RQ-\d{4}-12345678$/);
    expect(mocks.log).toHaveBeenCalledTimes(3);
  });

  it("surfaces every database error other than undefined_function", async () => {
    const failure = Object.assign(new Error("database unavailable"), { code: "08006" });
    await expect(allocateBuildingReference(tx(async () => { throw failure; }), id)).rejects.toBe(failure);
    await expect(allocateQuotationReference(tx(async () => { throw failure; }), id)).rejects.toBe(failure);
    await expect(allocateDuctRequestReference(tx(async () => { throw failure; }), id)).rejects.toBe(failure);
  });
});
