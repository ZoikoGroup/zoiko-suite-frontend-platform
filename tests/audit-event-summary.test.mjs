// audit-event-store-svc response handling: a failed or malformed read must be
// an error, never an empty log, never a verified chain, never invented figures.
//
// Run: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEventListResponse, parseVerifyResponse } from "../lib/api/audit-event-summary.ts";

test("event list: counts come from the service's own fields", () => {
  const res = parseEventListResponse({
    events: [{ status: "AUTHORIZED" }, { status: "DENIED" }, { status: "ESCALATED" }, { status: "AUTHORIZED" }],
    total: 57,
    hash_chain_valid: true,
  });
  assert.equal(res.ok, true);
  assert.deepEqual(res.summary, {
    totalEvents: 57,
    returnedEvents: 4,
    hashChainVerified: true,
    authorizedCount: 2,
    escalatedCount: 1,
    deniedCount: 1,
  });
  assert.equal("throughputPerMin" in res.summary, false);
});

test("event list: a broken chain is reported as broken", () => {
  const res = parseEventListResponse({ events: [], total: 0, hash_chain_valid: false });
  assert.equal(res.ok, true);
  assert.equal(res.summary.hashChainVerified, false);
});

test("event list: missing hash_chain_valid is an error, not a verified chain", () => {
  const res = parseEventListResponse({ events: [], total: 0 });
  assert.equal(res.ok, false);
});

test("event list: a bare array or null is an error, not an empty log", () => {
  assert.equal(parseEventListResponse([]).ok, false);
  assert.equal(parseEventListResponse(null).ok, false);
  assert.equal(parseEventListResponse({ events: "x", hash_chain_valid: true }).ok, false);
});

test("verify: only an explicit verified:true passes", () => {
  const ok = parseVerifyResponse({ verified: true, checkedEvents: 12, checked_events: 12, timestamp: "2026-10-29T10:00:00Z" });
  assert.deepEqual(ok, { ok: true, verified: true, checkedEvents: 12, timestamp: "2026-10-29T10:00:00Z" });

  const broken = parseVerifyResponse({ verified: false, checked_events: 3, timestamp: "2026-10-29T10:00:00Z" });
  assert.equal(broken.ok, true);
  assert.equal(broken.verified, false);
  assert.equal(broken.checkedEvents, 3);
});

test("verify: no verdict is an error, not a pass", () => {
  // The old client treated anything not explicitly false as intact.
  assert.equal(parseVerifyResponse({}).ok, false);
  assert.equal(parseVerifyResponse({ status: "INGESTED" }).ok, false);
  assert.equal(parseVerifyResponse({ verified: "true", checkedEvents: 1, timestamp: "t" }).ok, false);
  assert.equal(parseVerifyResponse(null).ok, false);
  assert.equal(parseVerifyResponse({ verified: true, timestamp: "t" }).ok, false);
});

// ─── The audit console: per-event integrity, one event, the summary ──────────

import {
  domainOf,
  formatUtc,
  integrityLabel,
  parseEventDetail,
  parseEventPage,
  parseEventsSummary,
} from "../lib/api/audit-event-summary.ts";

const row = (over = {}) => ({
  event_id: "evt-1",
  event_type: "authorization.denied",
  stored_at: "2026-11-28T08:52:02.500083Z",
  source_service: "authorization-svc",
  sequence_number: 7,
  payload: {},
  ...over,
});

test("event page: a valid page carries each event's own integrity status", () => {
  const res = parseEventPage({
    events: [row({ integrity_status: "VERIFIED" }), row({ event_id: "evt-2", integrity_status: "FAILED" }), row({ event_id: "evt-3" })],
    total: 213,
    hash_chain_valid: false,
  });
  assert.equal(res.ok, true);
  assert.equal(res.total, 213);
  assert.equal(res.hashChainValid, false, "the service's page verdict is passed through, never recomputed to true");
  assert.equal(res.events[1].integrity_status, "FAILED");
  assert.equal(res.events[2].integrity_status, undefined, "an event outside the chain has no status, not a made-up one");
});

test("event page: anything that is not the documented shape is an error, not an empty log", () => {
  for (const bad of [null, "x", [], {}, { events: "nope", hash_chain_valid: true }, { events: [{}], hash_chain_valid: true }]) {
    assert.equal(parseEventPage(bad).ok, false, JSON.stringify(bad));
  }
  assert.equal(parseEventPage({ events: [row()], total: 1 }).ok, false, "a missing hash_chain_valid is not a pass");
  assert.equal(
    parseEventPage({ events: [row({ integrity_status: "TOTALLY_FINE" })], hash_chain_valid: true }).ok,
    false,
    "an unknown integrity status is refused rather than displayed",
  );
});

