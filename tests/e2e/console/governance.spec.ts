import { randomUUID } from "node:crypto";
import { expect, test } from "./fixtures";
import { passCodeStep } from "./totp";

// Governance Log console (/admin/governance) against the live local stack.
//
// The console is read-only (decision D-DL-2, 25 Nov 2026): every governance
// engine records its own decisions. These tests drive a real service path —
// policy-svc evaluates a payment above its approval threshold (ESCALATED,
// recorded by svc-policy), workflow-svc approves it (recorded by svc-workflow
// with the policy decision as its causation) — and then read both rows, the
// causation link, the evidence chain and the exports through the console, and
// check that no button writes to the ledger.
//
// Needs: governance-decision-log-svc, authorization-svc, identity-context-svc,
// tenant-entity-registry-svc, access-control-svc, policy-svc (an effective
// APPROVAL_THRESHOLD policy for the demo entity: run
// deployments/scripts/e2e-policy-deps.py once) and workflow-svc. The ledger is
// append-only: what these tests cause stays, by design.

test.describe.configure({ mode: "serial", retries: 0 });

const H = "http://127.0.0.1";
const TENANT = "11111111-1111-1111-1111-111111111111";
const ENTITY = "22222222-2222-2222-2222-222222222222";
const APPROVER = { email: "legal.counsel@zoikosuite.com", password: "Zoiko@Legal2026!" };
const ADMIN = { email: "admin@zoikosuite.com", password: "Zoiko@Governance1" };

type Envelope = { jwt: string; principalId: string };

function headers(env: Envelope, extra: Record<string, string> = {}): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${env.jwt}`,
    "X-Tenant-Id": TENANT,
    "X-Principal-Id": env.principalId,
    "X-Legal-Entity-Id": ENTITY,
    "X-Request-Id": randomUUID(),
    "X-Correlation-ID": `ui-e2e-gov-${randomUUID().slice(0, 8)}`,
    "X-Source-Channel": "api",
    ...extra,
  };
}

async function signIn(who: { email: string; password: string }): Promise<Envelope> {
  const auth = await fetch(`${H}:8080/v1/authenticate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tenant_id: TENANT, email: who.email, password: who.password,
      client_id: "zoiko-console", client_secret: "local-dev-console-client-secret",
    }),
  });
  expect(auth.status, `sign in ${who.email}`).toBe(200);
  const { access_token } = (await auth.json()) as { access_token: string };
  const resolved = await fetch(`${H}:8080/v1/context/resolve`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json", "X-Tenant-Id": TENANT, "X-Legal-Entity-Id": ENTITY,
      "X-Request-Id": randomUUID(), "X-Correlation-ID": randomUUID(), "Idempotency-Key": randomUUID(), "X-Source-Channel": "api",
    },
    body: JSON.stringify({ bearer_token: access_token, legal_entity_id: ENTITY }),
  });
  expect(resolved.status, `resolve ${who.email}`).toBe(200);
  const { envelope_jwt } = (await resolved.json()) as { envelope_jwt: string };
  // The envelope names its principal in its claims (principal.principal_id).
  const claims = JSON.parse(Buffer.from(envelope_jwt.split(".")[1], "base64url").toString("utf8")) as {
    principal?: { principal_id?: string };
  };
  const principalId = claims.principal?.principal_id ?? "";
  expect(principalId, `the envelope of ${who.email} names its principal`).not.toBe("");
  return { jwt: envelope_jwt, principalId };
}

async function healthy(port: number): Promise<boolean> {
  try {
    return (await fetch(`${H}:${port}/healthz`)).ok;
  } catch {
    return false;
  }
}

