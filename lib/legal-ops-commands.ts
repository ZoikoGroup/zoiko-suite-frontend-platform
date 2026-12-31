// Write commands for the legal services' routes that had no console caller: contract variations, clause and template
// edits, deviation rules, the counterparty CRM, share-transaction steps, ownership snapshots, corporate-action and
// obligation edits.
//
// They use the same command shape as lib/register-commands.ts and run through the same Server Action, so the same
// rules hold: the action runs only a command named here, the services authorize every command themselves, and a
// refusal is shown as the service gave it. Where a service refuses an actor that is not the calling principal
// (proposed_by, decided_by, updated_by) the command names it in `actor` and the console fills it from the session.
//
// Pure data. The type import is erased, so there is no import cycle with register-commands.ts.

import type { Command, Field } from "@/lib/register-commands";

const TXT = "textarea" as const;
const DATE = "date" as const;
const NUM = "number" as const;
const SEL = "select" as const;

const CRM_PURPOSE = "legal.counterparty.maintenance";

const CLAUSE_CATEGORIES = [["CONFIDENTIALITY", "Confidentiality"], ["INDEMNIFICATION", "Indemnification"], ["TERMINATION", "Termination"], ["LIABILITY", "Liability"], ["GOVERNING_LAW", "Governing law"], ["PAYMENT_TERMS", "Payment terms"], ["OTHER", "Other"]] as const;
const RISK = [["LOW", "Low"], ["MEDIUM", "Medium"], ["HIGH", "High"], ["CRITICAL", "Critical"]] as const;
const ACTION_TYPES = [["MERGER", "Merger"], ["ACQUISITION", "Acquisition"], ["SHARE_ISSUANCE", "Share issuance"], ["SHARE_BUYBACK", "Share buyback"], ["RESTRUCTURE", "Restructure"], ["DIVIDEND_DECLARATION", "Dividend declaration"], ["NAME_CHANGE", "Name change"]] as const;
const STAGES = [["LEAD", "Lead"], ["QUALIFIED", "Qualified"], ["PROPOSAL", "Proposal"], ["NEGOTIATION", "Negotiation"]] as const;

const note = (label = "Note"): Field => ({ name: "note", label, kind: TXT, hint: "Recorded with the decision." });
const reason = (label = "Reason"): Field => ({ name: "reason", label, kind: TXT, required: true });
const optional = (name: string, label: string, extra: Partial<Field> = {}): Field => ({ name, label, ...extra });

