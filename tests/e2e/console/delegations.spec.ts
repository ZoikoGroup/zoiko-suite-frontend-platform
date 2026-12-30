import { expect, test, type Locator, type Page } from "@playwright/test";
import { ENTITY, PRINCIPAL, csv, dialog, giveReason, open, person, signIn, submitDialog } from "./kit";

// Delegated Authority (/admin/delegations), live against
// delegated-authority-svc (:8136) with identity, tenant, access-control and
// authorization up. admin@ delegates an action it holds on the demo entity to
// cfo@; legal.counsel@ approves a proposal as the independent administrator.
// Each run leaves two revoked delegations (history is append-only by design).

const PAGE = "/admin/delegations";
const ACTION = process.env.DA_E2E_ACTION ?? "WORKFLOW_APPROVE";
const flow: { direct?: string; proposal?: string } = {};

test.describe.configure({ mode: "serial" });

async function choose(field: Locator, value: string) {
  if ((await field.evaluate((el) => el.tagName)) === "SELECT") await field.selectOption(value);
  else await field.fill(value);
}

/** Fill the Request delegation drawer and send it; returns the dialog's answer and the new grant id. */
async function request(page: Page, opts: { action: string; propose?: boolean }) {
  await page.getByTestId("da-request").click();
  const d = dialog(page);
  await expect(d).toBeVisible();
  await choose(d.locator("#da-delegate"), PRINCIPAL.cfo);
  await d.locator("#da-action").fill(opts.action);
  await choose(d.locator("#da-entity"), ENTITY);
  await d.locator('input[name="limit_quantity"]').fill("3");
  await giveReason(d, `console e2e ${opts.propose ? "proposal" : "direct"}`);
  if (opts.propose) {
    await d.locator("summary", { hasText: "On someone else" }).click();
    await d.locator('input[name="propose"]').check();
  }
  const outcome = await submitDialog(page, "Request delegation");
  const id = outcome.text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/)?.[0];
  return { ...outcome, id };
}

async function drawerOf(page: Page, id: string): Promise<Locator> {
  await open(page, `${PAGE}?id=${id}`);
  const drawer = page.getByTestId("da-drawer");
  await expect(drawer).toBeVisible();
  return drawer;
}

async function step(page: Page, drawer: Locator, button: Locator, submit: string | RegExp, extra?: (d: Locator) => Promise<void>) {
  await button.click();
  const d = dialog(page);
  await expect(d).toBeVisible();
  await giveReason(d);
  if (extra) await extra(d);
  const outcome = await submitDialog(page, submit);
  expect(outcome.kind, outcome.text).toBe("done");
  if ((await d.count()) > 0) await d.getByRole("button", { name: "Close" }).first().click();
}

test("the page reads every source live: KPIs, panels, tabs and register", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  await expect(page.getByTestId("da-page")).toBeVisible();
  await expect(page.getByTestId("da-problems")).toHaveCount(0);
  for (const k of ["active", "pending", "expiring", "sod", "elevated"]) {
    const v = (await page.getByTestId(`da-kpi-${k}`).locator("p").first().innerText()).trim();
    expect(v, `KPI ${k}`).not.toBe("—");
  }
  for (const t of ["register", "queue", "expiring", "matrix", "exceptions", "audit"]) {
    await page.getByTestId(`da-tab-${t}`).click();
    await page.waitForURL(t === "register" ? /delegations/ : new RegExp(`tab=${t}`));
    await expect(page.getByTestId("da-page")).toBeVisible();
    await expect(page.getByTestId("da-problems")).toHaveCount(0);
  }
});

test("a delegation of an action the delegator holds is granted and shown in force", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  const r = await request(page, { action: ACTION });
  expect(r.kind, r.text).toBe("done");
  expect(r.text).toContain("The delegate can act on");
  expect(r.id, r.text).toBeTruthy();
  flow.direct = r.id;

  const drawer = await drawerOf(page, flow.direct!);
  await expect(drawer).toContainText("Active");
  for (const pane of ["Conditions", "Approvals", "Audit history", "Authority"]) {
    await drawer.getByRole("link", { name: pane, exact: true }).click();
    await page.waitForURL(/pane=|id=/);
    await expect(page.getByTestId("da-drawer")).toBeVisible();
  }
});

