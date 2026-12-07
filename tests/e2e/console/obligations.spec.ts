import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { passCodeStep } from "./totp";

// /admin/obligations — the Obligations console — against the live stack:
// identity-context-svc, the authorization chain, obligations-svc (000018),
// jurisdiction-rules-svc, policy-svc, workflow-svc and tenant-svc. It expects
// the demo register from deployments/scripts/seed-demo-obligations.py.
//
// Every write goes through the page's own forms, as a person would, and is read
// back from the register. The spec's own obligation (OBL-E2E-<run>) is closed
// at the end so it lands in Archived; its review approval stays in workflow-svc
// (approvals are decided, never deleted).

const ADMIN = { email: "admin@zoikosuite.com", password: "Zoiko@Governance1" } as const;
const P = "/admin/obligations";
const RUN = randomBytes(3).toString("hex").toUpperCase().slice(0, 5);
const CODE = `OBL-E2E-${RUN}`;
const PAGE_ERROR = /This page couldn.t load|server error occurred|Application error|Internal Server Error/i;

async function signIn(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1536, height: 1400 } });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("#email", ADMIN.email);
  await page.fill("#password", ADMIN.password);
  await page.click('button[type="submit"]');
  await passCodeStep(page, ADMIN.email);
  await page.waitForURL(/\/admin(\/|\?|$)/, { timeout: 60_000, waitUntil: "commit" });
  return page;
}

async function open(page: Page, path: string): Promise<string> {
  await page.goto(path, { waitUntil: "networkidle", timeout: 120_000 });
  const body = await page.locator("body").innerText();
  expect(body, `${path} rendered an error page`).not.toMatch(PAGE_ERROR);
  return body;
}

/** "All (26)" → 26. */
async function tabCount(page: Page, label: string): Promise<number> {
  const text = await page.getByRole("navigation", { name: "Register views" }).getByRole("link", { name: new RegExp(`^${label} \\(`) }).innerText();
  return Number(text.replace(/[^0-9]/g, ""));
}

async function outcome(page: Page, scope = "body"): Promise<string> {
  const banner = page.locator(`${scope} [data-testid="ob-outcome"]`).filter({ hasText: /\S/ });
  await expect(banner.first()).toBeVisible({ timeout: 60_000 });
  return (await banner.first().innerText()).replace(/\s+/g, " ").trim();
}

test.describe.configure({ mode: "serial" });

