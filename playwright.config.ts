import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e", fullyParallel: false, workers: 1, timeout: 60000,
  testMatch: /.*\.spec\.tsx?$/,
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure", storageState: ".data/e2e-auth/staff.json" },
  reporter: [["list"], ["json", { outputFile: "docs/quality/ux-login-evidence/e2e-results.json" }]],
  projects: [
    { name: "authenticated", testMatch: /.*\.spec\.tsx?$/, testIgnore: /(admin|car-booking|sync-session|duct-rental|cable-trial|admin-layout|work-parity|auth|login-transition|error-presentation|fonts|motion|security)\.spec\.(ts|tsx)$/, use: { baseURL: "http://localhost:3100", trace: "retain-on-failure", storageState: ".data/e2e-auth/staff.json" } },
    { name: "anonymous-auth", testMatch: /(?:auth|login-transition|error-presentation|fonts|motion|security)\.spec\.tsx?$/, testIgnore: /(admin-auth-unified-composition)\.spec\.ts$/, use: { baseURL: "http://localhost:3100", trace: "retain-on-failure", storageState: { cookies: [], origins: [] } } },
    { name: "admin-authenticated", testMatch: /admin\.spec\.ts$/, use: { baseURL: "http://localhost:3100", trace: "retain-on-failure", storageState: ".data/e2e-auth/admin.json" } },
  ],
  webServer: process.env.UX_EXTERNAL_SERVER === "1" ? undefined : { command: "node scripts/ux-test-db.mjs e2e-server", url: "http://localhost:3100/login", reuseExistingServer: false, timeout: 60000, gracefulShutdown: { signal: "SIGTERM", timeout: 3000 } },
});
