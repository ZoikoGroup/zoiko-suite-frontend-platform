// Write commands added by the CTO directive of 2026-12-18 (Q10 voting evidence, Q11 execution evidence, Q15 IP review
// cadence, LEG-10 permit conditions), as data in the same shape as lib/register-commands.ts, so the same Server Action
// runs them: only a command named in a table can be sent, the services authorize every command themselves, and a
// refusal (403, 409, 422, 428) is shown as the service gave it.
//
// Structured bodies (entitlement lists, signatories) are typed as JSON, because the services take arrays of objects.
// Pure data. The type import is erased, so there is no import cycle with register-commands.ts.

import type { Command, Field } from "@/lib/register-commands";

const TXT = "textarea" as const;
const DATE = "date" as const;
const SEL = "select" as const;
const JSONF = "json" as const;

const reason = (label = "Reason"): Field => ({ name: "reason", label, kind: TXT, required: true });
const optional = (name: string, label: string, extra: Partial<Field> = {}): Field => ({ name, label, ...extra });

export const LEGAL_DIRECTIVE_COMMANDS: readonly Command[] = [
  // ── resolution voting evidence (board-resolutions-svc, Q10) ──
  { key: "resolution_snapshot_create", kind: "resolution", when: ["PROPOSED"], title: "Create an entitlement snapshot", service: "boardResolutions", path: "/v1/resolutions/{id}/entitlement-snapshots", done: "Entitlement snapshot created. Voting can open under it.",
    description: "Freezes who may vote and with what weight, as of the record date. The entitlements are stated by you and are UNVERIFIED unless the snapshot is sourced from a register roster snapshot. A holder without a verified identity binding blocks opening.",
    fields: [optional("policy_id", "Voting policy id"), { name: "record_date", label: "Record date", kind: DATE, required: true }, { name: "source_register_version", label: "Register version", required: true, hint: "The version of the register the entitlements come from." }, optional("source_register_ref", "Register reference"), optional("roster_snapshot_id", "Register roster snapshot id", { hint: "Optional. Must be a register-sourced snapshot of this entity with the same record date." }),
      { name: "entitlements", label: "Entitlements", kind: JSONF, required: true, hint: 'A JSON list. Each: {"party_id","capacity_kind":"SEAT"|"HOLDING","voting_rights":"VOTING"|"NON_VOTING","weight":…} and optionally seat_id, holding_id, share_class_id, joint_party_ids, excluded, exclusion_reason.' }] },
  { key: "resolution_proxy_record", kind: "resolution", when: ["PROPOSED", "OPEN"], title: "Record a proxy", service: "boardResolutions", path: "/v1/resolutions/{id}/proxy-delegations", done: "Proxy recorded. It is UNVERIFIED until a second person verifies the instrument.",
    description: "A holder delegates their entitlement to a proxy, against the signed instrument. The instrument reference is carried as given. Someone other than the recorder verifies it as a separate step.",
    fields: [{ name: "entitlement_id", label: "Entitlement id", required: true }, { name: "proxy_party_id", label: "Proxy party id", required: true }, optional("instruction", "Voting instruction", { kind: TXT }), { name: "instrument_evidence_ref", label: "Instrument reference", required: true }, { name: "valid_from", label: "Valid from", kind: DATE, timestamp: true, required: true }, optional("valid_to", "Valid to", { kind: DATE, timestamp: true })] },
  { key: "resolution_entitlement_conflict", kind: "resolution", when: ["PROPOSED", "OPEN"], title: "Declare an entitlement conflict", service: "boardResolutions", path: "/v1/resolutions/{id}/entitlement-conflicts", done: "Conflict declared against the entitlement.",
    description: "A conflict of interest against a named entitlement. Whether it blocks the holder from voting depends on the voting policy; the declaration is kept either way.",
    fields: [{ name: "entitlement_id", label: "Entitlement id", required: true }, { name: "nature", label: "Nature of the conflict", kind: TXT, required: true }, optional("evidence_ref", "Evidence reference")] },
  { key: "resolution_external_adoption_record", kind: "resolution", when: ["DRAFT", "PROPOSED"], title: "Record an outside adoption", service: "boardResolutions", path: "/v1/resolutions/{id}/external-adoption", done: "Adoption recorded. It is UNVERIFIED until independently verified.",
    description: "Evidence that a decision was adopted on paper or in minutes outside this service. It is recorded, not voted. It stays UNVERIFIED until someone other than the recorder verifies it.",
    fields: [{ name: "adoption_method", label: "How it was adopted", kind: SEL, required: true, options: [["MINUTED_MEETING", "Minuted meeting"], ["PAPER_WRITTEN_RESOLUTION", "Paper written resolution"], ["OTHER_EXTERNAL", "Other, outside this service"]] }, { name: "adopted_on", label: "Adopted on", kind: DATE, required: true }, { name: "evidence_vault_id", label: "Evidence reference", required: true, hint: "Carried as given: NOT_CHECKED against the document vault." }, optional("evidence_digest", "Evidence SHA-256"), { name: "statement", label: "Statement", kind: TXT, required: true }] },
  { key: "resolution_external_adoption_verify", kind: "resolution", when: ["DRAFT", "PROPOSED", "ADOPTED_EXTERNAL"], title: "Verify an outside adoption", service: "boardResolutions", path: "/v1/resolutions/{id}/external-adoption/verify", danger: true, done: "Adoption verified.",
    description: "An independent check of the recorded adoption evidence. Not by the person who recorded it.",
    fields: [{ name: "verification_evidence_ref", label: "Verification evidence", required: true }] },

  // ── contract execution evidence (contract-lifecycle-svc, Q11) ──
  { key: "contract_execution_evidence_submit", kind: "contract", title: "Submit execution evidence", service: "contracts", path: "/v1/contracts/{id}/execution-evidence", actor: "submitted_by", done: "Execution evidence submitted. It is not accepted until an independent reviewer accepts it.",
    description: "Evidence that the contract was executed: an e-signature evidence pack, a wet-ink scan or a no-signature profile. Submitting it does not make the contract effective. Someone other than you reviews it, and the service checks the form against the approved execution policy for this contract.",
    fields: [{ name: "execution_form", label: "Execution form", kind: SEL, required: true, options: [["EXTERNAL_ESIGN_EVIDENCE", "External e-signature evidence"], ["WET_INK_EVIDENCE", "Wet-ink evidence"], ["NO_SIGNATURE_PROFILE", "No-signature profile"]] },
      { name: "execution_date", label: "Executed on", kind: DATE, required: true, hint: "The date the evidence states, not the effective date." },
      { name: "evidence_artefacts", label: "Evidence artefacts", kind: JSONF, required: true, hint: "A JSON list of the evidence items, 1 to 20, as the service's EvidenceArtefact schema states." },
      optional("document_hash", "Executed document SHA-256", { hint: "Required when a digest was sealed at approval, and must equal it." }),
      optional("signatories", "Signatories", { kind: JSONF, hint: "A JSON list. Required for the signed forms." }),
      optional("signatory_principal_id", "Signatory principal id", { hint: "Required when the policy requires platform signer authority." }),
      optional("formalities_satisfied", "Formalities satisfied", { kind: JSONF, hint: "A JSON list, when the policy lists formalities." }),
      optional("note", "Note", { kind: TXT })] },

  // ── IP review cadence (contract-lifecycle-svc, Q15) ──
  { key: "ip_review_record", kind: "ip", title: "Record a review", service: "contracts", path: "/v1/ip-assets/{id}/reviews", done: "Review recorded. The next review date was recalculated.",
    description: "Records that the asset was reviewed. The next review date follows the approved cadence policy, or the internal 12-month default where none applies. That default is the company's own, not a statutory period.",
    fields: [{ name: "reviewed_on", label: "Reviewed on", kind: DATE, required: true }, { name: "note", label: "Review note", kind: TXT, required: true }] },
  { key: "ip_review_risk_tier", kind: "ip", title: "Set the review risk tier", service: "contracts", path: "/v1/ip-assets/{id}/review-risk-tier", done: "Risk tier set. The review schedule was recomputed where a policy applies.",
    description: "The tier selects which review cadence policy applies. A change is kept in the schedule history.",
    fields: [{ name: "risk_tier", label: "Risk tier", kind: SEL, required: true, options: [["LOW", "Low"], ["MEDIUM", "Medium"], ["HIGH", "High"], ["CRITICAL", "Critical"]] }, reason("Why the tier changes")] },

  // ── LEG-10 permit conditions (filing-tracker-svc) ──
  { key: "permit_condition_waive", kind: "permit", needsSub: true, title: "Record a condition as waived", service: "filingTracker", path: "/v1/permits/{id}/conditions/{sub}/waive", danger: true, done: "Condition recorded as waived. It is kept, not deleted.",
    description: "The authority waived or removed the condition. Final. The authority's evidence is required and is also linked to the permit. This does not change the permit's standing by itself.",
    fields: [reason("Why it was waived"), optional("waived_on", "Waived on", { kind: DATE, hint: "Today when left blank. Not in the future." }), { name: "evidence_ref", label: "Authority's evidence", required: true, hint: "Carried as given and not checked against the vault." }] },
];
