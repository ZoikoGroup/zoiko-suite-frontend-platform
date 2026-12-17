// Write commands for the LEG-05 / LEG-06 / LEG-07 completion routes: contract approval (with the sealed document
// digest), approval invalidation, archive, novation, parties, policy-driven reviews, clause links, review policies;
// the clause lifecycle with the human-review attestation for AI-authored text, new versions, metadata, deviation
// rule reject / retire and template archive; and obligation evidence and scheduling with its source span.
//
// Same command shape as lib/register-commands.ts and the same Server Action, so the rules hold: the action runs only
// a command named here, the services authorize every command themselves, and a refusal is shown as the service gave
// it. Where a service refuses an actor that is not the calling principal the command names it in `actor` and the
// console fills it from the session.
//
// Pure data and pure text helpers, no server imports.

import type { Command, Field } from "@/lib/register-commands";

const TXT = "textarea" as const;
const DATE = "date" as const;
const NUM = "number" as const;
const SEL = "select" as const;

const PARTY_ROLES = [["COUNTERPARTY", "Counterparty"], ["GUARANTOR", "Guarantor"], ["ASSIGNEE", "Assignee"], ["SUBCONTRACTOR", "Subcontractor"], ["AFFILIATE", "Affiliate"], ["AGENT", "Agent"], ["OTHER", "Other"]] as const;
const REVIEW_KINDS = [["COMMERCIAL", "Commercial"], ["FINANCE", "Finance"], ["TAX", "Tax"], ["SECURITY", "Security"], ["PRIVACY", "Privacy"], ["PROCUREMENT", "Procurement"]] as const;
const RISK = [["LOW", "Low"], ["MEDIUM", "Medium"], ["HIGH", "High"], ["CRITICAL", "Critical"]] as const;
const EVIDENCE_KINDS = [["SOURCE_SPAN", "Source clause or span"], ["COMPLETION", "Completion"], ["BREACH", "Breach"], ["WAIVER", "Waiver"], ["NOTICE", "Notice"], ["DISPUTE", "Dispute"], ["OTHER", "Other"]] as const;

const reason = (label = "Reason"): Field => ({ name: "reason", label, kind: TXT, required: true });
const optional = (name: string, label: string, extra: Partial<Field> = {}): Field => ({ name, label, ...extra });

