// Evidence export parsers and the approval rules the console offers. A malformed
// body must be an error, never an empty list, and the requester must never be
// offered the approve step for their own export.
//
// Run: node --test tests/export-summary.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canRedact,
  explainExportError,
  exportStatusLabel,
  exportStatusTone,
  ifMatchOf,
  nextStep,
  parseArchiveList,
  parseExport,
  parseExportList,
  parseRedaction,
  parseRedactionList,
  summariseExports,
} from "../lib/api/export-summary.ts";

const ME = "p-me";
const OTHER = "p-other";

const exp = (over = {}) => ({
  export_id: "x1",
  tenant_id: "t",
  legal_entity_id: "e",
  archive_id: "a1",
  purpose: "Regulator request",
  status: "REQUESTED",
  version: 1,
  requested_by_principal_id: ME,
  created_at: "2026-12-01T10:00:00Z",
  ...over,
});

test("the service's {data} wrapper parses; omitted optionals are fine", () => {
  const r = parseExportList({ data: [exp(), exp({ export_id: "x2", status: "SEALED", seal_digest: "abc", approved_by_principal_id: OTHER })], count: 2, limit: 50, offset: 0 });
  assert.equal(r.ok, true);
  assert.equal(r.value.length, 2);
  assert.equal(r.value[0].approved_by_principal_id, undefined);
  assert.equal(r.value[1].seal_digest, "abc");
});

test("an empty list is real, but a bare array or odd shape is refused", () => {
  assert.deepEqual(parseExportList({ data: [], count: 0 }), { ok: true, value: [] });
  assert.equal(parseExportList([]).ok, false);
  assert.equal(parseExportList(null).ok, false);
  assert.equal(parseExportList({ data: [exp({ status: "WEIRD" })] }).ok, false);
  assert.equal(parseExportList({ data: [exp({ version: "1" })] }).ok, false);
  assert.equal(parseExport("nope").ok, false);
});

test("archives parse from a bare array", () => {
  const a = { archive_id: "a1", from_sequence: 1, to_sequence: 9, event_count: 9, archive_digest: "d", created_by_principal_id: "p", created_at: "2026-12-01T10:00:00Z" };
  assert.equal(parseArchiveList([a]).ok, true);
  assert.deepEqual(parseArchiveList([]), { ok: true, value: [] });
  assert.equal(parseArchiveList({ data: [a] }).ok, false);
  assert.equal(parseArchiveList([{ ...a, event_count: "9" }]).ok, false);
});

test("the requester is never allowed to approve their own export", () => {
  const own = nextStep(exp(), ME);
  assert.equal(own.next, "approve");
  assert.equal(own.allowed, false);
  assert.match(own.say, /different person/);

  const theirs = nextStep(exp(), OTHER);
  assert.equal(theirs.next, "approve");
  assert.equal(theirs.allowed, true);
});

test("each state offers exactly the next step, and revoke only once sealed", () => {
  assert.equal(nextStep(exp({ status: "APPROVED" }), ME).next, "build");
  assert.equal(nextStep(exp({ status: "BUILDING" }), ME).next, null);
  assert.equal(nextStep(exp({ status: "VALIDATING" }), ME).next, "seal");
  assert.equal(nextStep(exp({ status: "SEALED" }), ME).next, "deliver");
  assert.equal(nextStep(exp({ status: "DELIVERED" }), ME).next, null);
  for (const s of ["REQUESTED", "APPROVED", "BUILDING", "VALIDATING", "REVOKED", "FAILED"]) assert.equal(nextStep(exp({ status: s }), ME).canRevoke, false, s);
  for (const s of ["SEALED", "DELIVERED"]) assert.equal(nextStep(exp({ status: s }), ME).canRevoke, true, s);
  assert.equal(nextStep(exp({ status: "REVOKED" }), ME).next, null);
  assert.equal(nextStep(exp({ status: "FAILED" }), ME).next, null);
});

test("summary counts only the rows given", () => {
  const s = summariseExports([
    exp(), exp({ status: "REQUESTED" }), exp({ status: "APPROVED" }), exp({ status: "VALIDATING" }),
    exp({ status: "SEALED" }), exp({ status: "DELIVERED" }), exp({ status: "REVOKED" }), exp({ status: "FAILED" }),
  ]);
  assert.deepEqual(s, { total: 8, awaiting_approval: 2, in_progress: 2, sealed: 1, delivered: 1, revoked: 1, failed: 1 });
  assert.equal(summariseExports([]).total, 0);
});

test("labels, tones, ETag and explanations", () => {
  assert.equal(exportStatusLabel("REQUESTED"), "Awaiting approval");
  assert.equal(exportStatusLabel("NEW_STATE"), "New_state");
  assert.equal(exportStatusTone("SEALED"), "success");
  assert.equal(exportStatusTone("FAILED"), "danger");
  assert.equal(ifMatchOf(3), '"3"');
  assert.match(explainExportError("SELF_APPROVAL_FORBIDDEN approver must differ"), /different person/);
  assert.match(explainExportError("HTTP 412 precondition failed"), /Reload/);
  assert.equal(explainExportError("something odd"), "something odd");
});

test("redaction is open only before the seal", () => {
  for (const s of ["REQUESTED", "APPROVED", "VALIDATING"]) assert.equal(canRedact(s), true, s);
  for (const s of ["BUILDING", "SEALED", "DELIVERED", "REVOKED", "FAILED"]) assert.equal(canRedact(s), false, s);
});

test("the redaction log reads null as none, and refuses odd shapes", () => {
  const d = { decision_id: "d1", export_id: "x1", field_or_scope: "actor emails", reason: "personal data", decided_by_principal_id: "p", decided_at: "2026-12-01T10:00:00Z" };
  assert.deepEqual(parseRedactionList({ data: null, count: 0 }), { ok: true, value: [] });
  assert.deepEqual(parseRedactionList({ data: [], count: 0 }), { ok: true, value: [] });
  assert.equal(parseRedactionList({ data: [d], count: 1 }).value.length, 1);
  assert.equal(parseRedactionList([]).ok, false);
  assert.equal(parseRedactionList({}).ok, false);
  assert.equal(parseRedactionList({ data: [{ ...d, reason: 3 }] }).ok, false);
  assert.equal(parseRedaction(d).ok, true);
  assert.equal(parseRedaction(null).ok, false);
});
