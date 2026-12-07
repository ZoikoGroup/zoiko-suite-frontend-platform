import { createHash } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { passCodeStep } from "./totp";

// Roles & Access (/admin/access-control), live: every read, figure, link,
// filter, export and command of the page against the real services. Signs in
// through the console's own login as admin@ (role manager on entity 2222),
// legal.counsel@ (the named reviewer of the open review items) and
// hr.director@ (no access grants). Writes create RA_E2E_* roles only, and
// retire them at the end.

const PAGE = "/admin/access-control";
// From the config (set once per run): a worker restarted after a failure must
// keep looking for the same RA_E2E roles.
const STAMP = (process.env.RA_E2E_STAMP ?? Date.now().toString(36)).toUpperCase();
const BLANK = `RA E2E ${STAMP}`;
const BLANK_CODE = `RA_E2E_${STAMP}`;
const RENAMED = `RA E2E ${STAMP} renamed`;
const TEMPLATED = `RA E2E template ${STAMP}`;

const USERS = {
  admin: ["admin@zoikosuite.com", "Zoiko@Governance1"],
  counsel: ["legal.counsel@zoikosuite.com", "Zoiko@Legal2026!"],
  hr: ["hr.director@zoikosuite.com", "Zoiko@People2026!"],
} as const;

// Ordered (later tests use the role an earlier one creates), but a failure does
// not stop the rest: one run reports every feature.
test.describe.configure({ mode: "default" });

async function signIn(page: Page, who: keyof typeof USERS) {
  const [email, password] = USERS[who];
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click('button[type="submit"]');
  await passCodeStep(page, email);
  await page.waitForURL(/\/admin(\/|\?|$)/, { timeout: 90_000, waitUntil: "commit" });
}

async function open(page: Page, query = "") {
  await page.goto(`${PAGE}${query}`, { waitUntil: "networkidle" });
  await expect(page.getByTestId("ra-page")).toBeVisible();
}

/** The big number on a KPI card. */
async function kpi(page: Page, key: string): Promise<number> {
  const t = (await page.getByTestId(`ra-kpi-${key}`).locator("p").first().innerText()).replace(/,/g, "").trim();
  expect(t, `KPI ${key} is readable`).not.toBe("—");
  return Number(t);
}

/** "11–20 of 116 roles" → { from: 11, to: 20, total: 116 }; empty register → total 0. */
async function showing(page: Page) {
  if (await page.getByTestId("ra-empty").isVisible().catch(() => false)) return { from: 0, to: 0, total: 0 };
  const t = (await page.getByTestId("ra-showing").innerText()).replace(/,/g, "");
  const m = t.match(/(\d+)–(\d+) of (\d+)/);
  expect(m, t).not.toBeNull();
  return { from: Number(m![1]), to: Number(m![2]), total: Number(m![3]) };
}

async function waitUrl(page: Page, re: RegExp) {
  await page.waitForURL(re, { timeout: 60_000 });
  await page.waitForLoadState("networkidle");
}

function dialog(page: Page): Locator {
  return page.locator("dialog[open]");
}

async function closeResult(page: Page) {
  await dialog(page).getByRole("button", { name: "Close" }).first().click();
  await page.waitForLoadState("networkidle");
}

