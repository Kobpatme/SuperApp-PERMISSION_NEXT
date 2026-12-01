import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({
  getDb: () => ({
    select: () => {
      const query = {
        from: () => query,
        leftJoin: () => query,
        innerJoin: () => query,
        where: () => query,
        orderBy: () => query,
        groupBy: () => query,
        limit: () => query,
        then: (resolve: (rows: unknown[]) => unknown) =>
          Promise.resolve([]).then(resolve),
      };
      return query;
    },
  }),
}));
vi.mock("@/lib/access", () => ({
  AuthorizationGrantLoadError: class AuthorizationGrantLoadError extends Error {},
  getIdentityAccessContext: async () => ({
    userId: "actor",
    permissions: ["core.position.manage", "core.team.manage"],
    passwordChangeRequired: false,
    isPlatformAdmin: false,
    subject: {},
  }),
}));
vi.mock("@/lib/authorization", () => ({
  isAuthorized: (_subject: unknown, permission: string) =>
    ["core.position.manage", "core.team.manage"].includes(permission),
}));
vi.mock("@/lib/work-admin-read", () => ({
  getWorkAdminData: async () => ({
    granted: {
      calendar: false,
      systems: false,
      announcement: false,
      kpi: false,
    },
  }),
}));
vi.mock("@/lib/module-lifecycle", () => ({
  readModuleSettings: async () => ({ available: false, rows: [] }),
}));
vi.mock("@/components/admin-workspace", () => ({ AdminWorkspace: () => null }));
vi.mock("@/components/admin-positions-teams", () => ({
  AdminPositionsTeams: ({ section }: { section: string }) => (
    <div data-rendered-section={section} />
  ),
}));
vi.mock("@/components/admin-module-settings", () => ({
  AdminModuleSettings: () => null,
}));
vi.mock("@/components/admin-access-requests", () => ({
  AdminAccessRequests: () => null,
}));
vi.mock("@/features/work/components/admin-panels", () => ({
  WorkAdminPanels: () => null,
}));

import PositionsTeamsPage from "./page";

describe("/admin/positions-teams", () => {
  it.each([
    [undefined, "positions"],
    ["teams", "teams"],
  ])(
    "renders both tabs while selecting the requested tab",
    async (tab, selected) => {
      const html = renderToStaticMarkup(
        await PositionsTeamsPage({
          searchParams: Promise.resolve(tab ? { tab } : {}),
        }),
      );

      expect(html).toContain('aria-label="ตำแหน่งและทีม"');
      expect(html).toContain('href="/admin/positions-teams?tab=positions"');
      expect(html).toContain(">ตำแหน่ง</a>");
      expect(html).toContain('href="/admin/positions-teams?tab=teams"');
      expect(html).toContain(">ทีม</a>");
      expect(html).toContain(`data-rendered-section="${selected}"`);
      expect(html.match(/role="tab"/g)).toHaveLength(2);
    },
  );
});
