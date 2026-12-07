import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { passCodeStep } from "./totp";

// Tenants & Entities (live): the registry's writes through the console.
//
// Until 3 Dec 2026 no bundle granted tenant-entity-registry-svc's actions
// (the demo principals held only ENTITY_CREATE), so change requests and
// registry duplicates "could not be read" and every change below answered
// 403. This spec pins the working path, with the registry's maker-checker:
//
//   admin@ adds and renames a workspace, changes the tenant's time zone (and
//   puts it back), sets an entity's trading name, and asks to rename its legal
//   name — which waits for a second person; legal.counsel@ approves it.
//
// Needs identity, tenant (registry), access-control and authorization up, and
// jurisdiction-rules-svc (test 1: jurisdiction names are a register read).
// Each run adds one E2E workspace and renames the E2E entity below.
//
// The registry authorizes an entity change at the entity itself, and so is its
// approval (profile.amend.approve on the entity the request changes). Demo
// grants cover the demo entities only, so tests 4-5 change one fixed E2E entity
// on which admin@ holds TENANTS_E2E_ENTITY_MAKER (ENTITY_UPDATE,
// ENTITY_PROFILE_AMEND) and legal.counsel@ TENANTS_E2E_ENTITY_CHECKER
// (ENTITY_PROFILE_AMEND_APPROVE): narrow roles from
// deployments/scripts/seed-demo-rbac.ps1. TENANTS_E2E_ENTITY points the tests
// at another entity holding the same grants.

test.describe.configure({ mode: "serial", retries: 0 });

const P = "/admin/tenants";
const RUN = randomBytes(3).toString("hex").toUpperCase();
const ADMIN = { email: "admin@zoikosuite.com", password: "Zoiko@Governance1" };
const LEGAL = { email: "legal.counsel@zoikosuite.com", password: "Zoiko@Legal2026!" };
const TENANT = "11111111-1111-1111-1111-111111111111";
// "E2E Jurisdiction Holdings f671dc70" (tenant 1111…), until test 5 first renames it.
const E2E_ENTITY = process.env.TENANTS_E2E_ENTITY ?? "01a1d3c1-c448-7cea-a5fd-c0d38da43dc2";
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const PAGE_ERROR = /This page couldn.t load|server error occurred|Application error|Internal Server Error/i;

let admin: Page;
let legal: Page;
const flow: { workspaceId?: string; entityId?: string; tz?: string; locale?: string } = {};

async function signIn(browser: Browser, who: { email: string; password: string }): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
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

async function submit(page: Page, submitLabel: string, done: RegExp): Promise<Locator> {
  const dialog = page.locator("dialog[open]");
  await dialog.getByRole("button", { name: submitLabel, exact: true }).click();
  const result = dialog.getByText(done).first();
  await expect(result, `the dialog answered: ${await dialog.innerText().catch(() => "")}`).toBeVisible({ timeout: 60_000 });
  return dialog;
}

async function closeDialog(page: Page) {
  await page.locator("dialog[open]").getByRole("button", { name: "Close", exact: true }).first().click();
}

async function requestChange(page: Page) {
  await page.getByTestId("te-drawer").getByRole("button", { name: "Request change" }).first().click();
  await expect(page.locator("dialog[open]")).toBeVisible();
}

test.beforeAll(async ({ browser }) => {
  admin = await signIn(browser, ADMIN);
  legal = await signIn(browser, LEGAL);
});

test.afterAll(async () => {
  await admin?.context().close();
  await legal?.context().close();
});

test("1. every register reads: change requests and registry duplicates are visible", async () => {
  const body = await open(admin, P);
  expect(body).toContain("Tenants & Entities");
  expect(body).not.toMatch(/Could not be read/i);
  expect(body).not.toMatch(/Partial data/);
});

