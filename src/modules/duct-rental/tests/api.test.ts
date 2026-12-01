import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ access: vi.fn(), create: vi.fn(), list: vi.fn() }));
vi.mock("@/lib/access", () => ({ getAccessContext: mocks.access }));
vi.mock("@/lib/request-context", () => ({ authenticationRequiredResponse: () => Response.json({ code: "AUTHENTICATION_REQUIRED" }, { status: 401 }) }));
vi.mock("../server/requests", () => ({ createRequest: mocks.create, listRequests: mocks.list, changeRequest: vi.fn(), readRequest: vi.fn() }));
import { ductRentalOperationKeys, UNKNOWN_OPERATION_MESSAGE_THAI, handleDuctRentalRequest, resolveDuctRentalOperation } from "../server/api";

describe("duct API uses only verified Core identity", () => {
  const actor = randomUUID();
  beforeEach(() => { vi.stubEnv("APP_ORIGIN", "http://localhost"); vi.clearAllMocks(); mocks.access.mockResolvedValue({ userId: actor, allowed: true, passwordChangeRequired: false }); mocks.create.mockResolvedValue({ id: randomUUID() }); mocks.list.mockResolvedValue({ rows: [] }); });
  const post = (body: string, headers: Record<string, string> = {}) => new Request("http://localhost/api/duct-rental/requests", { method: "POST", headers: { Origin: "http://localhost", "Content-Type": "application/json", "Idempotency-Key": randomUUID(), ...headers }, body });
  it("denies anonymous direct requests before any business service", async () => {
    mocks.access.mockResolvedValue({ userId: "", allowed: false });
    expect((await handleDuctRentalRequest(post("{}"), ["requests"])).status).toBe(401); expect(mocks.create).not.toHaveBeenCalled();
  });
  it.each([{ allowed: false }, { passwordChangeRequired: true }])("denies disabled grants/account state %j", async state => {
    mocks.access.mockResolvedValue({ userId: actor, allowed: true, passwordChangeRequired: false, ...state });
    expect((await handleDuctRentalRequest(post("{}"), ["requests"])).status).toBe(403); expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rejects cross-origin, missing idempotency and oversized streamed bodies", async () => {
    expect((await handleDuctRentalRequest(post("{}", { Origin: "http://untrusted.test" }), ["requests"])).status).toBe(403);
    expect((await handleDuctRentalRequest(post("{}", { "Idempotency-Key": "" }), ["requests"])).status).toBe(400);
    expect((await handleDuctRentalRequest(post(JSON.stringify({ large: "x".repeat(65536) })), ["requests"])).status).toBe(413);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("ignores forged actor and authorization flags; passes only the verified session actor", async () => {
    const response = await handleDuctRentalRequest(post(JSON.stringify({ design: {}, actorId: randomUUID(), role: "admin", canSubmit: true })), ["requests"]);
    expect(response.status).toBe(200);
    expect(mocks.create).toHaveBeenCalledWith({}, null, expect.any(String), { actorId: actor, requestId: expect.any(String) }, false);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("returns bounded validation errors without internal details", async () => {
    const response = await handleDuctRentalRequest(post("not-json"), ["requests"]);
    expect(response.status).toBe(400); expect(await response.json()).toMatchObject({ code: "PAYLOAD" });
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("returns an explicit unavailable response for the unimplemented datasets feature", async () => {
    const response = await handleDuctRentalRequest(new Request("http://localhost/api/duct-rental/datasets"), ["datasets"]);
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ code: "DUCT_DATASETS_UNAVAILABLE", message: "ฟีเจอร์ชุดข้อมูลยังไม่เปิดให้ใช้งาน" });
  });

  it("returns Thai error message for unknown operations with typed handler lookup", async () => {
    const id = randomUUID();
    const response = await handleDuctRentalRequest(post("{}"), ["requests", id, "unknown_action"]);
    expect(response.status).toBe(404);
    const json = await response.json();
    expect(json.code).toBe("NOT_FOUND");
    expect(json.message).toBe(UNKNOWN_OPERATION_MESSAGE_THAI);
    expect(json.message).toBe("ไม่พบคำสั่งที่ต้องการ");
  });
});

describe("duct API dispatcher", () => {
  const id = randomUUID();
  it.each([
    ["GET", ["requests"]], ["GET", ["requests", id]], ["GET", ["requests", id, "summary"]],
    ["GET", ["requests", id, "nt-template"]], ["GET", ["requests", id, "nt-preview"]],
    ["GET", ["documents", id]], ["GET", ["assets", id]], ["GET", ["cables"]],
    ["GET", ["options"]], ["GET", ["settings"]], ["GET", ["tracking"]], ["GET", ["processes"]],
    ["GET", ["renewals", id]], ["GET", ["cancellations", id]], ["GET", ["signatures"]], ["GET", ["events"]],
    ["POST", ["requests"]], ["POST", ["requests", id, "documents"]], ["POST", ["requests", id, "nt-form"]],
    ["POST", ["requests", id, "assign"]], ["POST", ["requests", id, "accept"]], ["POST", ["requests", id, "submit"]],
    ["POST", ["requests", id, "save"]], ["POST", ["requests", id, "archive"]],
    ["POST", ["cables"]], ["POST", ["cables", id, "change"]], ["POST", ["renewals"]],
    ["POST", ["renewals", id, "review"]], ["POST", ["renewals", id, "documents"]],
    ["POST", ["renewals", id, "advance"]], ["POST", ["renewals", id, "archive"]],
    ["POST", ["cancellations"]], ["POST", ["cancellations", id, "advance"]],
    ["POST", ["cancellations", id, "reject"]], ["POST", ["cancellations", id, "archive"]],
    ["POST", ["signatures", id, "preview"]], ["POST", ["signatures", id, "sign"]],
    ["POST", ["signatures", id, "revoke"]], ["POST", ["assets"]],
    ["POST", ["assets", id, "default"]], ["POST", ["assets", id, "archive"]], ["POST", ["settings"]],
  ] as const)("resolves the UI operation %s %j", (method, path) => {
    const operation = resolveDuctRentalOperation(method, [...path]);
    expect(operation).toBeDefined();
    expect(ductRentalOperationKeys).toContain(operation);
  });

  it("rejects operations outside the explicit command surface", () => {
    expect(resolveDuctRentalOperation("POST", ["requests", id, "destroy"])).toBeUndefined();
  });
});
