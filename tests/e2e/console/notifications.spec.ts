import { expect, test, type Browser, type Page } from "@playwright/test";
import { channelHealth, groupMessages, kpisOf, rowsFor, shortRef, tabCounts, TABS } from "../../../lib/notification-inbox";
import type { Notification, NotificationPreferences } from "../../../lib/api/notifications";
import { passCodeStep } from "./totp";

// /admin/notifications — Notifications & Communications — against the live
// stack: identity-context-svc, tenant-svc, access-control-svc,
// authorization-svc, workflow-svc, notification-svc (HEAD) and mailpit.
//
// The spec starts two approval requests on workflow-svc as cfo@ with
// legal.counsel@ as the first approver, waits for workflow-svc's relay to
// deliver the notices (in-app + email) through notification-svc, then drives
// every feature of the page as legal.counsel@ and checks each answer against
// notification-svc itself (and mailpit for the email copy). cfo@ is the
// outsider: no NOTIFICATION_VIEW on entity 2222, and not the recipient.
//
// It changes, on purpose: read state of legal.counsel@'s notices, their
// preferences (restored at the end), and it sends two notices from the
// delivery register (one in-app to legal.counsel@, one email nobody can
// receive). The two requests stay in workflow-svc waiting on legal.counsel@.

const PAGE_ERROR = /This page couldn.t load|server error occurred|Application error|Internal Server Error/i;
const P = "/admin/notifications";
const TENANT = "11111111-1111-1111-1111-111111111111";
const ENTITY = "22222222-2222-2222-2222-222222222222";
const LEGAL = "66666666-6666-6666-6666-666666666666";
const ADMIN = "33333333-3333-3333-3333-333333333333";
const IDENTITY = process.env.IDENTITY_URL ?? "http://127.0.0.1:8080";
const WORKFLOW = process.env.WORKFLOW_URL ?? "http://127.0.0.1:8090";
const NOTIFY = process.env.NOTIFICATION_URL ?? "http://127.0.0.1:8133";
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:8025";

const PEOPLE = {
  cfo: { email: "cfo@zoikosuite.com", password: "Zoiko@Finance2026!", id: "55555555-5555-5555-5555-555555555555" },
  legal: { email: "legal.counsel@zoikosuite.com", password: "Zoiko@Legal2026!", id: LEGAL },
} as const;
type Who = keyof typeof PEOPLE;

async function signIn(browser: Browser, who: Who): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1536, height: 1024 }, acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("#email", PEOPLE[who].email);
  await page.fill("#password", PEOPLE[who].password);
  await page.click('button[type="submit"]');
  await passCodeStep(page, PEOPLE[who].email);
  await page.waitForURL(/\/admin(\/|\?|$)/, { timeout: 60_000, waitUntil: "commit" });
  return page;
}

async function open(page: Page, path: string): Promise<string> {
  await page.goto(path, { waitUntil: "networkidle", timeout: 120_000 });
  const body = await page.locator("body").innerText();
  expect(body, `${path} rendered an error page`).not.toMatch(PAGE_ERROR);
  return body;
}

function ctxHeaders(principal: string, write = false): Record<string, string> {
  const h: Record<string, string> = {
    "X-Tenant-Id": TENANT,
    "X-Principal-Id": principal,
    "X-Legal-Entity-Id": ENTITY,
    "X-Correlation-ID": `e2e-notify-${crypto.randomUUID().slice(0, 12)}`,
    "X-Request-Id": crypto.randomUUID(),
    "X-Source-Channel": "api",
    "X-Source-System": "e2e-notifications",
  };
  if (write) {
    h["Idempotency-Key"] = crypto.randomUUID();
    h["X-Occurred-At"] = new Date().toISOString();
  }
  return h;
}

