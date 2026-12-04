import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("../server/db", () => ({ getDuctRentalDb: () => ({ transaction: mocks.transaction }) }));

import { transaction } from "../server/transaction";

describe("duct transaction identity guard", () => {
  it("returns a typed identity-missing error before the business callback", async () => {
    const execute = vi.fn()
      .mockResolvedValueOnce([{ unsafe: false }])
      .mockResolvedValueOnce([]) // app.user_id
      .mockResolvedValueOnce([{ allowed: false }]);
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback({ execute }));
    const run = vi.fn();

    await expect(transaction({ actorId: randomUUID(), requestId: randomUUID() }, run)).rejects.toMatchObject({
      code: "DUCT_IDENTITY_MISSING",
      status: 403,
    });
    expect(run).not.toHaveBeenCalled();
  });
});
