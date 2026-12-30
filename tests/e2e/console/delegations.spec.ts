import { expect, test, type Locator, type Page } from "@playwright/test";
import { ENTITY, PRINCIPAL, csv, dialog, giveReason, open, person, signIn, submitDialog } from "./kit";

// Delegated Authority (/admin/delegations), live against
// delegated-authority-svc (:8136) with identity, tenant, access-control and
// authorization up. admin@ delegates an action it holds on the demo entity to
// cfo@; legal.counsel@ approves a proposal as the independent administrator.
// Each run leaves two revoked delegations (history is append-only by design).
// 29 Dec 2026: also the service's evidence reads — the drawer's audit history
// and the Audit events tab from the append-only history, Refused attempts, the
// guardrail's refused figure — and Explain a chain (now and on a date).
// 30 Dec 2026: legal.counsel@ holds DELEGATION_ADMINISTER (DA-3), so it approves
// admin@'s proposal as the second administrator while the delegate (cfo@) is
// refused; and an approval-bound action (CONTRACT_ACTIVATE, DA-4) is sent to
// legal.counsel@, approved in the Workflows console and then recorded. Needs
// workflow-svc up as well.

const PAGE = "/admin/delegations";
const ACTION = process.env.DA_E2E_ACTION ?? "WORKFLOW_APPROVE";
const BOUND = process.env.DA_E2E_BOUND_ACTION ?? "CONTRACT_ACTIVATE";
const flow: { direct?: string; proposal?: string; bound?: string } = {};

test.describe.configure({ mode: "serial" });

async function choose(field: Locator, value: string) {
  if ((await field.evaluate((el) => el.tagName)) === "SELECT") await field.selectOption(value);
  else await field.fill(value);
}