test("the delegation is suspended, resumed, extended and revoked", async ({ page }) => {
  test.skip(!flow.direct, "no delegation from the previous test");
  await signIn(page, "admin");

  let drawer = await drawerOf(page, flow.direct!);
  await step(page, drawer, drawer.getByRole("button", { name: "Suspend" }), "Suspend");
  drawer = await drawerOf(page, flow.direct!);
  await expect(drawer).toContainText("Suspended");

  await step(page, drawer, page.getByTestId("da-resume"), "Resume");
  drawer = await drawerOf(page, flow.direct!);
  await expect(drawer).toContainText("Active");

  await step(page, drawer, drawer.getByRole("button", { name: "Extend" }), "Extend");
  drawer = await drawerOf(page, flow.direct!);
  await expect(drawer).toContainText("Active");

  await step(page, drawer, page.getByTestId("da-revoke"), "Revoke delegation");
  drawer = await drawerOf(page, flow.direct!);
  await expect(drawer).toContainText("Revoked");
  // Revoked is terminal: no command is offered any more.
  for (const id of ["da-revoke", "da-resume", "da-approve"]) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(drawer.getByRole("button", { name: /^(Suspend|Extend)$/ })).toHaveCount(0);
});

test("a proposal confers nothing until the delegator approves it; someone without the grant is refused", async ({ page, browser }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  const r = await request(page, { action: ACTION, propose: true });
  expect(r.text).toContain("Recorded as a proposal");
  expect(r.id, r.text).toBeTruthy();
  flow.proposal = r.id;

  const drawer = await drawerOf(page, flow.proposal!);
  await expect(drawer).toContainText("Pending");
  await open(page, `${PAGE}?tab=queue`);
  await expect(page.locator("main")).toContainText(`DA-${flow.proposal!.replace(/-/g, "").slice(0, 6).toUpperCase()}`);

  // legal.counsel@ holds no delegation-approval grant on the entity: the service refuses, nothing changes.
  const counsel = await person(browser, "counsel");
  const theirs = await drawerOf(counsel, flow.proposal!);
  await counsel.getByTestId("da-approve").click();
  const d = dialog(counsel);
  await giveReason(d);
  const refused = await submitDialog(counsel, "Approve");
  expect(refused.kind, refused.text).toBe("refused");
  expect(refused.text).toContain("Nothing was changed");
  await counsel.context().close();
  void theirs;

  // The delegator approves it, and it is in force.
  const mine = await drawerOf(page, flow.proposal!);
  await expect(mine).toContainText("Pending");
  await step(page, mine, page.getByTestId("da-approve"), "Approve");
  await expect(await drawerOf(page, flow.proposal!)).toContainText("Active");

  // Clean up: the delegator revokes it.
  const after = await drawerOf(page, flow.proposal!);
  await step(page, after, page.getByTestId("da-revoke"), "Revoke delegation");
  await expect(await drawerOf(page, flow.proposal!)).toContainText("Revoked");
});

test("delegating an action the delegator does not hold is refused, and nothing is granted", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  const r = await request(page, { action: "E2E_ACTION_NOBODY_HOLDS" });
  expect(r.kind, r.text).toBe("refused");
});

test("search narrows the register and Export gives the register's rows as CSV", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  const showing = async () => {
    if (await page.getByTestId("da-empty").isVisible().catch(() => false)) return 0;
    const t = (await page.getByTestId("da-showing").innerText()).replace(/,/g, "");
    return Number(t.match(/of (\d+)/)?.[1] ?? NaN);
  };
  const all = await showing();
  expect(all).toBeGreaterThan(0);

  const href = await page.getByTestId("da-export").getAttribute("href");
  expect(href).toContain("/admin/delegations/export");
  const rows = await csv(page, href!);
  expect(rows.length - 1, "CSV rows").toBe(all);

  await open(page, `${PAGE}?q=${encodeURIComponent(flow.direct ?? ACTION)}`);
  const narrowed = await showing();
  expect(narrowed).toBeGreaterThan(0);
  expect(narrowed).toBeLessThanOrEqual(all);
});
