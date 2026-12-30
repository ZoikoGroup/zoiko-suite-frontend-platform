// Self-service support access (11 Dec 2026) through the real console:
// a person asks for help from Sign-in security, an administrator approves in
// the Identity console, the support agent works on the Support Desk (banner,
// read-only view, refresh), and the person ends it.
//
// Each run creates two throwaway people through identity-context-svc (as
// admin@) and gives the agent SUPPORT_AGENT through authorization-svc (as the
// seed admin). Nothing is mocked.
//
//   npx playwright test -c playwright.support.config.ts
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { USERS, dialog, open, person } from "./kit";
import { passCodeStep } from "./totp";

const IDENTITY = process.env.IDENTITY_URL ?? "http://127.0.0.1:8080";
const AUTHZ = process.env.AUTHZ_URL ?? "http://127.0.0.1:8089";
const TENANT = "11111111-1111-1111-1111-111111111111";
const ENTITY = "22222222-2222-2222-2222-222222222222";
const SEED_ADMIN = { id: "5eed0000-0000-4000-8000-00000000a001", email: "seed.admin@zoiko.local", password: "Seed@Admin2026!" };
const ADMIN_ID = "33333333-3333-3333-3333-333333333333";
const SUPPORT_AGENT_ROLE = "5eed0000-0000-4000-8000-00000000a040";
const PASSWORD = "Zoiko@Console2026!";

function headers(principal: string, envelope?: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "X-Tenant-Id": TENANT,
    "X-Principal-Id": principal,
    "X-Legal-Entity-Id": ENTITY,
    "X-Correlation-ID": `pw-support-${randomUUID()}`,
    "X-Request-Id": randomUUID(),
    "X-Source-Channel": "api",
    "X-Source-System": "playwright-support",
    "Idempotency-Key": randomUUID(),
    "X-Occurred-At": new Date().toISOString(),
    ...(envelope ? { Authorization: `Bearer ${envelope}` } : {}),
  };
}