/** Polls the ledger (as the admin, through the API) until decisionId is recorded. */
async function inLedger(admin: Envelope, decisionId: string): Promise<Record<string, unknown>> {
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${H}:8083/v1/decisions/${encodeURIComponent(decisionId)}`, {
      headers: headers(admin, { "X-Purpose-Context": "GOVERNANCE_AUDIT" }),
    });
    if (r.ok) return (await r.json()) as Record<string, unknown>;
    await new Promise((res) => setTimeout(res, 1500));
  }
  throw new Error(`${decisionId} did not reach the ledger within 60 s`);
}

/** The ledger decision the workflow's approval wrote: the newest svc-workflow
 *  record naming causationId. */
async function approvalOf(admin: Envelope, causationId: string): Promise<Record<string, unknown>> {
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${H}:8083/v1/decisions?actor=svc-workflow&limit=50`, {
      headers: headers(admin, { "X-Purpose-Context": "GOVERNANCE_AUDIT" }),
    });
    if (r.ok) {
      const page = (await r.json()) as { records: Record<string, unknown>[] };
      const hit = page.records.find((d) => d.causation_id === causationId);
      if (hit) return hit;
    }
    await new Promise((res) => setTimeout(res, 1500));
  }
  throw new Error(`no svc-workflow decision names ${causationId} as its cause within 60 s`);
}

const path: { policyDecision?: Record<string, unknown>; approval?: Record<string, unknown> } = {};

/** The fixture's console sign-in, for a test that must decide to skip first. */
async function signInConsole(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("#email", ADMIN.email);
  await page.fill("#password", ADMIN.password);
  await page.click('button[type="submit"]');
  await passCodeStep(page, ADMIN.email);
  await page.waitForURL(/\/admin(\/|\?|$)/, { timeout: 60_000, waitUntil: "commit" });
}

