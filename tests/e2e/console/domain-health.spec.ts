import { expect, test, type Page } from "@playwright/test";
import { csv, open, signIn } from "./kit";

// Domain Health (/admin/overview/domain-health), live: every service's /readyz
// is probed at render, history and alerts come from Prometheus (:9090,
// zoiko-prometheus). A stopped service reads Unavailable — that is the page
// working, so the checks compare the page with itself and with the export,
// never with a fixed number. Writes nothing.

const PAGE = "/admin/overview/domain-health";

async function kpi(page: Page, label: string): Promise<number> {
  const card = page.locator("a, div").filter({ has: page.getByText(label, { exact: true }) }).filter({ hasText: /\d/ }).last();
  const n = (await card.innerText()).match(/\b(\d+)\b/);
  expect(n, `KPI ${label}`).not.toBeNull();
  return Number(n![1]);
}

async function shown(page: Page): Promise<{ shown: number; of: number }> {
  const t = await page.getByText(/Showing \d+ of \d+/).first().innerText();
  const m = t.match(/Showing (\d+) of (\d+)/)!;
  return { shown: Number(m[1]), of: Number(m[2]) };
}

test("the page probes live and reads Prometheus history and alerts", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  await expect(page.getByRole("heading", { name: "Domain Health", level: 1 })).toBeVisible();
  await expect(page.getByText("Live health data is connected")).toBeVisible();
  for (const label of ["Domains monitored", "Operational", "Degraded", "Unavailable", "Active incidents"]) {
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByText("Domain status registry")).toBeVisible();
  // The services this stack runs answer ready.
  await expect(page.locator("main")).not.toContainText("Prometheus offline");
});

test("each health KPI opens exactly the domains it counts", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  for (const [label, status] of [["Operational", "operational"], ["Degraded", "degraded"], ["Unavailable", "unavailable"]] as const) {
    await open(page, PAGE);
    const n = await kpi(page, label);
    await open(page, `${PAGE}?status=${status}&domains=all`);
    if (n === 0) {
      await expect(page.getByText(`No domain is ${label.toLowerCase()} right now.`)).toBeVisible();
    } else {
      const s = await shown(page);
      expect(s.of, `${label} rows`).toBe(n);
    }
  }
});

test("selecting a domain inspects its services; the filter, period and diagnostics controls work", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);

  await page.getByRole("link", { name: /Identity, Scope & Foundation/ }).first().click();
  await page.waitForURL(/domain=identity-foundation/);
  await expect(page.locator("main")).toContainText("identity-context-svc");

  await page.getByLabel("Filter by health").selectOption("unavailable");
  await page.waitForURL(/status=unavailable/);

  await open(page, PAGE);
  const period = page.getByLabel("Period");
  const values = await period.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  const other = values.find((v) => v !== (values[0] ?? ""))!;
  await period.selectOption(other);
  await page.waitForURL(new RegExp(`range=${other}`));
  await expect(page.getByRole("heading", { name: "Domain Health", level: 1 })).toBeVisible();

  await page.getByRole("link", { name: "Integration diagnostics" }).click();
  await page.waitForURL(/diag=1/);
  await expect(page.getByRole("link", { name: "Hide diagnostics" })).toBeVisible();
});

test("Export gives every probe as CSV and Create incident gives a brief to download", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);

  const rows = await csv(page, `${PAGE}/export`);
  expect(rows.length).toBeGreaterThan(10);
  const header = rows[0].map((h) => h.toLowerCase());
  expect(header.join(",")).toMatch(/service/);
  const identity = rows.find((r) => r.includes("identity-context-svc"));
  expect(identity, "identity-context-svc is probed").toBeTruthy();
  expect(identity!.join(",")).toMatch(/ready/i);

  await page.getByRole("link", { name: "Create incident" }).click();
  await page.waitForURL(/incident=/);
  const download = page.getByRole("link", { name: "Download brief" });
  await expect(download).toBeVisible();
  const res = await page.request.get((await download.getAttribute("href"))!);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/markdown");
  expect((await res.text()).length).toBeGreaterThan(50);
});
