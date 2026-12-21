// Write commands for a board or shareholder resolution (LEG-04, board-resolutions-svc), as data in the same shape as
// lib/register-commands.ts, so the same Server Action runs them: only a command named in a table can be sent, the
// service authorizes every command itself, and a refusal (403, 409, 422) is shown as the service gave it.
//
// Statuses in `when` come from the rules the service enforces and only keep the list to what can apply.
//
// Pure data. The type import is erased, so there is no import cycle with register-commands.ts.

import type { Command, Field } from "@/lib/register-commands";

const TXT = "textarea" as const;
const SEL = "select" as const;
const DATE = "date" as const;

/** Said on the amend command and again by the drawer: a text change voids the votes already cast. */
export const AMEND_WARNING = "Amending the text voids every vote already cast. The voided votes are kept in the invalidation ledger and the voters must vote again on the new text.";

/** What an execution does and does not do. The service states it in its answer; the console repeats it before the command is sent. */
export const EXECUTE_NOTE = "Execution records that the resolution was signed. It is authorization evidence only: the target action is performed by the domain that owns it, never here.";

const reason = (label = "Reason"): Field => ({ name: "reason", label, kind: TXT, required: true });
const optional = (name: string, label: string, extra: Partial<Field> = {}): Field => ({ name, label, ...extra });

const DECIDED = ["PASSED", "FAILED", "EXECUTED", "SUPERSEDED"] as const;

export const LEGAL_RESOLUTION_COMMANDS: readonly Command[] = [
  { key: "resolution_propose", kind: "resolution", when: ["DRAFT"], title: "Propose", service: "boardResolutions", path: "/v1/resolutions/{id}/propose", done: "Resolution proposed. Its text is now frozen as a digest.",
    description: "Moves a draft to proposed and freezes the digest of its text. Voting is opened as a separate step.", fields: [] },
  { key: "resolution_amend_text", kind: "resolution", when: ["DRAFT", "PROPOSED", "OPEN"], title: "Amend the text", service: "boardResolutions", path: "/v1/resolutions/{id}/amend-text", danger: true, done: "Text amended. Any votes already cast were voided.",
    description: AMEND_WARNING + " Once voting has closed the text is locked and the service refuses.",
    fields: [{ name: "content", label: "New text", kind: TXT, required: true }, reason("Why the text changes")] },
  { key: "resolution_open_voting", kind: "resolution", when: ["PROPOSED"], title: "Open voting", service: "boardResolutions", path: "/v1/resolutions/{id}/open-voting", done: "Voting opened under the approved voting policy and the frozen entitlement snapshot.",
    description: "Voting opens only under an approved voting policy and an entitlement snapshot of this resolution. The policy states the quorum and the rule; the snapshot states who may vote. The service refuses, with a stable code, while a blocker remains: policy not approved or not applicable, snapshot missing or stale, register not verified, an eligible holder without a verified identity binding, or a conflicted voter.",
    fields: [{ name: "voting_policy_id", label: "Voting policy id", required: true, hint: "An approved, currently effective voting policy for this legal entity." }, { name: "entitlement_snapshot_id", label: "Entitlement snapshot id", required: true, hint: "An entitlement snapshot created for this resolution." }] },
  { key: "resolution_vote", kind: "resolution", when: ["OPEN"], title: "Cast your vote", service: "boardResolutions", path: "/v1/resolutions/{id}/vote", done: "Vote recorded.",
    description: "Your own vote, for a meeting resolution. You must be on the frozen voter population, and a vote is recorded once. A written-consent resolution takes a consent instead.",
    fields: [{ name: "vote", label: "Vote", kind: SEL, required: true, options: [["FOR", "For"], ["AGAINST", "Against"], ["ABSTAIN", "Abstain"]] }] },
  { key: "resolution_consent", kind: "resolution", when: ["OPEN"], title: "Record your consent", service: "boardResolutions", path: "/v1/resolutions/{id}/consent", done: "Consent recorded.",
    description: "Your own consent, for a written-consent resolution. It is kept in the same ledger as a vote. A meeting resolution takes a vote instead.",
    fields: [{ name: "consent", label: "Consent", kind: SEL, required: true, options: [["GIVEN", "Given"], ["DECLINED", "Declined"], ["ABSTAIN", "Abstain"]] }] },
  { key: "resolution_conflict", kind: "resolution", when: ["OPEN"], title: "Declare a conflict", service: "boardResolutions", path: "/v1/resolutions/{id}/conflicts", done: "Conflict recorded against you.",
    description: "Your own conflict of interest, recorded and kept beside your vote. The declarant is always you. Recusal rules are not applied (NOT_EVALUATED): the declaration does not remove your vote.",
    fields: [{ name: "nature", label: "Nature of the conflict", kind: TXT, required: true }] },
  { key: "resolution_close_voting", kind: "resolution", when: ["OPEN"], title: "Close voting", service: "boardResolutions", path: "/v1/resolutions/{id}/close-voting", danger: true, done: "Voting closed and the outcome decided.",
    description: "Independent certification: counts the votes against the frozen policy and decides the resolution, passed or failed. Final. The certifier must be neither the person who opened voting nor the creator. The service rechecks the text digest, the policy, the entitlement snapshot and each voter's identity binding, and refuses if any changed or if required evidence is missing.",
    fields: [optional("document_vault_id", "Document reference", { hint: "A document-vault reference for the decision. Carried as given and not checked against the vault." })] },
  { key: "resolution_restart_voting", kind: "resolution", when: ["OPEN"], title: "Restart voting", service: "boardResolutions", path: "/v1/resolutions/{id}/restart-voting", danger: true, done: "Voting restarted: the policy and snapshot were released and the resolution is back to proposed. Earlier ballots are kept.",
    description: "A controlled restart, needed after a material change (text, policy or voter population) while voting is open. Earlier ballots are preserved in the ledger and voting reopens as a new round.", fields: [reason("Why voting restarts")] },
  { key: "resolution_approve_minutes", kind: "resolution", when: DECIDED, title: "Approve the minutes", service: "boardResolutions", path: "/v1/resolutions/{id}/approve-minutes", danger: true, done: "Minutes approved.",
    description: "Approved once, by someone other than the drafter. The document reference is carried as given: the minutes are NOT_CHECKED against the document vault.",
    fields: [{ name: "minutes_document_vault_id", label: "Minutes document reference", required: true }, optional("minutes_digest", "Minutes digest", { hint: "SHA-256 of the minutes document, if you computed one. It is stored, not compared with the vault." })] },
  { key: "resolution_execute", kind: "resolution", when: ["PASSED"], title: "Execute", service: "boardResolutions", path: "/v1/resolutions/{id}/execute", danger: true, done: "Resolution executed: authorization evidence only, no target action performed.",
    description: EXECUTE_NOTE + " Not by the drafter. The service refuses without the signed document evidence.",
    fields: [{ name: "execution_document_vault_id", label: "Signed document reference", required: true, hint: "Carried as given: NOT_CHECKED against the document vault." }, optional("execution_reference", "Execution reference")] },
  { key: "resolution_supersede", kind: "resolution", when: ["PASSED", "EXECUTED"], title: "Supersede", service: "boardResolutions", path: "/v1/resolutions/{id}/supersede", danger: true, done: "Resolution superseded.",
    description: "Another passed or executed resolution of the same legal entity replaces this one. Final.",
    fields: [{ name: "superseded_by", label: "Replacing resolution id", required: true }] },
  { key: "resolution_archive", kind: "resolution", when: ["FAILED", "EXECUTED", "SUPERSEDED"], title: "Archive", service: "boardResolutions", path: "/v1/resolutions/{id}/archive", danger: true, done: "Resolution archived.",
    description: "Puts a failed, executed or superseded resolution away. It stays readable with its evidence.", fields: [reason("Why it is archived")] },
  { key: "meeting_create", kind: "entity", title: "Schedule a meeting", service: "boardResolutions", path: "/v1/meetings", withEntity: true, actor: "created_by", done: "Meeting scheduled.",
    description: "Schedules a board or shareholder meeting for the selected legal entity. Resolutions are raised under it.",
    fields: [{ name: "title", label: "Title", required: true }, { name: "scheduled_at", label: "Scheduled at", kind: DATE, timestamp: true, required: true, hint: "The day of the meeting." }, optional("location", "Location"), { name: "effective_from", label: "Effective from", kind: DATE, required: true }] },
  { key: "resolution_create", kind: "entity", title: "Raise a resolution", service: "boardResolutions", path: "/v1/resolutions", withEntity: true, actor: "created_by", done: "Resolution created.",
    description: "Creates a resolution as a draft, so its text can still be edited, and proposes it as a separate step. A written-consent resolution is voted on by consent, not at a meeting.",
    fields: [{ name: "title", label: "Title", required: true }, { name: "resolution_number", label: "Resolution number" }, { name: "category", label: "Category", kind: SEL, required: true, options: [["GOVERNANCE", "Governance"], ["FINANCIAL", "Financial"], ["OPERATIONAL", "Operational"], ["EXECUTIVE", "Executive"], ["STATUTORY", "Statutory"]] }, { name: "mode", label: "Mode", kind: SEL, required: true, options: [["MEETING", "At a meeting"], ["WRITTEN_CONSENT", "Written consent"]] }, optional("meeting_id", "Meeting id", { hint: "Required for a meeting resolution." }), { name: "content", label: "Text", kind: TXT, required: true }, { name: "effective_from", label: "Effective from", kind: DATE, required: true }, optional("effective_to", "Effective to", { kind: DATE })],
    fixed: { draft: true } },
];