test.describe("Governance Log console (read-only, D-DL-2)", () => {
  test("a service path: policy escalates, workflow approves, both reach the ledger linked", async () => {
    test.skip(!(await healthy(8085)) || !(await healthy(8090)), "policy-svc (:8085) and workflow-svc (:8090) must be up");
    const admin = await signIn(ADMIN);
    const approver = await signIn(APPROVER);

    const decisionId = `ui-e2e-pol-${randomUUID().slice(0, 12)}`;
    const ev = await fetch(`${H}:8085/v1/policies/evaluate`, {
      method: "POST",
      headers: headers(admin, { "X-Purpose-Context": "POLICY_REVIEW" }),
      body: JSON.stringify({
        policy_type: "APPROVAL_THRESHOLD", tenant_id: TENANT, legal_entity_id: ENTITY,
        action_context: { amount: 50_000_000 }, decision_id: decisionId,
      }),
    });
    expect([200, 201], `policy evaluate: ${await ev.clone().text()}`).toContain(ev.status);
    path.policyDecision = await inLedger(admin, decisionId);
    expect(path.policyDecision.actor_id).toBe("svc-policy");
    expect(path.policyDecision.status_category).toBe("ESCALATED");

    const wf = await fetch(`${H}:8090/v1/workflows`, {
      method: "POST",
      headers: headers(admin, { "Idempotency-Key": randomUUID(), "X-Causation-Id": decisionId }),
      body: JSON.stringify({
        tenant_id: TENANT, legal_entity_id: ENTITY, workflow_type: "PAYMENT_APPROVAL",
        stages: [{ approver_principal_id: approver.principalId }],
      }),
    });
    expect(wf.status, `start workflow: ${await wf.clone().text()}`).toBe(201);
    // The instance fields sit at the top level of the answer, beside its stages.
    const started = (await wf.json()) as { workflow_instance_id: string; causation_decision_id?: string; row_version: number };
    expect(started.causation_decision_id).toBe(decisionId);

    const act = await fetch(`${H}:8090/v1/workflows/${started.workflow_instance_id}/actions`, {
      method: "POST",
      headers: headers(approver, { "Idempotency-Key": randomUUID(), "If-Match": `"v${started.row_version}"` }),
      body: JSON.stringify({ action: "APPROVE", rationale: "UI e2e: within the delegated limit" }),
    });
    expect(act.status, `approve: ${await act.clone().text()}`).toBe(200);
    path.approval = await approvalOf(admin, decisionId);
    expect(path.approval.actor_id).toBe("svc-workflow");
  });

  test("the register shows both decisions and the drawer links the approval to the escalation", async ({ page }) => {
    // Skipped before signing in: the authedPage fixture would sign in first.
    test.skip(!path.policyDecision || !path.approval, "the service path did not run");
    await signInConsole(page);
    const policyRef = String(path.policyDecision!.display_ref);
    const approvalRef = String(path.approval!.display_ref);

    await page.goto(`/admin/governance?q=${encodeURIComponent(policyRef)}`);
    await expect(page.locator("table tbody tr").first()).toContainText("Escalated");
    await page.goto(`/admin/governance?q=${encodeURIComponent(approvalRef)}`);
    await expect(page.locator("table tbody tr").first()).toContainText("Approved");

    await page.goto(`/admin/governance?id=${encodeURIComponent(String(path.policyDecision!.decision_id))}&pane=related`);
    await expect(page.locator("aside").getByText("Follow-ups")).toBeVisible();
    await expect(page.locator("aside a", { hasText: approvalRef })).toBeVisible();
    // Read-only record (16 Dec 2026): a related decision's outcome is a word,
    // never part of a link, so nothing here reads as "approve".
    await expect(page.locator("aside a", { hasText: "Approved" })).toHaveCount(0);
  });

  test("KPIs, the three panels and the register render from live data", async ({ authedPage: page }) => {
    await page.goto("/admin/governance");
    await expect(page.locator("h1", { hasText: "Governance Log" })).toBeVisible();
    await expect(page.getByText(/recorded automatically by the service that made it/)).toBeVisible();
    for (const label of ["Total Decisions", "Approved", "Pending", "Escalated", "Denied"]) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }
    for (const title of ["Decisions by Status", "Decisions by Domain", "Trend Over Time"]) {
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
    }
    for (const col of ["ID", "Decision / Title", "Domain", "Entity", "Status", "Priority", "Date & Time", "Jurisdiction", "User"]) {
      await expect(page.locator("th", { hasText: col }).first()).toBeVisible();
    }
  });

  // The filter boxes follow the URL. A link that changes the URL without a full
  // reload (Clear filters, a KPI card, a panel bar) used to leave every box
  // showing its old value, and the next change sent that stale value again:
  // Priority Medium, Clear filters, then Jurisdiction GB asked for
  // priority=MEDIUM&jurisdiction=GB and found nothing (walkthrough 15 Dec 2026).
  test("filter boxes follow the URL: Clear filters resets them, nothing stale is resent", async ({ authedPage: page }) => {
    await page.goto("/admin/governance?drawer=closed");
    const priority = page.getByLabel("Priority", { exact: true });
    const search = page.getByRole("searchbox", { name: "Search decisions" });
    await search.fill("vendor");
    await search.press("Enter");
    await expect(page).toHaveURL(/q=vendor/);
    await priority.selectOption("MEDIUM");
    await expect(page).toHaveURL(/priority=MEDIUM/);

    await page.getByRole("link", { name: "Clear filters" }).click();
    await expect(page).not.toHaveURL(/priority=MEDIUM/);
    await expect(priority).toHaveValue("");
    await expect(search).toHaveValue("");

    await page.getByLabel("Jurisdiction", { exact: true }).selectOption("GB");
    await expect(page).toHaveURL(/jurisdiction=GB/);
    expect(page.url()).not.toMatch(/priority=MEDIUM|q=vendor/);

    // The two period boxes (header and Trend panel) show the same period.
    await page.getByLabel("Period").first().selectOption("90");
    await expect(page).toHaveURL(/days=90/);
    await expect(page.getByLabel("Period").nth(1)).toHaveValue("90");
  });

  // More Filters opens in full even when the register is one row long: the
  // panel used to be cut off by the register card, hiding the dates and Apply.
  test("More Filters opens in full over a one-row register", async ({ authedPage: page }) => {
    await page.goto("/admin/governance?drawer=closed&jurisdiction=EU");
    // Bring the toolbar to the top of the page, then open the panel. Scrolling
    // to the button itself would scroll the clipping card's own content and
    // hide the fault.
    const more = page.getByText("More Filters");
    await more.evaluate((el) => el.scrollIntoView({ block: "start" }));
    await more.click();
    const apply = page.getByRole("button", { name: "Apply filters" });
    await expect(apply).toBeVisible();
    const box = await apply.boundingBox();
    const hit = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.closest("button")?.textContent?.trim() ?? null,
      [box!.x + box!.width / 2, box!.y + box!.height / 2],
    );
    expect(hit, "the Apply button is the top-most thing at its own centre").toBe("Apply filters");
    await expect(page.getByLabel("Decided to")).toBeInViewport();
  });

  // The drawer's four section tabs fit its width with their counts: one
  // underlined row cut "Audit Trail (n)" off behind a scrollbar (walkthrough F5).
  test("the drawer's section tabs fit, counts included", async ({ authedPage: page }) => {
    await page.goto("/admin/governance?q=GD-2026-0001&id=e2e-311f3b75-753a853236");
    const tabs = page.locator('nav[aria-label="Detail sections"]');
    await expect(tabs.locator("a")).toHaveCount(4);
    const { client, scroll } = await tabs.evaluate((n) => ({ client: n.clientWidth, scroll: n.scrollWidth }));
    expect(scroll, "no tab is cut off").toBeLessThanOrEqual(client);
    await expect(tabs.locator("a", { hasText: "Related decisions" })).toContainText("1");
  });

  // How a decision was decided reads as facts, not as the raw JSON the
  // deciding service stored (walkthrough, 15 Dec 2026): an access refusal names
  // the action, the reason and the scope in words; a workflow approval names
  // who started it and the approver's rationale.
  test("the evaluation context reads as facts, not JSON", async ({ authedPage: page }) => {
    await page.goto("/admin/governance/decisions/8710aeeb-0178-47b6-8cf1-aad60d8ca75a");
    const how = page.locator("section, div").filter({ has: page.getByRole("heading", { name: "How it was decided" }) }).last();
    await expect(how.getByText("Action checked")).toBeVisible();
    await expect(how.getByText("Governance decision read")).toBeVisible();
    await expect(how.getByText("No matching grant")).toBeVisible();
    await expect(how.getByText("Whole tenant (platform scope)")).toBeVisible();
    await expect(page.locator("pre")).toHaveCount(0);
    await expect(page.getByText('"on_behalf_of"')).toHaveCount(0);

    await page.goto("/admin/governance?q=GD-2026-0006&id=cfa174c7-a6db-47e9-a1fb-b97bf7d57091&pane=evidence");
    const drawer = page.locator('aside[aria-label="Decision Details"]');
    await expect(drawer.getByText("How it was decided")).toBeVisible();
    await expect(drawer.getByText("Elena Rostova")).toBeVisible();
    await expect(drawer.getByText("Budget confirmed by legal")).toBeVisible();
    await expect(drawer.getByText("Named approver")).toBeVisible();
    await expect(drawer.locator("pre")).toHaveCount(0);
  });

  // A page past the end says so and links back; it used to claim the ledger
  // was empty ("No governance decision has been recorded yet") and point at a
  // New Decision button the read-only console no longer has (walkthrough F3).
  test("a page past the end says so and links back", async ({ authedPage: page }) => {
    await page.goto("/admin/governance?page=999&drawer=closed");
    await expect(page.getByText(/Page 999 is past the end/)).toBeVisible();
    await expect(page.getByText("No governance decision has been recorded yet")).toHaveCount(0);
    await expect(page.getByText(/New Decision/)).toHaveCount(0);
    await page.getByRole("link", { name: "Go to the last page" }).click();
    await expect(page).not.toHaveURL(/page=999/);
    await expect(page.getByText(/^Showing [\d,]+–[\d,]+ of [\d,]+ decisions$/)).toBeVisible();

    // The Replays tab, the same way.
    await page.goto("/admin/governance?tab=replays&page=50");
    await expect(page.getByText(/Page 50 is past the end/)).toBeVisible();
    await expect(page.getByText(/Replay an APPROVAL_THRESHOLD decision/)).toHaveCount(0);
  });

  // More Filters, all at once, typed the way the register shows things: the
  // owner as the User column names them, the action as the Title column words
  // it, part of a rule basis in any case. Each used to need the exact stored
  // value (a principal ID, WORKFLOW_STAGE_APPROVE, the whole basis string), so
  // a reader typing what they saw found nothing (walkthrough, 15 Dec 2026).
  test("More Filters, all at once, take what the register shows", async ({ authedPage: page }) => {
    await page.goto("/admin/governance?drawer=closed");
    await page.getByText("More Filters").click();
    await page.getByLabel("Legal entity").selectOption({ label: "Zoiko Demo UK" });
    await page.getByLabel("Decision owner").fill("svc-workflow");
    await page.getByLabel("Action type").fill("Workflow stage approve");
    await page.getByLabel("Rule basis").fill("e2e_tasks_inbox");
    await page.getByLabel("Decided from").fill("2026-12-01");
    await page.getByLabel("Decided to").fill("2026-12-08");
    await page.getByRole("button", { name: "Apply filters" }).click();

    await expect(page).toHaveURL(/rule_basis=e2e_tasks_inbox/);
    await expect(page.getByText("Showing 1–3 of 3 decisions")).toBeVisible();
    for (const ref of ["GD-2026-0023", "GD-2026-0022", "GD-2026-0021"]) {
      await expect(page.getByRole("link", { name: ref, exact: true })).toBeVisible();
    }
    // Applied: the panel closes and its button counts the six filters.
    await expect(page.locator("#gdl-more-filters")).toBeHidden();
    await expect(page.locator("summary", { hasText: "More Filters" })).toContainText("6");

    // A person by the name the User column shows (admin@ is Lingaraj).
    await page.goto("/admin/governance?drawer=closed&actor=lingaraj&action=data%20access%20exception");
    await expect(page.getByText("Showing 1–1 of 1 decisions")).toBeVisible();
    await expect(page.getByRole("link", { name: "GD-2026-0003", exact: true })).toBeVisible();

    // A From after the To is stopped in the browser, before any query.
    await page.goto("/admin/governance?drawer=closed&from=2026-11-30");
    await page.getByText("More Filters").click();
    await page.getByLabel("Decided to").fill("2026-11-25");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page).not.toHaveURL(/to=2026-11-25/);
    expect(await page.getByLabel("Decided to").evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
  });

  test("no button writes to the ledger: no New Decision, Record Outcome, Replay or Seal", async ({ authedPage: page }) => {
    const writes = /^(New Decision|Record Outcome|Record Follow-up|Replay|Seal Package)$/;
    await page.goto("/admin/governance");
    await expect(page.getByRole("button", { name: writes })).toHaveCount(0);
    await page.locator("table tbody tr td:first-child a").first().click();
    for (const pane of ["Related decisions", "Evidence"]) {
      await page.locator('nav[aria-label="Detail sections"] a', { hasText: pane }).click();
      await expect(page.getByRole("button", { name: writes })).toHaveCount(0);
    }
    await page.goto("/admin/governance?tab=evidence");
    await expect(page.getByRole("button", { name: writes })).toHaveCount(0);
    await page.goto("/admin/governance?tab=replays");
    await expect(page.getByRole("button", { name: writes })).toHaveCount(0);
  });

  test("evidence: the record re-computes, the chain and the newest package verify, evidence exports", async ({ authedPage: page }) => {
    await page.goto("/admin/governance");
    await page.locator("table tbody tr td:first-child a").first().click();
    await page.locator('nav[aria-label="Detail sections"] a', { hasText: "Evidence" }).click();
    await expect(page.locator("aside").getByText("Re-computes")).toBeVisible();

    await page.goto("/admin/governance?tab=evidence");
    await page.getByRole("button", { name: "Verify Chain" }).click();
    await page.locator("dialog[open] button[type='submit']").click();
    await expect(page.locator("dialog[open]").getByText(/The ledger is intact/)).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press("Escape");

    const verifyPackage = page.getByRole("button", { name: "Verify Package" }).first();
    if (await verifyPackage.count()) {
      await verifyPackage.click();
      await page.locator("dialog[open] button[type='submit']").click();
      await expect(page.locator("dialog[open]").getByText(/verifies: decisions 1–/)).toBeVisible({ timeout: 60_000 });
      await page.keyboard.press("Escape");
    }

    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Export Evidence" }).click();
    expect((await download).suggestedFilename()).toMatch(/governance-evidence-.*\.json/);
  });

  test("replays tab and the register CSV export", async ({ authedPage: page }) => {
    await page.goto("/admin/governance?tab=replays");
    await expect(page.getByRole("link", { name: /Show mismatches only|show all/ })).toBeVisible();
    await page.goto("/admin/governance");
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Export", exact: true }).click();
    expect((await download).suggestedFilename()).toMatch(/governance-log-.*\.csv/);
  });
});
