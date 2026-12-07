import { defineConfig } from "@playwright/test";

// Identity Context console against the live stack (identity-context-svc,
// authorization-svc, tenant registry). Start the console yourself, then:
//   CONSOLE_URL=http://127.0.0.1:3100 npx playwright test -c playwright.identity.config.ts
export default defineConfig({
  testDir: "tests/e2e/console",
  testMatch: /identity\.spec\.ts/,
  outputDir: "test-results/identity",
  workers: 1,
  fullyParallel: false,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.CONSOLE_URL ?? "http://127.0.0.1:3000",
    channel: "chrome",
    trace: "retain-on-failure",
    viewport: { width: 1536, height: 1024 },
  },
});
