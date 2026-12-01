import { afterEach, expect, it, vi } from "vitest";
const execute = vi.hoisted(() => vi.fn());
vi.mock("@/db", () => ({ getDb: () => ({ execute }) }));
vi.mock("@/generated/build-info.json", () => ({ default: { shortCommit: null, branch: null, builtAt: null } }));
import { GET } from "./route";
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
it("returns public null build fields without environment details", async () => {
  vi.stubEnv("DATABASE_URL", undefined); vi.stubEnv("NODE_ENV", "test");
  for (const key of ["APP_COMMIT_SHA", "APP_BRANCH", "APP_BUILT_AT", "VERCEL_GIT_COMMIT_SHA", "CF_PAGES_COMMIT_SHA", "GITHUB_SHA", "VERCEL_GIT_COMMIT_REF", "CF_PAGES_BRANCH", "GITHUB_HEAD_REF", "GITHUB_REF_NAME"]) vi.stubEnv(key, undefined);
  vi.stubEnv("PRIVATE_SECRET", "must-not-leak");
  const response = await GET(), body = await response.json();
  expect(response.status).toBe(200); expect(body.build).toEqual({ shortCommit: null, branch: null, builtAt: null });
  expect(body.checks.sameOriginConfigured).toBe(false); expect(body.checks.referenceSequence).toBe("missing");
  expect(JSON.stringify(body)).not.toContain("must-not-leak"); expect(response.headers.get("cache-control")).toBe("no-store");
});
it("preserves degraded status while exposing only the allowed build keys", async () => {
  vi.stubEnv("DATABASE_URL", "postgres://fixture.invalid/fixture"); vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("APP_COMMIT_SHA", "abcdef1234567890"); execute.mockRejectedValue(new Error("private connection details"));
  const response = await GET(), body = await response.json();
  expect(response.status).toBe(503); expect(body.status).toBe("degraded");
  expect(Object.keys(body.build)).toEqual(["shortCommit", "branch", "builtAt"]); expect(body.build.shortCommit).toBe("abcdef123456");
  expect(JSON.stringify(body)).not.toContain("private connection details");
});
it.each([
  [true, "available"],
  [false, "missing"],
] as const)("reports next_reference availability without changing health status (%s)", async (available, expected) => {
  vi.resetModules();
  vi.stubEnv("DATABASE_URL", "postgres://fixture.invalid/fixture"); vi.stubEnv("NODE_ENV", "test"); vi.stubEnv("APP_ORIGIN", "https://app.example");
  execute.mockResolvedValueOnce([{ ok: 1 }]).mockResolvedValueOnce([{ reference_sequence_available: available }]).mockResolvedValueOnce([{ owns_admin_tables: false }]);
  const { GET: freshGet } = await import("./route");
  const response = await freshGet(), body = await response.json();
  expect(response.status).toBe(200); expect(body.checks.referenceSequence).toBe(expected); expect(body.checks.sameOriginConfigured).toBe(true);
});
it("warns when the runtime login owns the admin tables, without putting it in the body", async () => {
  vi.resetModules();
  vi.stubEnv("DATABASE_URL", "postgres://fixture.invalid/fixture"); vi.stubEnv("NODE_ENV", "test");
  execute.mockResolvedValueOnce([{ ok: 1 }]).mockResolvedValueOnce([{ reference_sequence_available: true }]).mockResolvedValueOnce([{ owns_admin_tables: true }]);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const { GET: freshGet } = await import("./route");
  const response = await freshGet(), body = await response.json();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("owns the admin tables"));
  expect(JSON.stringify(body)).not.toContain("owns the admin tables");
  warn.mockRestore();
});
it.each(["APP_ORIGIN", "AUDIT_HASH_SECRET"])("does not report production ready when %s is missing", async (missing) => {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("DATABASE_URL", "postgres://fixture.invalid/fixture"); vi.stubEnv("GUARANTEE_STORAGE_DIR", "/srv/guarantees");
  vi.stubEnv("APP_ORIGIN", "https://app.example"); vi.stubEnv("AUDIT_HASH_SECRET", "s".repeat(32)); vi.stubEnv(missing, undefined);
  const { GET: freshGet } = await import("./route");
  const response = await freshGet(), body = await response.json();
  expect(response.status).toBe(503); expect(body.status).toBe("degraded"); expect(body.checks.productionReady).toBe(false);
  expect(body.checks).not.toHaveProperty("AUDIT_HASH_SECRET");
});
