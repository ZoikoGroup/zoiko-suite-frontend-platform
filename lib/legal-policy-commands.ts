// Write commands for the policy and binding registers of the CTO directive: voting policies and identity bindings
// (board-resolutions-svc), execution policies and IP review cadence policies (contract-lifecycle-svc).
//
// Same command shape and the same Server Action as lib/register-commands.ts: only a command named here can be sent,
// the services authorize every command themselves (a policy is approved by someone other than its author, a binding
// is verified by someone other than its recorder) and a refusal is shown as the service gave it.
//
// The content of a policy is supplied by Legal. Nothing here offers a default for it.
// Pure data. The type import is erased, so there is no import cycle with register-commands.ts.

import type { Command, Field } from "@/lib/register-commands";

const TXT = "textarea" as const;
const DATE = "date" as const;
const SEL = "select" as const;
const JSONF = "json" as const;

const reason = (label = "Reason"): Field => ({ name: "reason", label, kind: TXT, required: true });
const optional = (name: string, label: string, extra: Partial<Field> = {}): Field => ({ name, label, ...extra });

const CONTRACT_TYPES = [["VENDOR", "Vendor"], ["EMPLOYMENT", "Employment"], ["NDA", "NDA"], ["MSA", "MSA"], ["SLA", "SLA"], ["PARTNERSHIP", "Partnership"], ["OTHER", "Other"]] as const;
const EXEC_FORMS = [["PROVIDER_ESIGN", "Provider e-signature"], ["EXTERNAL_ESIGN_EVIDENCE", "External e-signature evidence"], ["WET_INK_EVIDENCE", "Wet-ink evidence"], ["NO_SIGNATURE_PROFILE", "No-signature profile"]] as const;
const TIERS = [["LOW", "Low"], ["MEDIUM", "Medium"], ["HIGH", "High"], ["CRITICAL", "Critical"]] as const;
const IP_TYPES = [["PATENT", "Patent"], ["TRADEMARK", "Trademark"], ["COPYRIGHT", "Copyright"], ["DESIGN", "Design"], ["DOMAIN", "Domain"], ["TRADE_SECRET", "Trade secret"], ["OTHER", "Other"]] as const;