const integrity = (over = {}) => ({
  status: "VERIFIED",
  payload_hash_scheme: "sha256-jsonb-text-v1",
  payload_hash_matches: true,
  previous_link_matches: true,
  predecessor_sequence: 6,
  checked_at: "2026-11-28T10:00:00Z",
  ...over,
});

test("event detail: a legacy event's payload_hash_matches is null, and that is valid", () => {
  const res = parseEventDetail({ ...row(), integrity: integrity({ status: "LINKED_ONLY", payload_hash_matches: null, payload_hash_scheme: undefined }) });
  assert.equal(res.ok, true);
  assert.equal(res.detail.integrity.payload_hash_matches, null);
});

test("event detail: a missing or incomplete integrity result is an error", () => {
  assert.equal(parseEventDetail(row()).ok, false, "no integrity block");
  assert.equal(parseEventDetail({ ...row(), integrity: integrity({ status: "GREAT" }) }).ok, false, "unknown status");
  assert.equal(parseEventDetail({ ...row(), integrity: integrity({ previous_link_matches: undefined }) }).ok, false, "link result absent");
  assert.equal(parseEventDetail({ ...row(), integrity: integrity({ payload_hash_matches: undefined }) }).ok, false, "undefined is not null: the result is incomplete");
  assert.equal(parseEventDetail(null).ok, false);
});

const summary = (over = {}) => ({
  from: "2026-11-14T00:00:00Z",
  to: "2026-11-28T00:00:00Z",
  total: 3,
  first_stored_at: "2026-11-28T07:00:00Z",
  last_stored_at: "2026-11-28T08:00:00Z",
  by_day: [{ date: "2026-11-28", count: 3 }],
  by_source_service: [{ source_service: "authorization-svc", count: 3 }],
  by_event_type: [{ event_type: "authorization.denied", count: 3 }],
  integrity: { checked: 3, verified: 3, linked_only: 0, failed: 0, truncated: false },
  ...over,
});

test("summary: a valid body passes through unchanged", () => {
  const res = parseEventsSummary(summary());
  assert.equal(res.ok, true);
  assert.equal(res.summary.integrity.verified, 3);
});

test("summary: a malformed body is an error, never zeroed figures", () => {
  assert.equal(parseEventsSummary(null).ok, false);
  assert.equal(parseEventsSummary({}).ok, false);
  assert.equal(parseEventsSummary(summary({ by_day: undefined })).ok, false);
  assert.equal(parseEventsSummary(summary({ by_day: [{ date: "2026-11-28" }] })).ok, false);
  assert.equal(parseEventsSummary(summary({ integrity: { checked: 1 } })).ok, false, "a partial integrity block is not read as all-clear");
  assert.equal(parseEventsSummary(summary({ integrity: undefined })).ok, false);
});

test("domainOf: the payload's own domain, else the event type's first segment; never invented", () => {
  assert.equal(domainOf({ event_type: "authorization.denied" }), "Authorization");
  assert.equal(domainOf({ event_type: "iam.policy_set.published" }), "Iam");
  assert.equal(domainOf({ event_type: "x.y", domain: "tax" }), "Tax");
  assert.equal(domainOf({ event_type: "legal-hold.applied" }), "Legal hold");
  assert.equal(domainOf({ event_type: "" }), "—");
});

test("formatUtc: always UTC, never the reader's zone; unreadable input is a dash", () => {
  assert.equal(formatUtc("2026-11-28T08:52:02.500083Z", false), "08:52:02 UTC");
  assert.equal(formatUtc("2026-11-28T23:59:59Z"), "28 Nov 2026, 23:59:59 UTC");
  assert.equal(formatUtc("2026-11-28T23:30:00-05:00", false), "04:30:00 UTC", "an offset is converted, not displayed as local time");
  assert.equal(formatUtc(null), "—");
  assert.equal(formatUtc("not a date"), "—");
});

test("integrityLabel: LINKED_ONLY is not called Verified, and not a failure; no status claims nothing", () => {
  assert.equal(integrityLabel("VERIFIED").label, "Verified");
  assert.equal(integrityLabel("LINKED_ONLY").label, "Linked only");
  assert.match(integrityLabel("LINKED_ONLY").detail, /not a failure/);
  assert.equal(integrityLabel("FAILED").label, "Failed");
  assert.equal(integrityLabel(undefined).label, "Not chained");
});
