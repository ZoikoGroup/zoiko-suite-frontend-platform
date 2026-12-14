import { expect, test, type Locator, type Page } from "@playwright/test";
import { passCodeStep } from "./totp";

// Secret Vault (/admin/secrets and /admin/secrets/tools), live: every read,
// figure, tab, filter, link, export and command against the real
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

async function openSecret(page: Page, path: string, pane = "") {
  await open(page, `?q=${encodeURIComponent(path)}${pane ? `&pane=${pane}` : ""}`);
  await expect(page.getByTestId("sv-row")).toHaveCount(1);
  await expect(page.getByTestId("sv-drawer-path")).toHaveText(path);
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
  for (const name of ["Secrets register", "Secret details"]) await expect(page.getByLabel(name).first()).toBeVisible();
  expect(await total(page)).toBeGreaterThan(0);
  // Header links.
  await expect(page.getByTestId("sv-policies")).toHaveAttribute("href", "/admin/secrets/tools");
  await expect(page.getByTestId("sv-audit-report")).toHaveAttribute("href", "/admin/secrets/export");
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
  await expect(page).toHaveURL(/id=none/);
  await expect(page.getByTestId("sv-drawer")).toHaveCount(0);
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
  await expect(page.getByTestId("sv-drawer")).toContainText(/1 granted, 0 refused/);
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
  await open(page, `?tab=locked&q=${encodeURIComponent(LOCKED)}`);
  await expect(page.getByTestId("sv-row")).toHaveCount(1);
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
});

test("tabs, search, filters, rows per page and pager agree with the counts", async ({ page }) => {
  await signIn(page, "admin");
  await open(page);
  for (const key of ["all", "overdue", "due", "locked", "healthy", "requests"]) {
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
  await open(page, `?q=${encodeURIComponent(OPEN)}&id=none`);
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

test("access policies (tools): every read and command answers", async ({ page }) => {
  await signIn(page, "admin");
  await page.goto("/admin/secrets/tools?secret_class=INTEGRATION_TOKEN", { waitUntil: "networkidle" });
  await expect(page.getByTestId("applicable-policies-table")).toContainText(OPEN);
  await expect(page.getByTestId("lease-table")).toBeVisible();
  await expect(page.getByTestId("audit-table")).toContainText(OPEN);
  await expect(page.locator("main")).not.toContainText(/did not accept your sign-in|not granted|authorization_denied/i);

  // Version history of the e2e secret, from its policy id in the register.
  await open(page, `?q=${encodeURIComponent(OPEN)}&id=none`);
  await page.getByTestId("sv-row").first().click();
  await page.waitForURL(/[?&]id=[0-9a-f-]{36}/);
  const id = new URL(page.url()).searchParams.get("id");
  expect(id).toBeTruthy();
  await page.goto(`/admin/secrets/tools?secret_class=INTEGRATION_TOKEN&history_policy_id=${id}`, { waitUntil: "networkidle" });
  await expect(page.getByTestId("version-history-table")).toContainText("ACTIVE");

  // Broker for yourself, look the lease up, revoke it (If-Match read inside).
  const broker = page.getByTestId("broker-form");
  // No "request as somebody else" field: the lease is always for the signed-in user.
  await expect(broker.locator('[name="requested_by"]')).toHaveCount(0);
  await expect(broker.getByTestId("broker-for-you")).toContainText("issued to you");
  await broker.locator('[name="secret_path"]').fill(OPEN);
  await broker.getByRole("button").last().click();
  await expect(page.getByTestId("broker-result")).toContainText("Access granted");
  const leaseId = ((await page.getByTestId("broker-result").innerText()).match(/[0-9a-f]{8}-[0-9a-f-]{27}/) ?? [""])[0];
  expect(leaseId).not.toBe("");
  const lookup = page.locator("form").filter({ has: page.locator('[name="lease_id"]') }).first();
  await lookup.locator('[name="lease_id"]').fill(leaseId);
  await lookup.getByRole("button").last().click();
  await expect(page.locator("main")).toContainText("GRANTED");
  const revoke = page.getByTestId("revoke-lease-form");
  await revoke.locator('[name="lease_id"]').fill(leaseId);
  await revoke.getByRole("button").last().click();
  await expect(page.getByTestId("revoke-lease-result")).toContainText("Lease revoked");
  await revoke.locator('[name="lease_id"]').fill(leaseId);
  await revoke.getByRole("button").last().click();
  await expect(page.getByTestId("revoke-lease-result")).toContainText("already REVOKED");

  // Register → version → activate → material → rotate, the long way.
  const path = `e2e/test/sv-${STAMP}-tools`;
  const reg = page.getByTestId("register-policy-form");
  await reg.locator('[name="secret_path"]').fill(path);
  await reg.getByRole("button").last().click();
  await expect(page.getByTestId("register-policy-result")).toBeVisible();
  const pid = ((await page.getByTestId("register-policy-result").innerText()).match(/[0-9a-f]{8}-[0-9a-f-]{27}/) ?? [""])[0];
  expect(pid).not.toBe("");
  const ver = page.getByTestId("create-version-form");
  await ver.locator('[name="secret_policy_id"]').fill(pid);
  await ver.locator('[name="allowed_workload_ids"]').fill(ADMIN_ID);
  await ver.locator('[name="effective_from"]').fill(new Date().toISOString().slice(0, 10));
  await ver.getByRole("button").last().click();
  await expect(page.getByTestId("create-version-result")).toBeVisible();
  const vid = ((await page.getByTestId("create-version-result").innerText()).match(/[0-9a-f]{8}-[0-9a-f-]{27}/g) ?? []).find((x) => x !== pid) ?? "";
  expect(vid).not.toBe("");
  const act = page.getByTestId("activate-version-form");
  await act.locator('[name="secret_policy_id"]').fill(pid);
  await act.locator('[name="version_id"]').fill(vid);
  await act.getByRole("button").last().click();
  await expect(page.getByTestId("activate-version-result")).toContainText("ACTIVE");
  const mat = page.getByTestId("put-material-form");
  await mat.locator('[name="secret_policy_id"]').fill(pid);
  await mat.locator('[name="material"]').fill(`tools-${VALUE}`);
  await mat.getByRole("button").last().click();
  await expect(page.getByTestId("put-material-result")).toBeVisible();
  await expect(page.getByTestId("put-material-result")).not.toContainText(VALUE);
  const rot = page.getByTestId("rotate-secret-form");
  await rot.locator('[name="secret_policy_id"]').fill(pid);
  await rot.getByRole("button").last().click();
  await expect(page.getByTestId("rotate-secret-result")).toBeVisible();
  await expect(page.getByTestId("rotate-secret-result")).not.toContainText(/error|could not/i);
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
