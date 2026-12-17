import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, buildBody, commandsFor, resolvePath } from "./register-commands";
import { explainConflict } from "./legal-extra-commands";
import { GOVERNANCE_COMMANDS, clauseCheckText, dateParam, explainGovernanceRefusal, governanceParams, reviewStanding, versionParam, windowParam, withEntityQuery } from "./legal-governance-commands";
import { clauseLinkItem, evidenceItem, novationItem, partyItem, reviewItem, trailItem } from "./api/contract-governance";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;
const ok = (r: ReturnType<typeof buildBody>) => (r.ok ? r.body : r);

describe("governance commands", () => {
  it("are all registered, each key once, and paths match what each acts on", () => {
    for (const c of GOVERNANCE_COMMANDS) {
      expect(COMMAND_BY_KEY.get(c.key)).toBe(c);
      expect(c.path.includes("{id}")).toBe(c.kind !== "entity");
      expect(c.path.includes("{sub}")).toBe(!!c.needsSub);
    }
    expect(new Set(GOVERNANCE_COMMANDS.map((c) => c.key)).size).toBe(GOVERNANCE_COMMANDS.length);
  });

  it("go to the service that owns the route", () => {
    for (const k of ["contract_approve", "contract_novate", "contract_party_add", "contract_review_decide", "contract_clause_link", "review_policy_create"]) expect(get(k).service).toBe("contracts");
    for (const k of ["clause_approve", "clause_new_version", "clause_metadata", "deviation_reject", "deviation_retire", "template_archive"]) expect(get(k).service).toBe("clauseTemplate");
    for (const k of ["obligation_schedule", "obligation_evidence"]) expect(get(k).service).toBe("obligationTracking");
  });

  it("offers contract steps only in the statuses the service accepts", () => {
    const keys = (status: string) => commandsFor("contract", status).map((c) => c.key);
    expect(keys("REVIEW")).toContain("contract_approve");
    expect(keys("DRAFT")).not.toContain("contract_approve");
    expect(keys("APPROVED")).toContain("contract_invalidate_approval");
    expect(keys("EFFECTIVE")).toContain("contract_novate");
    expect(keys("EXECUTED")).not.toContain("contract_novate");
    expect(keys("EXPIRED")).toContain("contract_archive");
    expect(keys("EFFECTIVE")).not.toContain("contract_archive");
    expect(keys("DRAFT")).toEqual(expect.arrayContaining(["contract_review_request", "contract_clause_link", "contract_party_add"]));
    expect(keys("APPROVED")).not.toContain("contract_clause_link");
    expect(commandsFor("template", "ACTIVE").map((c) => c.key)).toContain("template_archive");
    expect(commandsFor("template", "DRAFT").map((c) => c.key)).not.toContain("template_archive");
    expect(commandsFor("obligation", "PLANNED").map((c) => c.key)).toContain("obligation_schedule");
    expect(commandsFor("obligation", "ACTIVE").map((c) => c.key)).not.toContain("obligation_schedule");
  });
});

describe("contract approval with a sealed digest", () => {
  it("names the principal as approver and needs the governance decision", () => {
    const c = get("contract_approve");
    expect(c.actor).toBe("approved_by");
    expect(buildBody(c, { governance_decision_id: "" }, "e1", "p1")).toEqual({ ok: false, message: "Governance decision id is required." });
    expect(buildBody(c, { governance_decision_id: "gd-1" }, "e1", "")).toEqual({ ok: false, message: "No signed-in principal: the service needs to know who is acting." });
  });

  it("seals the digest only when given, and sends nothing otherwise", () => {
    const c = get("contract_approve");
    expect(ok(buildBody(c, { governance_decision_id: "gd-1", document_vault_id: "", document_hash: "" }, "e1", "p1"))).toEqual({ approved_by: "p1", governance_decision_id: "gd-1" });
    expect(ok(buildBody(c, { governance_decision_id: "gd-1", document_vault_id: "doc-9", document_hash: "SHA256:ab" }, "e1", "p1"))).toEqual({ approved_by: "p1", governance_decision_id: "gd-1", document_vault_id: "doc-9", document_hash: "SHA256:ab" });
  });

  it("keeps the service's words and adds what to do for the three refusals", () => {
    const reviews = explainConflict("required reviews are not approved for this version of the contract");
    expect(reviews).toContain("Reviews section");
    expect(reviews).toContain("required reviews are not approved for this version of the contract");
    expect(explainConflict("a linked clause is not active or was not found; remove it or replace it before approval")).toContain("Clauses section");
    expect(explainConflict("the document presented at execution is not the one that was approved; the approval has been invalidated")).toContain("approve this version again");
    expect(explainConflict("document_hash is required: an approved document digest is sealed on this contract")).toContain("SHA-256");
    expect(explainConflict("something else entirely")).toBe("something else entirely");
  });
});

