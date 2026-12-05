import { defineConfig } from "@playwright/test";

// Notifications & Communications spec (tests/e2e/console/notifications.spec.ts)
// against an already-running console. Defaults to `next dev` on :3000; set
// CONSOLE_URL to point it elsewhere.
//
//   npx playwright test -c playwright.notifications.config.ts
//
// Needs identity-context-svc, tenant-svc, access-control-svc,
// authorization-svc, workflow-svc, notification-svc (HEAD: /v1/preferences)
// and mailpit up.

export default defineConfig({
  testDir: "tests/e2e/console",
  testMatch: /notifications\.spec\.ts/,
  outputDir: "test-results/notifications",
  workers: 1,
  fullyParallel: false,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.CONSOLE_URL ?? "http://127.0.0.1:3000",
    channel: "chrome",
    trace: "retain-on-failure",
    reducedMotion: "reduce",
  },
});
