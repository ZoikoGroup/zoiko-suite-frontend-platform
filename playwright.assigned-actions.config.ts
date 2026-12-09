import { defineConfig } from "@playwright/test";

// Assigned Actions spec (tests/e2e/console/assigned-actions.spec.ts) against an
// already-running console. Defaults to `next dev` on :3000; set CONSOLE_URL to
// point it elsewhere (e.g. a `next start` on :3100).
//
//   npx playwright test -c playwright.assigned-actions.config.ts
//
// Needs identity-context-svc, tenant-svc, access-control-svc,
// authorization-svc, obligations-svc (:8088), exception-escalation-svc and
// workflow-svc up.

export default defineConfig({
  testDir: "tests/e2e/console",
  testMatch: /assigned-actions\.spec\.ts/,
  outputDir: "test-results/assigned-actions",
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
