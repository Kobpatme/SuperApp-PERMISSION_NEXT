import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  identity: vi.fn(), access: vi.fn(), detail: vi.fn(),
  StockAccessError: class StockAccessError extends Error {},
  StockUnavailableError: class StockUnavailableError extends Error {},
}));
vi.mock("@/lib/request-context", () => ({ requireApiIdentity: mocks.identity }));
vi.mock("@/lib/access", () => ({ getAccessContext: mocks.access }));
vi.mock("@/modules/po-tracking/stock/service", () => ({
  getStockDetail: mocks.detail,
  StockAccessError: mocks.StockAccessError,
  StockUnavailableError: mocks.StockUnavailableError,
}));

import { GET } from "./route";

const request = (query = "material=0001&unit=PC") => new Request(`http://localhost/api/po-tracking/stock/detail?${query}`);

describe("stock detail API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.identity.mockResolvedValue({ ok: true, user: { id: "u1" } });
    mocks.access.mockResolvedValue({ allowed: true, userId: "u1", subject: { userId: "u1" } });
    mocks.detail.mockResolvedValue({ materialCode: "0001", unit: "PC" });
  });

  it("loads one exact material and unit through the existing authorized service", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(mocks.detail).toHaveBeenCalledWith({ userId: "u1", subject: { userId: "u1" } }, "0001", "PC");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("rejects missing exact keys without querying stock", async () => {
    const response = await GET(request("material=0001"));
    expect(response.status).toBe(400);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mocks.detail).not.toHaveBeenCalled();
  });

  it("returns no-store 403 before querying when module access is denied", async () => {
    mocks.access.mockResolvedValue({ allowed: false, userId: "u1", subject: null });
    const response = await GET(request());
    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mocks.detail).not.toHaveBeenCalled();
  });

  it("returns no-store 404 when the exact material and unit do not exist", async () => {
    mocks.detail.mockResolvedValue(null);
    const response = await GET(request());
    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("returns no-store 503 when Stock is unavailable", async () => {
    mocks.detail.mockRejectedValue(new mocks.StockUnavailableError("unavailable"));
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("returns the identity response before reading stock", async () => {
    mocks.identity.mockResolvedValue({ ok: false, response: Response.json({ code: "AUTHENTICATION_REQUIRED" }, { status: 401 }) });
    const response = await GET(request());
    expect(response.status).toBe(401);
    expect(mocks.access).not.toHaveBeenCalled();
    expect(mocks.detail).not.toHaveBeenCalled();
  });
});