describe("contract governance bodies", () => {
  it("invalidates and archives with a reason, as the principal", () => {
    expect(buildBody(get("contract_invalidate_approval"), { reason: "" }, "e1", "p1")).toEqual({ ok: false, message: "Why the approval no longer stands is required." });
    expect(ok(buildBody(get("contract_archive"), { reason: "Closed out" }, "e1", "p1"))).toEqual({ by: "p1", reason: "Closed out" });
  });

  it("novates with consent evidence and the principal as recorder", () => {
    const c = get("contract_novate");
    const v = { kind: "NOVATION", to_counterparty_id: "cp-2", to_counterparty_name: "Acme Ltd", effective_on: "2026-12-01", reason: "Sale of business", consent_evidence_ref: "AGR-7", document_vault_id: "" };
    expect(ok(buildBody(c, v, "e1", "p1"))).toEqual({ recorded_by: "p1", kind: "NOVATION", to_counterparty_id: "cp-2", to_counterparty_name: "Acme Ltd", effective_on: "2026-12-01", reason: "Sale of business", consent_evidence_ref: "AGR-7" });
    expect(buildBody(c, { ...v, consent_evidence_ref: "" }, "e1", "p1")).toEqual({ ok: false, message: "Consent evidence is required." });
  });

  it("ends a party on the sub id and needs a date and a reason", () => {
    const c = get("contract_party_end");
    expect(resolvePath(c, "k1", "party/9")).toBe("/v1/contracts/k1/parties/party%2F9/end");
    expect(buildBody(c, { ended_on: "", reason: "x" }, "e1", "p1")).toEqual({ ok: false, message: "Ended on is required." });
  });

  it("requests and decides reviews as the principal", () => {
    expect(ok(buildBody(get("contract_review_request"), { review_kind: "FINANCE" }, "e1", "p1"))).toEqual({ requested_by: "p1", review_kind: "FINANCE" });
    const d = get("contract_review_decide");
    expect(resolvePath(d, "k1", "r1")).toBe("/v1/contracts/k1/reviews/r1/decide");
    expect(ok(buildBody(d, { decision: "CHANGES_REQUIRED", note: "Cap the liability" }, "e1", "p1"))).toEqual({ decided_by: "p1", decision: "CHANGES_REQUIRED", note: "Cap the liability" });
    expect(buildBody(d, { decision: "APPROVED", note: "" }, "e1", "p1")).toEqual({ ok: false, message: "Note is required." });
  });

  it("links a clause with an optional numeric position", () => {
    const c = get("contract_clause_link");
    expect(ok(buildBody(c, { clause_id: "cl-1", position: "" }, "e1", "p1"))).toEqual({ clause_id: "cl-1" });
    expect(ok(buildBody(c, { clause_id: "cl-1", position: "3" }, "e1", "p1"))).toEqual({ clause_id: "cl-1", position: 3 });
    expect(buildBody(c, { clause_id: "cl-1", position: "x" }, "e1", "p1")).toEqual({ ok: false, message: "Position must be a number." });
  });
});

describe("review policies", () => {
  it("send the entity as a query because the permission is checked on it, and carry none in the body", () => {
    const create = get("review_policy_create");
    expect(create.entityQuery).toBe(true);
    expect(withEntityQuery(create, create.path, "ent 1")).toBe("/v1/contract-review-policies?legal_entity_id=ent%201");
    expect(ok(buildBody(create, { contract_type: "msa", min_value: "50000", review_kind: "FINANCE" }, "e1", "p1"))).toEqual({ contract_type: "msa", min_value: 50000, review_kind: "FINANCE" });
    const retire = get("review_policy_retire");
    expect(withEntityQuery(retire, resolvePath(retire, "pol-1", ""), "e1")).toBe("/v1/contract-review-policies/pol-1/retire?legal_entity_id=e1");
    expect(commandsFor("review_policy", "ACTIVE").map((c) => c.key)).toEqual(["review_policy_retire"]);
    expect(commandsFor("review_policy", "RETIRED")).toEqual([]);
  });

  it("leave every other path alone", () => {
    expect(withEntityQuery(get("contract_approve"), "/v1/contracts/k1/approve", "e1")).toBe("/v1/contracts/k1/approve");
  });
});

