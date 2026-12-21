// Licence and permit deadline evaluation (obligations-svc). Two different things, kept apart on purpose:
//
//  - A certified deadline evaluation of a PERMIT (permit_deadline_*): the service derives the legal clock from the
//    permit's facts, the applicability decision, a certified rule and the calendar. The request carries identifiers
//    only. The answer is CERTIFIED, or NOT_CONFIGURED / NOT_CHECKED / BLOCKED with the reasons and the action someone
//    has to take; only CERTIFIED carries a date. A preview is never certified.
//  - A jurisdiction licence evaluation (licence_evaluate): the validity window jurisdiction-rules-svc gives for a
//    licence type, recorded as it was answered. It is LEGACY_UNVERIFIED and never starts a certified clock.
//
// The console shows what the service answered and never fills in a date, an offset or a rule. Same command shape as
// lib/register-commands.ts and the same Server Action.
//
// Pure data. The type import is erased, so there is no import cycle with register-commands.ts.

import type { Command } from "@/lib/register-commands";

const TXT = "textarea" as const;
const DATE = "date" as const;

export const LEGAL_LICENCE_COMMANDS: readonly Command[] = [
  { key: "permit_deadline_evaluate", kind: "permit", title: "Evaluate the renewal deadline", service: "obligations", path: "/v1/licence-deadline-evaluations", withEntity: true, idAs: "permit_id", versionFrom: "chain", done: "Evaluation recorded.",
    description: "Asks the service to work out this permit's legal deadline from the permit's facts, the applicability decision, a certified rule and the calendar. You give identifiers only: no date, rule or calendar can be entered. The result is recorded whatever it is. CERTIFIED carries the deadline; anything else says what is missing and who has to act, and has no deadline. If nothing has changed since the last evaluation the service returns that one. A changed permit or rule makes a new evaluation and keeps the earlier ones.",
    fields: [{ name: "applicability_decision_id", label: "Applicability decision id", hint: "The governed decision that names the licence rule. Without it the result is NOT_CONFIGURED." }, { name: "note", label: "Note", kind: TXT, hint: "At most 500 characters." }] },
  { key: "permit_deadline_preview", kind: "permit", title: "Preview the renewal deadline", service: "obligations", path: "/v1/licence-deadline-evaluations:preview", withEntity: true, idAs: "permit_id", done: "Preview calculated. Nothing was recorded.",
    description: "The same question as an evaluation, for drafting: nothing is recorded or announced and the answer is never certified. If the rules, calendar or permits register cannot answer, it says nothing was checked.",
    fields: [{ name: "applicability_decision_id", label: "Applicability decision id", hint: "The governed decision that names the licence rule." }] },
  { key: "licence_evaluate", kind: "entity", title: "Evaluate a licence's validity window", service: "obligations", path: "/v1/licence-evaluations", withEntity: true, done: "Licence evaluation recorded.",
    description: "Asks the jurisdiction service for the validity window of a licence type and records its answer as given: valid until, renewal window, grace. This service never works the dates out. The record is LEGACY_UNVERIFIED and never starts a certified deadline; use a permit's deadline evaluation for that. With no rule for the licence the outcome is recorded without dates.",
    fields: [{ name: "jurisdiction", label: "Jurisdiction", required: true, hint: "A jurisdiction code, for example GB." }, { name: "licence_code", label: "Licence code", required: true }, { name: "issue_date", label: "Issue date", kind: DATE, required: true }, { name: "expiry_date", label: "Expiry date", kind: DATE, hint: "The last valid day as printed on the licence. Optional when the licence type has a fixed term." }, { name: "as_of", label: "As of", kind: DATE, required: true }, { name: "obligation_id", label: "Obligation id", hint: "Optional: an obligation of this entity this evaluation is the source of." }] },
];

/** What a deadline evaluation's answer means, so a recorded refusal is not shown as a success. */
export function describeDeadlineResult(key: string, data: unknown): { status: "ok" | "error"; message: string } | null {
  if ((key !== "permit_deadline_evaluate" && key !== "permit_deadline_preview") || !data || typeof data !== "object") return null;
  const d = data as { result?: unknown; unchanged?: unknown; certified?: unknown; warnings?: unknown; action_required?: { summary?: unknown } };
  const result = typeof d.result === "string" ? d.result : "";
  if (!result) return null;
  const warn = Array.isArray(d.warnings) ? d.warnings.filter((w): w is string => typeof w === "string").join(" ") : "";
  if (key === "permit_deadline_preview") {
    return { status: "ok", message: `Preview, not recorded and never certified: ${result}.${warn ? ` ${warn}` : ""}` };
  }
  if (d.unchanged === true) return { status: "ok", message: `Nothing has changed since the last evaluation (${result}); that one stands.` };
  if (result === "CERTIFIED") return { status: "ok", message: "Evaluation recorded: CERTIFIED. The deadline is shown in the permit's evaluations." };
  const action = typeof d.action_required?.summary === "string" ? ` Action needed: ${d.action_required.summary}` : "";
  return { status: "ok", message: `Evaluation recorded: ${result}. No deadline was certified.${action}` };
}
