import { expect, test, type Locator, type Page } from "@playwright/test";
import { open, signIn } from "./kit";

// Executive Dashboard (/admin, the console's first page), live: decision KPIs
// and charts from governance-decision-log-svc, obligation KPIs from
// obligations-svc, My Work from workflow-svc + obligations-svc +
// exception-escalation-svc, Domain status from every /readyz, Recent activity
// from audit-event-store-svc. Writes nothing.

const KPIS = ["Governed Decisions", "Governance Exceptions", "Open Obligations", "Obligations on Track"];

function kpiCard(page: Page, label: string): Locator {
  return page.locator("a").filter({ has: page.locator("p", { hasText: new RegExp(`^${label}$`) }) }).first();
}

test("every KPI, chart and panel reads live — none says it could not be read", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, "/admin");
  for (const label of KPIS) {
    const card = kpiCard(page, label);
    await expect(card, label).toBeVisible();
    const value = (await card.locator("p").nth(1).innerText()).trim();
    expect(value, `${label} has a number`).not.toBe("—");
  }
  for (const title of ["Governed actions over time", "Approval outcomes", "Domain status", "My Work", "Recent activity"]) {
    await expect(page.getByText(title, { exact: true }).first(), title).toBeVisible();
  }
  const main = await page.locator("main").innerText();
  expect(main).not.toMatch(/could not be read|did not answer|unavailable right now|sign in again/i);
});

test("KPI cards open the register they summarise", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, "/admin");
  await kpiCard(page, "Governed Decisions").click();
  await page.waitForURL(/\/admin\/governance\?tab=decisions&from=/);
  await expect(page.locator("main")).not.toContainText("could not be read");

  await open(page, "/admin");
  await kpiCard(page, "Open Obligations").click();
  await page.waitForURL(/\/admin\/obligations/);
  await expect(page.locator("main")).not.toContainText("could not be read");
});

test("the period boxes and My Work tabs change what the cards show", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, "/admin");

  await page.getByLabel("Governed actions period").selectOption("7");
  await page.waitForURL(/actions=7/);
  await expect(page.getByLabel("Governed actions period")).toHaveValue("7");

  await page.getByLabel("Approval outcomes period").selectOption("90");
  await page.waitForURL(/outcomes=90/);
  await expect(page.getByLabel("Approval outcomes period")).toHaveValue("90");
  // Both choices stay in the URL together.
  expect(page.url()).toMatch(/actions=7/);

  const nav = page.getByRole("navigation", { name: "My Work" });
  for (const [tab, key] of [["Approvals", "approvals"], ["Exceptions", "exceptions"], ["Assigned", "assigned"]] as const) {
    await nav.getByRole("link", { name: tab, exact: true }).click();
    await page.waitForURL(new RegExp(`work=${key}`));
    await expect(nav.getByRole("link", { name: tab, exact: true })).toHaveAttribute("aria-current", "page");
  }
  await nav.getByRole("link", { name: "All", exact: true }).click();
  await expect(nav.getByRole("link", { name: "All", exact: true })).toHaveAttribute("aria-current", "page");
});

test("View all links lead to Domain Health and Audit Events, and a domain row opens its health", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, "/admin");
  await page.locator('a[href="/admin/overview/domain-health"]').filter({ hasText: "View all" }).first().click();
  await page.waitForURL(/\/admin\/overview\/domain-health$/);
  await expect(page.getByRole("heading", { name: "Domain Health", level: 1 })).toBeVisible();

  await open(page, "/admin");
  await page.locator('a[href^="/admin/overview/domain-health?domain="]').first().click();
  await page.waitForURL(/domain-health\?domain=/);
  await expect(page.getByRole("heading", { name: "Domain Health", level: 1 })).toBeVisible();

  await open(page, "/admin");
  await page.locator('a[href="/admin/audit-events"]').filter({ hasText: "View all" }).first().click();
  await page.waitForURL(/\/admin\/audit-events/);
});

test("/admin/overview/executive-dashboard forwards to the dashboard with its query", async ({ page }) => {
  await signIn(page, "admin");
  await page.goto("/admin/overview/executive-dashboard?actions=30");
  await page.waitForURL(/\/admin\?actions=30$/);
  await expect(page.getByLabel("Governed actions period")).toHaveValue("30");
});
