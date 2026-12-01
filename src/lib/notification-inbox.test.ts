import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getIdentityAccessContext: vi.fn(),
  select: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/access", () => ({ getIdentityAccessContext: mocks.getIdentityAccessContext }));
vi.mock("@/db", () => ({ getDb: () => ({ select: mocks.select }) }));

import { canReadNotificationInbox, canUpdateNotificationInbox, getNotificationInbox } from "./notification-inbox";
import type { AccessContext } from "./access";

describe("notification inbox authorization", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns a readable denied state and does not query notifications without the capability", async () => {
    mocks.getIdentityAccessContext.mockResolvedValue({
      userId: "user-1", subject: { userId: "user-1", teamIds: [], grants: [] },
    });

    await expect(getNotificationInbox()).resolves.toMatchObject({ state: "denied", canUpdate: false, items: [] });
    expect(mocks.select).not.toHaveBeenCalled();
  });

  it("allows the recipient-owned inbox when the capability is granted with OWN", async () => {
    const access: AccessContext = {
      userId: "user-1", email: "test@example.com", displayName: "Test", role: undefined, permissions: ["notification.inbox.read"],
      allowed: true, passwordChangeRequired: false, isDevelopmentSession: false,
      subject: { userId: "user-1", teamIds: [], grants: [
        { permission: "notification.inbox.read", scope: "OWN" as const },
      ] },
    };

    expect(canReadNotificationInbox(access)).toBe(true);
    expect(canUpdateNotificationInbox(access)).toBe(false);
  });
});
