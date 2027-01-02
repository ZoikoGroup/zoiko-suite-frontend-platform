import { expect, test, type Locator, type Page } from "@playwright/test";
import { passCodeStep } from "./totp";

// Secret Vault (/admin/secrets; the old /admin/secrets/tools only redirects
// here now), live: every read, figure, tab, filter, link, export and command
// against the real
// secret-vault-integration-svc. Signs in through the console's own login as
// admin@ (VAULT_FULL through CONSOLE_DEMO_OPERATOR) and hr.director@ (no vault
// grant). Writes register SV-E2E secrets only.

const PAGE = "/admin/secrets";
const STAMP = (process.env.SV_E2E_STAMP ?? Date.now().toString(36)).toLowerCase();
const OPEN = `e2e/prod/sv-${STAMP}-api-token`;
const LOCKED = `e2e/dev/sv-${STAMP}-locked`;
const NO_VALUE = `e2e/staging/sv-${STAMP}-no-value`;
const WEBHOOK = `e2e/prod/sv-${STAMP}-webhook`;
const VALUE = `sv-e2e-value-${STAMP}`;
const ADMIN_ID = "33333333-3333-3333-3333-333333333333";

const USERS = {
  admin: ["admin@zoikosuite.com", "Zoiko@Governance1"],
  hr: ["hr.director@zoikosuite.com", "Zoiko@People2026!"],
} as const;

test.describe.configure({ mode: "default" });

async function signIn(page: Page, who: keyof typeof USERS) {
  const [email, password] = USERS[who];
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click('button[type="submit"]');
  await passCodeStep(page, email);
  await page.waitForURL(/\/admin(\/|\?|$)/, { timeout: 90_000, waitUntil: "commit" });
}

async function open(page: Page, query = "") {
  await page.goto(`${PAGE}${query}`, { waitUntil: "networkidle" });
  await expect(page.getByTestId("sv-page")).toBeVisible();
}

function dialog(page: Page): Locator {
  return page.locator("dialog[open]");
}

async function closeResult(page: Page) {
  await dialog(page).getByRole("button", { name: "Close" }).first().click();
  await page.waitForLoadState("networkidle");
}

/** The big number on a KPI card. */
async function kpi(page: Page, key: string): Promise<string> {
  return (await page.getByTestId(`sv-kpi-${key}`).innerText()).replace(/\s+/g, " ");
}

/** "Showing 1–10 of 23 secrets" → total. */
async function total(page: Page): Promise<number> {
  if (await page.getByTestId("sv-empty").isVisible().catch(() => false)) return 0;
  const t = (await page.getByTestId("sv-showing").innerText()).replace(/,/g, "");
  const m = t.match(/of (\d+)/);
  expect(m, t).not.toBeNull();
  return Number(m![1]);
}

/** A tab's count chip. */
async function tabCount(page: Page, key: string): Promise<number> {
  const t = await page.getByTestId(`sv-tab-${key}`).innerText();
  return Number((t.replace(/,/g, "").match(/\((\d+)\)/) ?? [0, NaN])[1]);
}

async function register(page: Page, o: { path: string; workloads: string; value?: string; cls?: string; lease?: string }) {
  await page.getByTestId("sv-register").click();
  const d = dialog(page);
  await d.locator("#sv-path").fill(o.path);
  if (o.cls) await d.locator("#sv-class").selectOption(o.cls);
  await d.locator("#sv-workloads").fill(o.workloads);
  if (o.lease) await d.locator("#sv-lease").selectOption(o.lease);
  if (o.value) await d.locator("#sv-value").fill(o.value);
  await d.getByRole("button", { name: "Register secret" }).last().click();
}

/** Finds a secret in the register and opens its details the only way there is: the row's "…" menu. */
async function openSecret(page: Page, path: string, pane = "", tab = "") {
  await open(page, `?${tab ? `tab=${tab}&` : ""}q=${encodeURIComponent(path)}`);
  await expect(page.getByTestId("sv-row")).toHaveCount(1);
  await expect(page.getByTestId("sv-drawer")).toHaveCount(0);
  await page.getByRole("button", { name: `Actions for ${path}` }).click();
  await page.getByRole("menuitem", { name: "View details" }).click();
  await expect(page.getByTestId("sv-drawer-path")).toHaveText(path);
  if (pane) {
    await page.getByTestId(`sv-pane-${pane}`).click();
    await expect(page).toHaveURL(new RegExp(`pane=${pane}`));
  }
}

