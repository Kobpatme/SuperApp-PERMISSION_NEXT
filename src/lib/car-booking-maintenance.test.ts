import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ transaction: vi.fn(), execute: vi.fn(), logEvent: vi.fn() }));
vi.mock("./car-booking-db", () => ({
  getCarBookingDb: () => ({ transaction: mocks.transaction }),
}));
vi.mock("@/lib/logger", () => ({ logEvent: mocks.logEvent }));

import { acceptsNewCarBookings } from "./car-booking-maintenance";

const context = { actorId: crypto.randomUUID() };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("car booking acceptance setting", () => {
  it("keeps the environment pause as a hard override when the database accepts bookings", async () => {
    vi.stubEnv("CAR_BOOKING_ACCEPT_NEW_BOOKINGS", "false");
    mocks.transaction.mockImplementation(async (run: (tx: { execute: typeof mocks.execute }) => Promise<boolean>) => {
      mocks.execute.mockResolvedValueOnce([]).mockResolvedValueOnce([{ accept_new_bookings: true }]);
      return run({ execute: mocks.execute });
    });

    await expect(acceptsNewCarBookings(context)).resolves.toBe(false);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("uses the database setting and fails closed when the read fails", async () => {
    mocks.transaction.mockImplementationOnce(async (run: (tx: { execute: typeof mocks.execute }) => Promise<boolean>) => {
      mocks.execute.mockResolvedValueOnce([]).mockResolvedValueOnce([{ accept_new_bookings: false }]);
      return run({ execute: mocks.execute });
    });
    await expect(acceptsNewCarBookings(context)).resolves.toBe(false);

    mocks.transaction.mockRejectedValueOnce(new Error("missing migration"));
    await expect(acceptsNewCarBookings(context)).resolves.toBe(false);
  });

  it("fails closed when a database query rejects", async () => {
    mocks.transaction.mockImplementationOnce(async (run: (tx: { execute: typeof mocks.execute }) => Promise<boolean>) => {
      mocks.execute.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("permission denied"));
      return run({ execute: mocks.execute });
    });

    await expect(acceptsNewCarBookings(context)).resolves.toBe(false);
    expect(mocks.logEvent).toHaveBeenCalledWith("error", "car_booking.acceptance_setting_read_failed", expect.objectContaining({ error: "permission denied" }));
  });

  it("defaults to accepting bookings when the setting row does not exist", async () => {
    mocks.transaction.mockImplementationOnce(async (run: (tx: { execute: typeof mocks.execute }) => Promise<boolean>) => {
      mocks.execute.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
      return run({ execute: mocks.execute });
    });

    await expect(acceptsNewCarBookings(context)).resolves.toBe(true);
  });
});