/** Fill the Request delegation drawer and send it; returns the dialog's answer and the new grant id. */
async function request(page: Page, opts: { action: string; propose?: boolean; approver?: string }) {
  await page.getByTestId("da-request").click();
  const d = dialog(page);
  await expect(d).toBeVisible();
  await choose(d.locator("#da-delegate"), PRINCIPAL.cfo);
  await d.locator("#da-action").fill(opts.action);
  await choose(d.locator("#da-entity"), ENTITY);
  await d.locator('input[name="limit_quantity"]').fill("3");
  if (opts.approver) {
    await expect(d.getByTestId("da-bound-note")).toBeVisible();
    await choose(d.locator("#da-approver"), opts.approver);
  } else {
    await expect(d.getByTestId("da-bound-note")).toHaveCount(0);
  }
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
  for (const t of ["register", "queue", "expiring", "matrix", "exceptions", "audit", "refusals"]) {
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

test("Explain a chain finds the grant now and on a date, and nothing the other way", async ({ page }) => {
  test.skip(!flow.direct, "no delegation from the previous test");
  await signIn(page, "admin");
  await open(page, PAGE);
  const ask = async (fill: (d: Locator) => Promise<void>) => {
    await page.getByTestId("da-explain").click();
    const d = dialog(page);
    await expect(d).toBeVisible();
    await fill(d);
    const out = await submitDialog(page, "Look up");
    if ((await d.count()) > 0) await d.getByRole("button", { name: "Close" }).first().click();
    return out;
  };
  let out = await ask(async (d) => {
    await choose(d.locator("#da-x-from"), PRINCIPAL.admin);
    await choose(d.locator("#da-x-to"), PRINCIPAL.cfo);
    await d.locator("#da-x-action").fill(ACTION);
  });
  expect(out.text).toContain("through 1 delegation in force now");
  out = await ask(async (d) => {
    await choose(d.locator("#da-x-from"), PRINCIPAL.cfo);
    await choose(d.locator("#da-x-to"), PRINCIPAL.admin);
    await d.locator("#da-x-action").fill(ACTION);
  });
  expect(out.text).toContain("No delegation in force passes");
  out = await ask(async (d) => {
    await d.locator("label", { hasText: "Who held it on a date?" }).click();
    await choose(d.locator("#da-x-to"), PRINCIPAL.cfo);
    await d.locator("#da-x-action").fill(ACTION);
    const n = new Date(Date.now() + 60_000);
    const pad = (x: number) => String(x).padStart(2, "0");
    await d.locator("#da-x-at").fill(`${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}T${pad(n.getHours())}:${pad(n.getMinutes())}`);
  });
  expect(out.text).toMatch(/held 1 delegation/);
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

test("its audit history is the service's: every step, with versions, also in Audit events", async ({ page }) => {
  test.skip(!flow.direct, "no delegation from the previous test");
  await signIn(page, "admin");
  await open(page, `${PAGE}?id=${flow.direct}&pane=history`);
  const history = page.getByTestId("da-history");
  await expect(history).toHaveAttribute("data-source", "service");
  for (const step of ["Delegation granted", "Suspended", "Resumed", "Extended", "Revoked", "v5"]) await expect(history).toContainText(step);

  const ref = `DA-${flow.direct!.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
  await open(page, `${PAGE}?tab=audit&q=${encodeURIComponent(ref)}`);
  const rows = page.getByTestId("da-audit-row");
  await expect(rows).toHaveCount(5);
  await expect(rows.filter({ hasText: "Resumed" })).toHaveCount(1);
  await expect(rows.filter({ hasText: "Extended" })).toHaveCount(1);
});

test("a proposal confers nothing until approved; its delegate is refused and a second administrator approves it", async ({ page, browser }) => {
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

  // cfo@ is the delegate: it may not approve its own delegation, and nothing changes.
  const cfo = await person(browser, "cfo");
  await drawerOf(cfo, flow.proposal!);
  await cfo.getByTestId("da-approve").click();
  const d = dialog(cfo);
  await giveReason(d);
  const refused = await submitDialog(cfo, "Approve");
  expect(refused.kind, refused.text).toBe("refused");
  expect(refused.text).toContain("Nothing was changed");
  await cfo.context().close();
  await expect(await drawerOf(page, flow.proposal!)).toContainText("Pending");

  // legal.counsel@ holds DELEGATION_ADMINISTER and is neither the maker nor the delegate: it approves.
  const counsel = await person(browser, "counsel");
  const theirs = await drawerOf(counsel, flow.proposal!);
  await step(counsel, theirs, counsel.getByTestId("da-approve"), "Approve");
  const approved = await drawerOf(counsel, flow.proposal!);
  await expect(approved).toContainText("Active");
  await counsel.goto(`${PAGE}?id=${flow.proposal}&pane=approvals`);
  await expect(counsel.getByTestId("da-drawer")).toContainText("Admin approved");
  await counsel.context().close();

  // Clean up: the delegator revokes it.
  const after = await drawerOf(page, flow.proposal!);
  await step(page, after, page.getByTestId("da-revoke"), "Revoke delegation");
  await expect(await drawerOf(page, flow.proposal!)).toContainText("Revoked");
});

test("an approval-bound action is sent to an approver and is in force only once the workflow approves it", async ({ page, browser }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  await expect(page.getByTestId("da-guard-workflow")).toContainText("Workflow-bound");
  const r = await request(page, { action: BOUND, approver: PRINCIPAL.counsel });
  expect(r.text).toContain("for approval in the workflow");
  expect(r.id, r.text).toBeTruthy();
  flow.bound = r.id;

  // Before the approval: recording it is refused, and the grant stays a proposal.
  let drawer = await drawerOf(page, flow.bound!);
  await expect(drawer).toContainText("Pending");
  await page.getByTestId("da-record-approval").click();
  const early = await submitDialog(page, "Record approval");
  expect(early.kind, early.text).toBe("refused");
  expect(early.text).toContain("not a valid approval");
  await page.goto(`${PAGE}?id=${flow.bound}&pane=approvals`);
  drawer = page.getByTestId("da-drawer");
  await expect(drawer).toContainText("Awaiting workflow");
  const wid = await page.getByTestId("da-workflow-id").getAttribute("data-workflow");
  expect(wid).toMatch(/^[0-9a-f-]{36}$/);

  // legal.counsel@ approves it in the Workflows console.
  const counsel = await person(browser, "counsel");
  await open(counsel, `/admin/workflows/${wid}`);
  const bar = counsel.getByTestId("workflow-decision").first();
  const rationale = bar.locator('textarea[name="rationale"]');
  if (await rationale.count()) await rationale.fill("console e2e: delegation approved");
  await bar.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(counsel.getByTestId("workflow-decision-result").first()).toBeVisible();
  await counsel.context().close();

  // admin@ records it: in force, approved through the workflow by legal.counsel@.
  drawer = await drawerOf(page, flow.bound!);
  await step(page, drawer, page.getByTestId("da-record-approval"), "Record approval");
  await page.goto(`${PAGE}?id=${flow.bound}&pane=approvals`);
  drawer = page.getByTestId("da-drawer");
  await expect(drawer).toContainText("Active");
  await expect(drawer).toContainText("Workflow approved");
  await expect(page.getByTestId("da-revoke")).toBeVisible();

  // Clean up: revoked.
  await step(page, drawer, page.getByTestId("da-revoke"), "Revoke delegation");
  await expect(await drawerOf(page, flow.bound!)).toContainText("Revoked");
});

test("delegating an action the delegator does not hold is refused, and nothing is granted", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  const r = await request(page, { action: "E2E_ACTION_NOBODY_HOLDS" });
  expect(r.kind, r.text).toBe("refused");

  // The refusal is evidence: listed under Refused attempts, counted by the guardrail.
  await open(page, `${PAGE}?tab=refusals&reason=delegator_lacks_authority&q=E2E_ACTION_NOBODY_HOLDS`);
  const row = page.getByTestId("da-refusal-row").first();
  await expect(row).toContainText("Delegator lacks it");
  await expect(page.getByTestId("da-tab-refusals")).toContainText(/\(\d+\)/);
  await open(page, PAGE);
  await expect(page.getByTestId("da-guard-refusals")).toContainText(/\d+ refused/);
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
