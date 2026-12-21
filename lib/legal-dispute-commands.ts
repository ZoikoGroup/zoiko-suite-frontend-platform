// Write commands for obligation disputes (obligation-tracking-svc, directive Q1 to Q4), as data in the same shape as
// lib/register-commands.ts, so the same Server Action runs them: only a command named in a table can be sent, the
// service authorizes every command itself, and a refusal (403, 409, 422) is shown as the service gave it.
//
// A dispute is a case of its own, linked to an obligation and the exact revision it was raised against. The case
// commands act on a dispute picked in the obligation's drawer (`{sub}`), so they never carry the obligation's version:
// a child is not checked against its parent's. Raising a dispute does act on the obligation, and sends its version.
//
// DISPUTED is an overlay, not a status the console writes: the underlying fulfilment or breach state is unchanged, and
// a resolution does not complete, waive or undo anything. A remedy is a separate, independently approved command.
//
// Pure data. The type import is erased, so there is no import cycle with register-commands.ts.

import type { Command, Field } from "@/lib/register-commands";

const TXT = "textarea" as const;
const SEL = "select" as const;
const DATE = "date" as const;

const SCOPES = [["OBLIGATION", "The obligation"], ["BREACH", "The breach"], ["FULFILMENT", "Fulfilment"], ["DUE_DATE", "The due date"]] as const;
const OUTCOMES = [["UPHELD", "Upheld"], ["REJECTED", "Rejected"], ["PARTIALLY_UPHELD", "Partially upheld"], ["SETTLED", "Settled"], ["WITHDRAWN", "Withdrawn"]] as const;
const optional = (name: string, label: string, extra: Partial<Field> = {}): Field => ({ name, label, ...extra });
const evidence = (hint = "Documents or vault records, separated by commas or new lines. Cited, not read."): Field => ({ name: "evidence_refs", label: "Evidence references", kind: "list", required: true, hint });

export const OUTCOME_NOTE = "The outcome codes are a proposed set awaiting Legal's ratification. A decision does not complete, waive or undo anything on the obligation, and does not change its due date: a remedy is a separate command that someone else approves.";

export const LEGAL_DISPUTE_COMMANDS: readonly Command[] = [
  { key: "obligation_dispute_raise", kind: "obligation", when: ["ACTIVE", "DUE", "IN_PROGRESS", "BREACHED"], title: "Raise a dispute", service: "obligationTracking", path: "/v1/obligations/{id}/disputes", done: "Dispute raised. The obligation keeps its own status and shows a dispute overlay.",
    description: "Opens a case on this obligation, or challenges a breach: the breach fact and its date are preserved as they stand. While it is open, Complete, Waive, Supersede and record-breach are refused for the disputed scope, but evidence, notices, mitigation and the overdue report carry on. One open case per obligation. A settled, waived or superseded obligation cannot be disputed.",
    fields: [optional("disputed_scope", "What is disputed", { kind: SEL, options: SCOPES, hint: "The breach for a breached obligation, otherwise the obligation, when left blank." }), { name: "reason", label: "Reason", kind: TXT, required: true }, optional("counterparty_position", "Counterparty's position", { kind: TXT }), evidence("At least one is required. Each is also recorded as dispute evidence on the obligation.")] },
  { key: "obligation_dispute_start_review", kind: "obligation", needsSub: true, title: "Start the review", service: "obligationTracking", path: "/v1/obligation-disputes/{sub}/start-review", done: "Review started.",
    description: "Moves a raised case into review. The reviewer must be a different person from the one who raised it, checked by identity and not by role.", fields: [optional("note", "Note", { kind: TXT })] },
  { key: "obligation_dispute_escalate", kind: "obligation", needsSub: true, title: "Escalate", service: "obligationTracking", path: "/v1/obligation-disputes/{sub}/escalate", done: "Case escalated.",
    description: "Optional step before a decision, for a raised case or one under review.", fields: [{ name: "escalation_reason", label: "Why it is escalated", kind: TXT, required: true }] },
  { key: "obligation_dispute_resolve", kind: "obligation", needsSub: true, title: "Resolve", service: "obligationTracking", path: "/v1/obligation-disputes/{sub}/resolve", danger: true, done: "Case resolved. The obligation was not changed.",
    description: `Decides a case that is under review or escalated. Final. ${OUTCOME_NOTE} The decision-maker must be independent of the person who raised the case.`,
    fields: [{ name: "outcome_code", label: "Outcome", kind: SEL, required: true, options: OUTCOMES }, { name: "resolution", label: "Reason for the decision", kind: TXT, required: true }, { name: "policy_version", label: "Dispute policy version", required: true, hint: "The version of the dispute policy the decision was taken under." }, optional("resolution_scope", "Scope decided", { kind: SEL, options: SCOPES, hint: "The disputed scope when left blank. It cannot be wider than that." }), optional("remedy_command_refs", "Remedy command references", { kind: "list", hint: "Separately issued remedy commands. Recorded only, never applied here." }), evidence()] },
  { key: "obligation_dispute_withdraw", kind: "obligation", needsSub: true, title: "Withdraw", service: "obligationTracking", path: "/v1/obligation-disputes/{sub}/withdraw", danger: true, done: "Case withdrawn.",
    description: "Ends an open case without a decision. Final. The case and its history stay on record.", fields: [{ name: "withdrawal_reason", label: "Why it is withdrawn", kind: TXT, required: true }] },
  { key: "obligation_dispute_deadline_override", kind: "obligation", needsSub: true, title: "Record a deadline exception", service: "obligationTracking", path: "/v1/obligation-disputes/{sub}/deadline-override", done: "Deadline exception recorded. The due date itself was not rewritten.",
    description: "An authorized exception to the due date while the case is open. The original date stays, and automatic due and overdue handling carries on from it. Needs the authority behind the exception.",
    fields: [{ name: "revised_due_date", label: "Revised due date", kind: DATE, required: true }, { name: "authority_reference", label: "Authority for the exception", required: true }, optional("original_due_date", "Original due date", { kind: DATE, hint: "Must equal the obligation's current due date when given." }), evidence()] },
  { key: "obligation_dispute_reconcile", kind: "obligation", needsSub: true, title: "Reconcile a legacy case", service: "obligationTracking", path: "/v1/obligation-disputes/{sub}/reconcile", done: "Case reconciled.",
    description: "For a case that existed before disputes became their own record and could not be classified. A reviewer checks it and records the evidence. If the obligation still carries the old DISPUTED status, say which underlying status it really has.",
    fields: [optional("underlying_status", "Underlying status", { kind: SEL, options: [["ACTIVE", "Active"], ["DUE", "Due"], ["IN_PROGRESS", "In progress"], ["BREACHED", "Breached"]], hint: "Required only when the obligation still carries the legacy DISPUTED status." }), { name: "note", label: "Note", kind: TXT, required: true }, evidence()] },
];
