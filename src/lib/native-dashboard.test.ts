import { beforeEach, expect, it, vi } from "vitest";
import type { AccessContext } from "./access";
vi.mock("server-only", () => ({}));
const sources = vi.hoisted(() => ({ deposits: vi.fn(), buildings: vi.fn() }));
vi.mock("./deposit-list-server", () => ({ readDepositList: sources.deposits }));
vi.mock("./permission-building-server", () => ({ listPermissionBuildings: sources.buildings }));
vi.mock("./car-booking-service", () => ({ readCarOpenBookings: vi.fn() }));
vi.mock("./work-queue-server", () => ({ readWorkQueue: vi.fn() }));
vi.mock("@/modules/permission-out/service", () => ({ listProjects: vi.fn(), listSites: vi.fn() }));
import { loadNativeDashboardSource } from "./native-dashboard";
const access: AccessContext = { allowed: true, userId: "fixture", email: "fixture@example.test", displayName: "Fixture", permissions: [], passwordChangeRequired: false, isDevelopmentSession: false };
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("DATABASE_URL", "postgres://fixture@localhost/unused"); });
it("finds actionable guarantees beyond the old 250-row window", async () => {
  sources.deposits.mockResolvedValue({ filtered: [
    ...Array.from({ length: 600 }, (_, i) => ({ id: String(i), status: "Cancel" })),
    { id: "old-overdue", status: "new", place: "Old case", dateDue: "2020-01-01", deposit: "100", ownerId: "fixture" },
  ] });
  const result = await loadNativeDashboardSource("guarantees", access);
  expect(result.source.status).toBe("ready");
  expect(result.items.map(item => item.id)).toContain("old-overdue");
  expect(sources.deposits).toHaveBeenCalledWith(expect.anything(), access);
});
it("continues past confirmed buildings before declaring the queue empty", async () => {
  sources.buildings.mockResolvedValueOnce({ state: "ready", items: Array.from({ length: 100 }, (_, i) => ({ id: String(i), status: "Permission Confirmed" })), nextCursor: "older" })
    .mockResolvedValueOnce({ state: "ready", items: [{ id: "old-review", nameTh: "Review", status: "Check Permission" }], nextCursor: null });
  const result = await loadNativeDashboardSource("buildings", access);
  expect(result.items.map(item => item.id)).toEqual(["old-review"]);
  expect(sources.buildings).toHaveBeenCalledTimes(2);
});
it("does not present a partial building scan as a healthy empty queue", async () => {
  sources.buildings.mockResolvedValueOnce({ state: "ready", items: [], nextCursor: "older" })
    .mockResolvedValueOnce({ state: "unavailable", items: [], nextCursor: null });
  const result = await loadNativeDashboardSource("buildings", access);
  expect(result.source.status).toBe("unavailable");
  expect(result.items).toEqual([]);
});
it("never loads denied module data", async () => {
  await loadNativeDashboardSource("guarantees", { ...access, allowed: false });
  await loadNativeDashboardSource("buildings", { ...access, allowed: false });
  expect(sources.deposits).not.toHaveBeenCalled();
  expect(sources.buildings).not.toHaveBeenCalled();
});
