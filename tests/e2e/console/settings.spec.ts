import { expect, test, type Page } from "@playwright/test";
import { STAMP, open, signIn } from "./kit";

// Feature Flags & Config (/admin/settings), live against
// configuration-feature-flag-svc (:8086) with identity, tenant, access-control
// and authorization up. Signs in as admin@. Each run registers one feature
// (e2e.flag_<stamp>) and one setting (e2e.limit_<stamp>) in `local` for the
// demo tenant; the service keeps history, so they stay.

// The original forms moved to /admin/settings/tools on 29 Dec 2026 (console v2.0 took /admin/settings).
const PAGE = "/admin/settings/tools";
const FLAG = `e2e.flag_${STAMP.toLowerCase()}`;
const SETTING = `e2e.limit_${STAMP.toLowerCase()}`;

test.describe.configure({ mode: "serial" });

function section(page: Page, title: string) {
  return page.locator("div.mb-6, div.lg\\:col-span-1, div.lg\\:col-span-2").filter({ has: page.getByText(title, { exact: true }) }).first();
}

async function register(page: Page, key: string, kind: "flag" | "setting", valueType?: string) {
  const form = page.getByTestId("register-key");
  await form.locator("#register_key").fill(key);
  await form.locator("#register_kind").selectOption(kind);
  if (valueType) await form.locator("#register_type").selectOption(valueType);
  await form.getByRole("button").last().click();
  return page.getByTestId("register-key-result");
}

test("the page reads both registers live and shows the signed-in session", async ({ page }) => {
  await signIn(page, "admin");
  const body = await open(page, PAGE);
  expect(body).not.toContain("Cannot reach the configuration service");
  expect(body).not.toContain("No active session");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  for (const t of [
    "Features that can be switched on and off",
    "Settings services read at runtime",
    "Register a new feature or setting",
    "Check exactly what a service would see",
    "Current session",
  ]) {
    await expect(page.getByText(t, { exact: true })).toBeVisible();
  }
  await expect(section(page, "Current session")).toContainText("admin@zoikosuite.com");
});

test("registering: a badly formed name is refused, a new feature and a new setting are declared", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);

  const bad = await register(page, "NoDotsHere", "flag");
  await expect(bad).toContainText("Use a dotted lower-case name");

  const flag = await register(page, FLAG, "flag");
  await expect(flag).toContainText(`Registered ${FLAG} as a feature`, { timeout: 60_000 });

  await open(page, PAGE);
  const setting = await register(page, SETTING, "setting", "INTEGER");
  await expect(setting).toContainText(`Registered ${SETTING} as a setting holding integer values`, { timeout: 60_000 });
});

