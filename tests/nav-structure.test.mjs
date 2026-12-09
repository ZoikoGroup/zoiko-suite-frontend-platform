// The sidebar and the platform's domain map must only point at pages that exist,
// list each page once, and keep the Evidence & Audit pages together. Read as text
// because lib/constants.ts imports icon components that node cannot load.
//
// Run: node --test tests/nav-structure.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "lib/constants.ts"), "utf8").replace(/\r\n/g, "\n");

const slice = (from, to) => {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, `could not find ${from} .. ${to}`);
  return src.slice(a, b);
};

const hrefsOf = (text) => [...text.matchAll(/href:\s*"(\/admin[^"]*)"/g)].map((m) => m[1]);
const hasPage = (href) => existsSync(join(root, "app", ...href.replace(/^\//, "").split("/"), "page.tsx"));

const navText = slice("const DOMAIN_1_IDENTITY", "export const NAV_SECTIONS") + slice("export const NAV_SECTIONS", "\nexport ");
const domainsText = slice("export const BUSINESS_DOMAINS", "\n];");

test("every sidebar link has a page", () => {
  const missing = [...new Set(hrefsOf(navText))].filter((h) => !hasPage(h));
  assert.deepEqual(missing, [], `sidebar links with no page.tsx: ${missing.join(", ")}`);
});

test("every business-domain destination has a page", () => {
  const missing = [...new Set(hrefsOf(domainsText))].filter((h) => !hasPage(h));
  assert.deepEqual(missing, [], `domain destinations with no page.tsx: ${missing.join(", ")}`);
});

test("the sidebar lists each page once", () => {
  const seen = new Map();
  for (const h of hrefsOf(navText)) seen.set(h, (seen.get(h) ?? 0) + 1);
  const twice = [...seen].filter(([, n]) => n > 1).map(([h]) => h);
  assert.deepEqual(twice, [], `listed more than once: ${twice.join(", ")}`);
});

// The whole domain is one sidebar group on purpose (the designs scatter these pages
// across other groups, which made the domain hard to find and use).
test("the Evidence & Audit group holds all four of its pages", () => {
  const group = slice('title: "Evidence & Audit"', 'title: "Finance & Treasury"');
  assert.deepEqual(hrefsOf(group), ["/admin/evidence", "/admin/audit-events", "/admin/documents", "/admin/retention"]);
});

test("none of those pages is repeated under another group", () => {
  const others = navText.replace(slice('title: "Evidence & Audit"', 'title: "Finance & Treasury"'), "");
  for (const h of ["/admin/evidence", "/admin/audit-events", "/admin/documents", "/admin/retention"]) {
    assert.ok(!hrefsOf(others).includes(h), `${h} also appears outside the Evidence & Audit group`);
  }
});

test("no domain claims a page is missing when it exists", () => {
  // A `gap` sentence names pages that do not exist; a stale one misleads readers.
  assert.ok(!/Policies, jurisdictions, obligations/.test(domainsText), "stale governance gap text");
  assert.ok(!/Identity, tenants, access control, secrets/.test(domainsText), "stale identity gap text");
});
