// Correcting or restricting an evidence link on a share transaction (corporate-actions-svc): propose a supersession
// or a dispute, approve a proposal as a second person, and restrict a link that holds personal or restricted data.
// Same command shape as lib/register-commands.ts and the same Server Action. The service authorizes and decides.
//
// Two things differ from other commands. The route is on the evidence LINK, so the picked item is the link and the
// version sent is that link's own link_version (`subVersioned`), not the transaction's. And approving names a
// proposal, which the form asks for and the console puts in the path (`inPath`): the service has no list of
// proposals, so the id shown when a proposal is recorded is the only place to get it.
//
// Nothing is deleted. Restricting takes a link out of every normal read; deletion belongs to the retention and
// privacy workflow. The restriction reason must not repeat the sensitive content.
//
// Pure data. The type import is erased, so there is no import cycle with register-commands.ts.

import type { Command } from "@/lib/register-commands";

const TXT = "textarea" as const;
const SEL = "select" as const;
const EVIDENCE_TYPES = [["CONSTITUTIONAL_AUTHORITY", "Constitutional authority"], ["RESOLUTION_EXTRACT", "Resolution extract"], ["TRANSFER_INSTRUMENT", "Transfer instrument"], ["SHARE_CERTIFICATE", "Share certificate"], ["CONSIDERATION", "Consideration"], ["CONSENT", "Consent"], ["ELIGIBILITY", "Eligibility"], ["IDENTITY", "Identity"], ["REGISTRY_RECEIPT", "Registry receipt"], ["OTHER", "Other"]] as const;

export const EVIDENCE_LINK_KEYS: string[] = ["evidence_link_supersede", "evidence_link_supersession_approve", "evidence_link_restrict"];

export const LEGAL_EVIDENCE_LINK_COMMANDS: readonly Command[] = [
  { key: "evidence_link_supersede", kind: "share_txn", needsSub: true, subVersioned: true, title: "Correct an evidence link", service: "corporateActions", path: "/v1/evidence-links/{sub}/supersessions", danger: true, done: "Proposal recorded. Nothing changes until a second person approves it.",
    description: "Proposes that an attached document was recorded wrongly: replace it with a successor, or mark it disputed until the right one is known. The earlier reference, file and digest stay as recorded. Nothing changes until a second person approves, and the proposal's id is shown here once recorded because the approval needs it. A correction counts from its effective date; it does not revalidate a past decision.",
    fields: [{ name: "disposition", label: "Correction", kind: SEL, required: true, options: [["SUPERSEDED", "Replace with a successor"], ["DISPUTED", "Mark disputed"]] }, { name: "reason", label: "Reason", kind: TXT, required: true }, { name: "effective_date", label: "Effective from", kind: "date", required: true, hint: "The date the correction takes effect for reliance. The recorded date is when it was entered." }, { name: "source", label: "Where the correction comes from", required: true, hint: "Who or what identified the error." },
      { name: "evidence_type", label: "Successor type", kind: SEL, group: "successor", options: EVIDENCE_TYPES, hint: "Required to replace; leave empty when marking disputed." }, { name: "document_ref", label: "Successor document reference", group: "successor" }, { name: "digest_sha256", label: "Successor SHA-256 digest", group: "successor", hint: "64 hexadecimal characters. The document store is asked about it." }, { name: "description", label: "Successor description", kind: TXT, group: "successor" }] },
  { key: "evidence_link_supersession_approve", kind: "share_txn", needsSub: true, subVersioned: true, title: "Approve a correction", service: "corporateActions", path: "/v1/evidence-links/{sub}/supersessions/{supersession_id}/approve", danger: true, done: "Correction approved. The earlier link is no longer relied on.",
    description: "The second person's approval of a proposed correction. Not by the person who proposed it. The earlier link is marked superseded or disputed and the successor, if any, is attached. Readiness manifests that cited the link are rebuilt as new versions by their owner; one already certified is not changed.",
    fields: [{ name: "supersession_id", label: "Proposal id", required: true, inPath: true, hint: "Listed under the corrections proposed to this record, and shown when the proposal was recorded." }] },
  { key: "evidence_link_restrict", kind: "share_txn", needsSub: true, subVersioned: true, title: "Restrict an evidence link", service: "corporateActions", path: "/v1/evidence-links/{sub}/restrict", danger: true, done: "Link restricted. It is out of every normal read.",
    description: "For a link that holds personal or restricted data that should not be there. It takes effect at once and removes the link from every normal read, search and derivative. Nothing is deleted: that is for the retention and privacy workflow, which acts on the event. Do not repeat the sensitive content in the reason.",
    fields: [{ name: "restriction_class", label: "Class", kind: SEL, required: true, options: [["PERSONAL_DATA", "Personal data"], ["RESTRICTED_DATA", "Restricted data"], ["OTHER_SENSITIVE", "Other sensitive"]] }, { name: "reason", label: "Reason", kind: TXT, required: true }] },
];

/** The commands a link can be the target of: only a link in force can be corrected or restricted. */
export function evidenceLinkActions(linkStatus: string): string[] {
  return linkStatus === "ACTIVE" ? EVIDENCE_LINK_KEYS : [];
}

/** The proposal's id, shown after it is recorded because the approval has to name it. */
export function describeEvidenceLinkResult(key: string, data: unknown): { status: "ok"; message: string } | null {
  if (key !== "evidence_link_supersede" || !data || typeof data !== "object") return null;
  const id = (data as { supersession_id?: unknown }).supersession_id;
  return typeof id === "string" && id ? { status: "ok", message: `Proposal recorded. Proposal id: ${id}. A second person needs this id to approve it. Nothing has changed yet.` } : null;
}