test("admin: the page reads live, with every figure and no partial data", async ({ page }) => {
  await signIn(page, "admin");
  await open(page);
  await expect(page.getByTestId("sv-scope")).toHaveText(/Live data/i);
  await expect(page.getByTestId("sv-problems")).toHaveCount(0);
  for (const k of ["managed", "compliance", "overdue", "requests", "health"]) {
    const t = await kpi(page, k);
    expect(t, `KPI ${k}`).not.toContain("—");
  }
  await expect(page.getByTestId("sv-kpi-health")).toContainText(/ms|ready/i);
  await expect(page.getByLabel("Secrets register")).toBeVisible();
  // No secret opens by itself: the register has the full width until a row's "…" menu asks.
  await expect(page.getByTestId("sv-drawer")).toHaveCount(0);
  await expect(page.getByTestId("sv-drawer-empty")).toHaveCount(0);
  expect(await total(page)).toBeGreaterThan(0);
  // Header links: the old "Access policies" page is gone; its tools are on this page.
  await expect(page.getByTestId("sv-policies")).toHaveCount(0);
  await expect(page.getByTestId("sv-audit-report")).toHaveAttribute("href", "/admin/secrets/export");
  await expect(page.getByTestId("sv-events-audit-link")).toHaveAttribute("href", "/admin/secrets?tab=audit");
  await expect(page.getByTestId("sv-refused-link")).toHaveAttribute("href", "/admin/secrets?tab=requests&outcome=refused");
});

test("panels: needs attention lists what to fix with its button; refused requests open the requests tab", async ({ page }) => {
  await signIn(page, "admin");
  await open(page);
  // The explanation-only panels are gone.
  await expect(page.getByTestId("sv-panel-posture")).toHaveCount(0);
  await expect(page.getByTestId("sv-panel-pathway")).toHaveCount(0);
  const attn = page.getByTestId("sv-panel-attention");
  // Each count opens its tab, and the tab holds that many secrets.
  for (const k of ["emergency", "overdue", "due", "locked"]) {
    const link = attn.getByTestId(`sv-attn-count-${k}`);
    await expect(link).toHaveAttribute("href", `/admin/secrets?tab=${k}`);
    const n = Number(((await link.innerText()).replace(/,/g, "").match(/\d+/) ?? ["NaN"])[0]);
    expect(n, `${k} count`).toBe(await tabCount(page, k));
  }
  // Every listed row carries the button that fixes it.
  const BUTTON: Record<string, string> = { emergency: "sv-attn-close", overdue: "sv-attn-rotate", due: "sv-attn-rotate", locked: "sv-attn-change-access" };
  const rows = attn.getByTestId("sv-attn-row");
  const shown = await rows.count();
  expect(shown).toBeLessThanOrEqual(4);
  for (let i = 0; i < shown; i++) {
    const kind = (await rows.nth(i).getAttribute("data-kind")) ?? "";
    await expect(rows.nth(i).getByTestId(BUTTON[kind])).toBeVisible();
  }
  // Rotate opens the same confirmation as the details card; Cancel changes nothing.
  if (await attn.getByTestId("sv-attn-rotate").count()) {
    await attn.getByTestId("sv-attn-rotate").first().click();
    await expect(dialog(page)).toContainText("Rotate this secret now?");
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await expect(dialog(page)).toHaveCount(0);
  }
  // A listed secret's path is plain text: details open only from the register's "…" menu.
  if (shown) await expect(attn.getByTestId("sv-attn-path").first().locator("xpath=ancestor-or-self::a")).toHaveCount(0);
  // A refused row opens the refused requests of that secret, without opening its details.
  const refused = page.getByTestId("sv-refused-row");
  expect(await refused.count()).toBeGreaterThan(0);
  await refused.first().click();
  await page.waitForURL(/tab=requests.*outcome=refused/);
  expect(page.url()).not.toMatch(/[?&]id=/);
  await expect(page.getByTestId("sv-request").first()).toBeVisible();
  await expect(page.getByTestId("sv-request").first()).toContainText("Refused");
  await expect(page.getByTestId("sv-drawer")).toHaveCount(0);
});