async function envelopeFor(principal: string, email: string, password: string): Promise<string> {
  const auth = await fetch(`${IDENTITY}/v1/authenticate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tenant_id: TENANT, email, password, client_id: "zoiko-console", client_secret: "local-dev-console-client-secret" }),
  });
  const token = (await auth.json()).access_token as string;
  const resolved = await fetch(`${IDENTITY}/v1/context/resolve`, {
    method: "POST",
    headers: headers(principal),
    body: JSON.stringify({ bearer_token: token, legal_entity_id: ENTITY }),
  });
  return (await resolved.json()).envelope_jwt as string;
}

async function newPerson(adminEnvelope: string, name: string, email: string): Promise<string> {
  const created = await fetch(`${IDENTITY}/v1/principals`, {
    method: "POST",
    headers: headers(ADMIN_ID, adminEnvelope),
    body: JSON.stringify({ display_name: name, principal_type: "HUMAN", email, invite: true }),
  });
  expect(created.status, `create ${email}`).toBe(201);
  const id = (await created.json()).principal_id as string;
  const link = await (await fetch(`${IDENTITY}/v1/dev/credential-links/${id}?purpose=activation`, { headers: { "X-Tenant-Id": TENANT } })).json();
  const activated = await fetch(`${IDENTITY}/v1/account/activate`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Tenant-Id": TENANT },
    body: JSON.stringify({ token: String(link.link).split("token=")[1], password: PASSWORD }),
  });
  expect(activated.status, `activate ${email}`).toBe(200);
  return id;
}

async function signInAs(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await page.click('button[type="submit"]');
  await passCodeStep(page, email);
  await page.waitForURL(/\/admin(\/|\?|$)/, { timeout: 90_000, waitUntil: "commit" });
}

/** Submit the open dialog and wait for its success panel. */
async function submitAndExpect(page: Page, submit: RegExp, message: RegExp): Promise<void> {
  const d = dialog(page);
  await d.getByRole("button", { name: submit }).last().click();
  await expect(d.getByText(message)).toBeVisible({ timeout: 90_000 });
}

test("a person asks for help, an administrator approves, the agent reads, the person ends it", async ({ browser }) => {
  const run = randomUUID().slice(0, 6);
  const subjectName = `PW Support Subject ${run}`;
  const agentName = `PW Support Agent ${run}`;
  const subjectEmail = `pw.support.subject.${run}@zoikosuite.com`;
  const agentEmail = `pw.support.agent.${run}@zoikosuite.com`;

  // ── setup: two people, the agent gets SUPPORT_AGENT ─────────────────────
  const adminEnvelope = await envelopeFor(ADMIN_ID, USERS.admin.email, USERS.admin.password);
  await newPerson(adminEnvelope, subjectName, subjectEmail);
  const agent = await newPerson(adminEnvelope, agentName, agentEmail);
  const seedEnvelope = await envelopeFor(SEED_ADMIN.id, SEED_ADMIN.email, SEED_ADMIN.password);
  const assigned = await fetch(`${AUTHZ}/v1/admin/role-assignments`, {
    method: "POST",
    headers: headers(SEED_ADMIN.id, seedEnvelope),
    body: JSON.stringify({ principal_id: agent, role_id: SUPPORT_AGENT_ROLE, legal_entity_id: ENTITY, effective_from: "2020-01-01T00:00:00Z", assigned_by: SEED_ADMIN.id }),
  });
  expect(assigned.status, "assign SUPPORT_AGENT").toBeLessThan(300);

  // ── the person asks for help ────────────────────────────────────────────
  const subject = await (await browser.newContext()).newPage();
  await signInAs(subject, subjectEmail);
  await open(subject, "/admin/account/security");
  await subject.getByRole("button", { name: "Get support" }).click();
  const ask = dialog(subject);
  await expect(ask.locator("select[name=helper] option", { hasText: agentEmail })).toHaveCount(1);
  await ask.locator("select[name=helper]").selectOption({ label: `${agentName} (${agentEmail})` });
  await ask.locator("select[name=reason]").selectOption("CUSTOMER_TICKET");
  await ask.locator("textarea[name=justification]").fill("Playwright: my profile details look wrong, please check them.");
  await ask.locator("select[name=duration]").selectOption("3600");
  await submitAndExpect(subject, /Send request/, /An administrator must approve it/);
  await open(subject, "/admin/account/security?tab=support");
  await expect(subject.getByRole("row", { name: new RegExp(agentName) }).getByText("Awaiting approval")).toBeVisible();

  // ── an administrator approves ───────────────────────────────────────────
  const admin = await person(browser, "admin");
  await open(admin, "/admin/identity?tab=support");
  await admin.getByRole("row", { name: new RegExp(subjectName) }).first().click();
  await expect(admin.getByText("(for themselves)")).toBeVisible();
  await admin.getByRole("button", { name: "Approve support access" }).click();
  await submitAndExpect(admin, /^Approve$/, /Support access approved/);

  // ── the agent works under it ────────────────────────────────────────────
  const helper = await (await browser.newContext()).newPage();
  await signInAs(helper, agentEmail);
  await open(helper, "/admin/support");
  const row = helper.getByRole("row", { name: new RegExp(subjectName) });
  await expect(row.getByText("Active")).toBeVisible({ timeout: 30_000 });
  await row.click();
  await helper.getByRole("button", { name: "Start working" }).click();
  await submitAndExpect(helper, /Start working/, /You are now working on/);
  await open(helper, "/admin/support");
  await expect(helper.getByRole("status").filter({ hasText: "Support session" })).toContainText(subjectName);
  await expect(helper.getByText(subjectEmail)).toBeVisible();
  await helper.getByRole("button", { name: "Refresh their access" }).click();
  await submitAndExpect(helper, /^Refresh$/, /Refreshed/);

  // ── the person ends it; the agent's next read is refused ────────────────
  await open(subject, "/admin/account/security?tab=support");
  await subject.getByRole("row", { name: new RegExp(agentName) }).click();
  await subject.getByRole("button", { name: "End access" }).click();
  await submitAndExpect(subject, /End access/, /Ended/);
  await open(helper, "/admin/support");
  await expect(helper.getByText(/Refused: your support access has ended/).first()).toBeVisible();

  // ── the agent stops; the banner goes ────────────────────────────────────
  await helper.getByRole("button", { name: "Stop working" }).first().click();
  await submitAndExpect(helper, /^Stop$/, /Stopped\. You are back to your own access/);
  await open(helper, "/admin/support");
  await expect(helper.getByRole("status").filter({ hasText: "Support session" })).toHaveCount(0);
});
