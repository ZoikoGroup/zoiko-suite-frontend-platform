import { expect, test, type Locator, type Page } from "@playwright/test";
import { ENTITY, PRINCIPAL, STAMP, dialog, giveReason, localInput, open, person, signIn, submitDialog, type Outcome } from "./kit";

// Evidence Requirements (/admin/evidence), live against
// evidence-requirements-svc (:8130) with identity, tenant, access-control and
// authorization up. admin@ manages the catalogue and evidence requests;
// legal.counsel@ is the person asked for evidence; hr.director@ is an
// outsider. Each run adds one withdrawn requirement (action E2E_EVIDENCE_<stamp>)
// and one closed evidence request; the catalogue keeps history by design.

const PAGE = "/admin/evidence";
const ACTION = `E2E_EVIDENCE_${STAMP}`;
const TITLE = `E2E evidence ${STAMP}`;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const flow: { requirement?: string; request?: string; response?: string } = {};

test.describe.configure({ mode: "serial" });

/** Open a header/tab ActionDialog by its trigger label, fill it, send it. */
async function run(page: Page, trigger: string, fill: (d: Locator) => Promise<void>, submit?: string): Promise<Outcome> {
  await page.getByRole("button", { name: trigger, exact: true }).first().click();
  const d = dialog(page);
  await expect(d).toBeVisible();
  await fill(d);
  return submitDialog(page, submit);
}

async function closeIfOpen(page: Page) {
  const d = dialog(page);
  if ((await d.count()) > 0) await d.getByRole("button", { name: "Close" }).first().click();
}

/** The register drawer of `id` on `tab`. */
async function drawer(page: Page, tab: string, id: string): Promise<Locator> {
  await open(page, `${PAGE}?tab=${tab}&id=${id}`);
  const aside = page.locator("aside").filter({ hasText: id }).first();
  await expect(aside).toBeVisible();
  return aside;
}

async function command(page: Page, scope: Locator, label: string, fill?: (d: Locator) => Promise<void>): Promise<Outcome> {
  await scope.getByRole("button", { name: label, exact: true }).first().click();
  const d = dialog(page);
  await expect(d).toBeVisible();
  await giveReason(d);
  if (fill) await fill(d);
  const o = await submitDialog(page);
  await closeIfOpen(page);
  return o;
}

test("the page reads live: KPIs, panels and every tab", async ({ page }) => {
  await signIn(page, "admin");
  const body = await open(page, PAGE);
  await expect(page.getByRole("heading", { name: "Evidence Requirements", level: 1 })).toBeVisible();
  expect(body).not.toMatch(/could not be read|did not answer|sign in again/i);
  for (const tab of ["requirements", "evaluations", "missing", "requests", "my-requests", "check"]) {
    const text = await open(page, `${PAGE}?tab=${tab}`);
    expect(text, tab).not.toMatch(/could not be read|did not answer|sign in again/i);
  }
});

test("a requirement is added, gates its action, and is withdrawn", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);

  const added = await run(page, "Add requirement", async (d) => {
    await d.locator('select[name="domain_code"]').selectOption("FINANCE");
    await d.locator('input[name="action_type"]').fill(ACTION);
    await d.locator('select[name="evidence_type"]').selectOption("APPROVAL_RECORD");
    await d.locator('input[name="minimum_count"]').fill("1");
    await d.locator('textarea[name="description"]').fill("Attach the approval record.");
    await giveReason(d);
  });
  expect(added.kind, added.text).toBe("done");
  expect(added.text).toContain("Requirement added");
  flow.requirement = added.text.match(UUID)?.[0];
  expect(flow.requirement, added.text).toBeTruthy();
  await closeIfOpen(page);

  // Listed in the catalogue.
  await open(page, `${PAGE}?tab=requirements&q=${ACTION}`);
  await expect(page.locator("main")).toContainText(ACTION);

  // With nothing on file the action is blocked...
  const blocked = await run(page, "Check evidence", async (d) => {
    await d.locator('input[name="legal_entity_id"]').fill(ENTITY);
    await d.locator('select[name="domain_code"]').selectOption("FINANCE");
    await d.locator('input[name="action_type"]').fill(ACTION);
  });
  expect(blocked.kind, blocked.text).toBe("refused");
  expect(blocked.text).toContain("MISSING");
  await closeIfOpen(page);

  // ...and with the approval record on file it may go ahead.
  const ok = await run(page, "Check evidence", async (d) => {
    await d.locator('input[name="legal_entity_id"]').fill(ENTITY);
    await d.locator('select[name="domain_code"]').selectOption("FINANCE");
    await d.locator('input[name="action_type"]').fill(ACTION);
    await d.locator('textarea[name="artifacts"]').fill(`APPROVAL_RECORD APR-${STAMP}`);
  });
  expect(ok.kind, ok.text).toBe("done");
  expect(ok.text).toContain("SATISFIED");
  await closeIfOpen(page);

  // Both answers are in the evaluations register; the blocked one under Missing.
  await open(page, `${PAGE}?tab=evaluations&q=${ACTION}`);
  await expect(page.locator("main")).toContainText(ACTION);
  await open(page, `${PAGE}?tab=missing&q=${ACTION}`);
  await expect(page.locator("main")).toContainText(ACTION);

  // Withdrawn: it stays on record.
  const aside = await drawer(page, "requirements", flow.requirement!);
  const withdrawn = await command(page, aside, "Withdraw");
  expect(withdrawn.kind, withdrawn.text).toBe("done");
});

