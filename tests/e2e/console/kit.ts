// Shared steps for the console page specs written 7 Dec 2026 (Executive
// Dashboard, Domain Health, Feature Flags & Config, Delegated Authority,
// Search administration, Workflows & Approvals, Evidence Requirements).
// Every spec signs in through the console's own /login form and reads the real
// services: nothing here mocks a response.
import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { passCodeStep } from "./totp";

export const USERS = {
  admin: { email: "admin@zoikosuite.com", password: "Zoiko@Governance1" },
  counsel: { email: "legal.counsel@zoikosuite.com", password: "Zoiko@Legal2026!" },
  cfo: { email: "cfo@zoikosuite.com", password: "Zoiko@Finance2026!" },
  hr: { email: "hr.director@zoikosuite.com", password: "Zoiko@People2026!" },
  // Holds roles at platform scope only, so it is refused operator pages on
  // entity 2222 (gateway diagnostics); its TOTP key is kept by passCodeStep.
  tax: { email: "tax.officer@zoikosuite.com", password: "Zoiko@Tax2026!" },
} as const;

export type Who = keyof typeof USERS;

/** Demo principal ids (seed-demo-principals). */
export const PRINCIPAL = {
  admin: "33333333-3333-3333-3333-333333333333",
  cfo: "55555555-5555-5555-5555-555555555555",
  counsel: "66666666-6666-6666-6666-666666666666",
  hr: "77777777-7777-7777-7777-777777777777",
  tax: "44444444-4444-4444-4444-444444444444",
} as const;

export const TENANT = "11111111-1111-1111-1111-111111111111";
export const ENTITY = "22222222-2222-2222-2222-222222222222";

/** A page that crashed, rather than one that explains a refusal. */
export const PAGE_ERROR = /This page couldn.t load|server error occurred|Application error|Internal Server Error|Unhandled Runtime Error/i;

export async function signIn(page: Page, who: Who = "admin"): Promise<void> {
  const { email, password } = USERS[who];
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click('button[type="submit"]');
  await passCodeStep(page, email);
  await page.waitForURL(/\/admin(\/|\?|$)/, { timeout: 90_000, waitUntil: "commit" });
}

/** A fresh browser context signed in as `who` (for a second person in one test). */
export async function person(browser: Browser, who: Who): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signIn(page, who);
  return page;
}

/** Open a console path and fail on a crashed page. Returns the page text. */
export async function open(page: Page, path: string): Promise<string> {
  await page.goto(path, { waitUntil: "networkidle", timeout: 120_000 });
  const body = await page.locator("body").innerText();
  expect(body, `${path} rendered an error page`).not.toMatch(PAGE_ERROR);
  return body;
}

/** The open <dialog> of an ActionDialog. */
export function dialog(page: Page): Locator {
  return page.locator("dialog[open]");
}

export type Outcome = { kind: "done" | "refused" | "verify"; text: string };

/**
 * Submit the open ActionDialog and read its answer: "Done" / "Submitted for
 * approval", a refusal (role=alert) or a step-up prompt. A dialog that closes
 * itself on success is read as done.
 */
export async function submitDialog(page: Page, submitName?: string | RegExp): Promise<Outcome> {
  const d = dialog(page);
  const submit = submitName ? d.getByRole("button", { name: submitName }).last() : d.locator('button[type="submit"]').last();
  await submit.click();
  const settled = d.locator('[role="alert"], h2:has-text("Verify it\'s you"), p:text-is("Done"), p:text-is("Submitted for approval")');
  await expect(async () => {
    const gone = (await d.count()) === 0;
    const shown = (await settled.count()) > 0;
    expect(gone || shown).toBe(true);
  }).toPass({ timeout: 90_000 });
  if ((await d.count()) === 0) return { kind: "done", text: "" };
  const text = (await d.innerText()).replace(/\s+/g, " ").trim();
  if (/Verify it's you/.test(text)) return { kind: "verify", text };
  if ((await d.locator('[role="alert"]').count()) > 0 && !/\b(Done|Submitted for approval)\b/.test(text)) return { kind: "refused", text };
  return { kind: "done", text };
}

export async function closeDialog(page: Page): Promise<void> {
  const d = dialog(page);
  if ((await d.count()) > 0) await d.getByRole("button", { name: "Close" }).first().click();
  await expect(d).toHaveCount(0);
}

/** Choose the first reason code a dialog offers and add a note when there is a field for one. */
export async function giveReason(d: Locator, note = "console e2e"): Promise<void> {
  const code = d.locator("#reason_code");
  if (await code.count()) {
    const codes = await code.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
    await code.selectOption(codes[0]);
  }
  const reasonNote = d.locator("#reason_note");
  if (await reasonNote.count()) await reasonNote.fill(note);
  const reason = d.locator('textarea[name="reason"]');
  if (await reason.count()) await reason.fill(note);
}

/** Download a CSV link through the signed-in page and parse it (quoted fields, commas, newlines). */
export async function csv(page: Page, href: string): Promise<string[][]> {
  const res = await page.request.get(href);
  expect(res.status(), `${href} answers`).toBe(200);
  const text = (await res.text()).replace(/^﻿/, "");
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
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x !== ""));
}

/** A local datetime-local value `minutes` from now. */
export function localInput(minutes: number): string {
  const d = new Date(Date.now() + minutes * 60_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Run-unique stamp for names this run creates. */
export const STAMP = (process.env.PAGES_E2E_STAMP ?? Date.now().toString(36)).toUpperCase();