export const LEGAL_OPS_COMMANDS: readonly Command[] = [
  // ── contract variations (contract-lifecycle-svc) ──
  { key: "variation_propose", kind: "contract", when: ["EFFECTIVE"], title: "Propose a variation", service: "contracts", path: "/v1/contracts/{id}/variations", actor: "proposed_by", done: "Variation proposed. The contract is unchanged until it is approved by someone else and applied.",
    description: "A change to an effective contract's title, description, counterparty name or total value. Proposing changes nothing: someone other than you must approve it, and it is applied as a separate step. Leave a term blank to leave it as it is.",
    fields: [reason("Why the change is needed"), optional("title", "New title"), optional("description", "New description", { kind: TXT }), optional("counterparty_name", "New counterparty name"), optional("total_value", "New total value", { kind: NUM, hint: "Greater than zero." })] },
  { key: "variation_approve", kind: "contract", needsSub: true, title: "Approve a variation", service: "contracts", path: "/v1/contracts/{id}/variations/{sub}/approve", actor: "decided_by", done: "Variation approved. It is not applied yet.",
    description: "You cannot approve a variation you proposed. Approving changes nothing on the contract.", fields: [note()] },
  { key: "variation_reject", kind: "contract", needsSub: true, title: "Reject a variation", service: "contracts", path: "/v1/contracts/{id}/variations/{sub}/reject", actor: "decided_by", danger: true, done: "Variation rejected.",
    description: "Final. The contract is unchanged.", fields: [note("Reason")] },
  { key: "variation_withdraw", kind: "contract", needsSub: true, title: "Withdraw a variation", service: "contracts", path: "/v1/contracts/{id}/variations/{sub}/withdraw", actor: "decided_by", danger: true, done: "Variation withdrawn.",
    description: "Only the person who proposed it can withdraw it, and only while it is still proposed.", fields: [note("Reason")] },
  { key: "variation_apply", kind: "contract", needsSub: true, title: "Apply an approved variation", service: "contracts", path: "/v1/contracts/{id}/variations/{sub}/apply", actor: "applied_by", danger: true, done: "Variation applied to the contract.",
    description: "Writes the approved terms to the contract. It is refused if the contract has changed since the variation was proposed.", fields: [] },

  // ── clauses, templates, deviation rules (clause-template-svc) ──
  { key: "clause_update", kind: "clause", when: ["DRAFT", "LEGAL_REVIEW"], title: "Edit this clause", service: "clauseTemplate", method: "PUT", path: "/v1/clauses/{id}", actor: "updated_by", done: "Clause updated. The previous text stays in the version history.",
    description: "Only a draft or a clause in legal review can be edited. An approved clause is dated evidence and is changed by a new clause, not in place. Leave a field blank to leave it as it is.",
    fields: [optional("title", "Title"), { name: "category", label: "Category", kind: SEL, options: CLAUSE_CATEGORIES }, optional("body", "Clause text", { kind: TXT }), optional("jurisdiction_id", "Jurisdiction"), optional("effective_to", "Effective to", { kind: DATE }), { name: "change_summary", label: "What changed", kind: TXT, required: true }] },
  { key: "template_create", kind: "entity", title: "Create a contract template", service: "clauseTemplate", path: "/v1/templates", withEntity: true, actor: "created_by", done: "Template created.",
    description: "A set of clauses for a type of contract. It starts as a draft and is approved separately.",
    fields: [{ name: "title", label: "Title", required: true }, { name: "contract_type", label: "Contract type", required: true, placeholder: "MSA" }, optional("description", "Description", { kind: TXT }), { name: "clause_ids", label: "Clause ids", kind: "list", required: true, hint: "Clause ids, separated by commas or new lines." }, { name: "jurisdiction_id", label: "Jurisdiction", required: true }, { name: "effective_from", label: "Effective from", kind: DATE, required: true }, optional("effective_to", "Effective to", { kind: DATE })] },
  { key: "template_update", kind: "template", title: "Edit this template", service: "clauseTemplate", method: "PUT", path: "/v1/templates/{id}", actor: "updated_by", done: "Template updated.",
    description: "Leave a field blank to leave it as it is. The service decides whether the template can still be edited in its current status.",
    fields: [optional("title", "Title"), optional("contract_type", "Contract type"), optional("description", "Description", { kind: TXT }), { name: "clause_ids", label: "Clause ids", kind: "list", hint: "Replaces the list. Separate with commas or new lines." }, optional("jurisdiction_id", "Jurisdiction"), optional("effective_to", "Effective to", { kind: DATE })] },
  { key: "template_approve", kind: "template", title: "Approve this template", service: "clauseTemplate", path: "/v1/templates/{id}/approve", done: "Template approved.",
    description: "Approval is recorded under your name.", fields: [] },
  { key: "deviation_create", kind: "entity", title: "Propose a deviation rule", service: "clauseTemplate", path: "/v1/deviation-rules", withEntity: true, actor: "proposed_by", done: "Deviation rule proposed. Someone else must approve it.",
    description: "A playbook rule saying how much a departure from a clause matters in a jurisdiction. It takes effect only when someone other than you approves it.",
    fields: [optional("clause_id", "Clause id", { hint: "Leave blank for a rule that is not about one clause." }), { name: "jurisdiction_id", label: "Jurisdiction", required: true }, { name: "risk_classification", label: "Risk", kind: SEL, required: true, options: RISK }, { name: "description", label: "Rule", kind: TXT, required: true }] },
  { key: "deviation_approve", kind: "deviation", when: ["PROPOSED"], title: "Approve this deviation rule", service: "clauseTemplate", path: "/v1/deviation-rules/{id}/approve", done: "Deviation rule approved.",
    description: "You cannot approve a rule you proposed.", fields: [] },

  // ── counterparty CRM (counterparty-management-svc) ──
  { key: "relationship_create", kind: "entity", title: "Open a relationship", service: "counterparty", path: "/v1/relationships", withEntity: true, purpose: CRM_PURPOSE, done: "Relationship opened as a prospect.",
    description: "A commercial relationship with a party. A counterparty named here is only a candidate: it becomes the linked party when someone confirms it.",
    fields: [optional("candidate_counterparty_id", "Candidate counterparty id"), optional("source", "Source"), optional("channel", "Channel"), optional("owner_principal_id", "Owner principal id")] },
  { key: "relationship_confirm_link", kind: "relationship", title: "Confirm the counterparty link", service: "counterparty", path: "/v1/relationships/{id}/confirm-party-link", purpose: CRM_PURPOSE, done: "Counterparty linked.",
    description: "Confirms which registered counterparty this relationship is with. Refused when there is no candidate to confirm.", fields: [{ name: "counterparty_id", label: "Counterparty id", required: true }] },
  { key: "relationship_interaction", kind: "relationship", when: ["PROSPECT", "ACTIVE", "DORMANT"], title: "Log an interaction", service: "counterparty", path: "/v1/relationships/{id}/interactions", purpose: CRM_PURPOSE, done: "Interaction logged.",
    description: "A call, meeting or message. It is added to the timeline and never edited.", fields: [{ name: "interaction_type", label: "Type", required: true, placeholder: "CALL" }, optional("channel", "Channel"), optional("notes", "Notes", { kind: TXT })] },
  { key: "relationship_opportunity", kind: "relationship", when: ["PROSPECT", "ACTIVE", "DORMANT"], title: "Open an opportunity", service: "counterparty", path: "/v1/relationships/{id}/opportunities", withEntity: true, purpose: CRM_PURPOSE, done: "Opportunity opened.",
    description: "A piece of potential business with this party. It starts at the lead stage.", fields: [{ name: "name", label: "Name", required: true }, optional("value", "Value", { kind: NUM }), optional("currency", "Currency", { placeholder: "USD" }), optional("owner_principal_id", "Owner principal id")] },
  { key: "relationship_activate", kind: "relationship", when: ["PROSPECT", "DORMANT"], title: "Activate", service: "counterparty", path: "/v1/relationships/{id}/activate", purpose: CRM_PURPOSE, done: "Relationship activated.", description: "The relationship is live.", fields: [] },
  { key: "relationship_dormant", kind: "relationship", when: ["ACTIVE"], title: "Mark dormant", service: "counterparty", path: "/v1/relationships/{id}/mark-dormant", purpose: CRM_PURPOSE, done: "Relationship marked dormant.", description: "No activity for now. It can be activated again.", fields: [optional("reason", "Reason", { kind: TXT })] },
  { key: "relationship_close", kind: "relationship", when: ["PROSPECT", "ACTIVE", "DORMANT"], title: "Close", service: "counterparty", path: "/v1/relationships/{id}/close", purpose: CRM_PURPOSE, danger: true, done: "Relationship closed.", description: "Final.", fields: [optional("closure_reason", "Reason", { kind: TXT })] },
  { key: "relationship_merge", kind: "relationship", when: ["PROSPECT", "ACTIVE", "DORMANT"], title: "Merge into another relationship", service: "counterparty", path: "/v1/relationships/{id}/merge", purpose: CRM_PURPOSE, danger: true, done: "Relationship merged.",
    description: "This relationship becomes a record of the one you name, and is not used again. Refused if either is already merged.", fields: [{ name: "target_relationship_id", label: "Merge into (relationship id)", required: true }] },
  { key: "relationship_link", kind: "relationship", title: "Link a commercial record", service: "counterparty", path: "/v1/relationships/{id}/commercial-links", purpose: CRM_PURPOSE, done: "Record linked.",
    description: "Points at a contract, order or invoice in another service. The id is carried as given and not checked there.", fields: [{ name: "linked_object_type", label: "Type", required: true, placeholder: "CONTRACT" }, { name: "linked_object_id", label: "Id", required: true }] },
  { key: "relationship_consent", kind: "relationship", title: "Record consent", service: "counterparty", path: "/v1/relationships/{id}/consent", purpose: CRM_PURPOSE, done: "Consent recorded.",
    description: "Granted or withdrawn, for one purpose. Each entry is kept; a withdrawal does not remove the grant it follows.", fields: [{ name: "consent_type", label: "Consent for", required: true, placeholder: "MARKETING_EMAIL" }, { name: "consent_status", label: "Status", kind: SEL, required: true, options: [["GRANTED", "Granted"], ["WITHDRAWN", "Withdrawn"]] }, optional("basis", "Basis", { kind: TXT })] },
  { key: "opportunity_stage", kind: "opportunity", when: ["OPEN"], title: "Move to a stage", service: "counterparty", path: "/v1/opportunities/{id}/stage", purpose: CRM_PURPOSE, done: "Stage recorded.",
    description: "Each move is kept with who made it. Closing is a separate step.", fields: [{ name: "stage", label: "Stage", kind: SEL, required: true, options: STAGES }, optional("reason", "Reason", { kind: TXT })] },
  { key: "opportunity_close", kind: "opportunity", when: ["OPEN"], title: "Close", service: "counterparty", path: "/v1/opportunities/{id}/close", purpose: CRM_PURPOSE, danger: true, done: "Opportunity closed.",
    description: "Final: won or lost.", fields: [{ name: "won", label: "Won", kind: "checkbox" }, optional("reason", "Reason", { kind: TXT })] },

  // ── ownership (corporate-actions-svc) ──
  { key: "share_txn_approve", kind: "share_txn", when: ["PROPOSED"], title: "Approve", service: "corporateActions", path: "/v1/share-transactions/{id}/approve", done: "Transaction approved. It is not in effect yet.",
    description: "You cannot approve a transaction you proposed.", fields: [] },
  { key: "share_txn_effect", kind: "share_txn", when: ["APPROVED"], title: "Take into effect", service: "corporateActions", path: "/v1/share-transactions/{id}/effect", danger: true, done: "Transaction in effect. The cap table now reflects it.",
    description: "Changes the cap table. Refused if it would exceed the authorised quantity or move shares the holder does not hold.", fields: [] },
  { key: "share_txn_register", kind: "share_txn", when: ["EFFECTIVE"], title: "Record entry in the register", service: "corporateActions", path: "/v1/share-transactions/{id}/register", done: "Entry recorded.",
    description: "The reference of the statutory register entry, as given and not checked.", fields: [{ name: "register_ref", label: "Register reference", required: true }] },
  { key: "share_txn_reverse", kind: "share_txn", when: ["EFFECTIVE", "REGISTERED"], title: "Reverse", service: "corporateActions", path: "/v1/share-transactions/{id}/reverse", danger: true, done: "Reversal recorded as a new transaction.",
    description: "Adds an opposite transaction. The original stays in the history. A certified snapshot it makes out of date is announced, not changed.", fields: [reason()] },
  { key: "snapshot_certify", kind: "entity", title: "Certify an ownership snapshot", service: "corporateActions", path: "/v1/ownership-snapshots", withEntity: true, done: "Snapshot certified.",
    description: "Fixes the cap table as of a date, with a content hash. If the register later changes for that date, the snapshot stays as certified and is shown as no longer current.", fields: [optional("as_of", "As of", { kind: DATE, hint: "Today when left blank." })] },
  { key: "caction_update", kind: "caction", when: ["PROPOSED"], title: "Edit this action", service: "corporateActions", method: "PUT", path: "/v1/corporate-actions/{id}", actor: "updated_by", done: "Corporate action updated.",
    description: "Only a proposed action can be edited. Status is not editable: it moves only through its own steps. Leave a field blank to leave it as it is.",
    fields: [optional("title", "Title"), { name: "action_type", label: "Type", kind: SEL, options: ACTION_TYPES }, optional("description", "Description", { kind: TXT }), optional("resolution_id", "Resolution id", { hint: "Checked against board-resolutions-svc." }), optional("effective_date", "Effective date", { kind: DATE }), optional("valuation_amount", "Valuation", { kind: NUM }), optional("currency", "Currency"), optional("effective_to", "Effective to", { kind: DATE })] },

  // ── contract obligations (obligation-tracking-svc) ──
  { key: "obligation_update", kind: "obligation", title: "Edit this obligation", service: "obligationTracking", method: "PUT", path: "/v1/obligations/{id}", actor: "updated_by", done: "Obligation updated.",
    description: "Leave a field blank to leave it as it is. Its status moves only through its own steps. The service refuses an edit that its current status does not allow.",
    fields: [optional("title", "Title"), optional("description", "Description", { kind: TXT }), { name: "risk_level", label: "Risk level", kind: SEL, options: RISK }, optional("due_date", "Due date", { kind: DATE }), optional("assigned_to", "Assigned to"), optional("effective_to", "Effective to", { kind: DATE })] },
];