export const GOVERNANCE_COMMANDS: readonly Command[] = [
  // ── contracts (contract-lifecycle-svc) ──
  { key: "contract_approve", kind: "contract", when: ["REVIEW"], title: "Approve this contract", service: "contracts", path: "/v1/contracts/{id}/approve", actor: "approved_by", done: "Contract approved.",
    description: "Approval is refused while a review the policy requires is not approved for this version, and while a linked clause is not in force. You cannot approve a contract you submitted. Give the vault record and the SHA-256 of the final document to seal it: execution must then present the same digest, or the approval is invalidated.",
    fields: [
      { name: "governance_decision_id", label: "Governance decision id", required: true, hint: "The granted governance decision that authorizes this approval. The service checks it was granted for this entity and action." },
      optional("document_vault_id", "Document (vault id)", { hint: "Needed when a digest is given." }),
      optional("document_hash", "Document SHA-256", { hint: "64 hex characters, optionally prefixed SHA256:. Caller-supplied: the service does not read the vault, so the check is marked UNVERIFIED." }),
    ] },
  { key: "contract_invalidate_approval", kind: "contract", when: ["APPROVED"], title: "Invalidate the approval", service: "contracts", path: "/v1/contracts/{id}/invalidate-approval", actor: "by", danger: true, done: "Approval invalidated. The contract needs to be reviewed and approved again.",
    description: "Use after a protected change or a changed document. Only an approved contract has an approval to invalidate. The reason is kept in the approval trail.",
    fields: [reason("Why the approval no longer stands")] },
  { key: "contract_archive", kind: "contract", when: ["TERMINATED", "EXPIRED"], title: "Archive this contract", service: "contracts", path: "/v1/contracts/{id}/archive", actor: "by", danger: true, done: "Contract archived.",
    description: "Only a terminated or expired contract can be archived. Archiving does not end surviving obligations, confidentiality or record-retention requirements.",
    fields: [reason("Why it is archived")] },
  { key: "contract_novate", kind: "contract", when: ["EFFECTIVE"], title: "Assign or novate", service: "contracts", path: "/v1/contracts/{id}/novate", actor: "recorded_by", danger: true, done: "Recorded. The contract now stands with the new party.",
    description: "Moves the contract to a new counterparty from a date, against the signed assignment or novation agreement. Only an effective contract can be moved. The change is kept in the novation history.",
    fields: [
      { name: "kind", label: "Kind", kind: SEL, required: true, options: [["NOVATION", "Novation"], ["ASSIGNMENT", "Assignment"]] },
      { name: "to_counterparty_id", label: "New counterparty id", required: true },
      { name: "to_counterparty_name", label: "New counterparty name", required: true },
      { name: "effective_on", label: "Effective on", kind: DATE, required: true },
      reason("Why"),
      { name: "consent_evidence_ref", label: "Consent evidence", required: true, hint: "The signed assignment or novation agreement. Carried as given." },
      optional("document_vault_id", "Agreement (vault id)"),
    ] },
  { key: "contract_party_add", kind: "contract", title: "Add a party", service: "contracts", path: "/v1/contracts/{id}/parties", done: "Party added.",
    description: "A party other than the counterparty on the contract, with its role. A party that names a register id is marked as such; otherwise the identity is not checked and is shown that way.",
    fields: [{ name: "role", label: "Role", kind: SEL, required: true, options: PARTY_ROLES }, { name: "name", label: "Name", required: true }, optional("party_ref", "Party register id"), optional("notes", "Notes", { kind: TXT })] },
  { key: "contract_party_end", kind: "contract", needsSub: true, title: "End a party's role", service: "contracts", path: "/v1/contracts/{id}/parties/{sub}/end", danger: true, done: "Party's role ended. It stays in the history.",
    description: "The party stays on record with the date and reason it ended.",
    fields: [{ name: "ended_on", label: "Ended on", kind: DATE, required: true }, reason()] },
  { key: "contract_review_request", kind: "contract", when: ["DRAFT", "REVIEW"], title: "Request a review", service: "contracts", path: "/v1/contracts/{id}/reviews", actor: "requested_by", done: "Review requested for this version.",
    description: "Finance, tax, security, privacy or procurement review of this version. Policies decide which are required before approval; you can ask for one the policy does not require. You cannot decide a review you requested.",
    fields: [{ name: "review_kind", label: "Review", kind: SEL, required: true, options: REVIEW_KINDS }] },
  { key: "contract_review_decide", kind: "contract", needsSub: true, title: "Decide a review", service: "contracts", path: "/v1/contracts/{id}/reviews/{sub}/decide", actor: "decided_by", done: "Review decided.",
    description: "Approved, or changes required. The decision is final for that request. The note is required.",
    fields: [{ name: "decision", label: "Decision", kind: SEL, required: true, options: [["APPROVED", "Approved"], ["CHANGES_REQUIRED", "Changes required"]] }, { name: "note", label: "Note", kind: TXT, required: true }] },
  { key: "contract_clause_link", kind: "contract", when: ["DRAFT", "REVIEW"], title: "Link a clause", service: "contracts", path: "/v1/contracts/{id}/clauses", done: "Clause linked.",
    description: "Records which clause the contract uses, with the clause's version and text hash as the clause library reported them. If the library cannot be reached the link is saved marked NOT_CHECKED. After approval the clause set is part of the approved version and cannot change.",
    fields: [{ name: "clause_id", label: "Clause id", required: true }, optional("position", "Position", { kind: NUM, hint: "Where it sits in the contract. Left blank, it goes last." })] },
  { key: "contract_clause_remove", kind: "contract", when: ["DRAFT", "REVIEW"], needsSub: true, title: "Remove a clause link", service: "contracts", path: "/v1/contracts/{id}/clauses/{sub}/remove", actor: "by", danger: true, done: "Clause link removed. It stays in the history.",
    description: "The link is kept with who removed it and why.", fields: [reason()] },
  { key: "review_policy_create", kind: "entity", title: "Add a contract review policy", service: "contracts", path: "/v1/contract-review-policies", entityQuery: true, done: "Review policy added. It applies to contracts approved from now on.",
    description: "Says which contracts need a finance, tax, security, privacy or procurement review before approval: by contract type, by a minimum value, or both. Blank fields do not narrow the policy, so a policy with neither applies to every contract. The policy is the tenant's; the permission is checked on the entity selected here.",
    fields: [optional("contract_type", "Contract type", { placeholder: "MSA" }), optional("min_value", "Minimum value", { kind: NUM }), { name: "review_kind", label: "Review required", kind: SEL, required: true, options: REVIEW_KINDS }] },
  { key: "review_policy_retire", kind: "review_policy", when: ["ACTIVE"], title: "Retire this policy", service: "contracts", path: "/v1/contract-review-policies/{id}/retire", entityQuery: true, danger: true, done: "Policy retired. Reviews already requested are unchanged.",
    description: "Contracts approved from now on are no longer held to it. The policy stays listed as retired.", fields: [] },

  // ── clause library (clause-template-svc) ──
  { key: "clause_submit_review", kind: "clause", when: ["DRAFT"], title: "Submit for legal review", service: "clauseTemplate", path: "/v1/clauses/{id}/submit-legal-review", done: "Submitted for legal review.",
    description: "Moves the clause to legal review. The person who submits it cannot approve it.", fields: [] },
  { key: "clause_approve", kind: "clause", when: ["LEGAL_REVIEW"], title: "Approve this clause", service: "clauseTemplate", path: "/v1/clauses/{id}/approve", done: "Clause approved.",
    description: "The person who submitted the clause cannot approve it. A clause written by AI is approved only on a person's confirmation that they have reviewed the text; without it the service refuses.",
    fields: [{ name: "human_legal_review_confirmed", label: "A person has reviewed this text", kind: "checkbox", hint: "Needed for AI-authored clauses. Tick it only if you have read and judged the text yourself." }] },
  { key: "clause_activate", kind: "clause", when: ["APPROVED"], title: "Activate this clause", service: "clauseTemplate", path: "/v1/clauses/{id}/activate", done: "Clause active. A clause it replaces is superseded.",
    description: "Puts the clause in force from its effective date. Contracts already executed keep the clause version they executed.", fields: [] },
  { key: "clause_retire", kind: "clause", when: ["ACTIVE"], title: "Retire this clause", service: "clauseTemplate", path: "/v1/clauses/{id}/retire", danger: true, done: "Clause retired.",
    description: "It can no longer be linked to a contract. Executed contracts keep the version they used.", fields: [] },
  { key: "clause_new_version", kind: "clause", when: ["APPROVED", "ACTIVE"], title: "Make a new version", service: "clauseTemplate", path: "/v1/clauses/{id}/new-version", done: "New version created as a draft. Open it from the clause list.",
    description: "An approved or active clause is not edited in place. This copies it into a new draft in the same family, which then goes through review and approval. The version it came from stays as it is.", fields: [] },
  { key: "clause_metadata", kind: "clause", title: "Set applicability and risk", service: "clauseTemplate", method: "PUT", path: "/v1/clauses/{id}/metadata", done: "Applicability and risk updated.",
    description: "Language, risk class, policy tags, the contract types it applies to and the approval owner. Leave a field blank to leave it as it is; at least one is needed. The text does not change.",
    fields: [optional("language", "Language", { placeholder: "en" }), { name: "risk_classification", label: "Risk", kind: SEL, options: RISK }, { name: "policy_tags", label: "Policy tags", kind: "list", hint: "Separated by commas or new lines." }, { name: "contract_types", label: "Contract types", kind: "list", hint: "Separated by commas or new lines." }, optional("approval_owner", "Approval owner")] },
  { key: "template_archive", kind: "template", when: ["ACTIVE"], title: "Archive this template", service: "clauseTemplate", path: "/v1/templates/{id}/archive", danger: true, done: "Template archived.",
    description: "Only an active template can be archived. Contracts built from it are not changed.", fields: [] },
  { key: "deviation_reject", kind: "deviation", when: ["PROPOSED"], title: "Reject this deviation rule", service: "clauseTemplate", path: "/v1/deviation-rules/{id}/reject", danger: true, done: "Deviation rule rejected.",
    description: "Final. You cannot decide a rule you proposed. The note is required.", fields: [{ name: "note", label: "Why", kind: TXT, required: true }] },
  { key: "deviation_retire", kind: "deviation", when: ["APPROVED"], title: "Retire this deviation rule", service: "clauseTemplate", path: "/v1/deviation-rules/{id}/retire", danger: true, done: "Deviation rule retired.",
    description: "The playbook stops using it. It stays on record. The note is required.", fields: [{ name: "note", label: "Why", kind: TXT, required: true }] },

  // ── contract obligations (obligation-tracking-svc) ──
  { key: "obligation_schedule", kind: "obligation", when: ["PLANNED"], title: "Schedule (certify the due date)", service: "obligationTracking", path: "/v1/obligations/{id}/schedule", actor: "scheduled_by", done: "Scheduled. The obligation is active with its due date and the basis it was certified from.",
    description: "Certifies the due date and makes the obligation active. The trigger and how the date is counted are required: an ambiguous trigger blocks certification. The clause span and the contract version are kept as evidence. If the source is a contract that has not been executed, the service refuses.",
    fields: [{ name: "trigger_description", label: "Trigger", kind: TXT, required: true }, { name: "calculation_method", label: "How the due date is counted", kind: TXT, required: true }, optional("source_clause_id", "Source clause id"), optional("source_span", "Source span", { kind: TXT, hint: "The words of the clause the date comes from, or a pointer to them." }), optional("source_contract_version", "Contract version it was read from", { kind: NUM })] },
  { key: "obligation_evidence", kind: "obligation", title: "Record evidence", service: "obligationTracking", path: "/v1/obligations/{id}/evidence", actor: "recorded_by", done: "Evidence recorded. It is kept and not edited.",
    description: "A document or vault record that supports the obligation: the source clause, completion, breach, waiver, a notice or a dispute. It is cited, not read: the service does not open the document. Completion can be made to require completion evidence.",
    fields: [{ name: "kind", label: "Kind", kind: SEL, required: true, options: EVIDENCE_KINDS }, { name: "reference", label: "Reference", required: true, hint: "The document or vault record." }, optional("description", "Description", { kind: TXT })] },
];