test.describe("Obligations console (live)", () => {
  let page: Page;
  let createdId = "";

  test.beforeAll(async ({ browser }) => {
    page = await signIn(browser);
  });

  test("renders the mock's layout from live data", async () => {
    const body = await open(page, P);
    for (const s of ["Obligations Console", "obligations-svc · live data", "Applicable Obligations", "Due in 30 Days", "Overdue", "Awaiting Review",
      "Evidence Coverage", "Obligations by Source", "Upcoming Deadlines", "Obligation Register", "Obligation Details", "Open Full Record", "Request Review"]) {
      expect(body, s).toContain(s);
    }
    expect(body).not.toMatch(/could not be read/i);
    // The KPI equals the All tab: both count what is still owed.
    const applicable = Number((await page.locator("text=Applicable Obligations").locator("xpath=following-sibling::p[1]").innerText()).replace(/[^0-9]/g, ""));
    expect(applicable).toBeGreaterThan(0);
    expect(await tabCount(page, "All")).toBe(applicable);
    // The details card opens on the first row.
    await expect(page.getByTestId("ob-details")).toContainText(/OBL-/);
  });

  test("tabs show only their rows", async () => {
    await open(page, `${P}?tab=overdue&drawer=closed`);
    const overdue = await tabCount(page, "Overdue");
    const chips = page.locator('[data-testid="ob-table"] tbody tr td:nth-child(8)');
    await expect(chips).toHaveCount(Math.min(overdue, 10));
    for (const t of await chips.allInnerTexts()) expect(t.trim()).toBe("Overdue");

    // Awaiting Review lists every open row with a pending review. A row that is
    // also past due keeps its Overdue chip (overdue outranks review, as the
    // model test pins), so the chip there is one of the two.
    await open(page, `${P}?tab=review&drawer=closed`);
    for (const t of await page.locator('[data-testid="ob-table"] tbody tr td:nth-child(8)').allInnerTexts()) expect(["Awaiting Review", "Overdue"]).toContain(t.trim());

    await open(page, `${P}?tab=archived&drawer=closed`);
    for (const t of await page.locator('[data-testid="ob-table"] tbody tr td:nth-child(8)').allInnerTexts()) expect(t.trim()).toBe("Closed");
  });

  test("search, filters and page size narrow the register", async () => {
    await open(page, `${P}?drawer=closed`);
    const all = await tabCount(page, "All");
    await page.selectOption('select[name="source"]', "contractual");
    await page.waitForURL(/source=contractual/);
    await page.waitForLoadState("networkidle");
    const contractual = await tabCount(page, "All");
    expect(contractual).toBeGreaterThan(0);
    expect(contractual).toBeLessThan(all);

    await open(page, `${P}?q=OBL-2026-006&drawer=closed`);
    await expect(page.locator('[data-testid="ob-table"] tbody tr')).toHaveCount(1);
    await expect(page.locator('[data-testid="ob-table"] tbody tr')).toContainText("VAT return Q4 2026");

    await open(page, `${P}?drawer=closed`);
    await page.selectOption('select[name="size"]', "25");
    await page.waitForURL(/size=25/);
    await page.waitForLoadState("networkidle");
    await expect(page.getByText(new RegExp(`Showing 1–${Math.min(25, all)} of ${all}`))).toBeVisible();
  });

  test("a row opens in the details card with its linked controls", async () => {
    await open(page, `${P}?q=OBL-2026-013`);
    await page.getByRole("link", { name: "OBL-2026-013" }).click();
    await page.waitForURL(/id=/);
    const card = page.getByTestId("ob-details");
    await expect(card).toContainText("SOX control attestation Q4");
    await expect(card).toContainText("FIN-AP-01");
    await expect(card).toContainText("Next Action");
  });

  test("Add Obligation records an obligation and links a control", async () => {
    await open(page, `${P}?new=1&drawer=closed`);
    const panel = page.getByTestId("ob-add-panel");
    await panel.locator("#ob_code").fill(CODE);
    await panel.locator("#ob_title").fill(`E2E obligation ${RUN}`);
    await panel.locator("#ob_desc").fill("Raised by the Obligations console spec.");
    await panel.locator("#ob_jur").selectOption({ label: "GB — United Kingdom" });
    const due = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
    await panel.locator("#ob_due").fill(due);
    await panel.locator("#ob_owner").selectOption({ index: 1 });
    await panel.locator("#ob_srcid").fill("E2E-RULE-1");
    await panel.locator("#ob_srcref").fill("E2E rule reference");
    await panel.locator("#ob_ctl").selectOption(["FIN-AP-01"]);
    await panel.getByRole("button", { name: "Add Obligation" }).click();
    const text = await outcome(page, '[data-testid="ob-add-panel"]');
    expect(text).toContain(`${CODE} is recorded`);
    expect(text).toContain("FIN-AP-01");
    const record = panel.getByRole("link", { name: "Open full record" });
    createdId = ((await record.getAttribute("href")) ?? "").split("/").pop() ?? "";
    expect(createdId).toMatch(/^[0-9a-f-]{36}$/);

    await open(page, `${P}?q=${CODE}&drawer=closed`);
    await expect(page.locator('[data-testid="ob-table"] tbody tr')).toHaveCount(1);
  });

  test("Request Review opens an approval and the row reads Awaiting Review", async () => {
    await open(page, `${P}?id=${createdId}&pane=review`);
    const card = page.getByTestId("ob-details");
    await card.locator("#rv_reviewer").selectOption({ label: "James Okafor, Esq." });
    await card.getByRole("button", { name: "Send for review" }).click();
    expect(await outcome(page, '[data-testid="ob-details"]')).toContain("Review requested");
    await open(page, `${P}?q=${CODE}&id=${createdId}`);
    await expect(page.locator('[data-testid="ob-table"] tbody tr')).toContainText("Awaiting Review");
    await expect(page.getByTestId("ob-details")).toContainText("Awaiting review by James Okafor");
  });

  test("the full record edits under If-Match, shows the link and closes", async () => {
    await open(page, `${P}/${createdId}?tab=controls`);
    await expect(page.locator("h1")).toHaveText(CODE);
    await expect(page.getByText("FIN-AP-01").first()).toBeVisible();

    await page.locator("#ed_title").fill(`E2E obligation ${RUN} (edited)`);
    await page.getByRole("button", { name: "Save changes" }).click();
    expect(await outcome(page)).toContain("Saved: title");

    await open(page, `${P}/${createdId}`);
    await expect(page.getByText(`E2E obligation ${RUN} (edited)`).first()).toBeVisible();
    await page.locator("#mv_target").selectOption("CLOSED");
    await page.getByRole("button", { name: "Move status" }).click();
    expect(await outcome(page)).toContain("Now CLOSED");
    await open(page, `${P}?tab=archived&q=${CODE}&drawer=closed`);
    await expect(page.locator('[data-testid="ob-table"] tbody tr')).toContainText("Closed");
  });

  test("export answers the current view as CSV", async () => {
    // Which seeded rows are overdue drifts as people close them (OBL-2026-003
    // was closed on 30 Nov), so the view's rule is checked, not fixed codes:
    // every Overdue row reads Overdue, the count matches the tab, and the
    // closed ones are only in the Archived export.
    const rowsOf = (csv: string) => csv.trim().split(/\r?\n/).slice(1);

    const r = await page.request.get(`${P}/export?tab=overdue`);
    expect(r.status()).toBe(200);
    expect(r.headers()["content-type"]).toContain("text/csv");
    const csv = await r.text();
    expect(csv).toContain("Obligation ID,Title,Description");
    const overdue = rowsOf(csv);
    await open(page, `${P}?tab=overdue`);
    expect(overdue.length).toBe(await tabCount(page, "Overdue"));
    for (const row of overdue) expect(row).toContain(",Overdue,");

    const archived = await page.request.get(`${P}/export?tab=archived`);
    expect(archived.status()).toBe(200);
    const closed = rowsOf(await archived.text());
    expect(closed.length).toBeGreaterThan(0);
    const closedCode = closed[0].split(",")[0];
    expect(csv).not.toContain(`${closedCode},`); // closed: not in the Overdue view
  });
});
