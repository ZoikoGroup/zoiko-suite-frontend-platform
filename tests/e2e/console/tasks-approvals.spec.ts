import { expect, test, type Browser, type Page } from "@playwright/test";
import { passCodeStep } from "./totp";

// /admin/my-work/tasks — My Work → Tasks & Approvals (ZS-MW-TA-001) — against
// the live stack: identity-context-svc, tenant-svc, access-control-svc,
// authorization-svc and workflow-svc with GET /v1/workflows/mine (000033).
//
// The spec starts its own two-stage request on workflow-svc as cfo@ (the
// requester), then walks the inbox as a person would: legal.counsel@ sees it
// in Needs my decision, opens the drawer, follows Review & decide to the
// workflow page, approves, comes back and finds it in Decision history; cfo@
// sees it in Requested by me and cannot decide it. The request stays in
// workflow-svc, waiting on admin@ (approvals are decided, never deleted).

const PAGE_ERROR = /This page couldn.t load|server error occurred|Application error|Internal Server Error/i;
const P = "/admin/my-work/tasks";
const TENANT = "11111111-1111-1111-1111-111111111111";
const ENTITY = "22222222-2222-2222-2222-222222222222";
const LEGAL = "66666666-6666-6666-6666-666666666666";
const ADMIN = "33333333-3333-3333-3333-333333333333";
const IDENTITY = process.env.IDENTITY_URL ?? "http://127.0.0.1:8080";
const WORKFLOW = process.env.WORKFLOW_URL ?? "http://127.0.0.1:8090";

const PEOPLE = {
  cfo: { email: "cfo@zoikosuite.com", password: "Zoiko@Finance2026!", id: "55555555-5555-5555-5555-555555555555" },
  legal: { email: "legal.counsel@zoikosuite.com", password: "Zoiko@Legal2026!", id: LEGAL },
} as const;

async function signIn(browser: Browser, who: keyof typeof PEOPLE): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1536, height: 1024 } });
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

/** The context headers a service call carries (as deployments/scripts/e2e-my-work.py sends them). */
function ctxHeaders(principal: string, write = false): Record<string, string> {
  const h: Record<string, string> = {
    "X-Tenant-Id": TENANT,
    "X-Principal-Id": principal,
    "X-Legal-Entity-Id": ENTITY,
    "X-Correlation-ID": `e2e-tasks-${crypto.randomUUID().slice(0, 12)}`,
    "X-Request-Id": crypto.randomUUID(),
    "X-Source-Channel": "api",
    "X-Source-System": "e2e-tasks-approvals",
  };
  if (write) {
    h["Idempotency-Key"] = crypto.randomUUID();
    h["X-Occurred-At"] = new Date().toISOString();
  }
  return h;
}

/** The requester's envelope, to start the spec's own workflow on workflow-svc. */
async function envelopeFor(who: keyof typeof PEOPLE): Promise<string> {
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
  return resolved.envelope_jwt as string;
}

async function startRequest(): Promise<{ id: string; ref: string }> {
  const jwt = await envelopeFor("cfo");
  const key = crypto.randomUUID();
  const res = await fetch(`${WORKFLOW}/v1/workflows`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...ctxHeaders(PEOPLE.cfo.id, true),
      Authorization: `Bearer ${jwt}`,
      "Idempotency-Key": key,
      "X-Correlation-ID": key,
    },
    body: JSON.stringify({
      tenant_id: TENANT,
      legal_entity_id: ENTITY,
      workflow_type: "E2E_TASKS_INBOX",
      stages: [
        { stage_type: "SINGLE", approver_principal_id: LEGAL, due_at_hours: 3 },
        { stage_type: "SINGLE", approver_principal_id: ADMIN },
      ],
    }),
  });
  expect(res.status, await res.clone().text()).toBeLessThan(300);
  const wf = await res.json();
  const id = wf.workflow_instance_id as string;
  return { id, ref: `WF-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}` };
}

async function kpi(page: Page, n: number): Promise<number> {
  return Number((await page.getByTestId(`ta-kpi-${n}-value`).innerText()).replace(/[^0-9]/g, ""));
}

async function tabCount(page: Page, label: string): Promise<number> {
  const text = await page.getByRole("navigation", { name: "Registers" }).getByRole("link", { name: new RegExp(`^${label}`) }).innerText();
  return Number(text.replace(/[^0-9]/g, ""));
}

test.describe.configure({ mode: "serial" });

