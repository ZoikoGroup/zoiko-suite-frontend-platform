import { expect, test, type Page } from "@playwright/test";
import { ENTITY, PRINCIPAL, STAMP, csv, open, person, signIn } from "./kit";

// Workflows & Approvals (/admin/workflows), live against workflow-svc (:8090)
// with identity, tenant, access-control, authorization and
// governance-decision-log up. cfo@ starts ad hoc workflows; legal.counsel@ is
// the approver (holds WORKFLOW_APPROVE on the demo entity). Each run starts
// three E2E_WORKFLOWS_<stamp> workflows (approved, rejected, sent back) and
// saves one draft route; the workflow ledger is append-only by design.

const PAGE = "/admin/workflows";
const TYPE = `E2E_WORKFLOWS_${STAMP}`;
const flow: { approved?: string; rejected?: string; changes?: string } = {};

test.describe.configure({ mode: "serial" });

async function start(page: Page, subject: string): Promise<string> {
  await open(page, `${PAGE}/builder?tab=start`);
  const form = page.getByTestId("workflow-start");
  await form.locator("#sw-route").selectOption("");
  await form.locator("#sw-type").fill(TYPE);
  const entity = form.locator("#sw-entity");
  if ((await entity.evaluate((el) => el.tagName)) === "SELECT") await entity.selectOption(ENTITY);
  else await entity.fill(ENTITY);
  await form.locator("#sw-stype").fill("E2E");
  await form.locator("#sw-sid").fill(subject);
  const pick = form.locator("#stage-0-approver");
  if ((await pick.evaluate((el) => el.tagName)) === "SELECT") await pick.selectOption(PRINCIPAL.counsel);
  else await pick.fill(PRINCIPAL.counsel);
  await form.getByRole("button", { name: "Start Workflow" }).click();
  const result = page.getByTestId("workflow-start-result");
  await expect(result).toContainText(`Started ${TYPE} with 1 stage`, { timeout: 60_000 });
  const id = ((await result.getByRole("link", { name: "Open the workflow" }).getAttribute("href")) ?? "").split("/").pop() ?? "";
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  return id;
}

async function decide(page: Page, id: string, button: "Approve" | "Reject" | "Request Changes", rationale?: string) {
  await open(page, `${PAGE}/${id}`);
  const bar = page.getByTestId("workflow-decision").first();
  if (rationale) await bar.locator('textarea[name="rationale"]').fill(rationale);
  await bar.getByRole("button", { name: button, exact: true }).click();
  return page.getByTestId("workflow-decision-result").first();
}

test("the console reads live: header, KPIs, trend, tabs with counts, register", async ({ page }) => {
  await signIn(page, "admin");
  const body = await open(page, PAGE);
  await expect(page.getByRole("heading", { name: "Workflows & Approvals Console", level: 1 })).toBeVisible();
  expect(body).not.toMatch(/could not be read/i);
  for (const tab of ["mine", "requests", "all", "history"]) {
    const text = await open(page, tab === "mine" ? PAGE : `${PAGE}?tab=${tab}`);
    expect(text, tab).not.toMatch(/could not be read/i);
  }
  await open(page, `${PAGE}/builder`);
  await expect(page.locator("main")).toContainText(/Workflow/);
});

test("the requester starts workflows and is never offered a decision on them", async ({ page }) => {
  await signIn(page, "cfo");
  flow.approved = await start(page, `${STAMP}-A`);
  flow.rejected = await start(page, `${STAMP}-R`);
  flow.changes = await start(page, `${STAMP}-C`);

  await open(page, `${PAGE}/${flow.approved}`);
  await expect(page.locator("main")).toContainText(TYPE);
  await expect(page.getByTestId("workflow-decision").getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);

  // My Requests lists them.
  await open(page, `${PAGE}?tab=requests&q=${TYPE}`);
  for (const id of [flow.approved, flow.rejected, flow.changes]) {
    await expect(page.locator(`a[href^="/admin/workflows/${id}"]`).first()).toBeVisible();
  }
});

test("the approver finds them under My Approvals and approves one", async ({ page }) => {
  test.skip(!flow.approved, "no workflow from the previous test");
  await signIn(page, "counsel");
  await open(page, `${PAGE}?q=${flow.approved}`);
  await expect(page.locator(`a[href^="/admin/workflows/${flow.approved}"]`).first()).toBeVisible();
  const result = await decide(page, flow.approved!, "Approve", "Checked in the console e2e.");
  await expect(result).toContainText("Approval recorded", { timeout: 60_000 });
  await open(page, `${PAGE}/${flow.approved}`);
  await expect(page.locator("main")).toContainText(/Approved/);
});

test("a rejection needs a reason and is recorded with it", async ({ page }) => {
  test.skip(!flow.rejected, "no workflow from the earlier test");
  await signIn(page, "counsel");
  const refused = await decide(page, flow.rejected!, "Reject");
  await expect(refused).toContainText("A rejection needs a reason", { timeout: 30_000 });
  const result = await decide(page, flow.rejected!, "Reject", "Subject does not meet the policy.");
  await expect(result).toContainText("Rejection recorded", { timeout: 60_000 });
  await open(page, `${PAGE}/${flow.rejected}`);
  await expect(page.locator("main")).toContainText(/Rejected/);
});

test("the approver sends one back for changes", async ({ page }) => {
  test.skip(!flow.changes, "no workflow from the earlier test");
  await signIn(page, "counsel");
  const result = await decide(page, flow.changes!, "Request Changes", "Attach the vendor's bank letter.");
  await expect(result).toContainText("Reopened for a new review cycle", { timeout: 60_000 });
});

test("History and Export: finished workflows are listed and the CSV matches the register", async ({ page, browser }) => {
  await signIn(page, "cfo");
  await open(page, `${PAGE}?tab=history&q=${TYPE}`);
  await expect(page.locator(`a[href^="/admin/workflows/${flow.approved}"]`).first()).toBeVisible();
  await expect(page.locator(`a[href^="/admin/workflows/${flow.rejected}"]`).first()).toBeVisible();

  await open(page, `${PAGE}?tab=requests&q=${TYPE}`);
  const showing = (await page.locator("main").innerText()).replace(/,/g, "").match(/of (\d+) workflows?/);
  const total = Number(showing?.[1] ?? 0);
  expect(total).toBe(3);
  const exportHref = await page.getByRole("link", { name: "Export" }).getAttribute("href");
  const rows = await csv(page, exportHref!);
  expect(rows.length - 1).toBe(total);

  // An outsider with no workflow grant sees none of them.
  const outsider = await person(browser, "hr");
  const text = await open(outsider, `${PAGE}?tab=all&q=${TYPE}`);
  expect(text).not.toContain(flow.approved!.slice(0, 8));
  await outsider.context().close();
});
