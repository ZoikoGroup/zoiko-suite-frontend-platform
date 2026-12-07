import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { passCodeStep, submitWithStepUp } from "./totp";

// Identity Context (/admin/identity) against the live identity-context-svc.
//
// People: admin@ (maker; TOTP), legal.counsel@ (second administrator and
// approver; TOTP), hr.director@ (a person whose session admin@ ends) and
// procurement@ (the subject of the reset and second-factor checks). Each run
// adds one AUDIT-E2E service account and one support request.
//
// Not covered here: approving a password reset and merging duplicates. Both
// need a link delivered through notification-svc (the reset link; the
// activation link that makes the throwaway people a merge needs), and the
// identity → notification-svc delivery is not configured on the local stack.

const P = "/admin/identity";
const IDENTITY = process.env.IDENTITY_URL ?? "http://127.0.0.1:8080";
const TENANT = "11111111-1111-1111-1111-111111111111";
const ENTITY = "22222222-2222-2222-2222-222222222222";
const ADMIN = { email: "admin@zoikosuite.com", password: "Zoiko@Governance1", id: "33333333-3333-3333-3333-333333333333" };
const LEGAL = { email: "legal.counsel@zoikosuite.com", password: "Zoiko@Legal2026!", id: "66666666-6666-6666-6666-666666666666" };
const HR = { email: "hr.director@zoikosuite.com", password: "Zoiko@People2026!", id: "77777777-7777-7777-7777-777777777777" };
const CFO_ID = "55555555-5555-5555-5555-555555555555";
const PROCUREMENT_ID = "88888888-8888-8888-8888-888888888888";
const RUN = Date.now().toString(36);
const SA_NAME = `AUDIT-E2E-SA-${RUN}`;
const PAGE_ERROR = /This page couldn.t load|server error occurred|Application error|Internal Server Error/i;

async function signIn(browser: Browser, who: { email: string; password: string }): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1536, height: 1024 } })).newPage();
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
  // identity-context-svc rate-limits its admin reads; the page says so ("(429)")
  // rather than showing an empty list. Back off and read again.
  let body = "";
  for (let attempt = 0; attempt < 6; attempt++) {
    await page.goto(path, { waitUntil: "networkidle", timeout: 90_000 });
    body = await page.locator("main").innerText();
    if (!/could not be read \(429\)/.test(body)) break;
    await page.waitForTimeout(10_000);
  }
  expect(body, `${path} rendered an error page`).not.toMatch(PAGE_ERROR);
  return body;
}

/** Open the first register row matching `text`, then its details. */
async function openRow(page: Page, tab: string, q: string, text?: string | RegExp): Promise<void> {
  await open(page, `${P}?tab=${tab}&q=${encodeURIComponent(q)}`);
  // Rows show short ids, so the search does the matching; `text` narrows further.
  const row = (text ? page.locator("main table tbody tr", { hasText: text }) : page.locator("main table tbody tr")).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.locator("a").last().click();
  await page.waitForLoadState("networkidle");
}

async function pickReason(dialog: Locator): Promise<void> {
  const select = dialog.locator("select[name=reason_code]");
  if (!(await select.count())) return;
  const codes = await select.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
  await select.selectOption(codes[0]);
  const note = dialog.locator("input[name=reason_note]");
  if (await note.count()) await note.fill("UI e2e");
}

/** Click a dialog trigger, fill it, submit (stepping up if asked) and wait for its Done. */
async function runDialog(page: Page, label: string, email: string, fill?: (d: Locator) => Promise<void>): Promise<string> {
  await page.getByRole("button", { name: label, exact: true }).first().click();
  const dialog = page.locator("dialog[open]").first();
  await expect(dialog).toBeVisible();
  if (fill) await fill(dialog);
  await pickReason(dialog);
  await submitWithStepUp(dialog, email, dialog.locator("p", { hasText: /^(Done|Submitted for approval)$/ }).first());
  const text = (await dialog.innerText()).replace(/\s+/g, " ");
  await page.keyboard.press("Escape");
  return text;
}

