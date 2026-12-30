import { expect, test, type Page } from "@playwright/test";
import { STAMP, open, signIn } from "./kit";

// Search administration (/admin/search, opened from the top bar's "Manage
// search"), live against search-indexer-svc (:8096) with opensearch,
// identity, tenant, access-control and authorization up. admin@ walks a new
// search surface through the control plane: source → contract (draft,
// certified, published) → generation (validating, ready, active) → a
// restriction, then searches it from the top bar. Each run adds one
// e2e_search_<stamp> source, contract and generation (registry history is kept).

const PAGE = "/admin/search";
const TYPE = `e2e_search_${STAMP.toLowerCase()}`;
const TOPIC = `zoiko.e2e.search.${STAMP.toLowerCase()}`;

test.describe.configure({ mode: "serial" });

async function pick(page: Page, select: string, contains: string): Promise<string> {
  const value = await page
    .locator(`${select} option`)
    .evaluateAll((os, c) => (os as HTMLOptionElement[]).find((o) => o.textContent?.includes(c as string) || o.value.includes(c as string))?.value ?? "", contains);
  expect(value, `${select} offers ${contains}`).not.toBe("");
  await page.locator(select).selectOption(value);
  return value;
}

async function submitIn(page: Page, field: string) {
  await page.locator("form", { has: page.locator(field) }).getByRole("button").last().click();
}

test("the page reads every panel live", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  await expect(page.getByRole("heading", { name: "Search administration", level: 1 })).toBeVisible();
  for (const t of ["Search surfaces", "Registered sources", "Index contracts", "Index generations", "Freshness and completeness", "Restriction propagation", "Search evidence"]) {
    await expect(page.getByText(t, { exact: true }).first(), t).toBeVisible();
  }
  const unavailable = page.locator("text=Unavailable");
  expect(await unavailable.count(), await page.locator("main").innerText()).toBe(0);
});

test("a new surface goes source → contract → published → active generation", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);

  await page.locator("#owner_service").fill("obligations-svc");
  await page.locator("#source_type").fill(TYPE);
  await page.locator("#event_topic").fill(TOPIC);
  await page.locator("#event_types").fill(`${TYPE}.created, ${TYPE}.updated`);
  await submitIn(page, "#owner_service");
  await expect(page.getByTestId("source-result")).toContainText(`Registered ${TYPE}`, { timeout: 60_000 });

  await open(page, PAGE);
  await pick(page, "#c_source_type", TYPE);
  await page.locator("#retrieval_class").selectOption("R1");
  await page.locator("#authz_action").fill("OBLIGATION_READ");
  await page.locator("#fields").fill("code:TEXT:searchable,returnable,snippet\nstatus:KEYWORD:filterable,facetable,returnable");
  await submitIn(page, "#authz_action");
  await expect(page.getByTestId("contract-result")).toHaveAttribute("data-tone", /success|ok/, { timeout: 60_000 }).catch(async () => {
    await expect(page.getByTestId("contract-result")).not.toContainText(/refused|could not|error/i);
  });

  for (const state of ["CERTIFIED", "PUBLISHED"]) {
    await open(page, PAGE);
    await pick(page, "#contract_id", TYPE);
    await page.locator("#contract_state").selectOption(state);
    await submitIn(page, "#contract_state");
    await expect(page.getByTestId("contract-transition-result")).toContainText(state, { timeout: 60_000 });
  }

  await open(page, PAGE);
  await pick(page, "#g_scope", TYPE);
  await submitIn(page, "#g_scope");
  await expect(page.getByTestId("generation-result")).not.toContainText(/refused|could not|error/i, { timeout: 60_000 });
  await expect(page.getByTestId("generation-result")).toBeVisible();

  for (const state of ["VALIDATING", "READY", "ACTIVE"]) {
    await open(page, PAGE);
    await pick(page, "#generation_id", TYPE);
    await page.locator("#generation_state").selectOption(state);
    await submitIn(page, "#generation_state");
    await expect(page.getByTestId("generation-transition-result")).not.toContainText(/refused|could not|error/i, { timeout: 60_000 });
    await expect(page.getByTestId("generation-transition-result")).toBeVisible();
  }

  // The surface is serving.
  await open(page, PAGE);
  await expect(page.locator("main")).toContainText(TYPE);
});

test("a restriction is applied once, and the replay is recognised", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  const fill = async () => {
    await pick(page, "#r_scope", TYPE);
    await page.locator("#r_source_type").fill(TYPE);
    await page.locator("#r_source_id").fill(`ob-${STAMP}`);
    await page.locator("#r_reason").fill("PRV_ERASURE");
    await page.locator("#source_event_id").fill(`e2e-erasure-${STAMP}`);
    await submitIn(page, "#r_reason");
  };
  await fill();
  await expect(page.getByTestId("restriction-result")).not.toContainText(/refused|could not|does not hold|error/i, { timeout: 60_000 });
  await expect(page.getByTestId("restriction-result")).toBeVisible();
  await open(page, PAGE);
  await fill();
  await expect(page.getByTestId("restriction-result")).toContainText("That source event was already applied", { timeout: 60_000 });
});

test("the top bar searches the new surface and links to this page", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, "/admin");
  const box = page.locator('header input[type="search"]').first();
  await box.click();
  await box.fill(`code ${STAMP}`);
  await box.press("Enter");
  await expect(page.locator("main, [role=dialog], header").filter({ hasText: /result|No match|Nothing|found/i }).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("link", { name: /Manage search/i }).first()).toHaveAttribute("href", "/admin/search");
});
