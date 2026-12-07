import { defineConfig } from "@playwright/test";

// Live specs for the console pages that had none before 7 Dec 2026, against an
// already-running console (default `next dev` on :3000; CONSOLE_URL to point
// elsewhere) and the local docker stack. Run one page at a time: identity caps
// live sessions at 5 per person, so parallel runs evict each other.
//
//   npx playwright test -c playwright.pages.config.ts executive-dashboard
//   npx playwright test -c playwright.pages.config.ts domain-health
//   npx playwright test -c playwright.pages.config.ts settings
//   npx playwright test -c playwright.pages.config.ts delegations
//   npx playwright test -c playwright.pages.config.ts search
//   npx playwright test -c playwright.pages.config.ts workflows
//   npx playwright test -c playwright.pages.config.ts evidence
//
// Each spec's header names the services it needs and what it writes.

process.env.PAGES_E2E_STAMP ??= Date.now().toString(36);

export default defineConfig({
  testDir: "tests/e2e/console",
  testMatch: /(executive-dashboard|domain-health|settings|delegations|search|workflows|evidence)\.spec\.ts/,
  outputDir: "test-results/pages",
  workers: 1,
  fullyParallel: false,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.CONSOLE_URL ?? "http://127.0.0.1:3000",
    channel: "chrome",
    viewport: { width: 1536, height: 1024 },
    trace: "retain-on-failure",
    reducedMotion: "reduce",
  },
});