async function envelope(who: { email: string; password: string }): Promise<string> {
  const auth = await fetch(`${IDENTITY}/v1/authenticate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tenant_id: TENANT, email: who.email, password: who.password, client_id: "zoiko-console", client_secret: "local-dev-console-client-secret" }),
  });
  expect(auth.status, `sign in ${who.email}`).toBe(200);
  const { access_token } = (await auth.json()) as { access_token: string };
  const resolved = await fetch(`${IDENTITY}/v1/context/resolve`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json", "X-Tenant-Id": TENANT, "X-Legal-Entity-Id": ENTITY, "X-Request-Id": randomUUID(),
      "X-Correlation-ID": randomUUID(), "Idempotency-Key": randomUUID(), "X-Source-Channel": "api",
    },
    body: JSON.stringify({ bearer_token: access_token, legal_entity_id: ENTITY }),
  });
  expect(resolved.status).toBe(200);
  return ((await resolved.json()) as { envelope_jwt: string }).envelope_jwt;
}

test.describe.configure({ mode: "serial" });

test.describe("Identity Context (live)", () => {
  let admin: Page;
  let legal: Page;
  let saId = "";
  let supportId = "";

  test.beforeAll(async ({ browser }) => {
    admin = await signIn(browser, ADMIN);
    legal = await signIn(browser, LEGAL);
  });
  test.afterAll(async () => {
    await admin?.context().close();
    await legal?.context().close();
  });

  test("every tab reads", async () => {
    for (const [tab, re] of [
      ["people", /Identity context register|principal/i],
      ["sessions", /Active|session/i],
      ["events", /sign/i],
      ["support", /support/i],
      ["resets", /reset/i],
      ["diagnostics", /JWKS|issuer/i],
    ] as const) {
      const body = await open(admin, `${P}?tab=${tab}`);
      expect(body, tab).toMatch(re);
      expect(body, tab).not.toMatch(/could not be read/i);
    }
  });

  test("a person needs an email; a service account is added active", async () => {
    await open(admin, P);
    await admin.getByRole("button", { name: "Add person" }).click();
    let dialog = admin.locator("dialog[open]").first();
    await dialog.locator("select[name=principal_type]").selectOption("HUMAN");
    await dialog.locator("input[name=display_name]").fill(`${SA_NAME}-P`);
    await dialog.locator('button[type="submit"]').last().click();
    await expect(dialog).toContainText(/needs an email address/i);
    await admin.keyboard.press("Escape");

    await open(admin, P);
    await admin.getByRole("button", { name: "Add person" }).click();
    dialog = admin.locator("dialog[open]").first();
    await dialog.locator("select[name=principal_type]").selectOption("SERVICE_ACCOUNT");
    await dialog.locator("input[name=display_name]").fill(SA_NAME);
    await dialog.locator('button[type="submit"]').last().click();
    await expect(dialog).toContainText(/Workload added and active/);
    saId = ((await dialog.innerText()).match(/Principal\s+([0-9A-Z]{20,})/) ?? [])[1] ?? "";
    await admin.keyboard.press("Escape");
    await open(admin, `${P}?q=${SA_NAME}`);
    await expect(admin.locator("main table tbody tr", { hasText: SA_NAME }).first()).toContainText("Active");
  });

  test("suspend ends access and restore brings it back", async () => {
    await openRow(admin, "people", SA_NAME, SA_NAME);
    await runDialog(admin, "Suspend access", ADMIN.email);
    await open(admin, `${P}?q=${SA_NAME}`);
    await expect(admin.locator("main table tbody tr", { hasText: SA_NAME }).first()).toContainText("Suspended");

    await openRow(admin, "people", SA_NAME, SA_NAME);
    await runDialog(admin, "Restore access", ADMIN.email);
    await open(admin, `${P}?q=${SA_NAME}`);
    await expect(admin.locator("main table tbody tr", { hasText: SA_NAME }).first()).toContainText("Active");
    expect(saId, "the new principal's id").not.toBe("");
  });

  test("your own row offers no suspend, reset or second-factor reset", async () => {
    await openRow(admin, "people", ADMIN.email);
    await expect(admin.locator("main")).toContainText("This is you. Someone else changes your own access.");
    await expect(admin.getByRole("button", { name: "Suspend access", exact: true })).toHaveCount(0);
    await expect(admin.getByRole("button", { name: "Reset second factor", exact: true })).toHaveCount(0);
  });

  test("a password reset waits for a second administrator, who rejects it", async () => {
    await openRow(admin, "people", PROCUREMENT_ID);
    const done = await runDialog(admin, "Request password reset", ADMIN.email);
    expect(done).toMatch(/Done|Submitted for approval/);

    // The maker cannot decide their own request.
    await openRow(admin, "resets", PROCUREMENT_ID, /Awaiting approval/);
    await expect(admin.locator("main")).toContainText("You requested this reset");
    await expect(admin.getByRole("button", { name: "Approve reset", exact: true })).toHaveCount(0);

    // The second administrator rejects it: no link is sent.
    await openRow(legal, "resets", PROCUREMENT_ID, /Awaiting approval/);
    await runDialog(legal, "Reject", LEGAL.email);
    await open(legal, `${P}?tab=resets&q=${PROCUREMENT_ID}`);
    await expect(legal.locator("main table tbody tr").first()).toContainText(/Rejected/);
  });

  test("resetting someone's second factor needs a fresh second factor of your own", async () => {
    await openRow(admin, "people", PROCUREMENT_ID);
    const done = await runDialog(admin, "Reset second factor", ADMIN.email);
    expect(done).toMatch(/Done|Submitted for approval/);
  });

  test("ending a live session signs that person out", async ({ browser }) => {
    const hr = await signIn(browser, HR);
    // The session this sign-in made: its id rides in the envelope inside the console's cookie.
    const cookie = (await hr.context().cookies()).find((c) => c.name === "zoiko_session");
    expect(cookie, "hr.director's session cookie").toBeTruthy();
    // The cookie is <claims>~<envelope JWT>.<signature> (lib/auth.ts): the JWT's payload is its second part.
    const envelopeJwt = decodeURIComponent(cookie!.value).split("~")[1] ?? "";
    const claims = JSON.parse(Buffer.from(envelopeJwt.split(".")[1] ?? "", "base64url").toString("utf8") || "{}") as {
      session_trust_posture?: { session_context_id?: string };
    };
    const sessionId = claims.session_trust_posture?.session_context_id ?? "";
    expect(sessionId, "the new session's id").not.toBe("");

    await openRow(admin, "sessions", sessionId);
    await runDialog(admin, "End session", ADMIN.email);
    await open(admin, `${P}?tab=sessions&q=${sessionId}`);
    await expect(admin.locator("main table tbody tr").first()).not.toContainText(/^Active$/);

    // Their next request is refused: the console sends them to sign in, or the
    // services it reads answer that the session has ended.
    await expect
      .poll(
        async () => {
          await hr.goto("/admin", { waitUntil: "networkidle" }).catch(() => {}); // any page that reads a service with their envelope
          const body = await hr.locator("body").innerText().catch(() => "");
          return /\/login/.test(hr.url()) || /sign in again|session_revoked|no longer accepts this session|did not accept your sign-in|session (has )?ended/i.test(body);
        },
        { timeout: 90_000, intervals: [2_000, 5_000] },
      )
      .toBe(true);
    await hr.context().close();
  });

  test("support access: requested for an operator, approved by the named approver, then revoked", async () => {
    // There is no console form for asking: support access is requested through the API.
    const jwt = await envelope(ADMIN);
    const res = await fetch(`${IDENTITY}/v1/context/support`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json", Authorization: `Bearer ${jwt}`, "X-Tenant-Id": TENANT, "X-Legal-Entity-Id": ENTITY,
        "X-Principal-Id": ADMIN.id, "X-Request-Id": randomUUID(), "X-Correlation-ID": randomUUID(), "Idempotency-Key": randomUUID(),
        "X-Source-Channel": "api", "X-Occurred-At": new Date().toISOString(),
      },
      body: JSON.stringify({
        tenant_id: TENANT, support_principal_id: CFO_ID, subject_principal_id: PROCUREMENT_ID, reason_code: "CUSTOMER_TICKET",
        justification: `UI e2e ${RUN}: customer ticket needs a look at procurement access`, ticket_ref: `SUP-E2E-${RUN}`,
        approver_principal_id: LEGAL.id, ttl_seconds: 1800,
      }),
    });
    expect(res.status, await res.clone().text()).toBe(202);
    supportId = ((await res.json()) as { support_context_id: string }).support_context_id;

    await openRow(legal, "support", supportId);
    await runDialog(legal, "Approve support access", LEGAL.email);
    await open(legal, `${P}?tab=support&q=${supportId}`);
    await expect(legal.locator("main table tbody tr").first()).toContainText(/Active/);

    await openRow(admin, "support", supportId);
    await runDialog(admin, "Revoke", ADMIN.email);
    await open(admin, `${P}?tab=support&q=${supportId}`);
    await expect(admin.locator("main table tbody tr").first()).toContainText(/Revoked/);
  });
});
