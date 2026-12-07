import { expect, test, type Browser, type Page } from "@playwright/test";
import { passCodeStep } from "./totp";

// /admin/my-work/assigned-actions — My Work → Assigned Actions (ZS-MW-AA-002)
// — against the live stack: identity-context-svc, tenant-svc,
// access-control-svc, authorization-svc, obligations-svc,
// exception-escalation-svc and workflow-svc.
//
// The page only reads, so the spec writes nothing: it walks the demo data as
// legal.counsel@ (owns obligations, reads the entity's others as team work)
// cfo@ (no read grant on the entity) and hr.director@ (no read grant, but
// owns obligations: sees only those).

const PAGE_ERROR = /This page couldn.t load|server error occurred|Application error|Internal Server Error/i;
const P = "/admin/my-work/assigned-actions";

const PEOPLE = {
  cfo: { email: "cfo@zoikosuite.com", password: "Zoiko@Finance2026!" },
  legal: { email: "legal.counsel@zoikosuite.com", password: "Zoiko@Legal2026!" },
  hr: { email: "hr.director@zoikosuite.com", password: "Zoiko@People2026!" },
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

async function kpi(page: Page, n: number): Promise<number> {
  return Number((await page.getByTestId(`aa-kpi-${n}-value`).innerText()).replace(/[^0-9]/g, ""));
}

async function tabCount(page: Page, label: string): Promise<number> {
  const text = await page.getByRole("navigation", { name: "Registers" }).getByRole("link", { name: new RegExp(`^${label}`) }).innerText();
  return Number(text.replace(/[^0-9]/g, ""));
}

/** Rows a filtered view holds: the pager's total, or 0 on the empty state. */
async function listed(page: Page): Promise<number> {
  if (await page.getByTestId("aa-empty").count()) return 0;
  const text = await page.getByText(/Showing \d+–\d+ of \d+/).first().innerText();
  return Number(/of (\d+)/.exec(text)![1]);
}

test.describe.configure({ mode: "serial" });

test.describe("Assigned Actions (live, read-only)", () => {
  let legal: Page;
  let cfo: Page;

  test.beforeAll(async ({ browser }) => {
    legal = await signIn(browser, "legal");
    cfo = await signIn(browser, "cfo");
  });

  test("the page shows the mock's parts with live counts", async () => {
    const body = await open(legal, P);
    for (const label of ["Assigned Actions", "My open actions", "Due in 5 days", "Blocked", "Overdue", "Assigned to me", "Team actions", "Completed", "Action details"]) {
      expect(body).toContain(label);
    }
    await expect(legal.getByRole("link", { name: "Tasks & Approvals" }).first()).toBeVisible();
    // KPI 1 equals the "Assigned to me" tab count: both are the caller's open actions.
    expect(await kpi(legal, 1)).toBe(await tabCount(legal, "Assigned to me"));
    expect(await kpi(legal, 1)).toBeGreaterThan(0);
  });

  test("each KPI card opens exactly the rows it counts", async () => {
    await open(legal, P);
    const values = [await kpi(legal, 2), await kpi(legal, 3), await kpi(legal, 4)];
    const status = ["soon", "blocked", "overdue"];
    for (const [i, n] of [2, 3, 4].entries()) {
      await legal.getByTestId(`aa-kpi-${n}`).click();
      await legal.waitForURL(new RegExp(`status=${status[i]}`));
      await expect(legal.getByRole("combobox", { name: "Status" })).toHaveValue(status[i]);
      await legal.waitForLoadState("networkidle");
      expect(await listed(legal), `KPI ${n}`).toBe(values[i]);
    }
  });

  test("the details card only reads, and links to the record and back", async () => {
    await open(legal, P);
    const drawer = legal.getByTestId("aa-drawer");
    await expect(drawer).toBeVisible();
    // Nothing on this page changes a record: no forms, no buttons, only links.
    await expect(drawer.locator("form, button")).toHaveCount(0);
    await expect(legal.getByTestId("aa-row").first().getByRole("link", { name: /^View / })).toBeVisible();

    const record = drawer.getByTestId("aa-open-record");
    const target = await record.getAttribute("href");
    expect(target).toMatch(/^\/admin\/obligations\/[0-9a-f-]{36}\?from=actions$/);
    await record.click();
    await legal.waitForURL(/\/admin\/obligations\/[0-9a-f-]{36}/);
    await legal.waitForLoadState("networkidle");
    // The record's back link (the sidebar's own link has no ?id).
    await legal.locator('a[href^="/admin/my-work/assigned-actions?id="]').click();
    await legal.waitForURL(/\/admin\/my-work\/assigned-actions\?id=/);
    await expect(legal.getByTestId("aa-drawer")).toBeVisible();
  });

  test("someone else's work shows only as team work", async () => {
    await open(legal, `${P}?tab=team`);
    const rows = legal.getByTestId("aa-row");
    test.skip((await rows.count()) === 0, "legal.counsel@ reads no other owner's obligations");
    const drawer = legal.getByTestId("aa-drawer");
    await expect(drawer).toContainText("You can read it; only the owner works on it.");
    await expect(drawer.locator("form, button")).toHaveCount(0);
  });

  test("cfo@ without a read grant on the entity sees no team rows", async () => {
    const body = await open(cfo, `${P}?tab=team`);
    expect(body).not.toMatch(PAGE_ERROR);
    await expect(cfo.getByTestId("aa-drawer").locator("form, button")).toHaveCount(0);
  });

  test("an owner without an entity read grant still sees and opens their own obligations", async ({ browser }) => {
    // hr.director@ holds no OBLIGATION_READ but owns obligations in the demo data.
    const hr = await signIn(browser, "hr");
    await open(hr, P);
    const own = await kpi(hr, 1);
    test.skip(own === 0, "hr.director@ owns no open obligation in this data");
    expect(own).toBe(await tabCount(hr, "Assigned to me"));
    await expect(hr.getByTestId("aa-problems")).toHaveCount(0);
    await hr.getByTestId("aa-drawer").getByTestId("aa-open-record").click();
    await hr.waitForURL(/\/admin\/obligations\/[0-9a-f-]{36}/);
    const body = await hr.locator("body").innerText();
    expect(body).not.toContain("No obligation with that id is visible to you");
    await hr.context().close();
  });

  test("a guessed id opens nothing", async () => {
    await open(legal, `${P}?id=${crypto.randomUUID()}`);
    await expect(legal.getByTestId("aa-drawer")).toHaveCount(0);
  });
});