const envelopes = new Map<Who, string>();
async function envelopeFor(who: Who): Promise<string> {
  const cached = envelopes.get(who);
  if (cached) return cached;
  const auth = await fetch(`${IDENTITY}/v1/authenticate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tenant_id: TENANT, email: PEOPLE[who].email, password: PEOPLE[who].password, client_id: "zoiko-console", client_secret: "local-dev-console-client-secret" }),
  }).then((r) => r.json());
  const resolved = await fetch(`${IDENTITY}/v1/context/resolve`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...ctxHeaders(PEOPLE[who].id, true) },
    body: JSON.stringify({ bearer_token: auth.access_token, legal_entity_id: ENTITY }),
  }).then((r) => r.json());
  envelopes.set(who, resolved.envelope_jwt as string);
  return resolved.envelope_jwt as string;
}

/** notification-svc, as `who`, with their own envelope. */
async function svc<T>(who: Who, method: "GET" | "POST", path: string, body?: unknown): Promise<{ status: number; data: T }> {
  const jwt = await envelopeFor(who);
  const res = await fetch(`${NOTIFY}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...ctxHeaders(PEOPLE[who].id, method !== "GET"), Authorization: `Bearer ${jwt}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, data: (text ? JSON.parse(text) : null) as T };
}

const inbox = async (who: Who) => (await svc<Notification[]>(who, "GET", "/v1/notifications/?limit=500")).data;
const register = async (who: Who) => (await svc<Notification[]>(who, "GET", `/v1/notifications/?legal_entity_id=${ENTITY}&limit=500`)).data;
const unreadCount = async (who: Who) => (await svc<{ unread_count: number }>(who, "GET", "/v1/notifications/unread-count")).data.unread_count;
const prefs = async (who: Who) => (await svc<NotificationPreferences>(who, "GET", "/v1/preferences/me")).data;

async function startRequest(): Promise<string> {
  const jwt = await envelopeFor("cfo");
  const key = crypto.randomUUID();
  const res = await fetch(`${WORKFLOW}/v1/workflows`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...ctxHeaders(PEOPLE.cfo.id, true), Authorization: `Bearer ${jwt}`, "Idempotency-Key": key, "X-Correlation-ID": key },
    body: JSON.stringify({
      tenant_id: TENANT,
      legal_entity_id: ENTITY,
      workflow_type: "E2E_NOTIFICATIONS_INBOX",
      stages: [
        { stage_type: "SINGLE", approver_principal_id: LEGAL, due_at_hours: 3 },
        { stage_type: "SINGLE", approver_principal_id: ADMIN },
      ],
    }),
  });
  expect(res.status, await res.clone().text()).toBeLessThan(300);
  return ((await res.json()) as { workflow_instance_id: string }).workflow_instance_id;
}

/** Wait until workflow-svc's relay has delivered both copies of the notice to legal.counsel@. */
async function waitForNotice(workflowId: string): Promise<{ inApp: Notification; email: Notification }> {
  for (let i = 0; i < 60; i++) {
    const mine = (await inbox("legal")).filter((n) => n.source_reference === workflowId);
    const inApp = mine.find((n) => n.channel === "IN_APP");
    const email = mine.find((n) => n.channel === "EMAIL");
    if (inApp && email && email.status !== "PENDING") return { inApp, email };
    await new Promise((r) => setTimeout(r, 2_000));
  }
  throw new Error(`no notice for workflow ${workflowId} reached legal.counsel@ within 120 s`);
}

const num = (s: string) => Number(s.replace(/[^0-9]/g, ""));
const kpi = async (page: Page, key: string) => num(await page.getByTestId(`nt-kpi-${key}-value`).innerText());
const tabCount = async (page: Page, key: string) => num((await page.getByTestId(`nt-tab-${key}`).innerText()).match(/\((\d[\d,]*)\)/)?.[1] ?? "");
const shownTotal = async (page: Page) => num((await page.getByTestId("nt-showing").innerText()).match(/of ([\d,]+)/)?.[1] ?? "");
const bellUnread = async (page: Page) => {
  const label = (await page.getByRole("button", { name: /^Notifications — / }).getAttribute("aria-label")) ?? "";
  return /none unread/.test(label) ? 0 : num(label);
};

test.describe.configure({ mode: "serial" });

test.describe("Notifications & Communications (live)", () => {
  let legal: Page;
  let cfo: Page;
  let first: { inApp: Notification; email: Notification };
  let workflowId: string;

  test.beforeAll(async ({ browser }) => {
    workflowId = await startRequest();
    await startRequest();
    first = await waitForNotice(workflowId);
    legal = await signIn(browser, "legal");
    cfo = await signIn(browser, "cfo");
  });

  test("1. the page shows the mock's parts with figures that match notification-svc", async () => {
    const body = await open(legal, P);
    for (const text of [
      "Notifications & Communications",
      "A single, actionable inbox for approvals, security events, operations, and regulatory updates across ZoikoSuite.",
      "Unified notification inbox",
      "Notification details",
      "Delivery & channel health",
    ])
      expect(body).toContain(text);
    await expect(legal.getByTestId("nt-my-work")).toHaveAttribute("href", "/admin/my-work/tasks");

    const rows = await inbox("legal");
    const reg = await register("legal");
    const msgs = groupMessages(rows);
    const k = kpisOf(msgs, reg, Date.now());

    expect(await kpi(legal, "unread")).toBe(k.unread);
    expect(k.unread, "page unread equals the service's own unread count").toBe(await unreadCount("legal"));
    expect(await kpi(legal, "action")).toBe(k.action);
    expect(await kpi(legal, "action")).toBe(await tabCount(legal, "action"));
    expect(await kpi(legal, "critical")).toBe(k.critical);
    expect(await kpi(legal, "exceptions")).toBe(k.exceptions.total);
    expect(await kpi(legal, "channels")).toBe(k.channels.length);

    const counts = tabCounts(msgs);
    for (const t of TABS) expect(await tabCount(legal, t.key), `tab ${t.key}`).toBe(counts[t.key]);

    for (const h of channelHealth(reg, Date.now())) {
      await expect(legal.getByTestId(`nt-health-${h.channel}`)).toContainText(h.text);
    }
    await expect(legal.getByTestId("nt-health")).not.toContainText("your own notices only");
  });

  test("2. a new approval arrives as one message carrying its in-app and email copies", async () => {
    await open(legal, P);
    const row = legal.locator(`[data-testid=nt-row][data-id="${first.inApp.notification_id}"]`);
    await expect(row).toBeVisible();
    await expect(row).toContainText(first.inApp.subject);
    await expect(row).toContainText("High");
    await expect(row).toContainText("Governance");
    await expect(row).toContainText(shortRef(first.inApp.notification_id));
    await expect(row.getByLabel("Unread")).toBeVisible();

    await row.click();
    await legal.waitForURL(new RegExp(`id=${first.inApp.notification_id}`));
    await expect(legal.getByTestId("nt-details-title")).toHaveText(first.inApp.subject);
    await expect(legal.getByTestId("nt-guidance")).toContainText("Your decision is needed");
    await expect(legal.getByTestId("nt-open-linked")).toHaveAttribute("href", `/admin/workflows/${workflowId}?from=notifications`);

    await legal.getByTestId("nt-pane-routing").click();
    const routing = legal.getByTestId("nt-pane-body-routing");
    await expect(routing).toContainText("In-app delivered");
    await expect(routing).toContainText("Email accepted");
    expect(first.email.recipient_address, "email copy has a resolved address").toBeTruthy();
    await expect(routing).toContainText(first.email.recipient_address!);

    await legal.getByTestId("nt-pane-audit").click();
    await expect(legal.getByTestId("nt-timeline")).toContainText("Delivered in-app");
    await expect(legal.getByTestId("nt-timeline")).toContainText("Email accepted by provider");

    // The email copy really reached the mail relay.
    const mail = (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"${first.email.subject}"`)}`).then((r) => r.json())) as {
      messages: { Subject: string; To: { Address: string }[] }[];
    };
    expect(mail.messages.some((m) => m.Subject === first.email.subject && m.To.some((t) => t.Address === first.email.recipient_address))).toBe(true);
  });

  test("3. Open request goes to the workflow, and its back link returns here", async () => {
    await open(legal, `${P}?id=${first.inApp.notification_id}`);
    await legal.getByTestId("nt-open-linked").click();
    await legal.waitForURL(new RegExp(`/admin/workflows/${workflowId}\\?from=notifications`));
    await legal.waitForLoadState("networkidle");
    await legal.getByRole("link", { name: "Back to Notifications" }).first().click();
    await legal.waitForURL(/\/admin\/notifications$/);
  });

  test("4. search, filters, tabs and paging list exactly the rows they say", async () => {
    const msgs = groupMessages(await inbox("legal"));

    await open(legal, P);
    await legal.getByTestId("nt-search").fill(shortRef(first.inApp.notification_id));
    await legal.getByTestId("nt-search").press("Enter");
    await legal.waitForURL(/q=NT-/);
    expect(await shownTotal(legal)).toBe(1);
    await expect(legal.getByTestId("nt-row")).toHaveAttribute("data-id", first.inApp.notification_id);

    await open(legal, `${P}?q=${workflowId}`);
    expect(await shownTotal(legal)).toBe(1);

    await open(legal, `${P}?priority=high`);
    expect(await shownTotal(legal)).toBe(rowsFor(msgs, { priority: "high" }, "all").length);
    for (const r of await legal.getByTestId("nt-row").all()) await expect(r).toContainText("High");

    await open(legal, P);
    await legal.locator("select[name=entity]").selectOption(ENTITY);
    await legal.waitForURL(new RegExp(`entity=${ENTITY}`));
    await legal.waitForLoadState("networkidle");
    expect(await shownTotal(legal)).toBe(rowsFor(msgs, { entity: ENTITY }, "all").length);

    await open(legal, P);
    const unread = await kpi(legal, "unread");
    await legal.getByTestId("nt-kpi-unread").click();
    await legal.waitForURL(/unread=1/);
    await legal.waitForLoadState("networkidle");
    expect(await shownTotal(legal)).toBe(unread);

    for (const t of TABS) {
      await open(legal, t.key === "all" ? P : `${P}?tab=${t.key}`);
      const n = await tabCount(legal, t.key);
      if (n === 0) await expect(legal.getByTestId("nt-empty")).toBeVisible();
      else expect(await shownTotal(legal), `tab ${t.key}`).toBe(n);
    }

    await open(legal, P);
    const all = await tabCount(legal, "all");
    expect(all, "enough notices to page").toBeGreaterThan(7);
    await legal.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "2", exact: true }).click();
    await legal.waitForURL(/page=2/);
    await expect(legal.getByTestId("nt-pager-note")).toContainText(`Showing 8–${Math.min(14, all)} of ${all}`);
  });

  test("5. Mark as read clears the notice in notification-svc, the KPIs and the bell", async () => {
    await open(legal, `${P}?id=${first.inApp.notification_id}`);
    const unread0 = await kpi(legal, "unread");
    const action0 = await kpi(legal, "action");
    await expect.poll(() => bellUnread(legal)).toBe(unread0);

    await legal.getByTestId("nt-mark-read").click();
    await expect(legal.getByTestId("nt-read-state")).toContainText("Read");

    const stored = (await inbox("legal")).find((n) => n.notification_id === first.inApp.notification_id);
    expect(stored?.read_at, "read_at recorded by notification-svc").toBeTruthy();
    await expect.poll(() => kpi(legal, "unread")).toBe(unread0 - 1);
    expect(await kpi(legal, "action")).toBe(action0 - 1);
    await expect.poll(() => bellUnread(legal), { message: "bell updates without waiting for its poll" }).toBe(unread0 - 1);
    await expect(legal.locator(`[data-testid=nt-row][data-id="${first.inApp.notification_id}"]`).getByLabel("Unread")).toHaveCount(0);
  });

  test("6. the delivery register sends a notice that lands in the inbox; an undeliverable one shows as an exception", async () => {
    const stamp = Date.now();
    const before = await kpi(legal, "exceptions").catch(() => 0);

    await open(legal, `${P}/deliveries`);
    await legal.fill("#recipient_principal_id", LEGAL);
    await legal.locator("#channel").selectOption("IN_APP");
    await legal.fill("#subject", `E2E notice ${stamp}`);
    await legal.fill("#body", "Sent from the delivery register by the notifications spec.");
    await legal.getByRole("button", { name: "Send notification" }).click();
    await expect(legal.getByText(`Delivered in-app to ${LEGAL}`)).toBeVisible();

    await open(legal, `${P}/deliveries`);
    await legal.fill("#recipient_principal_id", crypto.randomUUID());
    await legal.locator("#channel").selectOption("EMAIL");
    await legal.fill("#subject", `E2E undeliverable ${stamp}`);
    await legal.getByRole("button", { name: "Send notification" }).click();
    await expect(legal.getByText(/delivery FAILED|did not succeed on the first attempt/)).toBeVisible();

    await open(legal, P);
    const row = legal.getByTestId("nt-row").filter({ hasText: `E2E notice ${stamp}` });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Normal");
    await expect(row).toContainText("Operations");
    await expect(row.getByLabel("Unread")).toBeVisible();
    await row.click();
    await expect(legal.getByTestId("nt-guidance")).toContainText("For your information");
    await expect(legal.getByTestId("nt-receipt")).toBeVisible();

    const reg = await register("legal");
    const k = kpisOf(groupMessages(await inbox("legal")), reg, Date.now());
    expect(await kpi(legal, "exceptions")).toBe(k.exceptions.total);
    expect(k.exceptions.total).toBeGreaterThan(before);
    await expect(legal.getByTestId("nt-health-EMAIL")).toContainText(channelHealth(reg, Date.now()).find((h) => h.channel === "EMAIL")!.text);
  });

  test("7. Mark visible read marks every unread notice on the page in notification-svc", async () => {
    await open(legal, `${P}?unread=1`);
    const visible = await legal.locator("[data-testid=nt-row] [aria-label=Unread]").count();
    expect(visible).toBeGreaterThan(0);
    const before = await unreadCount("legal");
    await legal.getByTestId("nt-mark-visible").click();
    await expect.poll(() => unreadCount("legal")).toBe(before - visible);
    await legal.reload({ waitUntil: "networkidle" });
    expect(await kpi(legal, "unread")).toBe(before - visible);
  });

  test("8. Preferences save to notification-svc, and a stale save is refused", async () => {
    const start = await prefs("legal");
    await open(legal, P);
    await legal.getByTestId("nt-preferences").click();
    await legal.getByTestId("nt-mute-EMAIL").check();
    await legal.getByTestId("nt-quiet").check();
    await legal.fill("[name=quiet_start]", "21:00");
    await legal.fill("[name=quiet_end]", "06:30");
    await legal.locator("select[name=time_zone]").selectOption("Europe/London");
    await legal.getByTestId("nt-preferences-save").click();
    await expect(legal.getByTestId("nt-preferences-result")).toContainText("Saved");

    const saved = await prefs("legal");
    expect(saved.muted_channels).toEqual(["EMAIL"]);
    expect([saved.quiet_hours_start, saved.quiet_hours_end, saved.time_zone]).toEqual(["21:00", "06:30", "Europe/London"]);
    expect(saved.version).toBe(start.version + 1);

    // Reopen (the form now holds the saved version), change it elsewhere, then save here.
    await legal.keyboard.press("Escape");
    await legal.reload({ waitUntil: "networkidle" });
    await legal.getByTestId("nt-preferences").click();
    await expect(legal.getByTestId("nt-mute-EMAIL")).toBeChecked();
    const elsewhere = await svc<NotificationPreferences>("legal", "POST", "/v1/preferences", {
      muted_channels: ["EMAIL"],
      channel_order: saved.channel_order ?? [],
      time_zone: "Europe/London",
      expected_version: saved.version,
    });
    expect(elsewhere.status).toBe(200);
    await legal.getByTestId("nt-preferences-save").click();
    await expect(legal.getByTestId("nt-preferences-result")).toContainText("changed somewhere else");
    expect((await prefs("legal")).version, "the refused save wrote nothing").toBe(saved.version + 1);

    // Restore: nothing muted, no quiet hours.
    await legal.keyboard.press("Escape");
    await legal.reload({ waitUntil: "networkidle" });
    await legal.getByTestId("nt-preferences").click();
    await legal.getByTestId("nt-mute-EMAIL").uncheck();
    if (await legal.getByTestId("nt-quiet").isChecked()) await legal.getByTestId("nt-quiet").uncheck();
    await legal.getByTestId("nt-preferences-save").click();
    await expect(legal.getByTestId("nt-preferences-result")).toContainText("Saved");
    const restored = await prefs("legal");
    expect(restored.muted_channels).toEqual([]);
    expect(restored.quiet_hours_start ?? "").toBe("");
    await legal.keyboard.press("Escape");

    // Muting every channel is refused before it reaches the service.
    await legal.getByTestId("nt-preferences").click();
    await legal.getByTestId("nt-mute-EMAIL").check();
    await legal.getByTestId("nt-mute-IN_APP").check();
    await legal.getByTestId("nt-preferences-save").click();
    await expect(legal.getByTestId("nt-preferences-result")).toContainText("at least one channel");
    expect((await prefs("legal")).version).toBe(restored.version);
    await legal.keyboard.press("Escape");
  });

  test("9. Export gives a receipt for the selected notice and a CSV of the inbox", async () => {
    await open(legal, `${P}?id=${first.inApp.notification_id}`);
    await expect(legal.getByTestId("nt-export")).toHaveAttribute("href", `${P}/export?id=${first.inApp.notification_id}`);
    const receipt = await legal.request.get(`${P}/export?id=${first.inApp.notification_id}`);
    expect(receipt.status()).toBe(200);
    expect(receipt.headers()["content-disposition"]).toContain(shortRef(first.inApp.notification_id));
    const md = await receipt.text();
    for (const text of [first.inApp.notification_id, first.email.notification_id, "In-app — In-app delivered", "Email — Email accepted", first.email.recipient_address!, workflowId])
      expect(md).toContain(text);

    const csv = await legal.request.get(`${P}/export`);
    expect(csv.status()).toBe(200);
    const lines = (await csv.text()).trim().split("\r\n");
    expect(lines[0]).toMatch(/^Reference,Notification ID,/);
    await open(legal, P);
    expect(lines.length - 1).toBe(await tabCount(legal, "all"));
  });

  test("10. another person cannot open, export or mark these notices", async () => {
    const body = await open(cfo, `${P}?id=${first.inApp.notification_id}`);
    expect(body).toContain("That notice is not in your inbox");
    const exp = await cfo.request.get(`${P}/export?id=${first.inApp.notification_id}`);
    expect(exp.status()).toBe(404);
    const mark = await svc("cfo", "POST", `/v1/notifications/${first.inApp.notification_id}/read`, {});
    expect(mark.status).toBe(403);
    // cfo@ holds no NOTIFICATION_VIEW on 2222, so the health card counts their own notices only.
    await expect(cfo.getByTestId("nt-health")).toContainText("your own notices only");
    expect(await tabCount(cfo, "all")).toBe(groupMessages(await inbox("cfo")).length);
  });

  test("11. closing the details card and the empty states", async () => {
    await open(legal, P);
    await legal.getByTestId("nt-details-close").click();
    await legal.waitForURL(/id=none/);
    // Closed means gone: no empty card (18 Dec 2026). The health card stays.
    await expect(legal.getByTestId("nt-details")).toHaveCount(0);
    await expect(legal.getByTestId("nt-health")).toBeVisible();
    // An empty tab has nothing to show, so no card either.
    await open(legal, `${P}?tab=finance&q=zzzz-no-such-notice`);
    await expect(legal.getByTestId("nt-details")).toHaveCount(0);
    // A link to a notice that is not in the inbox still says so.
    await open(legal, `${P}?id=00000000-0000-0000-0000-000000000000`);
    await expect(legal.getByTestId("nt-details")).toContainText("not in your inbox");

    await open(legal, `${P}?q=zzzz-no-such-notice`);
    await expect(legal.getByTestId("nt-empty")).toContainText("Nothing matches");
    await legal.getByTestId("nt-empty").getByRole("link", { name: "Clear them" }).click();
    await legal.waitForURL(/\/admin\/notifications$/);
  });

  test("12. a phone-width window has no sideways scroll", async () => {
    await legal.setViewportSize({ width: 390, height: 844 });
    await open(legal, P);
    const [scroll, client] = await legal.evaluate(() => {
      const m = document.querySelector("main")!;
      return [m.scrollWidth, m.clientWidth];
    });
    expect(scroll).toBeLessThanOrEqual(client + 1);
    await legal.setViewportSize({ width: 1536, height: 1024 });
  });
});
