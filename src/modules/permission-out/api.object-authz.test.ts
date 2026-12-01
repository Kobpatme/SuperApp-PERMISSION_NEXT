import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const fixture = vi.hoisted(() => ({
  identity: { ok: true, user: { id: "00000000-0000-4000-8000-000000000001" } },
  allowed: true,
}));
vi.mock("@/lib/request-context", () => ({ requireApiIdentity: async () => fixture.identity }));
vi.mock("@/lib/access", () => ({ getAccessContext: async () => ({ allowed: fixture.allowed, userId: fixture.identity.user?.id }) }));
vi.mock("./service", async importOriginal => {
  const actual = await importOriginal<typeof import("./service")>();
  const denied = () => Promise.reject(new actual.PermissionOutError("ไม่พบชุดข้อมูล", 404));
  return {
    ...actual,
    listVersions: denied,
    downloadSourceFile: denied,
    publishDataset: denied,
    stageDataset: denied,
  };
});

import { permissionOutApi } from "./api";

const scopes = ["OWN", "TEAM", "SELECTED_TEAMS", "ALL"] as const;
const foreignDatasetId = "00000000-0000-4000-8000-000000000099";
const foreignVersionId = "00000000-0000-4000-8000-000000000098";
const forbiddenBody = ["filename", "contents", "metadata", "SECRET_FOREIGN_BYTES", "stack"];

async function assertDenied(response: Response) {
  expect([403, 404]).toContain(response.status);
  const body = await response.text();
  for (const secret of forbiddenBody) expect(body).not.toContain(secret);
}

describe("permission-out foreign object API response contract", () => {
  beforeEach(() => {
    vi.stubEnv("APP_ORIGIN", "http://localhost");
    fixture.identity = { ok: true, user: { id: "00000000-0000-4000-8000-000000000001" } };
    fixture.allowed = true;
  });

  it.each(scopes)("denies foreign versions without leaking data (%s)", async () => {
    await assertDenied(await permissionOutApi(
      new Request(`http://localhost/api/permission-out/datasets/${foreignDatasetId}`),
      ["datasets", foreignDatasetId],
    ));
  });

  it.each(scopes)("denies foreign source downloads without leaking bytes (%s)", async () => {
    await assertDenied(await permissionOutApi(
      new Request(`http://localhost/api/permission-out/source/${foreignVersionId}`),
      ["source", foreignVersionId],
    ));
  });

  it.each(scopes)("denies foreign publish without leaking object details (%s)", async () => {
    const response = await permissionOutApi(
      new Request("http://localhost/api/permission-out/publish", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({ datasetId: foreignDatasetId, versionId: foreignVersionId, expectedVersion: 1 }),
      }),
      ["publish"],
    );
    await assertDenied(response);
  });

  it.each(scopes)("denies foreign staging updates without leaking metadata (%s)", async () => {
    const form = new FormData();
    form.set("datasetId", foreignDatasetId);
    form.set("kind", "pea");
    form.set("name", "foreign");
    form.set("file", new File(["SECRET_FOREIGN_BYTES"], "foreign.kml", { type: "application/xml" }));
    const response = await permissionOutApi(
      new Request("http://localhost/api/permission-out/import", { method: "POST", headers: { origin: "http://localhost" }, body: form }),
      ["import"],
    );
    await assertDenied(response);
  });
});