describe("clause commands", () => {
  it("attests human review only when ticked, so an AI-authored clause is refused without it", () => {
    const c = get("clause_approve");
    expect(ok(buildBody(c, {}, "e1", "p1"))).toEqual({ human_legal_review_confirmed: false });
    expect(ok(buildBody(c, { human_legal_review_confirmed: "on" }, "e1", "p1"))).toEqual({ human_legal_review_confirmed: true });
    const refusal = explainConflict("AI-authored clause language needs a human legal reviewer's confirmation before it can be approved or activated: send human_legal_review_confirmed=true once a person has reviewed the text");
    expect(refusal).toContain("tick the confirmation");
    expect(refusal).toContain("needs a human legal reviewer's confirmation");
  });

  it("moves through the lifecycle in the statuses the service accepts", () => {
    const keys = (s: string) => commandsFor("clause", s).map((c) => c.key);
    expect(keys("DRAFT")).toContain("clause_submit_review");
    expect(keys("LEGAL_REVIEW")).toContain("clause_approve");
    expect(keys("APPROVED")).toEqual(expect.arrayContaining(["clause_activate", "clause_new_version"]));
    expect(keys("ACTIVE")).toEqual(expect.arrayContaining(["clause_retire", "clause_new_version"]));
    expect(keys("RETIRED")).not.toContain("clause_new_version");
    expect(get("clause_new_version").fields).toEqual([]);
  });

  it("sets metadata as a PUT with lists and a risk class, leaving blanks out", () => {
    const c = get("clause_metadata");
    expect(c.method).toBe("PUT");
    expect(ok(buildBody(c, { language: "", risk_classification: "HIGH", policy_tags: "gdpr, sox", contract_types: "msa\nnda", approval_owner: "" }, "e1", "p1"))).toEqual({ risk_classification: "HIGH", policy_tags: ["gdpr", "sox"], contract_types: ["msa", "nda"] });
  });

  it("rejects and retires deviation rules with a required note", () => {
    expect(commandsFor("deviation", "PROPOSED").map((c) => c.key)).toContain("deviation_reject");
    expect(commandsFor("deviation", "APPROVED").map((c) => c.key)).toEqual(expect.arrayContaining(["deviation_retire"]));
    expect(buildBody(get("deviation_reject"), { note: "" }, "e1", "p1")).toEqual({ ok: false, message: "Why is required." });
    expect(ok(buildBody(get("deviation_retire"), { note: "Superseded" }, "e1", "p1"))).toEqual({ note: "Superseded" });
  });

  it("says what a failed lookup means without choosing a clause", () => {
    expect(explainGovernanceRefusal("no clause is in force for this category and jurisdiction on that date; auto-assembly is blocked")).toContain("not guessed");
    expect(explainGovernanceRefusal("more than one clause is in force for this category and jurisdiction on that date; auto-assembly is blocked until the playbook is resolved")).toContain("none is chosen for you");
  });
});

describe("obligation commands", () => {
  it("certifies a due date with its basis, as the principal", () => {
    const c = get("obligation_schedule");
    expect(c.actor).toBe("scheduled_by");
    const v = { trigger_description: "On delivery", calculation_method: "30 days after", source_clause_id: "", source_span: "Clause 4.2", source_contract_version: "2" };
    expect(ok(buildBody(c, v, "e1", "p1"))).toEqual({ scheduled_by: "p1", trigger_description: "On delivery", calculation_method: "30 days after", source_span: "Clause 4.2", source_contract_version: 2 });
    expect(buildBody(c, { ...v, trigger_description: "" }, "e1", "p1")).toEqual({ ok: false, message: "Trigger is required." });
    expect(explainConflict("trigger_description and calculation_method are required to certify a due date")).toContain("ambiguous trigger");
    expect(explainConflict("the source contract has not been executed; an obligation is activated from an executed contract")).toContain("cannot be scheduled yet");
  });

  it("records evidence of a kind the service accepts, and cites it without reading it", () => {
    const c = get("obligation_evidence");
    expect(c.actor).toBe("recorded_by");
    expect(c.fields.find((f) => f.name === "kind")?.options?.map(([v]) => v)).toEqual(["SOURCE_SPAN", "COMPLETION", "BREACH", "WAIVER", "NOTICE", "DISPUTE", "OTHER"]);
    expect(ok(buildBody(c, { kind: "COMPLETION", reference: "vault/77", description: "" }, "e1", "p1"))).toEqual({ recorded_by: "p1", kind: "COMPLETION", reference: "vault/77" });
    expect(explainConflict("evidence is required before this step; record it with POST /v1/obligations/{id}/evidence")).toContain("Record evidence");
  });
});

