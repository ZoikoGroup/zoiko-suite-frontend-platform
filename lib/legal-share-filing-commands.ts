// Share-transaction filings and register evidence of corporate-actions-svc: recording a submission to the registry,
// the second person's review of the registry's answer, the acknowledgement that rests on that review, closing a
// submission whose outcome is unknown, and attaching evidence to the transaction. Same command shape as
// lib/register-commands.ts and the same Server Action. The service authorizes and decides; the console shows its
// refusal as it is.
//
// No registry is connected: everything here is a recorded attestation, never a verified filing. The acknowledgement and
// the review are attested by a person who is not the submitter, the preparer or a registry callback identity; the
// service checks that, the console does not try to.
//
// Pure data. The type import is erased, so there is no import cycle with register-commands.ts.

import type { Command, Field } from "@/lib/register-commands";

const TXT = "textarea" as const;
const DATE = "date" as const;
const SEL = "select" as const;

const optional = (name: string, label: string, extra: Partial<Field> = {}): Field => ({ name, label, ...extra });

/** What the review verified. The acknowledgement repeats it and the service refuses any difference. */
const ATTESTED = (what: string): Field[] => [
  { name: "scope", label: "Scope", required: true, hint: `What the ${what} covers: the register change and the filing.` },
  { name: "authority_reference", label: "Authority reference", required: true, hint: "The registry's own reference for its answer." },
  { name: "received_at", label: "Received at", required: true, timestamp: true, placeholder: "2026-12-01T09:30:00Z", hint: "When the registry's answer was received. A date alone is taken as midnight UTC. Not in the future." },
  { name: "document_hash", label: "Document SHA-256", required: true, hint: "Of the source artifact, 64 hexadecimal characters. The document store has to confirm it." },
  { name: "source_artifact_ref", label: "Source artifact", required: true, hint: "The document-vault reference of the registry's answer as received." },
];

export const EVIDENCE_TYPES = [["CONSTITUTIONAL_AUTHORITY", "Constitutional authority"], ["RESOLUTION_EXTRACT", "Resolution extract"], ["TRANSFER_INSTRUMENT", "Transfer instrument"], ["SHARE_CERTIFICATE", "Share certificate"], ["CONSIDERATION", "Consideration"], ["CONSENT", "Consent"], ["ELIGIBILITY", "Eligibility"], ["IDENTITY", "Identity"], ["REGISTRY_RECEIPT", "Registry receipt"], ["OTHER", "Other"]] as const;

/** A register change can be filed against only once it is in effect; the service refuses it otherwise. */
const FILABLE = ["EFFECTIVE", "REGISTERED"] as const;

/** The body field names the picked filing is sent as. */
export const FILING_SUBMISSION_FIELD = "submission_id";