/** A plain next step for the refusals a resolution command is most likely to meet. The service's own words follow, unchanged. Undefined when the refusal is not one of these. */
export function explainResolutionRefusal(message: string): string | undefined {
  const m = message.toLowerCase();
  if (m.includes("text is locked once voting has closed")) return `The text can no longer change: voting has closed. If the wording is wrong, supersede this resolution with a new one. ${message}`;
  if (m.includes("no longer matches its frozen digest")) return `The stored text differs from the text that was proposed, so voting cannot be closed and the resolution cannot be executed. Do not proceed until the difference is explained. ${message}`;
  if (m.includes("decided by the other method")) return `This resolution is decided by the other method: a meeting resolution takes votes, a written-consent resolution takes consents. ${message}`;
  if (m.includes("minutes were already approved")) return `The minutes are already approved. Approved minutes are evidence and are approved once. ${message}`;
  if (m.includes("only a passed resolution can be executed")) return `Only a passed resolution is executed. Close voting first, and a failed resolution cannot be executed. ${message}`;
  if (m.includes("only a draft resolution can be proposed")) return `This resolution has already been proposed. ${message}`;
  if (m.includes("superseded_by must be")) return `Name a different resolution of the same legal entity that has passed or been executed. ${message}`;
  if (m.includes("self") && m.includes("approv")) return `The person who drafted a resolution cannot approve its minutes or execute it. Ask a second person. ${message}`;
  return undefined;
}