export const LEGAL_POLICY_COMMANDS: readonly Command[] = [
  // ── voting policies (board-resolutions-svc, Q10) ──
  { key: "voting_policy_create", kind: "entity", title: "Draft a voting policy", service: "boardResolutions", path: "/v1/voting-policies", withEntity: true, done: "Voting policy drafted. It does nothing until someone other than its author approves it.",
    description: "The rules a resolution is counted under: voting method, weights, quorum, threshold, conflicted voters, proxies, joint holders and ties. The company secretary or counsel supplies every rule. The service ships no defaults and refuses a policy with a rule missing.",
    fields: [{ name: "policy_key", label: "Policy key", required: true, hint: "A new version of the same key replaces the earlier one once approved." }, { name: "decision_type", label: "Decision type", required: true, placeholder: "Board resolution" }, { name: "jurisdiction", label: "Jurisdiction", required: true }, { name: "instrument_ref", label: "Governing instrument", required: true, hint: "The articles, shareholders' agreement or other instrument the rules come from." }, { name: "instrument_version", label: "Instrument version", required: true }, { name: "effective_from", label: "Effective from", kind: DATE, required: true }, optional("effective_to", "Effective to", { kind: DATE }),
      { name: "rules", label: "Rules", kind: JSONF, required: true, hint: "A JSON object with every field the service requires: voting_method, weight_basis, permitted_capacities, eligible_share_class_ids, quorum, abstentions_count_toward_quorum, threshold, conflicted_voters, proxies_allowed, joint_holder_rule, require_register_sourced, tie." }] },
  { key: "voting_policy_approve", kind: "voting_policy", when: ["DRAFT"], title: "Approve this policy", service: "boardResolutions", path: "/v1/voting-policies/{id}/approve", danger: true, done: "Voting policy approved. Resolutions can now open voting under it.",
    description: "Not by the person who drafted it. The approval evidence reference is carried as given and is not checked against a document store.",
    fields: [{ name: "approval_evidence_ref", label: "Approval evidence", required: true }] },
  { key: "voting_policy_retire", kind: "voting_policy", when: ["APPROVED"], title: "Retire this policy", service: "boardResolutions", path: "/v1/voting-policies/{id}/retire", danger: true, done: "Voting policy retired.",
    description: "A resolution already open under it cannot be certified while the policy is retired, and must be restarted under another policy.", fields: [reason("Why it is retired")] },

  // ── identity bindings (board-resolutions-svc, Q10) ──
  { key: "identity_binding_record", kind: "entity", title: "Record an identity binding", service: "boardResolutions", path: "/v1/identity-bindings", withEntity: true, done: "Binding recorded. It does not count until someone other than the recorder verifies it.",
    description: "Ties a party that holds voting rights to the person who may cast its vote. A representative needs the authority evidence. Whether the person exists in the identity service is checked by the service and reported as it answers, never assumed.",
    fields: [{ name: "party_id", label: "Party id", required: true, hint: "The organisation party id, not a register person id." }, { name: "principal_id", label: "Person (principal id)", required: true }, { name: "binding_kind", label: "Kind", kind: SEL, required: true, options: [["PRINCIPAL", "The bound person votes for the holder themself"], ["REPRESENTATIVE", "A representative votes for the holder"]] }, optional("authority_evidence_ref", "Authority evidence", { hint: "Required for a representative." }), { name: "valid_from", label: "Valid from", kind: DATE, timestamp: true, required: true }, optional("valid_to", "Valid to", { kind: DATE, timestamp: true }), { name: "provenance", label: "Where this comes from", required: true, hint: "How the link between the party and the person was established." }] },
  { key: "identity_binding_verify", kind: "identity_binding", when: ["UNVERIFIED"], title: "Verify this binding", service: "boardResolutions", path: "/v1/identity-bindings/{id}/verify", danger: true, done: "Binding verified.",
    description: "Not by the person who recorded it. Only a verified, currently valid binding lets a ballot count.", fields: [{ name: "verification_evidence_ref", label: "Verification evidence", required: true }] },
  { key: "identity_binding_revoke", kind: "identity_binding", when: ["UNVERIFIED", "VERIFIED"], title: "Revoke this binding", service: "boardResolutions", path: "/v1/identity-bindings/{id}/revoke", danger: true, done: "Binding revoked. Ballots cast while it was valid are kept.",
    description: "From now, or from a stated time. A ballot already cast while the binding was valid stays on the ledger.", fields: [reason("Why it is revoked"), optional("effective_at", "Revoked from", { kind: DATE, timestamp: true, hint: "Now when left blank." })] },

  // ── execution policies (contract-lifecycle-svc, Q11) ──
  { key: "execution_policy_create", kind: "entity", title: "Draft an execution policy", service: "contracts", path: "/v1/execution-policies", entityQuery: true, done: "Execution policy drafted. It does nothing until someone other than its author approves it.",
    description: "What counts as proper execution for one contract type, one governing-law jurisdiction and one execution form. Counsel supplies the content and its source. There is no wildcard and no default, and the content cannot be edited once drafted: a change is a new version.",
    fields: [{ name: "policy_key", label: "Policy key", required: true }, { name: "contract_type", label: "Contract type", kind: SEL, required: true, options: CONTRACT_TYPES }, { name: "jurisdiction", label: "Governing-law jurisdiction", required: true }, { name: "execution_form", label: "Execution form", kind: SEL, required: true, options: EXEC_FORMS }, { name: "authority_requirement", label: "Signer authority", kind: SEL, required: true, options: [["PLATFORM_SIGNER_AUTHORITY", "Platform signer authority"], ["EVIDENCED_CAPACITY", "Evidenced capacity"]] },
      optional("required_formalities", "Required formalities", { kind: JSONF, hint: 'A JSON list of SIGNATURE, WITNESS, NOTARY, SEAL, QUALIFIED_SIGNATURE. Required unless the form is a no-signature profile. Example: ["SIGNATURE","WITNESS"]' }), optional("alternative_evidence_required", "Alternative evidence required", { kind: "list", hint: "For a no-signature profile only. Separated by commas or new lines." }), optional("profile_basis_ref", "Formation profile basis", { hint: "For a no-signature profile only: the legal approval of the alternative formation profile." }),
      { name: "legal_source_ref", label: "Legal source", required: true, hint: "The counsel reference the content comes from." }, { name: "effective_from", label: "Effective from", kind: DATE, required: true }, optional("effective_to", "Effective to", { kind: DATE })] },
  { key: "execution_policy_approve", kind: "execution_policy", when: ["DRAFT"], title: "Approve this policy", service: "contracts", path: "/v1/execution-policies/{id}/approve", danger: true, done: "Execution policy approved.",
    description: "Not by the person who drafted it. Once approved, contracts under this type and jurisdiction can record execution in this form.", fields: [optional("note", "Approval note", { kind: TXT })] },
  { key: "execution_policy_retire", kind: "execution_policy", when: ["APPROVED"], title: "Retire this policy", service: "contracts", path: "/v1/execution-policies/{id}/retire", danger: true, done: "Execution policy retired.",
    description: "Contracts covered only by this policy can no longer record execution until another is approved.", fields: [reason("Why it is retired")] },

  // ── IP review cadence policies (contract-lifecycle-svc, Q15) ──
  { key: "ip_review_policy_create", kind: "entity", title: "Draft an IP review cadence policy", service: "contracts", path: "/v1/ip-review-policies", entityQuery: true, done: "Cadence policy drafted. It changes no schedule until it is approved and applied.",
    description: "How often the company reviews an asset internally, for the whole tenant or narrowed to an IP type and risk tier. It never changes a renewal, licensing or office deadline. With no approved policy the labelled internal default of 12 months applies, which is the company's own and not statutory.",
    fields: [{ name: "policy_key", label: "Policy key", required: true }, optional("ip_type", "IP type", { kind: SEL, options: IP_TYPES, hint: "Any type when left blank." }), optional("risk_tier", "Risk tier", { kind: SEL, options: TIERS, hint: "Any tier when left blank." }), { name: "cadence_unit", label: "Cadence unit", kind: SEL, required: true, options: [["MONTHS", "Months"], ["DAYS", "Days"]] }, { name: "cadence_value", label: "Every", kind: "number", required: true, hint: "1 to 120 months, or 1 to 3660 days." }, { name: "effective_from", label: "Effective from", kind: DATE, required: true }, reason("Why this cadence")] },
  { key: "ip_review_policy_approve", kind: "ip_review_policy", when: ["DRAFT"], title: "Approve this policy", service: "contracts", path: "/v1/ip-review-policies/{id}/approve", entityQuery: true, danger: true, done: "Cadence policy approved. Apply it to existing assets with the backfill.",
    description: "Not by the person who drafted it. Approval changes no schedule: run the backfill to apply it.", fields: [optional("note", "Approval note", { kind: TXT })] },
  { key: "ip_review_policy_retire", kind: "ip_review_policy", when: ["APPROVED"], title: "Retire this policy", service: "contracts", path: "/v1/ip-review-policies/{id}/retire", entityQuery: true, danger: true, done: "Cadence policy retired. Existing schedules keep their dates until a backfill.",
    description: "Existing schedules keep their dates until a backfill runs under the policy then in force, or the internal default.", fields: [reason("Why it is retired")] },
  { key: "ip_review_policy_backfill", kind: "ip_review_policy", when: ["APPROVED"], title: "Apply to existing assets", service: "contracts", path: "/v1/ip-review-policies/{id}/backfill", entityQuery: true, done: "Backfill finished. The result is in the service's answer and the schedule history.",
    description: "Sets the next review date of existing assets under this policy. It never moves an overdue date and issues one reminder per cycle. A dry run reports what would change and changes nothing.",
    fields: [reason("Why it is applied now"), { name: "dry_run", label: "Dry run only (change nothing)", kind: "checkbox" }, optional("limit", "Assets in this run", { kind: "number", hint: "1 to 5000. 500 when left blank." })] },
];
