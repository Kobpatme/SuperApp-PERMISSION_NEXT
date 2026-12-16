import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  model: vi.fn(),
  route: vi.fn(() => <div data-testid="routed-work-screen" />),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/access", () => ({ getAccessContext: mocks.access }));
vi.mock("@/lib/work-read-model", () => ({ getWorkReadModel: mocks.model }));
vi.mock("@/components/work-route-page", () => ({ WorkRoutePage: mocks.route }));
vi.mock("@/features/work/screens/org-overview", () => ({ OrgOverviewScreen: () => <div data-testid="org-overview-screen" /> }));
vi.mock("@/components/access-denied", () => ({ AccessDenied: () => <div data-testid="access-denied" /> }));

import ModulePage from "./page";

const access = { allowed: true, subject: undefined, userId: "user-1" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

it("routes view=activity to the activity screen instead of the overview", async () => {
  mocks.access.mockResolvedValue(access);
  mocks.model.mockResolvedValue({});

  const screen = await ModulePage({ searchParams: Promise.resolve({ view: "activity" }) as SearchParams });

  expect(screen).toMatchObject({ type: mocks.route, props: { view: "activity" } });
});

it("keeps the overview route when no view query is provided", async () => {
  mocks.access.mockResolvedValue(access);
  mocks.model.mockResolvedValue({});

  const screen = await ModulePage({ searchParams: Promise.resolve({}) as SearchParams });

  expect(mocks.route).not.toHaveBeenCalled();
  expect(screen).toMatchObject({ props: { model: {}, detailId: undefined, userId: "user-1" } });
});
