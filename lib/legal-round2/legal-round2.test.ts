import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, CONTAINMENT_SERVICES, OUTBOX_SERVICES, buildBody, parseList, parseScopeItems, resolvePath } from "./commands";
import { classifyRefusal } from "./errors";
import { factsOf } from "./state";
import type { ApiError } from "@/lib/api/client";

const http = (status: number, body?: unknown): ApiError => ({ kind: "http", status, message: `refused ${status}`, body });
const cmd = (k: string) => COMMAND_BY_KEY.get(k)!;
const NOW = new Date("2026-12-23T10:00:00Z");

describe("classifyRefusal", () => {
  it("reads a 409 version_conflict with the current version and offers a reload", () => {
    const r = classifyRefusal(http(409, { error: "version_conflict", code: "version_conflict", row_version: 7 }));
    expect(r.kind).toBe("version_conflict");
    expect(r.currentVersion).toBe(7);
    expect(r.reload).toBe(true);
    expect(r.detail).toMatch(/not applied/);
  });
  it("keeps a plain 409 apart from a version conflict", () => {
    expect(classifyRefusal(http(409, { error: "dispute_wrong_status" })).kind).toBe("conflict");
  });
  it("reads 428, 423, and both 503 flavours", () => {
    expect(classifyRefusal(http(428, { code: "expected_version_required" })).kind).toBe("expected_version_required");
    expect(classifyRefusal(http(423, { error: "containment_active" })).kind).toBe("contained");
    expect(classifyRefusal(http(503, { error: "containment_unavailable" })).kind).toBe("containment_unavailable");
    expect(classifyRefusal(http(503, { error: "authz_unavailable" })).kind).toBe("authz_unavailable");
  });
  it("separates separation-of-duties from a plain permission refusal", () => {
    expect(classifyRefusal(http(403, { code: "segregation_of_duties" })).kind).toBe("segregation");
    expect(classifyRefusal(http(403, { error: "forbidden" })).kind).toBe("permission");
  });
  it("reads evidence, restore requirements and expiry", () => {
    expect(classifyRefusal(http(422, { code: "evidence_required" })).kind).toBe("evidence");
    expect(classifyRefusal(http(422, { error: "containment_restore_requirements_unmet" })).kind).toBe("unmet_requirements");
    expect(classifyRefusal(http(410)).kind).toBe("expired");
  });
  it("treats a timeout as an unknown outcome, never as done", () => {
    const r = classifyRefusal({ kind: "timeout", message: "t" });
    expect(r.outcomeUnknown).toBe(true);
    expect(r.detail).toMatch(/Nothing is shown as done/);
  });
});

describe("command table", () => {
  it("has unique keys and every containment and outbox service has its commands", () => {
    for (const s of CONTAINMENT_SERVICES) for (const op of ["propose", "approve", "cancel", "review", "restore"]) expect(COMMAND_BY_KEY.has(`containment.${s.svc}.${op}`)).toBe(true);
    for (const s of OUTBOX_SERVICES) for (const op of ["request", "approve", "reject", "requeue"]) expect(COMMAND_BY_KEY.has(`outbox.${s.svc}.${op}`)).toBe(true);
  });
  it("uses the routes of the committed openapi", () => {
    expect(cmd("dispute.resolve").path).toBe("/v1/obligation-disputes/{id}/resolve");
    expect(cmd("quarantine.approve").path).toBe("/v1/obligation-disputes/{id}/quarantine-reconciliations/{sub}/approve");
    expect(cmd("proxy.revoke").path).toBe("/v1/resolutions/{id}/proxy-delegations/{sub}/revoke");
    expect(cmd("containment.contracts.restore").path).toBe("/v1/containment-switches/{id}/restore");
    expect(cmd("outbox.filingTracker.approve").path).toBe("/v1/admin/outbox/redrives/{id}/approve");
  });
  it("refuses a path id that could change the route", () => {
    expect(resolvePath(cmd("dispute.resolve"), { id: "../x" })).toBeNull();
    expect(resolvePath(cmd("dispute.resolve"), { id: "dsp-1" })).toBe("/v1/obligation-disputes/dsp-1/resolve");
    expect(resolvePath(cmd("proxy.revoke"), { id: "r1" })).toBeNull();
  });
});

