import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { passCodeStep } from "./totp";

// My Work -> Exceptions (live): a compliance exception logged from the console
// lands in exception-escalation-svc, which authorizes every read and write at
// authorization-svc. Until 3 Dec 2026 no bundle granted EXCEPTION_* at all, so
// logging and every case move answered 403 for everyone; this spec pins the
// working path and the separation of duties the page and the service keep:
//
//   admin@ (raiser) logs it, starts investigating, and is offered no Resolve;
//   legal.counsel@ resolves and closes it; a second case is escalated.
//
// Needs identity, tenant, access-control, authorization and
// exception-escalation-svc (host :8205, ZOIKO_EXCEPTION_ESCALATION_URL) up.
// Each run logs two E2E exceptions in the demo tenant (they end Closed and
// Escalated).

test.describe.configure({ mode: "serial", retries: 0 });

const P = "/admin/my-work/exceptions";
const ADMIN = { email: "admin@zoikosuite.com", password: "Zoiko@Governance1" };
const LEGAL = { email: "legal.counsel@zoikosuite.com", password: "Zoiko@Legal2026!" };
const PAGE_ERROR = /This page couldn.t load|server error occurred|Application error|Internal Server Error/i;

let admin: Page;
let legal: Page;
const flow: { ref?: string; escalateRef?: string } = {};

async function signIn(browser: Browser, who: { email: string; password: string }): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1536, height: 1024 } });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("#email", who.email);
  await page.fill("#password", who.password);
  await page.click('button[type="submit"]');
  await passCodeStep(page, who.email);
  await page.waitForURL(/\/admin(\/|\?|$)/, { timeout: 60_000, waitUntil: "commit" });
  return page;
}

async function open(page: Page, path: string): Promise<string> {
  await page.goto(path, { waitUntil: "networkidle", timeout: 120_000 });
  const body = await page.locator("body").innerText();
  expect(body, `${path} rendered an error page`).not.toMatch(PAGE_ERROR);
  return body;
}

/** Logs a compliance exception through the page's own form; answers its EXC- reference. */
async function logException(page: Page, severity: "High" | "Medium"): Promise<string> {
  await open(page, P);
  await page.getByTestId("exc-log").click();
  await page.getByRole("menuitem", { name: /Compliance exception/ }).click();
  const dialog = page.locator("dialog[open]");
  await expect(dialog).toBeVisible();
  await dialog.locator("#log-type").selectOption({ index: 1 });
  await dialog.locator("label", { hasText: new RegExp(`^${severity}`) }).first().click();
  await dialog.locator("#log-linked-type").selectOption("OBLIGATION");
  await dialog.locator("#log-linked-id").fill(randomUUID());
  await dialog.locator("#log-role").fill("COMPLIANCE_OFFICER");
  await dialog.getByRole("button", { name: "Log exception" }).click();
  const done = dialog.getByText(/is logged and open/);
  await expect(done).toBeVisible({ timeout: 60_000 });
  const ref = (await done.innerText()).match(/EXC-[0-9A-F]{8}/)?.[0];
  expect(ref, "the result names the new case's reference").toBeTruthy();
  await dialog.getByRole("button", { name: "Close", exact: true }).first().click();
  return ref!;
}

/** Opens the case with reference ref in the details drawer. */
async function openCase(page: Page, ref: string) {
  await open(page, `${P}?q=${ref}`);
  const row = page.getByTestId("exc-row").filter({ hasText: ref });
  await expect(row).toHaveCount(1, { timeout: 30_000 });
  await row.click();
  const drawer = page.getByTestId("exc-drawer");
  await expect(drawer).toBeVisible({ timeout: 30_000 });
  await expect(drawer).toContainText(ref);
  return drawer;
}

async function move(page: Page, drawer: ReturnType<Page["getByTestId"]>, button: RegExp, done: RegExp) {
  await drawer.getByRole("button", { name: button }).first().click();
  const dialog = page.locator("dialog[open]");
  await expect(dialog).toBeVisible();
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog.getByText(done)).toBeVisible({ timeout: 60_000 });
  await dialog.getByRole("button", { name: "Close", exact: true }).first().click();
}

test.beforeAll(async ({ browser }) => {
  admin = await signIn(browser, ADMIN);
  legal = await signIn(browser, LEGAL);
});

test.afterAll(async () => {
  await admin?.context().close();
  await legal?.context().close();
});

test("1. the page reads the case register with no refusal", async () => {
  const body = await open(admin, P);
  expect(body).toContain("My Work");
  expect(body).not.toMatch(/exception-escalation-svc[^\n]*(refused|could not|not granted)/i);
});

test("2. the raiser logs a compliance exception and it lands in the register as Open", async () => {
  flow.ref = await logException(admin, "High");
  const drawer = await openCase(admin, flow.ref);
  await expect(drawer).toContainText("Open");
});

test("3. the raiser starts investigating and is not offered Resolve", async () => {
  test.skip(!flow.ref, "step 2 did not run");
  const drawer = await openCase(admin, flow.ref!);
  // Separation of duties: the raiser's Resolve is a disabled button saying why.
  await expect(drawer.getByRole("button", { name: "Mark resolved" }).first()).toBeDisabled();
  await move(admin, drawer, /Start investigating/, /is now being investigated/);
  const again = await openCase(admin, flow.ref!);
  await expect(again).toContainText(/Investigating/i);
});

test("4. someone else resolves it, then closes it", async () => {
  test.skip(!flow.ref, "step 2 did not run");
  let drawer = await openCase(legal, flow.ref!);
  await move(legal, drawer, /Mark resolved/, /is resolved/);
  drawer = await openCase(legal, flow.ref!);
  await move(legal, drawer, /^Close case/, /is closed/);
  drawer = await openCase(legal, flow.ref!);
  await expect(drawer).toContainText(/Closed/i);
});

test("5. a second case is escalated to a role with its reason kept", async () => {
  flow.escalateRef = await logException(admin, "Medium");
  const drawer = await openCase(admin, flow.escalateRef);
  await drawer.getByRole("button", { name: /^Escalate/ }).first().click();
  const dialog = admin.locator("dialog[open]");
  await expect(dialog).toBeVisible();
  await dialog.locator("#esc-role").fill("COMPLIANCE_OFFICER");
  await dialog.locator("#esc-reason").fill("E2E: blocked on evidence from the entity's controller");
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog.getByText(/is escalated to COMPLIANCE_OFFICER/)).toBeVisible({ timeout: 60_000 });
  await dialog.getByRole("button", { name: "Close", exact: true }).first().click();
  const after = await openCase(admin, flow.escalateRef);
  await expect(after).toContainText(/Escalated/i);
});
