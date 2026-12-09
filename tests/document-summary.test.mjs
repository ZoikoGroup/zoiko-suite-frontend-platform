// Document Vault figures: a malformed summary must be an error, never zeros, and
// the derived numbers must come only from the counts the service returned.
//
// Run: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { countOf, matchesDocument, orderClassifications, parseDocumentsSummary, sensitiveCount, statusLabel } from "../lib/api/document-summary.ts";

const good = () => ({
  total: 12,
  declared: 2,
  unclassified: 5,
  versions_total: 20,
  by_classification: [
    { key: "RESTRICTED", count: 3 },
    { key: "CONFIDENTIAL", count: 4 },
    { key: "INTERNAL", count: 5 },
  ],
  by_status: [{ key: "ACTIVE", count: 12 }],
  last_updated_at: "2026-11-30T12:51:03Z",
});

const doc = (o = {}) => ({
  document_id: "ff925f19-43a5-4db2-b65d-96153c7cf3a6",
  title: "Vendor data-processing addendum",
  classification: "RESTRICTED",
  retention_policy: "DEFAULT",
  ...o,
});

test("a well-formed summary is accepted as is", () => {
  const r = parseDocumentsSummary(good());
  assert.equal(r.ok, true);
  assert.equal(r.summary.total, 12);
});

test("an empty entity is a valid summary of zeros, with empty lists", () => {
  const r = parseDocumentsSummary({ total: 0, declared: 0, unclassified: 0, versions_total: 0, by_classification: [], by_status: [] });
  assert.equal(r.ok, true);
});

test("unknown shapes are refused, never turned into zeros", () => {
  for (const bad of [null, undefined, "x", [], {}, { ...good(), total: "12" }, { ...good(), by_status: null }, { ...good(), by_classification: [{ key: 1, count: 2 }] }, { ...good(), last_updated_at: 5 }]) {
    const r = parseDocumentsSummary(bad);
    assert.equal(r.ok, false, JSON.stringify(bad));
    assert.match(r.error, /unexpected shape/);
  }
});

test("a missing last_updated_at is allowed", () => {
  const { last_updated_at: _omit, ...rest } = good();
  assert.equal(parseDocumentsSummary(rest).ok, true);
});

test("countOf is zero for a classification nobody has", () => {
  assert.equal(countOf(good().by_classification, "PUBLIC"), 0);
  assert.equal(countOf(good().by_classification, "RESTRICTED"), 3);
});

test("sensitive means restricted plus confidential only", () => {
  assert.equal(sensitiveCount(good()), 7);
});

test("status labels read as words", () => {
  assert.equal(statusLabel("ACTIVE"), "Active");
  assert.equal(statusLabel("PURGE_PENDING"), "Purge pending");
});

test("search matches title, id, retention policy and classification", () => {
  assert.ok(matchesDocument(doc(), "addendum"));
  assert.ok(matchesDocument(doc(), "FF925F19"));
  assert.ok(matchesDocument(doc(), "default"));
  assert.ok(matchesDocument(doc(), "restricted"));
  assert.ok(!matchesDocument(doc(), "zzz"));
  assert.ok(matchesDocument(doc(), "   "));
});

test("classifications are ordered least to most sensitive, and an unknown class is kept", () => {
  const ordered = orderClassifications([
    { key: "RESTRICTED", count: 2 },
    { key: "NEW_CLASS", count: 1 },
    { key: "PUBLIC", count: 5 },
    { key: "CONFIDENTIAL", count: 3 },
    { key: "INTERNAL", count: 4 },
  ]).map((c) => c.key);
  assert.deepEqual(ordered, ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED", "NEW_CLASS"]);
  assert.deepEqual(orderClassifications([]), []);
});
