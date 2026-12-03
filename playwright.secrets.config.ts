import { defineConfig } from "@playwright/test";

// Secret Vault spec (tests/e2e/console/secrets.spec.ts) against an
// already-running console. Defaults to `next dev` on :3000; set CONSOLE_URL to
// point it elsewhere.
//
//   npx playwright test -c playwright.secrets.config.ts
//
// Needs identity-context-svc, tenant-svc, access-control-svc,
// authorization-svc and secret-vault-integration-svc up, and the VAULT_FULL
// bundle with all fourteen SECRET_* actions (seed-demo-rbac.ps1, 3 Dec 2026).
// Each run registers three SV-E2E secrets under e2e/<env>/sv-<stamp>-*, takes
// and ends leases on them and rotates one. Secrets cannot be deleted (the
// vault keeps every policy), so they stay in the register.

process.env.SV_E2E_STAMP ??= Date.now().toString(36);

export default defineConfig({
  testDir: "tests/e2e/console",
  testMatch: /secrets\.spec\.ts/,
  outputDir: "test-results/secrets",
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
    permissions: ["clipboard-read", "clipboard-write"],
  },
});
