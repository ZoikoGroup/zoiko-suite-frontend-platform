import { defineConfig } from "@playwright/test";

// Roles & Access spec (tests/e2e/console/roles-access.spec.ts) against an
// already-running console. Defaults to `next dev` on :3000; set CONSOLE_URL to
// point it elsewhere.
//
//   npx playwright test -c playwright.roles-access.config.ts
//
// Needs identity-context-svc, tenant-svc, access-control-svc (with the
// permission-definitions list fix of 2 Dec 2026) and authorization-svc up.
// Each run adds two RA_E2E_* roles (retired at the end), one empty access
// review of one of them, and decides three open review items as
// legal.counsel@ when any are left.

// One stamp for the whole run (workers inherit it; see the spec).
process.env.RA_E2E_STAMP ??= Date.now().toString(36);

export default defineConfig({
  testDir: "tests/e2e/console",
  testMatch: /roles-access\.spec\.ts/,
  outputDir: "test-results/roles-access",
  workers: 1,
  fullyParallel: false,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.CONSOLE_URL ?? "http://127.0.0.1:3000",
    channel: "chrome",
    viewport: { width: 1350, height: 980 },
    trace: "retain-on-failure",
    reducedMotion: "reduce",
  },
});