test("a feature is switched on for a share of people, repeated without change, and checked", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  const card = section(page, "Features that can be switched on and off");

  // A share outside 0-100 is refused before anything is sent (the field's own range check).
  await card.locator("#key").fill(FLAG);
  await card.locator("#environment").selectOption("local");
  await card.locator("#flag_scope").selectOption("tenant");
  await card.locator("#rollout_percentage").fill("150");
  await card.locator('input[name="enabled"]').check();
  await card.locator("form").first().getByRole("button").last().click();
  expect(await card.locator("#rollout_percentage").evaluate((el) => (el as HTMLInputElement).validity.rangeOverflow)).toBe(true);
  await expect(card).not.toContainText("Saved.");

  await card.locator("#rollout_percentage").fill("40");
  await card.locator("form").first().getByRole("button").last().click();
  await expect(card).toContainText(`Saved. ${FLAG} is now switched on in local`, { timeout: 60_000 });

  // The register lists it as on for 40%.
  const row = card.locator("tbody tr").filter({ has: page.locator("code", { hasText: FLAG }) });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("On — 40%");
  await expect(row).toContainText("local");

  // Sending the same state again records nothing new.
  await open(page, PAGE);
  await card.locator("#key").fill(FLAG);
  await card.locator("#environment").selectOption("local");
  await card.locator("#flag_scope").selectOption("tenant");
  await card.locator("#rollout_percentage").fill("40");
  await card.locator('input[name="enabled"]').check();
  await card.locator("form").first().getByRole("button").last().click();
  await expect(card).toContainText(`Nothing to change — ${FLAG} was already switched on`, { timeout: 60_000 });

  // The exact-scope check answers for this organisation...
  const lookup = page.locator("form", { has: page.locator('input[name="flag_key"]') });
  await lookup.locator('input[name="flag_key"]').fill(`${FLAG} local this-organisation`);
  await lookup.getByRole("button", { name: "Check this feature" }).click();
  await expect(page.getByText(`${FLAG} is switched on for 40% of people`).first()).toBeVisible({ timeout: 30_000 });

  // ...finds nothing for the environment-wide default it was never written to...
  await lookup.locator('input[name="flag_key"]').fill(`${FLAG} local everyone`);
  await lookup.getByRole("button", { name: "Check this feature" }).click();
  await expect(page.getByText(`Nothing has been recorded for "${FLAG}" in local for everyone in that environment`)).toBeVisible({ timeout: 30_000 });

  // ...and refuses a scope word it does not know.
  await lookup.locator('input[name="flag_key"]').fill(`${FLAG} local someone`);
  await lookup.getByRole("button", { name: "Check this feature" }).click();
  await expect(page.getByText(`"someone" is not a scope this lookup understands`)).toBeVisible({ timeout: 30_000 });
});

test("the row toggle switches the feature off in its own scope", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  const card = section(page, "Features that can be switched on and off");
  const row = card.locator("tbody tr").filter({ has: page.locator("code", { hasText: FLAG }) });
  await row.getByRole("button", { name: `Switch off ${FLAG} in local` }).click();
  await expect(row).toContainText("Off", { timeout: 60_000 });
  await expect(row.getByRole("button", { name: `Switch on ${FLAG} in local` })).toBeVisible();
  // Still one row: the flip stayed in the organisation's scope.
  await open(page, PAGE);
  await expect(card.locator("tbody tr").filter({ has: page.locator("code", { hasText: FLAG }) })).toHaveCount(1);
});

test("an unregistered feature name is refused by the service", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  const card = section(page, "Features that can be switched on and off");
  await card.locator("#key").fill(`e2e.never_registered_${STAMP.toLowerCase()}`);
  await card.locator("#environment").selectOption("local");
  await card.locator("#rollout_percentage").fill("");
  await card.locator("form").first().getByRole("button").last().click();
  await expect(card.locator('[role="status"]').first()).toBeVisible({ timeout: 60_000 });
  await expect(card).not.toContainText("Saved.");
});

test("a setting is given a value, listed, and checked for its exact scope", async ({ page }) => {
  await signIn(page, "admin");
  await open(page, PAGE);
  const card = section(page, "Settings services read at runtime");
  await card.locator("#config_key").fill(SETTING);
  await card.locator("#config_environment").selectOption("local");
  await card.locator("#config_scope").selectOption("tenant");
  await card.locator("#config_value").fill("17");
  await card.locator("form").first().getByRole("button").last().click();
  await expect(card).toContainText(`Saved. ${SETTING} now applies to your organisation in local`, { timeout: 60_000 });

  const row = card.locator("tbody tr").filter({ has: page.locator("code", { hasText: SETTING }) });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("17");

  const lookup = page.locator("form", { has: page.locator('input[name="config_key"]') });
  await lookup.locator('input[name="config_key"]').fill(`${SETTING} local this-organisation`);
  await lookup.getByRole("button", { name: "Check this setting" }).click();
  await expect(lookup.locator("xpath=..")).toContainText("17", { timeout: 30_000 });

  await lookup.locator('input[name="config_key"]').fill(`${SETTING} local everyone`);
  await lookup.getByRole("button", { name: "Check this setting" }).click();
  await expect(page.getByText(`No value is set for "${SETTING}" in local for everyone in that environment`)).toBeVisible({ timeout: 30_000 });
});
