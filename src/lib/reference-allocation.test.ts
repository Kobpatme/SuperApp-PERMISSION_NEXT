import { describe, expect, it, vi } from "vitest";
import { allocateReference } from "./reference-allocation";

const rowId = "11111111-2222-4333-8444-555555555555";

describe("allocateReference", () => {
  it("returns a successful database allocation unchanged", async () => {
    const execute = vi.fn().mockResolvedValue([{ reference: "BLD-2026-000001" }]);

    await expect(allocateReference("building", rowId, execute)).resolves.toBe("BLD-2026-000001");
    expect(execute).toHaveBeenCalledOnce();
  });

  it("uses a deterministic row-id reference when next_reference is undefined", async () => {
    const execute = vi.fn().mockRejectedValue(Object.assign(new Error("undefined function"), { code: "42883" }));

    await expect(allocateReference("quotation", rowId, execute)).resolves.toBe("PN-F-11111111222243338444555555555555");
  });

  it("does not hide allocation errors other than undefined_function", async () => {
    const failure = Object.assign(new Error("database unavailable"), { code: "08006" });

    await expect(allocateReference("duct_request", rowId, async () => { throw failure; })).rejects.toBe(failure);
  });
});