test("2. a workspace is added, then renamed", async () => {
  await open(admin, P);
  await admin.getByTestId("te-add").click();
  await admin.getByRole("menuitem", { name: /workspace/i }).click();
  const dialog = admin.locator("dialog[open]");
  await expect(dialog).toBeVisible();
  await dialog.locator("#te-ws-name").fill(`E2E WS ${RUN}`);
  await dialog.locator("#te-ws-env").selectOption("QA_AUTOMATION");
  await submit(admin, "Add workspace", /was added/);
  flow.workspaceId = (await dialog.innerText()).match(UUID)?.[0];
  expect(flow.workspaceId, "the result names the new workspace's ID").toBeTruthy();
  await closeDialog(admin);

  await open(admin, `${P}?id=w:${flow.workspaceId}`);
  await expect(admin.getByTestId("te-drawer")).toContainText(`E2E WS ${RUN}`);
  await requestChange(admin);
  await admin.locator("dialog[open] #te-wc-name").fill(`E2E WS ${RUN} renamed`);
  await submit(admin, "Save", /saved/);
  await closeDialog(admin);
  await open(admin, `${P}?id=w:${flow.workspaceId}`);
  await expect(admin.getByTestId("te-drawer")).toContainText(`E2E WS ${RUN} renamed`);
});

test("3. the tenant's time zone is changed and put back", async () => {
  await open(admin, `${P}?id=t:${TENANT}`);
  await requestChange(admin);
  const dialog = admin.locator("dialog[open]");
  await dialog.locator('input[name="change"][value="locale"]').check();
  flow.tz = await dialog.locator("#te-tz").inputValue();
  flow.locale = await dialog.locator("#te-locale").inputValue();
  await dialog.locator("#te-tz").fill(flow.tz === "Europe/Dublin" ? "Europe/London" : "Europe/Dublin");
  await dialog.locator('textarea[name="reason"], input[name="reason"]').first().fill("E2E: time zone round trip");
  await submit(admin, "Send", /Defaults changed/);
  await closeDialog(admin);

  await open(admin, `${P}?id=t:${TENANT}`);
  await requestChange(admin);
  const back = admin.locator("dialog[open]");
  await back.locator('input[name="change"][value="locale"]').check();
  await back.locator("#te-tz").fill(flow.tz || "Europe/London");
  await back.locator("#te-locale").fill(flow.locale || "en-GB");
  await back.locator('textarea[name="reason"], input[name="reason"]').first().fill("E2E: time zone put back");
  await submit(admin, "Send", new RegExp(`Defaults changed: .*time zone ${(flow.tz || "Europe/London").replace("/", "\\/")}`));
  await closeDialog(admin);
});

test("4. an entity's trading name is set, and its legal name waits for a second person", async () => {
  flow.entityId = E2E_ENTITY;
  await open(admin, `${P}?id=e:${flow.entityId}`);
  await expect(admin.getByTestId("te-drawer"), "the E2E entity opens").toContainText(/E2E/);
  await requestChange(admin);
  let dialog = admin.locator("dialog[open]");
  await dialog.locator('input[name="change"][value="trading_name"]').check();
  await dialog.locator("#te-tn").fill(`E2E Trading ${RUN}`);
  await submit(admin, "Send", /Trading name set/);
  await closeDialog(admin);

  await open(admin, `${P}?id=e:${flow.entityId}`);
  await requestChange(admin);
  dialog = admin.locator("dialog[open]");
  await dialog.locator('input[name="change"][value="legal_name"]').check();
  await dialog.locator("#te-ln").fill(`E2E Renamed Holdings ${RUN}`);
  await dialog.locator("#te-ln-ev").fill(`E2E certificate of change of name ${RUN}`);
  await submit(admin, "Send", /approv/i);
  await closeDialog(admin);

  // The maker sees it waiting, and is not offered the decision.
  await open(admin, `${P}?id=e:${flow.entityId}`);
  const pending = admin.getByTestId("te-pending");
  await expect(pending).toBeVisible({ timeout: 30_000 });
  await expect(pending).toContainText("someone else must decide it");
});

test("5. the second person approves the rename and it takes effect", async () => {
  test.skip(!flow.entityId, "step 4 did not run");
  await open(legal, `${P}?id=e:${flow.entityId}`);
  const pending = legal.getByTestId("te-pending");
  await expect(pending).toBeVisible({ timeout: 30_000 });
  await pending.getByRole("button", { name: "Approve" }).first().click();
  const dialog = legal.locator("dialog[open]");
  await expect(dialog).toBeVisible();
  const reason = dialog.locator('textarea[name="reason"], input[name="reason"]');
  if (await reason.count()) await reason.first().fill("E2E: evidence checked");
  await submit(legal, "Approve", /approved|applied|done|renamed/i);
  await closeDialog(legal);

  await open(admin, `${P}?id=e:${flow.entityId}`);
  await expect(admin.getByTestId("te-drawer")).toContainText(`E2E Renamed Holdings ${RUN}`, { timeout: 30_000 });
});