test("an evidence request is drafted, sent, answered by the assignee, reviewed and closed", async ({ page, browser }) => {
  await signIn(page, "admin");
  await open(page, `${PAGE}?tab=requests`);

  const drafted = await run(page, "New request", async (d) => {
    await d.locator('input[name="title"]').fill(TITLE);
    await d.locator('input[name="assigned_to"]').fill(PRINCIPAL.counsel);
    await d.locator('input[name="due_at"]').fill(localInput(3 * 24 * 60));
    await d.locator('input[name="legal_entity_id"]').fill(ENTITY);
    await d.locator('textarea[name="description"]').fill("The signed bank confirmation.");
    await giveReason(d);
  });
  expect(drafted.kind, drafted.text).toBe("done");
  expect(drafted.text).toContain("Evidence request drafted");
  flow.request = drafted.text.match(UUID)?.[0];
  expect(flow.request).toBeTruthy();
  await closeIfOpen(page);

  let aside = await drawer(page, "requests", flow.request!);
  await expect(aside).toContainText("DRAFT");
  expect((await command(page, aside, "Send")).kind).toBe("done");
  aside = await drawer(page, "requests", flow.request!);
  await expect(aside).toContainText("SENT");

  // The assignee finds it under My evidence requests and answers it.
  const counsel = await person(browser, "counsel");
  await open(counsel, `${PAGE}?tab=my-requests`);
  await expect(counsel.locator("main")).toContainText(TITLE);
  let theirs = await drawer(counsel, "my-requests", flow.request!);
  expect((await command(counsel, theirs, "Mark as viewed")).kind).toBe("done");
  theirs = await drawer(counsel, "my-requests", flow.request!);
  const note = await command(counsel, theirs, "Add note", async (d) => {
    await d.locator('textarea[name="note"]').fill("Uploading the confirmation today.");
  });
  expect(note.kind, note.text).toBe("done");
  theirs = await drawer(counsel, "my-requests", flow.request!);
  await theirs.getByRole("button", { name: "Submit response", exact: true }).first().click();
  const responded = await submitDialog(counsel);
  expect(responded.kind, responded.text).toBe("done");
  flow.response = responded.text.match(UUID)?.[0];
  expect(flow.response, responded.text).toBeTruthy();
  await closeIfOpen(counsel);

  // The person who answered cannot mark it satisfied (no manager commands for them).
  theirs = await drawer(counsel, "my-requests", flow.request!);
  await expect(theirs.getByRole("button", { name: "Mark satisfied", exact: true })).toHaveCount(0);
  await counsel.context().close();

  // An outsider does not see it among their requests.
  const outsider = await person(browser, "hr");
  const outsiderText = await open(outsider, `${PAGE}?tab=my-requests`);
  expect(outsiderText).not.toContain(TITLE);
  await outsider.context().close();

  // The manager acknowledges, records the scan, marks it satisfied and closes it.
  aside = await drawer(page, "requests", flow.request!);
  await expect(aside).toContainText("RESPONSE_RECEIVED");
  const ack = await command(page, aside, "Acknowledge", async (d) => {
    await d.locator('input[name="response_id"]').fill(flow.response!);
  });
  expect(ack.kind, ack.text).toBe("done");
  aside = await drawer(page, "requests", flow.request!);
  const scan = await command(page, aside, "Record scan", async (d) => {
    await d.locator('input[name="response_id"]').fill(flow.response!);
    await d.locator('select[name="result"]').selectOption("CLEAN");
  });
  expect(scan.kind, scan.text).toBe("done");
  aside = await drawer(page, "requests", flow.request!);
  const satisfied = await command(page, aside, "Mark satisfied");
  expect(satisfied.kind, satisfied.text).toBe("done");
  aside = await drawer(page, "requests", flow.request!);
  await expect(aside).toContainText("SATISFIED");
  const closed = await command(page, aside, "Close");
  expect(closed.kind, closed.text).toBe("done");
  aside = await drawer(page, "requests", flow.request!);
  await expect(aside).toContainText("CLOSED");
});
