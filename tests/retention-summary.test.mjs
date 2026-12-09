// Retention & Holds figures: derived only from the rules and holds the service
// returns, and an active hold must never read as "not frozen".
//
// Run: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDays, matchesHold, matchesPolicy, summariseRetention } from "../lib/api/retention-summary.ts";

const hold = (o = {}) => ({
  legal_hold_id: "h1",
  scope_description: "2026 HMRC enquiry",
  custodians_objects: ["finance-team"],
  authority: "HMRC ref 123",
  record_class: "FINANCIAL_LEDGER",
  tenant_id: "t1",
  hold_status: "ACTIVE",
  started_at: "2026-11-01T00:00:00Z",
  created_at: "2026-11-01T00:00:00Z",
  created_by_principal_id: "p1",
  ...o,
});

const rule = (o = {}) => ({
  retention_policy_id: "r1",
  record_class: "FINANCIAL_LEDGER",
  tenant_id: "t1",
  min_retention_days: 2555,
  legal_regulatory_basis: "Companies Act",
  policy_status: "ACTIVE",
  effective_from: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
  created_by_principal_id: "p1",
  ...o,
});

test("empty registers give zeros, not invented figures", () => {
  const s = summariseRetention([], []);
  assert.deepEqual(s.holds, { total: 0, active: 0, released: 0, active_platform_wide: 0, active_all_classes: 0 });
  assert.equal(s.rules.active, 0);
  assert.equal(s.coverage.length, 0);
  assert.equal(s.frozen_rule_classes, 0);
});

test("holds: active and released are counted apart", () => {
  const s = summariseRetention([hold(), hold({ legal_hold_id: "h2", hold_status: "RELEASED" })], []);
  assert.equal(s.holds.total, 2);
  assert.equal(s.holds.active, 1);
  assert.equal(s.holds.released, 1);
});

test("a platform-wide or class-less hold is flagged", () => {
  const s = summariseRetention([hold({ tenant_id: null, record_class: null })], []);
  assert.equal(s.holds.active_platform_wide, 1);
  assert.equal(s.holds.active_all_classes, 1);
});

test("a released hold does not freeze anything", () => {
  const s = summariseRetention([hold({ hold_status: "RELEASED" })], [rule()]);
  assert.equal(s.frozen_rule_classes, 0);
  assert.equal(s.coverage[0].frozen, false);
});

test("an active hold on a class freezes that class's rule", () => {
  const s = summariseRetention([hold()], [rule(), rule({ retention_policy_id: "r2", record_class: "HR_RECORD", min_retention_days: 365 })]);
  assert.equal(s.frozen_rule_classes, 1);
  assert.deepEqual(s.held_classes, ["FINANCIAL_LEDGER"]);
  assert.equal(s.coverage.find((c) => c.record_class === "HR_RECORD").frozen, false);
});

test("a hold with no record class freezes every rule class", () => {
  const s = summariseRetention([hold({ record_class: null })], [rule(), rule({ retention_policy_id: "r2", record_class: "HR_RECORD" })]);
  assert.equal(s.frozen_rule_classes, 2);
});

test("coverage uses active rules only and the longest minimum per class", () => {
  const s = summariseRetention(
    [],
    [
      rule({ min_retention_days: 365 }),
      rule({ retention_policy_id: "r2", min_retention_days: 2555 }),
      rule({ retention_policy_id: "r3", min_retention_days: 9999, policy_status: "SUPERSEDED" }),
    ],
  );
  assert.equal(s.rules.total, 3);
  assert.equal(s.rules.active, 2);
  assert.equal(s.rules.inactive, 1);
  assert.equal(s.coverage.length, 1);
  assert.equal(s.coverage[0].longest_min_days, 2555);
  assert.equal(s.coverage[0].rules, 2);
});

test("coverage is ordered longest retention first", () => {
  const s = summariseRetention([], [rule({ record_class: "B", min_retention_days: 30 }), rule({ retention_policy_id: "r2", record_class: "A", min_retention_days: 3650 })]);
  assert.deepEqual(s.coverage.map((c) => c.record_class), ["A", "B"]);
});

test("formatDays keeps awkward values honest", () => {
  assert.equal(formatDays(30), "30 days");
  assert.equal(formatDays(365), "1 yr");
  assert.equal(formatDays(2555), "7 yrs");
  assert.equal(formatDays(2000), "5.5 yrs");
});

test("search matches matter, authority, class, id and custodians", () => {
  assert.ok(matchesHold(hold(), "hmrc"));
  assert.ok(matchesHold(hold(), "FINANCE-TEAM"));
  assert.ok(matchesHold(hold(), "ledger"));
  assert.ok(!matchesHold(hold(), "zzz"));
  assert.ok(matchesHold(hold(), "  "));
  assert.ok(matchesPolicy(rule(), "companies"));
  assert.ok(!matchesPolicy(rule(), "zzz"));
});