test("register secret: path, allow list, lease length and value in one dialog", async ({ page }) => {
  await signIn(page, "admin");
  await open(page);
  const before = await tabCount(page, "all");
  await register(page, { path: OPEN, workloads: ADMIN_ID, value: VALUE });
  const d = dialog(page);
  await expect(d).toContainText("registered and switched on");
  await expect(d).toContainText("Stored encrypted in the vault");
  await expect(d).not.toContainText(VALUE);
  await closeResult(page);
  await open(page);
  expect(await tabCount(page, "all")).toBe(before + 1);

  // A replay of the same path is not a second secret.
  await register(page, { path: OPEN, workloads: ADMIN_ID });
  await expect(dialog(page)).toContainText("already registered");
  await closeResult(page);

  // The dialog's own checks.
  await open(page);
  await register(page, { path: "has a space", workloads: "" });
  await expect(dialog(page).getByRole("alert")).toContainText("cannot contain spaces");
});

// The register reads the vault one secret type at a time. The webhook signing,
// provider credential and callback secret types used to be missing from that
// list, so secrets of those types never showed up anywhere on the page.
test("every secret type shows in the register, webhook signing keys included", async ({ page }) => {
  await signIn(page, "admin");
  await open(page);
  await register(page, { path: WEBHOOK, workloads: ADMIN_ID, cls: "WEBHOOK_SIGNING" });
  await expect(dialog(page)).toContainText("registered and switched on");
  await closeResult(page);
  await openSecret(page, WEBHOOK);
  await expect(page.getByTestId("sv-drawer")).toContainText("Webhook signing key");
  await open(page, "?type=WEBHOOK_SIGNING");
  expect(await total(page)).toBeGreaterThan(0);
});

