import { describe, expect, it } from "vitest";
import { R2_COMMANDS, R2_COMMAND_BY_KEY, classifyRefusal, confirmedStatus } from "./legal-r2-fe1-commands";

const get = (k: string) => R2_COMMAND_BY_KEY.get(k)!;

describe("fe1 command table", () => {
  it("has unique keys", () => { expect(new Set(R2_COMMANDS.map((c) => c.key)).size).toBe(R2_COMMANDS.length); });

  it("routes follow the openapi", () => {
    expect(get("ip_constraint_certify").path("C 1", "")).toBe("/v1/ip-review-pack-constraints/C%201/certify");
    expect(get("ip_policy_retire").path("P1", "")).toBe("/v1/ip-review-policies/P1/retire");
    expect(get("signing_profile_approve").path("S1", "")).toBe("/v1/signing-authority-profiles/S1/approve");
    expect(get("permit_change_approve").path("P1", "R2")).toBe("/v1/permits/P1/change-requests/R2/approve");
    expect(get("permit_conflict_resolve").path("P1", "K1")).toBe("/v1/permits/P1/conflicts/K1/resolve");
    expect(get("permit_evidence_verify").path("P1", "E1")).toBe("/v1/permits/P1/evidence/E1/verify");
  });

  it("marks the commands whose service answers 428 without a version as mandatory", () => {
    for (const k of ["ip_constraint_certify", "ip_constraint_retire", "ip_policy_retire", "signing_profile_approve", "signing_profile_retire", "permit_change_request", "permit_change_approve"]) expect(get(k).version).toBe("mandatory");
  });

  it("builds a signing profile body in whole minor units and rejects a half joint rule", () => {
    const v = { profile_key: "k", contract_type: "SERVICES", profile_legal_entity_id: "e1", currency: "GBP", minor_unit_exponent: "2", allowed_capacities: "Director, Officer", single_signer_limit_minor: "100000", legal_source_ref: "ref", effective_from: "2027-01-01" };
    expect(get("signing_profile_create").body(v, "u1")).toEqual({ ok: true, body: { legal_entity_id: "e1", minor_unit_exponent: 2, single_signer_limit_minor: 100000, allowed_capacities: ["Director", "Officer"], authored_by: "u1", profile_key: "k", contract_type: "SERVICES", currency: "GBP", legal_source_ref: "ref", effective_from: "2027-01-01" } });
    expect(get("signing_profile_create").body({ ...v, joint_signer_limit_minor: "5" }, "u1").ok).toBe(false);
    expect(get("signing_profile_create").body({ ...v, single_signer_limit_minor: "1.5" }, "u1").ok).toBe(false);
  });

  it("requires evidence for an authority-ordered act and a valid digest", () => {
    const base = { kind: "SUSPEND", authority_action: "AUTHORITY_ORDERED", reason: "r" };
    expect(get("permit_change_request").body(base, "u").ok).toBe(false);
    expect(get("permit_change_request").body({ ...base, evidence_ref: "d1", evidence_digest: "xyz" }, "u").ok).toBe(false);
    expect(get("permit_change_request").body({ ...base, evidence_ref: "d1" }, "u")).toEqual({ ok: true, body: { ...base, evidence_ref: "d1" } });
    expect(get("permit_change_request").body({ kind: "REVOKE", authority_action: "ENTITY_INITIATED", reason: "r" }, "u").ok).toBe(true);
  });

  it("requires a note when rejecting evidence", () => {
    expect(get("permit_evidence_verify").body({ status: "REJECTED" }, "u").ok).toBe(false);
    expect(get("permit_evidence_verify").body({ status: "VERIFIED" }, "u")).toEqual({ ok: true, body: { status: "VERIFIED" } });
  });

  it("needs a unit and value for a maximum interval", () => {
    const v = { constraint_key: "k", jurisdiction: "GB", requirement: "MAX_INTERVAL", pack_id: "p", pack_version: "1", legal_source_ref: "s", effective_from: "2027-01-01" };
    expect(get("ip_constraint_create").body(v, "u").ok).toBe(false);
    expect(get("ip_constraint_create").body({ ...v, max_unit: "MONTHS", max_value: "6" }, "u")).toMatchObject({ ok: true, body: { max_unit: "MONTHS", max_value: 6, authored_by: "u" } });
  });
});

describe("refusals are classified, not guessed", () => {
  it("separates version conflict, missing version, separation of duties and permission", () => {
    expect(classifyRefusal(409, "x", { code: "version_conflict", row_version: 4 })).toMatchObject({ outcome: "stale", code: "version_conflict" });
    expect(classifyRefusal(428, "x", { code: "expected_version_required" }).outcome).toBe("version_required");
    expect(classifyRefusal(403, "x", { code: "independent_actor_required" }).outcome).toBe("separation");
    expect(classifyRefusal(403, "not authorized").outcome).toBe("refused");
    expect(classifyRefusal(409, "wrong status").outcome).toBe("conflict");
    expect(classifyRefusal(422, "ip_review_retirement_blocked")).toMatchObject({ outcome: "unprocessable", code: "ip_review_retirement_blocked" });
    expect(classifyRefusal(501, "").outcome).toBe("unavailable");
    expect(classifyRefusal(401, "").outcome).toBe("unauthorized");
  });
  it("says nothing was changed on a conflict", () => { expect(classifyRefusal(409, "x", { code: "version_conflict" }).text).toMatch(/nothing was done/); });
});

describe("no optimistic legal certification", () => {
  it("reports certification only when the service's answer says CERTIFIED", () => {
    const c = get("ip_constraint_certify");
    expect(confirmedStatus(c, { status: "CERTIFIED", row_version: 3 })).toMatchObject({ confirmed: true });
    expect(confirmedStatus(c, { status: "DRAFT" })).toMatchObject({ confirmed: false });
    expect(confirmedStatus(c, {})).toMatchObject({ confirmed: false });
  });
  it("reads a retired policy from the nested policy", () => {
    const c = get("ip_policy_retire");
    expect(confirmedStatus(c, { policy: { status: "RETIRED", row_version: 5 } }).confirmed).toBe(true);
    expect(confirmedStatus(c, { status: "RETIRED" }).confirmed).toBe(false);
  });
});
