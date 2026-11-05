// Browser console errors and failed requests on the Blocks 6-10 pages.
//
// Every page is loaded as a signed-in test tenant. A console error, an
// uncaught page error, or a 4xx/5xx from a Blocks 6-10 read fails the test.
// Failures of services outside Blocks 6-10 that the shell calls (for example
// the notification bell) are recorded as annotations, not hidden.

import { expect, test } from "@playwright/test";
import { liveOnly, signIn } from "./live";

liveOnly();

const PAGES = [
  "/admin/legal", "/admin/commercial-ops", "/admin/purchase-requests", "/admin/tax",
  "/admin/compliance", "/admin/intelligence", "/admin/security", "/admin/integration", "/admin/migrations",
];

/** Requests that belong to the Blocks 6-10 consoles. */
const BLOCKS_6_10_API = /\/api\/v1\/(contracts|clauses|obligations|meetings|corporate-actions|counterparties|resolutions|purchase-|spend-controls|vendor-checks|tax|vat-returns|corporate-tax|withholding|filing-|compliance-status|exception-escalation|intelligence|security|integration)/;

for (const path of PAGES) {
  test(`${path}: no console errors and no failed Blocks 6-10 requests`, async ({ page, context }) => {
    await signIn(context);
    const consoleErrors: string[] = [];
    const failed: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 300)); });
    page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message.slice(0, 300)}`));
    page.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
    // ERR_ABORTED is a request the browser cancelled itself (a superseded RSC
    // fetch on reload, a prefetch); it is recorded, not counted as a failure.
    const aborted: string[] = [];
    page.on("requestfailed", (r) => {
      const line = `network ${r.method()} ${r.url()} ${r.failure()?.errorText ?? ""}`;
      (/ERR_ABORTED/.test(line) ? aborted : failed).push(line);
    });

    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await page.waitForLoadState("networkidle");
    // Re-render once more to catch errors on a second render (hydration, effects).
    await page.reload();
    await page.waitForLoadState("networkidle");

    const blocks = failed.filter((f) => BLOCKS_6_10_API.test(f));
    const other = failed.filter((f) => !BLOCKS_6_10_API.test(f));
    for (const o of [...new Set(other)]) test.info().annotations.push({ type: "non-blocks-request-failure", description: o });
    for (const o of [...new Set(aborted)]) test.info().annotations.push({ type: "aborted-by-browser", description: o });
    // A failed request also logs a console error ("Failed to load resource"); those for
    // non-Blocks services are reported above, not counted twice.
    const ownConsoleErrors = consoleErrors.filter((e) => !/Failed to load resource/.test(e));
    for (const e of consoleErrors.filter((e) => /Failed to load resource/.test(e))) test.info().annotations.push({ type: "resource-error", description: e });

    expect(blocks, `failed Blocks 6-10 requests on ${path}`).toEqual([]);
    expect(ownConsoleErrors, `console errors on ${path}`).toEqual([]);
  });
}
