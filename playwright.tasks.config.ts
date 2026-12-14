import { defineConfig } from "@playwright/test";

// Tasks & Approvals spec (tests/e2e/console/tasks-approvals.spec.ts) against an
// already-running console. Defaults to `next dev` on :3000; set CONSOLE_URL to
// point it elsewhere (e.g. a `next start` on :3100).
//
//   npx playwright test -c playwright.tasks.config.ts
//
// Needs identity-context-svc, tenant-svc, access-control-svc,
// authorization-svc and workflow-svc (with GET /v1/workflows/mine) up.

export default defineConfig({
  testDir: "tests/e2e/console",
  testMatch: /tasks-approvals\.spec\.ts/,
  outputDir: "test-results/tasks-approvals",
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