/** The same refusals the services give, with what to do about the ones that have a fix. The service's words are always kept. */
export function explainGovernanceRefusal(message: string): string | null {
  const m = message.toLowerCase();
  if (m.includes("required reviews are not approved")) {
    return `Required reviews are still open. Open the Reviews section: request the ones that are missing and have someone other than the requester decide them, then approve. ${message}`;
  }
  if (m.includes("a linked clause is not active")) {
    return `A clause linked to this contract is not in force. Remove it or replace it in the Clauses section before approving. ${message}`;
  }
  if (m.includes("document presented at execution is not the one that was approved")) {
    return `The document differs from the one approved, so the approval was invalidated. Review and approve this version again. ${message}`;
  }
  if (m.includes("an approved document digest is sealed")) {
    return `This contract was approved with a sealed document digest. Give the SHA-256 of the executed document. ${message}`;
  }
  if (m.includes("principal who requested a review may not decide it")) {
    return `Another person has to decide this review. ${message}`;
  }
  if (m.includes("clauses can only be linked or removed while")) {
    return `The clause set is fixed once the contract is approved. Invalidate the approval first if a protected change is needed. ${message}`;
  }
  if (m.includes("no clause is in force for this category")) {
    return `Nothing is in force for that category, jurisdiction and date. Auto-assembly is blocked, not guessed. ${message}`;
  }
  if (m.includes("more than one clause is in force")) {
    return `More than one clause is in force, so none is chosen for you. Resolve the playbook, then look again. ${message}`;
  }
  if (m.includes("authored clause language needs a human") || m.includes("human_legal_review_confirmed")) {
    return `This clause was written by AI. Read the text and, if you have reviewed it, tick the confirmation. ${message}`;
  }
  if (m.includes("clauses_not_in_force") || m.includes("template_clauses_not_in_force")) {
    return `A clause in this template is not in force. ${message}`;
  }
  if (m.includes("source contract has not been executed")) {
    return `The contract this obligation comes from has not been executed, so it cannot be scheduled yet. ${message}`;
  }
  if (m.includes("trigger_description and calculation_method are required")) {
    return `Say what triggers the date and how it is counted. An ambiguous trigger blocks the due date. ${message}`;
  }
  if (m.includes("evidence is required before this step")) {
    return `Record the evidence first (Record evidence), then try again. ${message}`;
  }
  return null;
}