export const LEGAL_SHARE_FILING_COMMANDS: readonly Command[] = [
  { key: "share_txn_filing_submit", kind: "share_txn", when: FILABLE, title: "Record a registry submission", service: "corporateActions", path: "/v1/share-transactions/{id}/filings", done: "Submission recorded.",
    description: "A receipt that the change was submitted to the registry, or that a submission is pending because the registry did not answer. No registry is connected: this is a recorded receipt, not a verified filing. A form code or due date is accepted only with the rule pack it comes from; the service does not check it against that pack.",
    fields: [{ name: "outcome", label: "Outcome", kind: SEL, required: true, options: [["SUBMITTED", "Submitted"], ["PENDING", "Pending: outcome unknown"]] }, { name: "submitted_on", label: "Submitted on", kind: DATE, required: true },
      optional("registry_ref", "Registry reference"), optional("reason", "Reason", { kind: TXT, hint: "Required when pending, for example that the registry timed out." }), optional("prepared_by", "Prepared by", { hint: "Their principal id, when that is not the person recording it. They cannot later attest to the answer." }),
      optional("form_code", "Form code", { hint: "Only with a rule pack reference. Carried as given and not checked." }), optional("due_date", "Due date", { kind: DATE, hint: "Only with a rule pack reference." }), optional("rule_pack_ref", "Rule pack reference")] },
  { key: "share_txn_filing_review", kind: "share_txn", when: FILABLE, needsSub: true, subAs: FILING_SUBMISSION_FIELD, title: "Review the registry's answer", service: "corporateActions", path: "/v1/share-transactions/{id}/filings/{sub}/acknowledgement-reviews", danger: true, done: "Review recorded.",
    description: "The second person's review of the registry's answer as received. The document store has to confirm the artifact and its hash: a review that cannot be verified is refused, because the acknowledgement rests on it. Not by the submitter, the preparer or a registry callback identity. The review's id is shown when it is recorded; the acknowledgement needs it.",
    fields: ATTESTED("review") },
  { key: "share_txn_filing_ack", kind: "share_txn", when: FILABLE, needsSub: true, subAs: FILING_SUBMISSION_FIELD, title: "Record the registry's answer", service: "corporateActions", path: "/v1/share-transactions/{id}/filings/{sub}/acknowledge", danger: true, done: "Registry answer recorded.",
    description: "Accepted or rejected, against the registry's reference. It names the second-person review and repeats exactly what that review verified; any difference is refused. Only a person can record it, not a registry callback. An acceptance does not give the change its legal effective date, and the registry reference is not verified.",
    fields: [{ name: "outcome", label: "Answer", kind: SEL, required: true, options: [["ACCEPTED", "Accepted"], ["REJECTED", "Rejected"]] }, { name: "registry_ref", label: "Registry reference", required: true }, { name: "decided_on", label: "Decided on", kind: DATE, required: true },
      optional("reason", "Reason", { kind: TXT, hint: "Required when rejected." }),
      { name: "review_id", label: "Review id", required: true, hint: "Listed under the reviews of this record below, and shown when the review was recorded." }, ...ATTESTED("acknowledgement")] },
  { key: "share_txn_filing_resolve", kind: "share_txn", when: FILABLE, needsSub: true, title: "Close as never received", service: "corporateActions", path: "/v1/share-transactions/{id}/filings/{sub}/resolve", danger: true, fixed: { outcome: "NOT_RECEIVED" }, done: "Submission closed as never received. The change can be filed again.",
    description: "For a submission whose outcome is unknown: records that the registry never received it, which is what lets the change be filed again. Not by the person who recorded the timeout.",
    fields: [{ name: "reason", label: "How it was established", kind: TXT, required: true, hint: "How it was established that the registry never received the submission." }, { name: "resolved_on", label: "Resolved on", kind: DATE, required: true }, optional("registry_ref", "Registry reference")] },
  { key: "share_txn_evidence_attach", kind: "share_txn", title: "Attach evidence", service: "corporateActions", path: "/v1/share-transactions/{id}/evidence-attachments", done: "Evidence attached.",
    description: "A stored document the change rests on. The document store is asked about the document and its digest: a digest it contradicts, or a document it does not hold, is refused. If it cannot be asked, the attachment is kept and marked NOT_CHECKED with the reason.",
    fields: [{ name: "evidence_type", label: "Type", kind: SEL, required: true, options: EVIDENCE_TYPES }, { name: "document_ref", label: "Document reference", required: true, hint: "The document-vault reference." }, { name: "digest_sha256", label: "SHA-256 digest", required: true, hint: "64 hexadecimal characters." },
      optional("description", "Description", { kind: TXT, hint: "Required for Other." })] },
];

/** The commands a filing row can be the target of, from the stage the service derived for it. */
export function filingActions(kind: string, stage: string): string[] {
  if (kind !== "SUBMISSION") return [];
  if (stage === "SUBMISSION_ATTEMPT") return ["share_txn_filing_review", "share_txn_filing_ack"];
  if (stage === "SUBMISSION_OUTCOME_UNKNOWN") return ["share_txn_filing_review", "share_txn_filing_ack", "share_txn_filing_resolve"];
  return [];
}

export const FILING_KEYS: string[] = ["share_txn_filing_review", "share_txn_filing_ack", "share_txn_filing_resolve"];

/**
 * The sentence shown after a command succeeded, where the answer carries something the next step needs: a recorded
 * review's id, which the acknowledgement must name. Null for any other result.
 */
export function describeFilingResult(key: string, data: unknown): { status: "ok"; message: string } | null {
  if (key !== "share_txn_filing_review" || !data || typeof data !== "object") return null;
  const id = (data as { review_id?: unknown }).review_id;
  return typeof id === "string" && id ? { status: "ok", message: `Review recorded. Review id: ${id}. The acknowledgement needs this id.` } : null;
}