test.describe("Tasks & Approvals (live)", () => {
  let legal: Page;
  let cfo: Page;
  let item: { id: string; ref: string };

  test.beforeAll(async ({ browser }) => {
    item = await startRequest();
    legal = await signIn(browser, "legal");
    cfo = await signIn(browser, "cfo");
  });

  test("the page renders the mock's parts with live counts", async () => {
    const body = await open(legal, P);
    expect(body).toContain("Tasks & Approvals");
    expect(body).toContain("One authorised work inbox for decisions, tasks and deadlines.");
    await expect(legal.getByRole("link", { name: "Open Assigned Actions" })).toHaveAttribute("href", "/admin/my-work/assigned-actions");
    for (const label of ["Needs my decision", "Due soon", "Overdue", "Awaiting others"]) expect(body).toContain(label);
    // KPI 1 equals the Needs my decision tab count; both come from GET /v1/workflows/mine.
    expect(await kpi(legal, 1)).toBe(await tabCount(legal, "Needs my decision"));
    expect(await kpi(legal, 1)).toBeGreaterThan(0);
    await expect(legal.getByRole("link", { name: /^Requested by me/ })).toBeVisible();
    await expect(legal.getByRole("link", { name: /^Decision history/ })).toBeVisible();
    expect(body).toMatch(/Signed-in user scope only · as of \d\d:\d\d UTC/);
  });

  test("the approver finds the new request, due soon, and previews it", async () => {
    await open(legal, `${P}?q=${item.ref}`);
    const row = legal.getByTestId("ta-row").filter({ hasText: item.ref });
    await expect(row).toHaveCount(1);
    // A 3-hour deadline is today, or tomorrow after 21:00 UTC: both inside the horizon.
    await expect(row).toContainText(/Due today|Due soon/);
    // Due soon KPI counts today too, and its link opens exactly those rows.
    const dueSoon = await kpi(legal, 2);
    await legal.getByTestId("ta-kpi-2").click();
    await legal.waitForURL(/status=soon/);
    await expect(legal.getByTestId("ta-row")).toHaveCount(Math.min(dueSoon, 6));

    await open(legal, `${P}?q=${item.ref}`);
    await legal.getByRole("link", { name: `Review ${item.ref}` }).click();
    await legal.waitForURL(new RegExp(`id=${item.id}`));
    const drawer = legal.getByTestId("ta-drawer");
    await expect(drawer).toContainText("Approval details");
    await expect(drawer).toContainText(item.ref);
    await expect(drawer).toContainText("Stage 1 of 2");
    await expect(drawer.getByTestId("ta-checks")).toContainText("PASS · Assignment: You are the named approver of stage 1.");
    await expect(drawer.getByTestId("ta-checks")).toContainText("PASS · Separation of duties");
    await expect(drawer.getByTestId("ta-review-decide")).toHaveAttribute("href", `/admin/workflows/${item.id}?from=tasks`);
  });

  test("Review & decide opens the workflow page; approving moves it to Decision history", async () => {
    await legal.getByTestId("ta-review-decide").click();
    await legal.waitForURL(new RegExp(`/admin/workflows/${item.id}\\?from=tasks`), { timeout: 120_000 });
    await legal.waitForLoadState("networkidle");
    await expect(legal.getByRole("link", { name: "Back to Tasks & Approvals" }).first()).toBeVisible();
    await legal.locator("textarea[name=rationale]").first().fill("E2E tasks inbox: stage 1 approved");
    await legal.getByRole("button", { name: /^Approve/ }).first().click();
    await expect(legal.getByTestId("workflow-decision-result").first()).toContainText(/recorded/i, { timeout: 60_000 });

    await legal.getByRole("link", { name: "Back to Tasks & Approvals" }).first().click();
    await legal.waitForURL(/\/admin\/my-work\/tasks/);
    await open(legal, `${P}?q=${item.ref}`);
    await expect(legal.getByTestId("ta-row").filter({ hasText: item.ref })).toHaveCount(0);

    await open(legal, `${P}?tab=history&q=${item.ref}`);
    const row = legal.getByTestId("ta-row").filter({ hasText: item.ref });
    await expect(row).toContainText("Approved stage 1");
    await expect(row).toContainText("In review");
    await row.getByRole("link", { name: `View ${item.ref}` }).click();
    await expect(legal.getByTestId("ta-drawer")).toContainText("Your decision");
    await expect(legal.getByTestId("ta-open-workflow")).toBeVisible();
  });

  test("the requester sees it waiting on the next approver and cannot decide it", async () => {
    await open(cfo, `${P}?q=${item.ref}`);
    await expect(cfo.getByTestId("ta-row").filter({ hasText: item.ref })).toHaveCount(0);
    expect(await kpi(cfo, 4)).toBeGreaterThan(0);

    await open(cfo, `${P}?tab=requested&q=${item.ref}`);
    const row = cfo.getByTestId("ta-row").filter({ hasText: item.ref });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("In review");
    await row.getByRole("link", { name: `View ${item.ref}` }).click();
    const drawer = cfo.getByTestId("ta-drawer");
    await expect(drawer).toContainText("Waiting on");
    await expect(drawer).toContainText("Stage 2 of 2");
    await expect(drawer.getByTestId("ta-review-decide")).toHaveCount(0);
    await expect(drawer.getByTestId("ta-open-workflow")).toBeVisible();
  });

  test("filters that match nothing say so, and the layout fits 1536×1024", async () => {
    await open(legal, `${P}?q=no-such-item-zz`);
    await expect(legal.getByTestId("ta-empty")).toContainText("Nothing matches these filters.");
    await open(legal, P);
    const fit = await legal.evaluate(() => {
      const t = document.querySelector('[data-testid="ta-table"]')?.parentElement;
      const d = document.querySelector('[data-testid="ta-drawer"]');
      return {
        table: t ? t.scrollWidth - t.clientWidth : 0,
        drawer: d ? d.scrollWidth - d.clientWidth : 0,
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(fit).toEqual({ table: 0, drawer: 0, page: 0 });
  });
});