async function csv(page: Page, query: string): Promise<string[][]> {
  const res = await page.request.get(`/admin/access-control/export${query}`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/csv");
  return parseCsv(await res.text());
}

/** RFC 4180: quoted fields, doubled quotes, empty trailing fields kept. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\r" && text[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** The number at the end of a legend row: "Policy-aligned 1,002" → 1002. */
function trailingNumber(t: string): number {
  return Number((t.replace(/,/g, "").match(/(\d+)\s*$/) ?? [0, NaN])[1]);
}

/** Open the RA_E2E role created by this run in the details card. */
/**
 * Three throwaway people (ids derived from the run's stamp, so a restarted
 * worker finds the same ones) who hold this run's blank role. The access
 * review of that role then has three items for legal.counsel@ to decide, and
 * a REVOKE decision only ever removes a grant this run made.
 */
const REVIEW_SUBJECTS = [0, 1, 2].map((i) => {
  const h = createHash("sha256").update(`ra-e2e-${STAMP}-${i}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
});

/** Grant this run's blank role to `subject` on the Authorization console's Grant role dialog. */
async function grantBlankRole(page: Page, subject: string) {
  await page.goto(`/admin/authorization?tab=grants&q=${subject}`, { waitUntil: "networkidle" });
  if ((await page.locator("table a").count()) > 0) return; // granted by an earlier attempt of this run
  await page.getByRole("button", { name: "Grant role", exact: true }).first().click();
  const d = dialog(page);
  await d.locator("#principal_id").fill(subject);
  const roleId = await d.locator("#role_id option", { hasText: `${BLANK_CODE} —` }).first().getAttribute("value");
  expect(roleId, `${BLANK_CODE} is offered by the Grant role dialog`).toMatch(/^[0-9a-f-]{36}$/);
  await d.locator("#role_id").selectOption(roleId!);
  // The role is company-scoped: the grant names the demo entity the review covers.
  await d.locator("#scope").selectOption("entity");
  await d.locator("#legal_entity_id").fill("22222222-2222-2222-2222-222222222222");
  await d.locator('button[type="submit"]').click();
  await expect(d.locator("p", { hasText: /^(Done|Submitted for approval)$/ }), await d.innerText()).toBeVisible({ timeout: 60_000 });
  await d.getByRole("button", { name: "Close" }).first().click();
}

/** Revoke whatever grant `subject` still holds (clean-up). */
async function revokeGrantsOf(page: Page, subject: string) {
  await page.goto(`/admin/authorization?tab=grants&q=${subject}`, { waitUntil: "networkidle" });
  const link = await page.locator("table a").first().getAttribute("href").catch(() => null);
  if (!link) return;
  const id = new URL(link, "http://x").searchParams.get("id");
  await page.goto(`/admin/authorization?tab=grants&q=${subject}&id=${id}`, { waitUntil: "networkidle" });
  const aside = page.locator("aside").filter({ has: page.locator("p", { hasText: "Grant details" }) }).first();
  const revoke = aside.getByRole("button", { name: "Revoke", exact: true });
  if ((await revoke.count()) === 0) return; // already revoked by the review
  await revoke.first().click();
  const d = dialog(page);
  const codes = await d.locator("#reason_code option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
  await d.locator("#reason_code").selectOption(codes[0]);
  if (await d.locator("#reason_note").count()) await d.locator("#reason_note").fill("RA e2e clean-up");
  await d.locator('button[type="submit"]').click();
  await expect(async () => {
    const gone = (await d.count()) === 0;
    const done = (await d.locator("p", { hasText: /^Done$/ }).count()) > 0;
    expect(gone || done).toBe(true);
  }).toPass({ timeout: 60_000 });
}

async function openTestRole(page: Page, search = BLANK_CODE) {
  await open(page, `?q=${encodeURIComponent(search)}`);
  const row = page.getByTestId("ra-row").filter({ hasText: search }).first();
  await row.click();
  // The first row is selected by default, so wait for the click's own ?id= too.
  await page.waitForURL(/[?&]id=/, { timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("ra-drawer")).toContainText(search);
}

test("header, KPIs and panels read live, with nothing missing", async ({ page }) => {
  await signIn(page, "admin");
  await open(page);

  await expect(page.getByTestId("ra-page").getByText("Identity, Scope & Foundation")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Roles & Access" })).toBeVisible();
  await expect(page.getByTestId("ra-scope")).toHaveText(/Live · tenant role catalogue/i);
  await expect(page.getByTestId("ra-problems"), "every source was readable").toHaveCount(0);
  for (const b of ["ra-export", "ra-reviews", "ra-propose"]) await expect(page.getByTestId(b)).toBeVisible();

  const live = await kpi(page, "assignments");
  const privileged = await kpi(page, "privileged");
  const sod = await kpi(page, "sod");
  await kpi(page, "roles");
  await kpi(page, "reviews");

  // Posture: the donut covers exactly the live grants.
  const legend = await Promise.all(["aligned", "review", "excess"].map(async (k) => trailingNumber(await page.getByTestId(`ra-posture-${k}`).innerText())));
  expect(legend.reduce((a, b) => a + b, 0), "posture legend sums to live grants").toBe(live);
  await expect(page.getByTestId("ra-posture")).toContainText(`${live.toLocaleString()} live assignments`);

  // Conflicts: one row per duty pair somebody holds both halves of.
  const conflictRows = page.getByTestId("ra-conflicts").locator("li");
  if (sod > 0) await expect(conflictRows).toHaveCount(sod);
  else await expect(page.getByTestId("ra-conflicts")).toContainText("Nobody holds both halves");

  // Tabs carry the counts the KPIs and panels use.
  await expect(page.getByTestId("ra-tab-privileged")).toHaveText(`Privileged access (${privileged})`);
  const awaiting = Number((await page.getByTestId("ra-tab-reviews").innerText()).replace(/\D/g, ""));
  if (awaiting > 0) await expect(page.getByTestId("ra-certification")).toContainText(String(awaiting));

  // Fit at the mock's width: nothing scrolls sideways.
  const overflow = await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="ra-page"] table')].filter((t) => t.scrollWidth > t.clientWidth + 1).length,
  );
  expect(overflow).toBe(0);
});

test("every KPI and posture link opens exactly the rows it counts", async ({ page }) => {
  await signIn(page, "admin");
  await open(page);
  const live = await kpi(page, "assignments");
  const privileged = await kpi(page, "privileged");
  const reviewsDue = await kpi(page, "reviews");
  const roles = await kpi(page, "roles");
  const retired = Number(((await page.getByTestId("ra-kpi-roles").innerText()).match(/(\d+) retired/) ?? [0, 0])[1]);

  // Active roles + retired = the whole catalog.
  await page.getByTestId("ra-kpi-roles").click();
  await waitUrl(page, /access-control/);
  expect((await showing(page)).total).toBe(roles + retired);

  // Posture legend rows filter the assignments to that posture.
  await open(page);
  for (const k of ["aligned", "review", "excess"] as const) {
    const n = trailingNumber(await page.getByTestId(`ra-posture-${k}`).innerText());
    await page.getByTestId(`ra-posture-${k}`).click();
    await waitUrl(page, new RegExp(`posture=${k}`));
    expect((await showing(page)).total, `posture ${k}`).toBe(n);
    await open(page);
  }

  // Live grants and privileged grants, counted from the exported rows.
  const LIVE = ["Active", "Ending soon", "Holder inactive"];
  const all = await csv(page, "?tab=assignments");
  expect(all.slice(1).filter((r) => r[9] !== "").length, "assignments with a posture are the live ones").toBe(live);
  const priv = await csv(page, "?tab=privileged");
  expect(priv.slice(1).filter((r) => LIVE.includes(r[8])).length).toBe(privileged);
  await page.getByTestId("ra-kpi-privileged").click();
  await waitUrl(page, /tab=privileged/);
  expect((await showing(page)).total).toBe(priv.length - 1);

  // Reviews due opens the due items.
  await open(page);
  await page.getByTestId("ra-kpi-reviews").click();
  await waitUrl(page, /tab=reviews.*state=due|state=due.*tab=reviews/);
  expect((await showing(page)).total).toBe(reviewsDue);

  // The SoD card opens the conflict register.
  await open(page);
  await expect(page.getByTestId("ra-kpi-sod")).toHaveAttribute("href", "/admin/authorization?tab=sod");
});

test("tabs, search, filters, Filters popover and pager", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await signIn(page, "admin");
  await open(page);

  // Every tab opens and lists rows (or says why not).
  for (const [tab, rowId] of [
    ["matrix", "ra-matrix-row"],
    ["assignments", "ra-assignment-row"],
    ["privileged", "ra-assignment-row"],
    ["reviews", "ra-review-row"],
    ["roles", "ra-row"],
  ] as const) {
    await page.getByTestId(`ra-tab-${tab}`).click();
    await waitUrl(page, tab === "roles" ? /access-control(\?|$)/ : new RegExp(`tab=${tab}`));
    await expect(page.getByTestId(`ra-tab-${tab}`)).toHaveAttribute("aria-current", "page");
    const rows = await page.getByTestId(rowId).count();
    if (rows === 0) await expect(page.getByTestId("ra-empty")).toBeVisible();
    else expect(rows).toBeLessThanOrEqual(10);
  }

  // Search.
  // A role-code fragment: the search also matches permissions, owners and scope,
  // so a plain word can match a role by what it grants.
  await page.getByTestId("ra-search").fill("AUD_TR_");
  await page.getByTestId("ra-search").press("Enter");
  await waitUrl(page, /q=AUD_TR_/);
  const found = await page.getByTestId("ra-row").allInnerTexts();
  expect(found.length).toBeGreaterThan(0);
  for (const r of found) expect(r).toContain("AUD_TR_");

  // Risk filter.
  await open(page);
  await page.getByLabel("Risk level").selectOption("critical");
  await waitUrl(page, /risk=critical/);
  for (const r of await page.getByTestId("ra-row").allInnerTexts()) expect(r).toContain("Critical");

  // State filter.
  await open(page);
  await page.getByLabel("State").selectOption("sod");
  await waitUrl(page, /state=sod/);
  for (const r of await page.getByTestId("ra-row").allInnerTexts()) expect(r).toContain("SoD warning");

  // Entity filter: roles held in that entity.
  await open(page);
  const entity = page.getByLabel("Legal entity");
  const value = "22222222-2222-2222-2222-222222222222";
  await entity.selectOption(value);
  await waitUrl(page, new RegExp(`entity=${value}`));
  expect(await page.getByTestId("ra-row").count()).toBeGreaterThan(0);

  // Filters popover: role type, with its count badge.
  await open(page);
  await page.getByTestId("ra-filters").click();
  await page.locator('select[name="type"]').selectOption("Protected");
  await waitUrl(page, /type=Protected/);
  await expect(page.getByTestId("ra-filters")).toContainText("1");
  for (const r of await page.getByTestId("ra-row").allInnerTexts()) expect(r).toContain("Protected");

  // Clear all.
  await page.getByTestId("ra-filters").click();
  await page.getByRole("link", { name: "Clear all" }).click();
  await waitUrl(page, /access-control(\?id=[^&]+)?$/);
  const all = await showing(page);
  expect(all.from).toBe(1);

  // Pager.
  if (all.total > 10) {
    await page.getByRole("link", { name: "Next page" }).click();
    await waitUrl(page, /page=2/);
    expect(await showing(page)).toMatchObject({ from: 11, total: all.total });
    await page.getByRole("link", { name: "Previous page" }).click();
    // The URL drops ?page=2; a plain "access-control?" pattern matched before it did.
    await page.waitForURL((u) => !u.searchParams.has("page"), { timeout: 60_000 });
    await page.waitForLoadState("networkidle");
    expect((await showing(page)).from).toBe(1);
  }
  expect(errors).toEqual([]);
});

test("role details: selection, four panes, close, View matrix and the row menu", async ({ page }) => {
  await signIn(page, "admin");
  await open(page);

  // The first row is selected by default; clicking another selects it.
  const second = page.getByTestId("ra-row").nth(1);
  const name = (await second.locator("td").first().locator("a").innerText()).trim();
  await second.click();
  await waitUrl(page, /id=/);
  const drawer = page.getByTestId("ra-drawer");
  await expect(drawer).toContainText(name);
  await expect(page.getByTestId("ra-row").nth(1)).toHaveAttribute("aria-selected", "true");

  // Overview: six facts and the capability boundary.
  for (const fact of ["Effective scope", "Role owner", "Assigned subjects", "Risk classification", "Approval model", "Policy version"]) {
    await expect(drawer.getByText(fact, { exact: true })).toBeVisible();
  }
  await expect(drawer).toContainText("Capability boundary");

  // Permissions, Assignments, Audit.
  await page.getByTestId("ra-pane-permissions").click();
  await waitUrl(page, /pane=permissions/);
  await expect(drawer).toContainText("Permission sets");
  await page.getByTestId("ra-pane-assignments").click();
  await waitUrl(page, /pane=assignments/);
  await expect(drawer).toContainText("Grant or revoke on Authorization");
  await page.getByTestId("ra-pane-audit").click();
  await waitUrl(page, /pane=audit/);
  await expect(drawer.locator("ol li").first()).toBeVisible();

  // View matrix narrows the matrix to this role.
  await page.getByTestId("ra-view-matrix").click();
  await waitUrl(page, /tab=matrix/);
  expect(page.url()).toContain("role=");
  const matrixRows = page.getByTestId("ra-matrix-row");
  if ((await matrixRows.count()) > 0) for (const r of await matrixRows.allInnerTexts()) expect(r).toContain(name);

  // Close.
  await open(page);
  await page.getByRole("link", { name: "Close details" }).click();
  await waitUrl(page, /id=none/);
  await expect(page.getByTestId("ra-drawer")).toHaveCount(0);

  // Row menu: details, audit history, copy ID.
  await open(page);
  await page.getByTestId("ra-row").first().getByRole("button", { name: /Actions for/ }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "View details" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Copy ID" })).toBeVisible();
  await menu.getByRole("menuitem", { name: "Audit history" }).click();
  await waitUrl(page, /pane=audit/);
});

test("Export register gives each tab's rows as CSV", async ({ page }) => {
  await signIn(page, "admin");
  for (const tab of ["", "matrix", "assignments", "privileged", "reviews"]) {
    await open(page, tab ? `?tab=${tab}` : "");
    const { total } = await showing(page);
    const href = await page.getByTestId("ra-export").getAttribute("href");
    expect(href).toContain("/admin/access-control/export");
    const rows = await csv(page, href!.replace("/admin/access-control/export", ""));
    expect(rows.length - 1, `${tab || "roles"} CSV rows`).toBe(total);
  }
  // Filters carry into the file.
  await open(page, "?risk=critical");
  const { total } = await showing(page);
  const rows = await csv(page, "?risk=critical");
  expect(rows.length - 1).toBe(total);
  for (const r of rows.slice(1)) expect(r[7]).toBe("Critical");
});

test("Propose new role: a blank role with two permissions", async ({ page }) => {
  await signIn(page, "admin");
  await open(page);
  await page.getByTestId("ra-propose").click();
  const d = dialog(page);
  await d.locator("#ra-name").fill(BLANK);
  await d.locator("#ra-code").fill(BLANK_CODE);
  const search = d.getByLabel("Search permissions");
  await search.fill("audit_evidence.read");
  await d.locator("label", { hasText: "audit_evidence.read" }).locator("input[type=checkbox]").check();
  await search.fill("audit_evidence.export");
  await d.locator("label", { hasText: "audit_evidence.export" }).locator("input[type=checkbox]").check();
  await expect(d).toContainText("2 selected · 1 high-risk");
  await d.getByRole("button", { name: "Create role" }).click();
  await expect(d).toContainText("is defined with 2 permissions", { timeout: 60_000 });
  await closeResult(page);

  await openTestRole(page);
  const drawer = page.getByTestId("ra-drawer");
  await expect(drawer).toContainText("High"); // audit_evidence.export is HIGH
  await expect(drawer).toContainText("Independent approver");
  await page.getByTestId("ra-pane-permissions").click();
  await waitUrl(page, /pane=permissions/);
  await expect(drawer).toContainText("audit_evidence.read");
  await expect(drawer).toContainText("audit_evidence.export");
  await expect(drawer).toContainText("CORE");

  // The same form submitted twice creates nothing twice (a closed form gets a new key, so check the name is unique).
  await open(page, `?q=${BLANK_CODE}`);
  await expect(page.getByTestId("ra-row")).toHaveCount(1);
});

test("Propose new role: from a ZoikoSuite template", async ({ page }) => {
  await signIn(page, "admin");
  await open(page);
  await page.getByTestId("ra-propose").click();
  const d = dialog(page);
  await d.getByText("A ZoikoSuite template").click();
  const template = d.locator("#ra-template");
  const first = await template.locator("option").first().innerText();
  await d.locator("#ra-name").fill(TEMPLATED);
  await d.getByRole("button", { name: "Create role" }).click();
  await expect(d).toContainText("is ready, with the template's", { timeout: 60_000 });
  await closeResult(page);

  await open(page, `?q=${encodeURIComponent(TEMPLATED)}`);
  const row = page.getByTestId("ra-row").filter({ hasText: TEMPLATED });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("System");
  await row.click();
  await page.getByTestId("ra-pane-permissions").click();
  await expect(page.getByTestId("ra-drawer")).toContainText("template");
  expect(first.length).toBeGreaterThan(0);
});

test("Propose change: rename and edit permissions (sent with the version read)", async ({ page }) => {
  await signIn(page, "admin");
  await openTestRole(page);
  await page.getByTestId("ra-change").click();
  const d = dialog(page);
  await d.locator("#ra-cname").fill(RENAMED);
  await d.locator("label", { hasText: "audit_evidence.export" }).locator("input[type=checkbox]").uncheck();
  await d.getByLabel("Search permissions").fill("workpaper.read");
  await d.locator("label", { hasText: "workpaper.read" }).locator("input[type=checkbox]").check();
  await d.getByRole("button", { name: "Save change" }).click();
  await expect(d).toContainText("Saved.", { timeout: 60_000 });
  await expect(d).toContainText(RENAMED);
  await expect(d).toContainText("Export audit evidence");
  await expect(d).toContainText("Read workpaper");
  await closeResult(page);

  await openTestRole(page);
  const drawer = page.getByTestId("ra-drawer");
  await expect(drawer).toContainText(RENAMED);
  await expect(drawer).toContainText("Standard"); // the HIGH permission is gone
  await page.getByTestId("ra-pane-audit").click();
  await expect(drawer).toContainText("Role changed");
});

test("a change made on a stale screen is refused, not overwritten", async ({ browser }) => {
  const a = await browser.newPage();
  const b = await browser.newPage();
  await signIn(a, "admin");
  await signIn(b, "admin");
  await openTestRole(a);
  await openTestRole(b);
  // A opens the form, B saves first.
  await a.getByTestId("ra-change").click();
  await b.getByTestId("ra-change").click();
  await dialog(b).locator("#ra-cname").fill(`${RENAMED} by B`);
  await dialog(b).getByRole("button", { name: "Save change" }).click();
  await expect(dialog(b)).toContainText("Saved.", { timeout: 60_000 });
  await dialog(a).locator("#ra-cname").fill(`${RENAMED} by A`);
  await dialog(a).getByRole("button", { name: "Save change" }).click();
  await expect(dialog(a).getByRole("alert")).toContainText("Someone changed this", { timeout: 60_000 });
  await a.close();
  await b.close();
});

test("Propose change: retire, reactivate, and remove a permission set", async ({ page }) => {
  await signIn(page, "admin");
  await openTestRole(page);
  await page.getByTestId("ra-change").click();
  let d = dialog(page);
  await d.locator('input[name="status"][value="RETIRED"]').check();
  await d.getByRole("button", { name: "Save change" }).click();
  await expect(d).toContainText("Retired: grants nothing now", { timeout: 60_000 });
  await closeResult(page);
  await openTestRole(page);
  await expect(page.getByTestId("ra-drawer")).toContainText("Retired");

  await page.getByTestId("ra-change").click();
  d = dialog(page);
  await d.locator('input[name="status"][value="ACTIVE"]').check();
  await d.getByRole("button", { name: "Save change" }).click();
  await expect(d).toContainText("Active again", { timeout: 60_000 });
  await closeResult(page);

  await openTestRole(page);
  await page.getByTestId("ra-change").click();
  d = dialog(page);
  await d.getByText("Remove this permission set from the role").click();
  await d.getByRole("button", { name: "Save change" }).click();
  await expect(d).toContainText("removed: it grants nothing now", { timeout: 60_000 });
  await closeResult(page);
  await openTestRole(page);
  await expect(page.getByTestId("ra-drawer")).toContainText("No permissions");
});

test("Start a review of one role", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page, "admin");
  // Three people hold the role, so the review has three items to decide.
  for (const subject of REVIEW_SUBJECTS) await grantBlankRole(page, subject);
  await openTestRole(page);
  const id = new URL(page.url()).searchParams.get("id")!;
  await open(page, `?tab=reviews&id=${id}`);
  await page.getByTestId("ra-start-review").click();
  const d = dialog(page);
  await d.locator("#ra-rname").fill(`RA E2E review ${STAMP}`);
  await d.getByText("One role", { exact: true }).click();
  await expect(d.getByLabel("Role to review")).toHaveValue(id);
  await d.locator('select[name="reviewer"]').selectOption("66666666-6666-6666-6666-666666666666");
  await d.locator("#ra-due").fill("2030-12-31");
  await d.getByRole("button", { name: "Start review" }).click();
  await expect(d).toContainText("Review started", { timeout: 60_000 });
  await expect(d).toContainText(`RA E2E review ${STAMP}`);
  await closeResult(page);
});

test("the reviewer decides: keep, escalate and remove", async ({ page }) => {
  await signIn(page, "counsel");
  await open(page, "?tab=reviews");
  // Items still to decide, across all pages (the register shows ten a page).
  const before = (await showing(page)).total;
  test.skip(before < 3 || (await page.getByTestId("ra-decide").count()) < 3, "needs three open items for legal.counsel@");

  const run = async (row: number, value: "KEEP" | "ESCALATE" | "REVOKE", text: RegExp) => {
    await open(page, "?tab=reviews");
    const target = page.getByTestId("ra-review-row").filter({ has: page.getByTestId("ra-decide") }).nth(row);
    await target.getByTestId("ra-decide").click();
    expect(page.url(), "the row behind the button did not navigate").not.toContain("pane=assignments");
    const d = dialog(page);
    await d.locator(`input[value="${value}"]`).check();
    await d.locator('textarea[name="reason"]').fill(`RA E2E ${STAMP}: ${value.toLowerCase()}`);
    await d.getByRole("button", { name: "Record decision" }).click();
    await expect(d).toContainText(text, { timeout: 60_000 });
    await closeResult(page);
  };
  await run(0, "KEEP", /Access kept/);
  await run(0, "REVOKE", /Access removed|Recorded as removed/);
  // Escalating leaves the item open (escalated) for reassignment.
  await open(page, "?tab=reviews&state=open");
  const openBefore = (await showing(page)).total;
  await run(0, "ESCALATE", /Escalated/);
  await open(page, "?tab=reviews&state=open");
  expect((await showing(page)).total).toBe(openBefore - 1);

  await open(page, "?tab=reviews&state=decided");
  const decided = await page.getByTestId("ra-review-row").allInnerTexts();
  expect(decided.some((r) => r.includes("Kept"))).toBe(true);
  expect(decided.some((r) => r.includes("Removed"))).toBe(true);
  // Kept and removed items leave the to-decide list; the escalated one stays.
  await open(page, "?tab=reviews");
  expect((await showing(page)).total).toBe(before - 2);
});

test("nobody is offered a decision on someone else's review item", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, "?tab=reviews");
  const rows = await page.getByTestId("ra-review-row").allInnerTexts();
  const mine = rows.filter((r) => r.includes("You")).length;
  expect(await page.getByTestId("ra-decide").count()).toBe(mine);
});

test("a person without role-management rights sees plain refusals, not errors", async ({ page }) => {
  await signIn(page, "hr");
  await open(page);
  await page.getByTestId("ra-propose").click();
  const d = dialog(page);
  await d.locator("#ra-name").fill(`RA E2E refused ${STAMP}`);
  await d.getByRole("button", { name: "Create role" }).click();
  await expect(d.getByRole("alert")).toContainText(/ROLE_MANAGE|role-management|could not be determined/i, { timeout: 60_000 });
  await d.getByRole("button", { name: "Cancel" }).click();
  await open(page, `?q=${encodeURIComponent(`RA E2E refused ${STAMP}`)}`);
  await expect(page.getByTestId("ra-row")).toHaveCount(0);
});

test("clean-up: the RA_E2E roles of this run are retired", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page, "admin");
  // The grants the review did not remove (kept, escalated) go first.
  for (const subject of REVIEW_SUBJECTS) await revokeGrantsOf(page, subject);
  for (const q of [BLANK_CODE, TEMPLATED]) {
    await open(page, `?q=${encodeURIComponent(q)}`);
    if ((await page.getByTestId("ra-row").filter({ hasText: q }).count()) === 0) continue; // an earlier step did not create it
    await openTestRole(page, q);
    if (await page.getByTestId("ra-drawer").getByText("Retired", { exact: true }).isVisible()) continue;
    await page.getByTestId("ra-change").click();
    const d = dialog(page);
    await d.locator('input[name="status"][value="RETIRED"]').check();
    await d.getByRole("button", { name: "Save change" }).click();
    await expect(d).toContainText("Retired", { timeout: 60_000 });
    await closeResult(page);
  }
});