describe("lookup parameters", () => {
  it("picks only its own keys, first value, trimmed, and drops blanks", () => {
    expect(governanceParams({ tab: "clauses", g_from: ["2", "9"], g_to: " 4 ", g_category: "", g_view: "approved", other: "x" })).toEqual({ g_from: "2", g_to: "4", g_view: "approved" });
  });

  it("accepts only real versions, dates and windows, and never defaults one", () => {
    expect(versionParam("3")).toBe(3);
    expect(versionParam("0")).toBeNull();
    expect(versionParam("1.5")).toBeNull();
    expect(versionParam(undefined)).toBeNull();
    expect(dateParam("2026-12-31")).toBe("2026-12-31");
    expect(dateParam("2026-02-30")).toBeNull();
    expect(dateParam("12/31/2026")).toBeNull();
    expect(windowParam("366")).toBe(366);
    expect(windowParam("367")).toBeNull();
    expect(windowParam("0")).toBeNull();
  });

  it("states clause checks and review standing plainly, with NOT_CHECKED as such", () => {
    expect(clauseCheckText("NOT_CHECKED")).toContain("NOT_CHECKED");
    expect(clauseCheckText("NOT_ACTIVE")).toBe("not in force when linked");
    expect(clauseCheckText("")).toBe("NOT_CHECKED");
    expect(reviewStanding({})).toBe("No review is required by policy for this version.");
    expect(reviewStanding({ required: ["FINANCE", "TAX"], satisfied: ["TAX"], outstanding: ["FINANCE"] })).toBe("Outstanding before approval: finance.");
    expect(reviewStanding({ required: ["TAX"], satisfied: ["TAX"], outstanding: [] })).toBe("All 1 required review is approved.");
  });
});

describe("drawer items", () => {
  it("offers deciding only on a review still requested, and ending only a party still active", () => {
    expect(reviewItem({ review_id: "r1", review_kind: "TAX", contract_version: 2, status: "REQUESTED", requested_at: "2026-12-01T10:00:00Z", requested_by: "a" }).actionFor).toEqual(["contract_review_decide"]);
    expect(reviewItem({ review_id: "r1", review_kind: "TAX", contract_version: 2, status: "APPROVED", requested_at: "2026-12-01T10:00:00Z", requested_by: "a", decided_by: "b", decided_at: "2026-12-02T10:00:00Z" }).actionFor).toBeUndefined();
    expect(partyItem({ party_id: "p1", name: "Acme", role: "GUARANTOR", identity_check: "NOT_CHECKED", source: "CONTRACT_RECORD" }).actionFor).toEqual(["contract_party_end"]);
    const ended = partyItem({ party_id: "p1", name: "Acme", role: "GUARANTOR", identity_check: "NOT_CHECKED", source: "CONTRACT_RECORD", ended_on: "2026-11-01", ended_reason: "Released" });
    expect(ended.actionFor).toBeUndefined();
    expect(ended.lines.join(" ")).toContain("ended 2026-11-01: Released");
  });

  it("carries the unverified markers into the text", () => {
    expect(partyItem({ party_id: "p1", name: "Acme", role: "OTHER", source: "CONTRACT_RECORD" }).lines[0]).toBe("identity: NOT_CHECKED");
    const link = clauseLinkItem({ link_id: "l1", clause_id: "cl-1", clause_check: "NOT_CHECKED", position: 1 });
    expect(link.lines[0]).toContain("NOT_CHECKED");
    expect(link.actionFor).toEqual(["contract_clause_remove"]);
    expect(clauseLinkItem({ link_id: "l1", clause_id: "cl-1", clause_check: "ACTIVE", position: 1, removed_at: "2026-12-02T00:00:00Z", removed_by: "p", removal_reason: "Replaced" }).actionFor).toBeUndefined();
  });

  it("shows a trail entry with its version, decision and digest, and never invents a missing one", () => {
    const t = trailItem({ trail_id: "t1", event: "APPROVAL_INVALIDATED", actor_id: "p1", created_at: "2026-12-03T09:00:00Z", contract_version: 2, reason: "Text changed" });
    expect(t.title).toBe("Approval invalidated");
    expect(t.lines.join(" · ")).toBe("2026-12-03 by p1 · version 2 · reason: Text changed");
    expect(trailItem({ trail_id: "t2", event: "APPROVED", actor_id: "p2", created_at: "2026-12-04T09:00:00Z", governance_decision_id: "gd-1", document_hash: "ab12" }).lines.join(" ")).toContain("document ab12");
  });

  it("shows a novation and an evidence entry", () => {
    expect(novationItem({ novation_id: "n1", kind: "ASSIGNMENT", from_counterparty_name: "A", to_counterparty_name: "B", effective_on: "2026-12-01", recorded_at: "2026-12-02T00:00:00Z", recorded_by: "p", reason: "Sale", consent_evidence_ref: "AGR-1" }).title).toBe("Assignment: A → B");
    expect(evidenceItem({ evidence_id: "e1", kind: "SOURCE_SPAN", reference: "cl 4.2", recorded_at: "2026-12-02T00:00:00Z", recorded_by: "p" }).title).toBe("Source span: cl 4.2");
  });
});