test("details card: four panes describe the secret, never its value", async ({ page }) => {
  await signIn(page, "admin");
  await openSecret(page, OPEN);
  const card = page.getByTestId("sv-drawer");
  await expect(card).toContainText("Integration token");
  await expect(card).toContainText("Production");
  await expect(card).toContainText("1 workload");
  await expect(card).toContainText("15 min");
  await expect(card).not.toContainText(VALUE);
  await page.getByTestId("sv-pane-access").click();
  await expect(page).toHaveURL(/pane=access/);
  await expect(card).toContainText("Allowed to ask for a lease");
  await expect(card).toContainText("Live leases (0)");
  await page.getByTestId("sv-pane-rotation").click();
  await expect(card).toContainText("Rotation target");
  await expect(card).toContainText("No rotation recorded yet.");
  await page.getByTestId("sv-pane-audit").click();
  await expect(card.getByRole("link", { name: /full audit report/i })).toHaveAttribute("href", "/admin/secrets/export");
  // Close and the unknown-id notice.
  await card.getByRole("link", { name: "Close details" }).click();
  await expect(page).not.toHaveURL(/[?&]id=/);
  await expect(page.getByTestId("sv-drawer")).toHaveCount(0);
  await expect(page.getByTestId("sv-drawer-empty")).toHaveCount(0);
  await open(page, "?id=00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("status").filter({ hasText: "not in the register you can see" })).toBeVisible();
});

test("request access issues a lease, End lease ends it", async ({ page }) => {
  await signIn(page, "admin");
  await openSecret(page, OPEN, "access");
  await page.getByTestId("sv-request-access").click();
  await dialog(page).getByRole("button", { name: "Ask the vault" }).click();
  await expect(dialog(page)).toContainText("Access granted");
  await expect(dialog(page)).not.toContainText(/ltk:|local-lease:/);
  await closeResult(page);
  await openSecret(page, OPEN, "access");
  const card = page.getByTestId("sv-drawer");
  await expect(card).toContainText("Live leases (1)");
  await page.getByTestId("sv-end-lease").click();
  await dialog(page).getByRole("button", { name: "End lease" }).click();
  await expect(dialog(page)).toContainText("Lease ended");
  await closeResult(page);
  await openSecret(page, OPEN, "access");
  await expect(page.getByTestId("sv-drawer")).toContainText("Live leases (0)");
  await expect(page.getByTestId("sv-drawer")).toContainText(/1 granted · 0 refused/);
});

test("rotate now ends the live lease and is recorded", async ({ page }) => {
  await signIn(page, "admin");
  await openSecret(page, OPEN, "access");
  await page.getByTestId("sv-request-access").click();
  await dialog(page).getByRole("button", { name: "Ask the vault" }).click();
  await expect(dialog(page)).toContainText("Access granted");
  await closeResult(page);
  await openSecret(page, OPEN, "access");
  await expect(page.getByTestId("sv-drawer")).toContainText("Live leases (1)");
  await page.getByTestId("sv-rotate").click();
  await expect(dialog(page)).toContainText("its 1 live lease");
  await dialog(page).getByRole("button", { name: "Rotate now" }).click();
  await expect(dialog(page)).toContainText("ended 1 live lease");
  await closeResult(page);
  await openSecret(page, OPEN, "rotation");
  const card = page.getByTestId("sv-drawer");
  await expect(card).not.toContainText("No rotation recorded yet.");
  await expect(card.getByText("Rotated").first()).toBeVisible();
  await page.getByTestId("sv-pane-access").click();
  await expect(card).toContainText("Live leases (0)");
  await page.getByTestId("sv-pane-audit").click();
  for (const ev of ["Rotated", "Ended early", "Granted", "Asked"]) await expect(card.getByText(ev, { exact: true }).first()).toBeVisible();
});

test("a locked secret refuses everyone, and a secret with no value issues nothing", async ({ page }) => {
  await signIn(page, "admin");
  await open(page);
  await register(page, { path: LOCKED, workloads: "" });
  await expect(dialog(page)).toContainText("registered but locked");
  await expect(dialog(page)).toContainText("Nobody yet (locked)");
  await closeResult(page);
  await openSecret(page, LOCKED, "", "locked");
  await page.getByTestId("sv-request-access").click();
  await dialog(page).getByRole("button", { name: "Ask the vault" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("not on this secret's allow list");
  await page.keyboard.press("Escape");

  await open(page);
  await register(page, { path: NO_VALUE, workloads: ADMIN_ID, cls: "DATABASE_CREDENTIAL", lease: "5" });
  await expect(dialog(page)).toContainText("Not stored yet");
  await closeResult(page);
  await openSecret(page, NO_VALUE);
  await expect(page.getByTestId("sv-drawer")).toContainText("5 min");
  await expect(page.getByTestId("sv-drawer")).toContainText("Staging");
  await page.getByTestId("sv-request-access").click();
  await dialog(page).getByRole("button", { name: "Ask the vault" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("holds no value");
  await page.keyboard.press("Escape");
  // Rotating a secret with no value says so; it used to report the vault's database as down.
  await page.getByTestId("sv-rotate").click();
  await dialog(page).getByRole("button", { name: "Rotate now" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("no stored value");
  await expect(dialog(page).getByRole("alert")).not.toContainText("database");
});

test("tabs, search, filters, rows per page and pager agree with the counts", async ({ page }) => {
  await signIn(page, "admin");
  await open(page);
  for (const key of ["all", "overdue", "due", "locked", "emergency", "healthy", "requests", "audit"]) {
    await open(page, key === "all" ? "" : `?tab=${key}`);
    await expect(page.getByTestId(`sv-tab-${key}`)).toHaveAttribute("aria-current", /page|true/);
    expect(await total(page), `tab ${key}`).toBe(await tabCount(page, key));
  }
  // Requests tab: the refusal from the locked secret is there, with its outcome filter.
  await open(page, `?tab=requests&q=${encodeURIComponent(LOCKED)}`);
  await expect(page.getByTestId("sv-request").first()).toContainText(/Refused/i);
  await open(page, `?tab=requests&q=${encodeURIComponent(STAMP)}&outcome=granted`);
  await expect(page.getByTestId("sv-request").filter({ hasText: /Refused/i })).toHaveCount(0);
  expect(await total(page)).toBeGreaterThanOrEqual(2);

  // Search box.
  await open(page);
  await page.getByTestId("sv-search").fill(STAMP);
  await page.getByTestId("sv-search").press("Enter");
  await expect(page).toHaveURL(new RegExp(`q=${STAMP}`));
  await expect(page.getByTestId("sv-row")).toHaveCount(4); // OPEN, LOCKED, NO_VALUE, WEBHOOK
  // Environment and type filters narrow it.
  await open(page, `?q=${STAMP}&env=production`);
  await expect(page.getByTestId("sv-row")).toHaveCount(2); // OPEN and WEBHOOK
  await open(page, `?q=${STAMP}&type=DATABASE_CREDENTIAL`);
  await expect(page.getByTestId("sv-row")).toHaveCount(1);
  await expect(page.getByTestId("sv-row")).toContainText(NO_VALUE);
  await open(page, `?q=${STAMP}&scope=global`);
  await expect(page.getByTestId("sv-empty")).toContainText("Nothing matches");
  await page.getByTestId("sv-empty").getByRole("link", { name: "Clear them" }).click();
  await expect(page).not.toHaveURL(/q=/);

  // Rows per page and pager.
  const all = await tabCount(page, "all");
  await open(page, "?rows=10");
  await expect(page.getByTestId("sv-row")).toHaveCount(Math.min(10, all));
  if (all > 10) {
    await open(page, "?rows=10&page=2");
    await expect(page.getByTestId("sv-showing")).toContainText(`11–${Math.min(20, all)} of ${all}`);
  }
});

test("row menu: details, audit history, copy path", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, `?q=${encodeURIComponent(OPEN)}`);
  // Clicking the row itself opens nothing.
  await page.getByTestId("sv-row").first().click({ position: { x: 300, y: 20 } });
  await expect(page.getByTestId("sv-drawer")).toHaveCount(0);
  expect(page.url()).not.toMatch(/[?&]id=/);
  await page.getByRole("button", { name: `Actions for ${OPEN}` }).click();
  await page.getByRole("menuitem", { name: "View details" }).click();
  await expect(page.getByTestId("sv-drawer-path")).toHaveText(OPEN);
  await page.getByRole("button", { name: `Actions for ${OPEN}` }).click();
  await page.getByRole("menuitem", { name: "Audit history" }).click();
  await expect(page).toHaveURL(/pane=audit/);
  await page.getByRole("button", { name: `Actions for ${OPEN}` }).click();
  await page.getByRole("menuitem", { name: /Copy/ }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(OPEN);
});

test("audit report: CSV of the last 30 days, no values", async ({ page }) => {
  await signIn(page, "admin");
  const res = await page.request.get("/admin/secrets/export");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/csv");
  expect(res.headers()["content-disposition"]).toContain("secret-vault-audit-30d");
  const body = await res.text();
  expect(body.split(/\r?\n/)[0].toLowerCase()).toContain("event");
  expect(body).toContain(OPEN);
  expect(body).not.toContain(VALUE);
  expect(body).not.toMatch(/ltk:v3:|local-lease:/);
});

test("moved from the old tools page: change who can use it, rule history, store a value, ended leases", async ({ page }) => {
  await signIn(page, "admin");
  // Rule history of a freshly registered secret: one active version.
  await openSecret(page, NO_VALUE, "access");
  const card = page.getByTestId("sv-drawer");
  await expect(page.getByTestId("sv-rule-version")).toHaveCount(1);
  await expect(page.getByTestId("sv-rule-history")).toContainText("Active");

  // Change who can use it: the dialog starts from the current list.
  await page.getByTestId("sv-change-access").click();
  const d = dialog(page);
  await expect(d.locator("#sv-ch-workloads")).toHaveValue(ADMIN_ID);
  await d.locator("#sv-ch-workloads").fill(`${ADMIN_ID}\nreporting-svc`);
  await d.locator("#sv-ch-lease").selectOption("900");
  await d.getByRole("button", { name: "Save and switch on" }).click();
  await expect(d).toContainText("The new rule is on");
  await expect(d).toContainText("15 min");
  await closeResult(page);
  await openSecret(page, NO_VALUE, "access");
  await expect(page.getByTestId("sv-rule-version")).toHaveCount(2);
  await expect(page.getByTestId("sv-rule-version").first()).toContainText("Active");
  await expect(page.getByTestId("sv-rule-version").nth(1)).toContainText("Replaced");
  await expect(card).toContainText("reporting-svc");
  await page.getByTestId("sv-pane-details").click();
  await expect(card).toContainText("2 workloads");
  await expect(card).toContainText("15 min");

  // A secret with no value issued nothing; Store a value fixes that, and the value never comes back.
  await page.getByTestId("sv-store-value").click();
  await dialog(page).locator("#sv-st-value").fill(`stored-${VALUE}`);
  await dialog(page).getByRole("button", { name: "Store value" }).click();
  await expect(dialog(page)).toContainText("stored encrypted");
  await expect(dialog(page)).not.toContainText(VALUE);
  await closeResult(page);
  await openSecret(page, NO_VALUE, "access");
  await page.getByTestId("sv-request-access").click();
  await dialog(page).getByRole("button", { name: "Ask the vault" }).click();
  await expect(dialog(page)).toContainText("Access granted");
  await closeResult(page);

  // End it: it moves from live to ended leases, with its id.
  await openSecret(page, NO_VALUE, "access");
  await expect(card).toContainText("Live leases (1)");
  await page.getByTestId("sv-end-lease").click();
  await dialog(page).getByRole("button", { name: "End lease" }).click();
  await expect(dialog(page)).toContainText("Lease ended");
  await closeResult(page);
  await openSecret(page, NO_VALUE, "access");
  await expect(card).toContainText("Live leases (0)");
  const ended = page.getByTestId("sv-ended-leases").locator("li").first();
  await expect(ended).toContainText("Ended early");
  const leaseId = (await ended.getAttribute("data-lease-id")) ?? "";
  expect(leaseId).not.toBe("");

  // Find a lease by its id (the old "Read one lease"), in requests and in the audit log.
  await open(page, `?tab=requests&q=${leaseId}`);
  await expect(page.getByTestId("sv-request")).toHaveCount(1);
  await open(page, `?tab=audit&q=${leaseId}`);
  await expect(page.getByTestId("sv-audit-row").filter({ hasText: "Lease ended" })).toHaveCount(1);
  await expect(page.getByTestId("sv-audit-row").filter({ hasText: "Granted" })).toHaveCount(1);
});

test("audit log tab: every event type, event and period filters, a row's menu opens the secret", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, `?tab=audit&q=${encodeURIComponent(NO_VALUE)}`);
  await expect(page.getByTestId("sv-audit-row").first()).toBeVisible();
  for (const ev of ["Requested", "Granted", "Lease ended"]) {
    await expect(page.getByTestId("sv-audit-row").filter({ hasText: ev }).first()).toBeVisible();
  }
  // Event filter.
  await page.getByTestId("sv-audit-event").selectOption("REVOKED");
  await expect(page).toHaveURL(/ev=REVOKED/);
  const rows = page.getByTestId("sv-audit-row");
  await expect(rows.first()).toBeVisible();
  const n = await rows.count();
  for (let i = 0; i < n; i++) await expect(rows.nth(i)).toContainText("Lease ended");
  // Period: 90 days holds at least what 30 days holds; 7 days at most.
  await open(page, "?tab=audit");
  const d30 = await total(page);
  expect(d30).toBe(await tabCount(page, "audit"));
  await page.getByTestId("sv-audit-period").selectOption("90");
  await expect(page).toHaveURL(/days=90/);
  expect(await total(page)).toBeGreaterThanOrEqual(d30);
  await open(page, "?tab=audit&days=7");
  expect(await total(page)).toBeLessThanOrEqual(d30);
  // A row's "…" menu opens its secret on the Audit pane; the row itself opens nothing.
  await open(page, `?tab=audit&q=${encodeURIComponent(OPEN)}`);
  await page.getByTestId("sv-audit-row").first().click({ position: { x: 200, y: 20 } });
  await expect(page.getByTestId("sv-drawer")).toHaveCount(0);
  await page.getByRole("button", { name: `Actions for ${OPEN}` }).first().click();
  await page.getByRole("menuitem", { name: "Audit history" }).click();
  await expect(page).toHaveURL(/pane=audit/);
  await expect(page.getByTestId("sv-drawer-path")).toHaveText(OPEN);
});

test("the old tools page sends you to the Secret Vault page", async ({ page }) => {
  await signIn(page, "admin");
  await page.goto("/admin/secrets/tools?secret_class=INTEGRATION_TOKEN", { waitUntil: "networkidle" });
  await expect(page).toHaveURL(/\/admin\/secrets$/);
  await expect(page.getByTestId("sv-page")).toBeVisible();
});

test("hr.director (no vault grant): reads refused in plain words, writes refused", async ({ page }) => {
  await signIn(page, "hr");
  await open(page);
  await expect(page.getByTestId("sv-problems")).toBeVisible();
  await page.getByTestId("sv-problems").locator("summary").click();
  await expect(page.getByTestId("sv-problems")).toContainText("your role is not granted this read");
  await expect(page.getByTestId("sv-empty")).toContainText("could not be read");
  await expect(page.getByTestId("sv-kpi-managed")).toContainText("—");
  await register(page, { path: `e2e/dev/sv-${STAMP}-hr`, workloads: "" });
  await expect(dialog(page).getByRole("alert")).toContainText("not allowed to register secrets");
  const res = await page.request.get("/admin/secrets/export");
  expect(res.status()).toBe(502);
});