/**
 * The path of a command, with the legal entity as a query parameter for the routes that check their permission on the
 * entity named there (the review policies belong to the tenant, the permission to an entity).
 */
export function withEntityQuery(cmd: Pick<Command, "entityQuery">, path: string, entityId: string): string {
  if (!cmd.entityQuery) return path;
  return `${path}${path.includes("?") ? "&" : "?"}legal_entity_id=${encodeURIComponent(entityId)}`;
}

// ── lookups on the contracts, clauses and obligations tabs ──────────────────

/** The query keys these forms use. They are namespaced so they cannot be mistaken for the tab's own. */
export const GOV_PARAM_KEYS = ["g_from", "g_to", "g_category", "g_jurisdiction", "g_contract_type", "g_as_of", "g_window", "g_contract", "g_view"] as const;
export type GovParamKey = (typeof GOV_PARAM_KEYS)[number];
export type GovParams = Partial<Record<GovParamKey, string>>;

/** Picks the lookup keys out of the raw search params, first value of each, empty values dropped. */
export function governanceParams(raw: Record<string, string | string[] | undefined>): GovParams {
  const out: GovParams = {};
  for (const k of GOV_PARAM_KEYS) {
    const v = raw[k];
    const one = Array.isArray(v) ? v[0] : v;
    if (typeof one === "string" && one.trim()) out[k] = one.trim();
  }
  return out;
}

