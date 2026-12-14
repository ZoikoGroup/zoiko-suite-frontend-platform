import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// Gateway Authentication console (/admin/gateway), against the live stack:
// gateway-auth-svc, identity-context-svc (JWKS, session) and
// tenant-entity-registry-svc (tenant resolution behind /verify).
//
// Rewritten 3 Dec 2026: the first version (6 Nov) located everything with bare
// `text=` selectors, which now match several elements each (the KPI labels,
// panel captions and tab names repeat words such as "Signing keys" and
// "Admission"), so Playwright's strict mode failed 8 of its 10 tests while the
// page itself worked. Each check now names one element by role, test id or
// the register it sits in, and opens tabs by URL as the page links them.

const SHOT_DIR = "test-results/console/gateway";
const P = "/admin/gateway";

test.describe.configure({ retries: 0 });

async function screenshot(page: Page, name: string) {
  await page.screenshot({ path: `${SHOT_DIR}/${name}.png`, fullPage: true });
}

async function open(page: Page, query = ""): Promise<string> {
  await page.goto(`${P}${query}`, { waitUntil: "networkidle" });
  return page.locator("main").innerText();
}

const registers = (page: Page) => page.getByRole("navigation", { name: "Registers" });
const rows = (page: Page) => page.locator("main table tbody tr");

test.describe("Gateway Authentication console (/admin/gateway)", () => {
  test("loads and shows the three tabs", async ({ authedPage }) => {
    await open(authedPage);
    const tabs = registers(authedPage).getByRole("link");
    await expect(tabs).toHaveCount(3);
    await expect(registers(authedPage).getByRole("link", { name: /^Denial reasons/ })).toBeVisible();
    await expect(registers(authedPage).getByRole("link", { name: /^Verify my session/ })).toBeVisible();
    await expect(registers(authedPage).getByRole("link", { name: /^Signing keys/ })).toBeVisible();
    await screenshot(authedPage, "gateway-tabs");
  });

  test("Verify my session shows assurance level and authn age", async ({ authedPage }) => {
    await open(authedPage, "?tab=verify");
    await expect(authedPage.getByLabel("Path, as it would arrive at the gateway")).toBeVisible();
    await authedPage.getByRole("button", { name: /Check my session/ }).click();
    // The answer comes from gateway-auth-svc's /verify with this session's
    // envelope: verified against identity-context-svc's keys and the
    // registry's tenant.
    await expect(authedPage.getByText("The gateway would let this through")).toBeVisible({ timeout: 60_000 });
    await expect(authedPage.getByText("What the service would be told")).toBeVisible();
    await expect(authedPage.getByText("Sign-in assurance level").first()).toBeVisible();
    await expect(authedPage.getByText("Seconds since sign-in").first()).toBeVisible();
    await screenshot(authedPage, "gateway-verify-tab-result");
  });

  test("Signing keys tab lists keys from identity-context-svc JWKS", async ({ authedPage }) => {
    await open(authedPage, "?tab=keys");
    await expect(rows(authedPage).first()).toBeVisible();
    const first = rows(authedPage).first();
    await expect(first).toContainText(/RS256|ES256|EdDSA/);
    await first.click();
    // The key's details name where it came from.
    await expect(authedPage.getByText("identity-context-svc JWKS").first()).toBeVisible({ timeout: 30_000 });
    await screenshot(authedPage, "gateway-keys-tab");
  });

  test("Denial reasons tab is filterable and searchable", async ({ authedPage }) => {
    await open(authedPage, "?tab=reasons");
    await expect(authedPage.getByPlaceholder(/Paste an X-Auth-Denial-Reason/)).toBeVisible();
    await expect(authedPage.locator('main select[name="stage"]')).toBeVisible();
    await expect(authedPage.locator('main select[name="status"]')).toBeVisible();
    const all = await rows(authedPage).count();
    expect(all).toBeGreaterThan(1);

    await open(authedPage, "?tab=reasons&q=session_revoked");
    await expect(rows(authedPage)).toHaveCount(1);
    await expect(rows(authedPage).first()).toContainText("session_revoked");

    await open(authedPage, "?tab=reasons&status=401");
    const unauthorized = await rows(authedPage).count();
    expect(unauthorized).toBeGreaterThan(0);
    expect(unauthorized).toBeLessThan(all);
    for (const text of await rows(authedPage).allInnerTexts()) expect(text).toContain("401");
    await screenshot(authedPage, "gateway-reasons-tab");
  });

  test("Denial reasons drawer shows meaning and fix for a reason", async ({ authedPage }) => {
    await open(authedPage, "?tab=reasons&q=session_revoked");
    await rows(authedPage).first().click();
    await expect(authedPage.getByText("What it means.")).toBeVisible({ timeout: 30_000 });
    await expect(authedPage.getByText("What to do.")).toBeVisible();
    await expect(authedPage.getByText("X-Auth-Denial-Reason: session_revoked")).toBeVisible();
    await screenshot(authedPage, "gateway-reasons-drawer");
  });

  test("KPIs show gateway health, readiness, signing keys, envelope, and assurance", async ({ authedPage }) => {
    const body = await open(authedPage);
    for (const label of ["Gateway process", "Verifying sign-ins", "Your envelope", "Your assurance level"]) {
      expect(body).toContain(label);
    }
    // With the stack up: the process answers, it can verify, and it publishes keys.
    expect(body).toMatch(/Running/);
    expect(body).toMatch(/Ready/);
    expect(body).toMatch(/Published by identity-context-svc/);
    await screenshot(authedPage, "gateway-kpis");
  });

  test("Panels show pipeline stages, header order, and gateway connection status", async ({ authedPage }) => {
    const body = await open(authedPage);
    expect(body).toContain("What /verify checks");
    for (const stage of ["Admission", "Identity", "Risk", "Tenant", "Admitted"]) expect(body).toContain(stage);
    expect(body).toContain("Who may set an identity header");
    for (const step of ["Client copies removed", "Routing context stamped", "Envelope verified", "Identity headers set", "Only listed headers forwarded"]) {
      expect(body).toContain(step);
    }
    expect(body).toContain("This console and the gateway");
    await screenshot(authedPage, "gateway-panels");
  });

  test("with gateway stopped, the page shows unavailable", async () => {
    // Needs the gateway container stopped and restarted around the read.
    test.skip(true, "requires gateway container stop/restart orchestration in live stack");
  });

  test("empty state: denial reasons table handles no matches", async ({ authedPage }) => {
    await open(authedPage, "?tab=reasons&q=nonexistent_reason_xyz");
    await expect(authedPage.getByText(/No refusal matches/)).toBeVisible();
    await screenshot(authedPage, "gateway-reasons-empty");
  });

  test("a guessed signing-key id opens nothing", async ({ authedPage }) => {
    const body = await open(authedPage, "?tab=keys&id=no-such-kid");
    expect(body).not.toContain("identity-context-svc JWKS");
    await expect(rows(authedPage).first()).toBeVisible();
  });

  test.afterEach(async ({ authedPage }, testInfo) => {
    if (testInfo.status !== testInfo.expectedStatus) {
      await screenshot(authedPage, `failed-${testInfo.title.replace(/\s+/g, "-")}`);
    }
  });
});
