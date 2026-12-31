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

// Document Vault and Retention & Holds moved to "Legal & Records" in c8128a5, to match
// the Legal / Corporate / Commercial console designs. Evidence & Audit keeps the other two.
const EVIDENCE_PAGES = ["/admin/evidence", "/admin/audit-events"];
const RECORDS_PAGES = ["/admin/documents", "/admin/retention"];
const evidenceGroup = () => slice('title: "Evidence & Audit"', 'title: "Finance & Treasury"');
const recordsGroup = () => slice('title: "Legal & Records"', "\n  },");

test("the Evidence & Audit group holds Evidence and the Audit Event Store", () => {
  assert.deepEqual(hrefsOf(evidenceGroup()), EVIDENCE_PAGES);
});

test("Document Vault and Retention & Holds sit under Legal & Records", () => {
  const group = hrefsOf(recordsGroup());
  for (const h of RECORDS_PAGES) assert.ok(group.includes(h), `${h} missing from Legal & Records`);
});

test("none of those pages is repeated under another group", () => {
  const others = navText.replace(evidenceGroup(), "").replace(recordsGroup(), "");
  for (const h of [...EVIDENCE_PAGES, ...RECORDS_PAGES]) {
    assert.ok(!hrefsOf(others).includes(h), `${h} also appears outside its group`);
  }
});

test("no domain claims a page is missing when it exists", () => {
  // A `gap` sentence names pages that do not exist; a stale one misleads readers.
  assert.ok(!/Policies, jurisdictions, obligations/.test(domainsText), "stale governance gap text");
  assert.ok(!/Identity, tenants, access control, secrets/.test(domainsText), "stale identity gap text");
});