/** A version number from a query value: a whole number from 1, or null. Never a default. */
export function versionParam(v: string | undefined): number | null {
  if (!v || !/^\d{1,6}$/.test(v)) return null;
  const n = Number(v);
  return n >= 1 ? n : null;
}

/** A date from a query value, only when it is a real calendar date. */
export function dateParam(v: string | undefined): string | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
}

/** The due-schedule window: 1 to 366 days, the range the service accepts, or null to leave it to the service. */
export function windowParam(v: string | undefined): number | null {
  if (!v || !/^\d{1,3}$/.test(v)) return null;
  const n = Number(v);
  return n >= 1 && n <= 366 ? n : null;
}

/** How a contract's clause-check marker reads. NOT_CHECKED is shown as such, never as a pass. */
export function clauseCheckText(check: string): string {
  switch (check) {
    case "ACTIVE": return "in force when linked";
    case "NOT_ACTIVE": return "not in force when linked";
    case "NOT_FOUND": return "not found in the clause library";
    case "NOT_CHECKED": return "NOT_CHECKED: the clause library was not asked";
    default: return check || "NOT_CHECKED";
  }
}

/** The review requirements in one line, so an approver sees what is in the way. */
export function reviewStanding(r: { required?: string[]; satisfied?: string[]; outstanding?: string[] }): string {
  const req = r.required ?? [];
  if (req.length === 0) return "No review is required by policy for this version.";
  const out = r.outstanding ?? [];
  return out.length === 0 ? `All ${req.length} required review${req.length === 1 ? " is" : "s are"} approved.` : `Outstanding before approval: ${out.map((k) => k.toLowerCase()).join(", ")}.`;
}