describe("buildBody", () => {
  const resolve = {
    outcome_code: "UPHELD", resolution: "claim accepted", policy_version: "DP-3", decision_date: "2026-12-01", effective_date: "2026-12-02",
    evidence_refs: "doc-1, doc-2\ndoc-1", remedy_command_refs: "REM-9", scope_items: "", resolution_scope: "",
  };
  it("builds a resolve body with a de-duplicated evidence list and the expected version", () => {
    const r = buildBody(cmd("dispute.resolve"), resolve, { version: 4, now: NOW });
    expect(r).toEqual({ ok: true, body: expect.objectContaining({ outcome_code: "UPHELD", evidence_refs: ["doc-1", "doc-2"], expected_version: 4, decision_date: "2026-12-01" }) });
  });
  it("refuses without a known version, so a command is never sent blind", () => {
    expect(buildBody(cmd("dispute.resolve"), resolve, { now: NOW }).ok).toBe(false);
  });
  it("refuses a future decision date, a missing remedy and mismatched scope items", () => {
    expect(buildBody(cmd("dispute.resolve"), { ...resolve, decision_date: "2027-01-01" }, { version: 1, now: NOW }).ok).toBe(false);
    expect(buildBody(cmd("dispute.resolve"), { ...resolve, remedy_command_refs: "" }, { version: 1, now: NOW }).ok).toBe(false);
    expect(buildBody(cmd("dispute.resolve"), { ...resolve, scope_items: "a | b" }, { version: 1, now: NOW }).ok).toBe(false);
    expect(buildBody(cmd("dispute.resolve"), { ...resolve, outcome_code: "PARTIALLY_UPHELD" }, { version: 1, now: NOW }).ok).toBe(false);
    expect(buildBody(cmd("dispute.resolve"), { ...resolve, outcome_code: "REJECTED", remedy_command_refs: "" }, { version: 1, now: NOW }).ok).toBe(true);
  });
  it("requires evidence on resolve", () => {
    expect(buildBody(cmd("dispute.resolve"), { ...resolve, evidence_refs: " " }, { version: 1, now: NOW }).ok).toBe(false);
  });
  it("keeps a containment request to 30 days and fills the legal entity from the session", () => {
    const v = { command_class: "DISPUTE_FINALIZATION", purpose: "Suspend dispute finalisation pending review", expires_at: "2026-12-30T10:00" };
    const ok = buildBody(cmd("containment.obligationTracking.propose"), v, { legalEntityId: "LE1", now: NOW });
    expect(ok).toEqual({ ok: true, body: expect.objectContaining({ legal_entity_id: "LE1", expires_at: "2026-12-30T10:00:00.000Z" }) });
    expect(buildBody(cmd("containment.obligationTracking.propose"), { ...v, expires_at: "2027-03-01T10:00" }, { legalEntityId: "LE1", now: NOW }).ok).toBe(false);
    expect(buildBody(cmd("containment.obligationTracking.propose"), { ...v, purpose: "short" }, { legalEntityId: "LE1", now: NOW }).ok).toBe(false);
    expect(buildBody(cmd("containment.obligationTracking.propose"), v, { now: NOW }).ok).toBe(false);
  });
  it("matches a withdrawal target state to its outcome", () => {
    const v = { target_state: "WITHDRAWN", outcome_code: "REJECTED", reason: "r", policy_version: "p", decision_date: "2026-12-01", effective_date: "2026-12-01", evidence_refs: "e" };
    expect(buildBody(cmd("quarantine.propose"), v, { version: 2, now: NOW }).ok).toBe(false);
    expect(buildBody(cmd("quarantine.propose"), { ...v, outcome_code: "WITHDRAWN" }, { version: 2, now: NOW }).ok).toBe(true);
  });
  it("requires a reason to reject a proposal", () => {
    expect(buildBody(cmd("quarantine.reject"), { note: "" }, { version: 2 }).ok).toBe(false);
    expect(buildBody(cmd("quarantine.approve"), { note: "" }, { version: 2 })).toEqual({ ok: true, body: { expected_version: 2 } });
  });
  it("sends no expected_version on an unversioned command", () => {
    expect(buildBody(cmd("proxy.revoke"), { reason: "r", evidence_ref: "" })).toEqual({ ok: true, body: { reason: "r" } });
  });
});

describe("parsers and facts", () => {
  it("parses lists and scope items", () => {
    expect(parseList("a, b\n,c")).toEqual(["a", "b", "c"]);
    expect(parseScopeItems("x | y\nz | w")).toEqual([{ issue: "x", reason: "y" }, { issue: "z", reason: "w" }]);
    expect(parseScopeItems("no separator")).toBeNull();
  });
  it("reads facts from the service response only", () => {
    expect(factsOf({ status: "RESOLVED", outcome_code: "UPHELD", row_version: 5, nested: { a: 1 } })).toEqual([["Status", "RESOLVED"], ["Outcome", "UPHELD"], ["Version now", "5"]]);
    expect(factsOf(undefined)).toEqual([]);
  });
});
