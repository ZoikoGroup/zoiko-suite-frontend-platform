import { defineConfig } from "@playwright/test";

// Delegated Authority spec (tests/e2e/console/delegations.spec.ts) against an
// already-running console. Defaults to `next dev` on :3000; set CONSOLE_URL to
// point it elsewhere (e.g. `next start -p 3100`).
//
//   npx playwright test -c playwright.delegations.config.ts
//
// Needs identity-context-svc, tenant-svc, access-control-svc,
// authorization-svc and delegated-authority-svc up. Each run leaves two revoked
// admin@ -> cfo@ delegations and one refused attempt (history and refusals are
// append-only by design).

export default defineConfig({
  testDir: "tests/e2e/console",
  testMatch: /delegations\.spec\.ts/,
  outputDir: "test-results/delegations",
  workers: 1,
  fullyParallel: false,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.CONSOLE_URL ?? "http://127.0.0.1:3000",
    channel: "chrome",
    viewport: { width: 1536, height: 1100 },
    trace: "retain-on-failure",
    reducedMotion: "reduce",
  },
});
