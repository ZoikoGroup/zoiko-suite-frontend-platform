import { defineConfig } from "@playwright/test";

// Obligations console spec (tests/e2e/console/obligations.spec.ts) against an
// already-running console. Defaults to the developer's `next dev` on :3000;
// set CONSOLE_URL to point it elsewhere (e.g. a `next start` on :3100).
//
//   npx playwright test -c playwright.obligations.config.ts
//
// Needs the live stack the spec names and the demo register from
// zoiko-suite-backend-platform/deployments/scripts/seed-demo-obligations.py.

export default defineConfig({
  testDir: "tests/e2e/console",
  testMatch: /obligations\.spec\.ts/,
  outputDir: "test-results/obligations",
  workers: 1,
  fullyParallel: false,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.CONSOLE_URL ?? "http://127.0.0.1:3000",
    channel: "chrome",
    trace: "retain-on-failure",
    reducedMotion: "reduce",
  },
});
