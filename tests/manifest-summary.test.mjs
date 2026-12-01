// Evidence manifest + workflow history parsers: a malformed body must be an
// error, never an empty list, and counts must come only from the rows given.
//
// Run: node --test tests/manifest-summary.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  countBySource,
  decodeSnapshot,
  parseManifest,
  parseManifestList,
  parseManifestRecords,
  parseVerify,
  parseWorkflowEvents,
  scenarioLabel,
  sourceLabel,
  summariseManifests,
} from "../lib/api/manifest-summary.ts";

const manifest = (over = {}) => ({
  manifest_id: "m1",
  tenant_id: "t",
  legal_entity_id: "e",
  scenario_type: "AUDIT",
  requested_by: "p",
  status: "GENERATED",
  checksum_sha256: "abc",
  requested_at: "2026-11-01T10:00:00Z",
  generated_at: "2026-11-01T10:00:05Z",
  ...over,
});

test("a manifest list parses, and null optionals are accepted", () => {
  const r = parseManifestList([manifest(), manifest({ manifest_id: "m2", checksum_sha256: null, generated_at: null, status: "FAILED", failure_reason: "x" })]);
  assert.equal(r.ok, true);
  assert.equal(r.value.length, 2);
  assert.equal(r.value[1].checksum_sha256, undefined);
});

test("an empty list is a real empty list", () => {
  const r = parseManifestList([]);
  assert.deepEqual(r, { ok: true, value: [] });
});

test("unknown shapes are refused, not turned into empty", () => {
  assert.equal(parseManifestList({ items: [] }).ok, false);
  assert.equal(parseManifestList(null).ok, false);
  assert.equal(parseManifestList([manifest({ status: "WEIRD" })]).ok, false);
  assert.equal(parseManifestList([manifest({ requested_at: 5 })]).ok, false);
  assert.equal(parseManifest("nope").ok, false);
});

test("record snapshots decode from base64 JSON, and bad ones become null", () => {
  const b64 = Buffer.from(JSON.stringify({ decision: "approved", name: "Zoë" })).toString("base64");
  assert.deepEqual(decodeSnapshot(b64), { decision: "approved", name: "Zoë" });
  assert.equal(decodeSnapshot("!!!not-base64!!!"), null);
  assert.equal(decodeSnapshot(Buffer.from("not json").toString("base64")), null);
  assert.equal(decodeSnapshot(undefined), null);
});

test("records parse and count by source", () => {
  const b64 = Buffer.from("{}").toString("base64");
  const rec = (id, src) => ({ manifest_record_id: id, manifest_id: "m1", source_type: src, source_record_id: id, record_snapshot: b64, fetched_at: "2026-11-01T10:00:01Z" });
  const r = parseManifestRecords([rec("a", "GOVERNANCE_DECISION"), rec("b", "GOVERNANCE_DECISION"), rec("c", "ACCESS_DECISION")]);
  assert.equal(r.ok, true);
  assert.deepEqual(countBySource(r.value), [
    { key: "GOVERNANCE_DECISION", count: 2 },
    { key: "ACCESS_DECISION", count: 1 },
  ]);
  assert.equal(parseManifestRecords([{ manifest_record_id: 1 }]).ok, false);
});

test("a manifest sealed with no records arrives as JSON null and reads as empty", () => {
  // evidence-manifest-svc returns a Go nil slice (null) for it, unlike its list route.
  assert.deepEqual(parseManifestRecords(null), { ok: true, value: [] });
  // Anything else that is not an array is still refused.
  assert.equal(parseManifestRecords({}).ok, false);
  assert.equal(parseManifestRecords("[]").ok, false);
  assert.equal(parseManifestRecords(undefined).ok, false);
});

test("a verification must carry the verdict and the count", () => {
  const ok = { manifest_id: "m", status: "GENERATED", checksum_sha256: "a", computed_checksum: "a", valid: true, record_count: 3, verified_at: "2026-11-01T10:00:00Z" };
  assert.equal(parseVerify(ok).ok, true);
  assert.equal(parseVerify({ ...ok, valid: "yes" }).ok, false);
  assert.equal(parseVerify({ ...ok, record_count: undefined }).ok, false);
});

test("workflow events parse, and an object body is refused", () => {
  const e = { event_id: "1", workflow_instance_id: "w", event_type: "STEP_DONE", correlation_id: "c", legal_entity_id: "e", payload: { a: 1 }, recorded_at: "2026-11-01T10:00:00Z" };
  assert.equal(parseWorkflowEvents([e]).ok, true);
  assert.equal(parseWorkflowEvents({ events: [e] }).ok, false);
  assert.equal(parseWorkflowEvents([{ ...e, event_type: 3 }]).ok, false);
});

test("summary counts only the rows it was given", () => {
  const s = summariseManifests([
    manifest(),
    manifest({ manifest_id: "m2", scenario_type: "REGULATOR", generated_at: "2026-11-05T00:00:00Z" }),
    manifest({ manifest_id: "m3", status: "FAILED", generated_at: undefined }),
    manifest({ manifest_id: "m4", status: "PENDING", generated_at: undefined }),
  ]);
  assert.equal(s.total, 4);
  assert.equal(s.generated, 2);
  assert.equal(s.failed, 1);
  assert.equal(s.pending, 1);
  assert.equal(s.last_generated_at, "2026-11-05T00:00:00Z");
  assert.deepEqual(s.by_scenario[0], { key: "AUDIT", count: 3 });
  assert.equal(summariseManifests([]).last_generated_at, undefined);
});

test("labels are plain and fall back to a readable form", () => {
  assert.equal(scenarioLabel("LEGAL_DISCOVERY"), "Legal discovery");
  assert.equal(scenarioLabel("NEW_KIND"), "New kind");
  assert.equal(sourceLabel("WORKFLOW_HISTORY"), "Workflow history");
});
