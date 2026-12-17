// Write commands for the three backends added to close the legal domain: the IP model (priority, ownership history,
// classes, territories, encumbrances), board meeting transitions, and the LEG-01 corporate record.
//
// Same command shape and the same Server Action as lib/register-commands.ts, so the same rules hold: the action runs
// only a command named in a table, the services authorize every command themselves, and a refusal is shown as the
// service gave it. Statuses in `when` come from the rules the services enforce; the service still decides.
//
// Pure data. The type import is erased, so there is no import cycle with register-commands.ts.

import type { Command, Field } from "@/lib/register-commands";
import { explainResolutionRefusal } from "@/lib/legal-resolution-commands";
import { explainGovernanceRefusal } from "@/lib/legal-governance-commands";

const TXT = "textarea" as const;
const DATE = "date" as const;
const SEL = "select" as const;

const IP_LIVE = ["UNREGISTERED", "PENDING", "REGISTERED", "EXPIRED"] as const; // not abandoned, assigned out or cancelled

const evidence = (hint: string): Field => ({ name: "evidence_ref", label: "Evidence reference", required: true, hint: `${hint} Carried as given and not checked against the vault.` });
const reason = (label = "Reason"): Field => ({ name: "reason", label, kind: TXT, required: true });
const optional = (name: string, label: string, extra: Partial<Field> = {}): Field => ({ name, label, ...extra });

const OWNERSHIP_BASES = [["ORIGINAL", "Original owner"], ["ASSIGNMENT", "Assignment"], ["MERGER", "Merger"], ["OPERATION_OF_LAW", "Operation of law"], ["OTHER", "Other"]] as const;
const CLASS_SCHEMES = [["NICE", "Nice (trademarks)"], ["LOCARNO", "Locarno (designs)"], ["IPC", "IPC (patents)"], ["CPC", "CPC (patents)"], ["OTHER", "Other"]] as const;
const TERRITORY_ADD = [["CLAIMED", "Claimed"], ["FILED", "Filed"], ["GRANTED", "Granted"]] as const;
const TERRITORY_MOVE = [["FILED", "Filed"], ["GRANTED", "Granted"], ["REFUSED", "Refused"], ["LAPSED", "Lapsed"]] as const;
const FEED_ANCHOR_KINDS = [["EVENT_DATE", "The date of the event"], ["REGISTRATION_DATE", "A registration date"], ["ANNIVERSARY_DATE", "An anniversary date"], ["PERIOD_END", "The end of a period"]] as const;
const FEED_CLOCK_CLASSES = [["HARD_LEGAL", "Hard legal"], ["REGULATORY", "Regulatory"], ["CONTRACTUAL", "Contractual"], ["INTERNAL_SLA", "Internal SLA"], ["ADVISORY", "Advisory"]] as const;
const ENCUMBRANCE_KINDS = [["SECURITY_INTEREST", "Security interest"], ["CHARGE", "Charge"], ["LIEN", "Lien"], ["PLEDGE", "Pledge"], ["COVENANT", "Covenant"], ["OTHER", "Other"]] as const;

const RECORD_TYPES = [["REGISTRY_PARTICULARS", "Registry particulars"], ["CONSTITUTIONAL_DOCUMENT", "Constitutional document"], ["CERTIFICATE", "Certificate"], ["FILING_ARTIFACT", "Filing artifact"], ["RECORD_BOOK_ENTRY", "Record book entry"]] as const;

/** A registry particular: sent inside `particulars`, not at the top of the body. */
const particular = (name: string, label: string, extra: Partial<Field> = {}): Field => ({ name, label, group: "particulars", ...extra });

export const LEGAL_EXTRA_COMMANDS: readonly Command[] = [
  // ── IP model (contract-lifecycle-svc) ──
  { key: "ip_priority_set", kind: "ip", when: IP_LIVE, title: "Record a priority claim", service: "contracts", path: "/v1/ip-assets/{id}/priority", done: "Priority claim recorded.",
    description: "The earlier filing this right claims priority from. Recorded once, against the office's document, and only for a patent, trademark or design. The period it must fall in is not applied: it is marked NOT_CHECKED.",
    fields: [{ name: "priority_date", label: "Priority date", kind: DATE, required: true }, { name: "priority_country", label: "Country", required: true, placeholder: "GB", hint: "A two-letter code. It is asked of the jurisdiction registry and the answer is recorded; an unknown code is still saved, marked as unknown." }, { name: "priority_application_no", label: "Earlier application no.", required: true }, evidence("The priority document or the filing receipt.")] },
  { key: "ip_owner_record", kind: "ip", when: IP_LIVE, title: "Record an ownership change", service: "contracts", path: "/v1/ip-assets/{id}/ownership", done: "Ownership change recorded.",
    description: "A new owner of record, with the instrument that makes it so. It cannot be dated in the future or before the latest recorded change. An assignment needs an executed contract; the original owner can only be the first entry. The office's own register is not consulted.",
    fields: [{ name: "owner_name", label: "Owner", required: true }, { name: "basis", label: "Basis", kind: SEL, required: true, options: OWNERSHIP_BASES }, { name: "effective_from", label: "Effective from", kind: DATE, required: true }, optional("owner_legal_entity_id", "Owner's legal entity id", { hint: "Only when the owner is one of your own entities." }), optional("contract_id", "Executed contract id", { hint: "Required for an assignment." }), evidence("The deed, certificate or office notice.")] },
  { key: "ip_class_add", kind: "ip", when: IP_LIVE, title: "Add a class", service: "contracts", path: "/v1/ip-assets/{id}/classes", done: "Class added.",
    description: "A classification of the goods, services or subject covered. Nice applies to trademarks, Locarno to designs, IPC and CPC to patents. The code is checked for its form, not against the classification itself.",
    fields: [{ name: "scheme", label: "Scheme", kind: SEL, required: true, options: CLASS_SCHEMES }, { name: "class_code", label: "Class", required: true, placeholder: "9", hint: "Nice 1 to 45, Locarno 1 to 32 (or 02-01), IPC/CPC such as G06F 17/30." }, { name: "description", label: "Goods, services or subject covered", kind: TXT, required: true }] },
  { key: "ip_class_withdraw", kind: "ip", needsSub: true, title: "Withdraw a class", service: "contracts", path: "/v1/ip-assets/{id}/classes/{sub}/withdraw", danger: true, done: "Class withdrawn.",
    description: "The class is no longer claimed. It stays in the history.", fields: [reason(), optional("withdrawn_on", "Withdrawn on", { kind: DATE, hint: "Today when left blank." })] },
  { key: "ip_territory_add", kind: "ip", when: IP_LIVE, title: "Add a territory", service: "contracts", path: "/v1/ip-assets/{id}/territories", done: "Territory added.",
    description: "A country or region the right is claimed, filed or granted in. A filed or granted territory needs the application or registration number and the office's document.",
    fields: [{ name: "territory", label: "Territory", required: true, placeholder: "GB", hint: "A two-letter code such as GB or EU. It is asked of the jurisdiction registry and the answer is recorded; an unknown code is still saved, marked as unknown." }, optional("status", "Status", { kind: SEL, options: TERRITORY_ADD, hint: "Claimed when left blank." }), optional("status_on", "Status date", { kind: DATE }), optional("reference_no", "Application or registration no.", { hint: "Required for filed and granted." }), optional("evidence_ref", "Evidence reference", { hint: "Required for filed and granted. Carried as given." })] },
  { key: "ip_territory_status", kind: "ip", needsSub: true, title: "Record a territory status", service: "contracts", path: "/v1/ip-assets/{id}/territories/{sub}/status", done: "Territory status recorded.",
    description: "Claimed moves to filed; filed to granted or refused; granted to lapsed. Refused and lapsed are final. Each step needs the office's document.",
    fields: [{ name: "status", label: "New status", kind: SEL, required: true, options: TERRITORY_MOVE }, optional("status_on", "Status date", { kind: DATE }), optional("reference_no", "Application or registration no.", { hint: "Required for filed and granted." }), evidence("The office's notice.")] },
  { key: "ip_encumbrance_add", kind: "ip", when: IP_LIVE, title: "Record an encumbrance", service: "contracts", path: "/v1/ip-assets/{id}/encumbrances", done: "Encumbrance recorded.",
    description: "A security interest, charge, lien, pledge or covenant over the asset. While one is active the asset cannot be assigned out or abandoned. The security register is not consulted.",
    fields: [{ name: "kind", label: "Kind", kind: SEL, required: true, options: ENCUMBRANCE_KINDS }, { name: "holder_name", label: "Holder", required: true }, { name: "granted_on", label: "Granted on", kind: DATE, required: true }, optional("description", "Description", { kind: TXT }), optional("contract_id", "Executed contract id", { hint: "Optional. If given, it must be an executed contract of this legal entity." }), evidence("The instrument that creates it.")] },
  { key: "ip_encumbrance_release", kind: "ip", needsSub: true, title: "Release an encumbrance", service: "contracts", path: "/v1/ip-assets/{id}/encumbrances/{sub}/release", danger: true, done: "Encumbrance released. The asset can now be assigned or abandoned.",
    description: "Released against evidence, for a stated reason. Releasing does not assign the asset: do that as a separate step.", fields: [reason(), optional("released_on", "Released on", { kind: DATE, hint: "Today when left blank." }), evidence("The release or discharge.")] },

  // ── board meeting transitions (board-resolutions-svc) ──
  { key: "meeting_start", kind: "meeting", when: ["SCHEDULED"], title: "Start the meeting", service: "boardResolutions", path: "/v1/meetings/{id}/start", done: "Meeting started.",
    description: "Records the meeting as under way.", fields: [] },
  { key: "meeting_adjourn", kind: "meeting", when: ["IN_PROGRESS"], title: "Adjourn", service: "boardResolutions", path: "/v1/meetings/{id}/adjourn", done: "Meeting adjourned.",
    description: "The meeting is broken off. Adjourning decides nothing: resolutions keep the state they had.", fields: [optional("reason", "Reason", { kind: TXT })] },
  { key: "meeting_resume", kind: "meeting", when: ["ADJOURNED"], title: "Resume", service: "boardResolutions", path: "/v1/meetings/{id}/resume", done: "Meeting resumed.",
    description: "The adjourned meeting sits again.", fields: [] },
  { key: "meeting_cancel", kind: "meeting", when: ["SCHEDULED", "ADJOURNED"], title: "Cancel", service: "boardResolutions", path: "/v1/meetings/{id}/cancel", danger: true, done: "Meeting cancelled.",
    description: "The meeting does not go ahead. Final. A meeting that is under way is adjourned or completed, not cancelled.", fields: [reason("Why it is cancelled")] },
  { key: "meeting_complete", kind: "meeting", when: ["IN_PROGRESS"], title: "Complete", service: "boardResolutions", path: "/v1/meetings/{id}/complete", danger: true, done: "Meeting completed.",
    description: "The meeting is held and closed. Final: no resolution can be added to it afterwards.", fields: [optional("minutes_summary", "Minutes summary", { kind: TXT })] },

  // ── LEG-01 corporate record (corporate-actions-svc) ──
  { key: "crecord_create", kind: "entity", title: "Record a corporate record", service: "corporateActions", path: "/v1/corporate-records", withEntity: true, done: "Corporate record created as a draft.",
    description: "Registry particulars, a constitutional document, a certificate, a filing artifact or a record-book entry. It needs the document it is recorded against. Particulars need a registered name and number; a constitutional document needs a series key; a certificate needs the record it certifies. The entity's identity is not checked.",
    fields: [{ name: "record_type", label: "Type", kind: SEL, required: true, options: RECORD_TYPES }, { name: "title", label: "Title", required: true }, { name: "document_ref", label: "Document reference", required: true, hint: "A document-vault reference. Carried as given and not checked." },
      optional("series_key", "Series key", { hint: "Required for a constitutional document: which document this is a version of." }), optional("parent_record_id", "Certifies record id", { hint: "Required for a certificate." }), optional("resolution_id", "Resolution id"), optional("digest_sha256", "SHA-256 digest", { hint: "Of the document, if you have it. It lets the record be compared later; the document is never read." }),
      particular("registered_name", "Registered name", { hint: "Particulars only." }), particular("registration_number", "Registration number", { hint: "Particulars only." }), particular("incorporation_date", "Incorporation date", { kind: DATE }), particular("registered_address", "Registered address"), particular("fiscal_year_end", "Fiscal year end", { placeholder: "12-31" }), particular("share_capital_ref", "Share capital reference"),
      { name: "filing_required", label: "Needs a registry filing", kind: "checkbox", hint: "If ticked it can take effect only after the registry has accepted it." }] },
  { key: "crecord_approve", kind: "crecord", when: ["DRAFT"], title: "Approve", service: "corporateActions", path: "/v1/corporate-records/{id}/approve", done: "Record approved.",
    description: "The person who made the record cannot approve it.", fields: [] },
  { key: "crecord_file", kind: "crecord", when: ["APPROVED", "REJECTED"], title: "Record a filing", service: "corporateActions", path: "/v1/corporate-records/{id}/file", done: "Filing recorded.",
    description: "A receipt that it was submitted to the registry, or that a submission is pending (for example the registry timed out). No registry is connected: this is a recorded receipt, not a verified filing. A rejected record can be filed again; earlier attempts stay.",
    fields: [{ name: "outcome", label: "Outcome", kind: SEL, required: true, options: [["SUBMITTED", "Submitted"], ["PENDING", "Pending"]] }, { name: "submitted_on", label: "Submitted on", kind: DATE, required: true }, optional("registry_ref", "Registry reference"), optional("reason", "Reason", { kind: TXT, hint: "Required when pending." })] },
  { key: "crecord_ack", kind: "crecord", when: ["FILED"], title: "Record the registry's answer", service: "corporateActions", path: "/v1/corporate-records/{id}/acknowledge", done: "Registry answer recorded.",
    description: "Accepted or rejected, against the registry's reference. An acceptance does not set the legal effective date: that is given separately when the record takes effect.",
    fields: [{ name: "outcome", label: "Answer", kind: SEL, required: true, options: [["ACCEPTED", "Accepted"], ["REJECTED", "Rejected"]] }, { name: "registry_ref", label: "Registry reference", required: true }, { name: "decided_on", label: "Decided on", kind: DATE, required: true }, optional("reason", "Reason", { kind: TXT, hint: "Required when rejected." })] },
  { key: "crecord_effective", kind: "crecord", when: ["APPROVED", "ACCEPTED"], title: "Make effective", service: "corporateActions", path: "/v1/corporate-records/{id}/effective", danger: true, done: "Record is in force.",
    description: "Puts the record in force from the date you give. A record that needs a filing must have been accepted first. Only one version of the particulars, or of a constitutional series, can be in force: supersede the current one instead. For particulars and constitutional documents the person who made the record cannot put it in force.",
    fields: [{ name: "effective_from", label: "Effective from", kind: DATE, required: true }] },
  { key: "crecord_supersede", kind: "crecord", when: ["EFFECTIVE"], title: "Supersede with a newer record", service: "corporateActions", path: "/v1/corporate-records/{id}/supersede", danger: true, done: "Record superseded; the successor is in force.",
    description: "Ends this record the day before the successor starts. The successor must be approved (and accepted, if it needs a filing), of the same entity, type and series. This record stays readable as of earlier dates.",
    fields: [{ name: "successor_record_id", label: "Successor record id", required: true }, { name: "effective_from", label: "Successor effective from", kind: DATE, required: true }] },
  { key: "crecord_withdraw", kind: "crecord", when: ["DRAFT", "APPROVED", "REJECTED", "ACCEPTED"], title: "Withdraw", service: "corporateActions", path: "/v1/corporate-records/{id}/withdraw", danger: true, done: "Record withdrawn.",
    description: "The record is not to be used. Final. It stays in the history.", fields: [reason()] },
  { key: "crecord_archive", kind: "crecord", when: ["SUPERSEDED", "WITHDRAWN"], title: "Archive", service: "corporateActions", path: "/v1/corporate-records/{id}/archive", done: "Record archived.",
    description: "Puts away a record that is no longer in force. It is still readable as of earlier dates.", fields: [] },

  // ── LEG-12 register feed rules (obligations-svc) ──
  // Rules are platform-scope (they apply to every legal entity of the tenant), so create and retire carry no legal entity.
  { key: "feed_rule_create", kind: "entity", title: "Map a register event to a deadline rule", service: "obligations", path: "/v1/register-feed/rules", done: "Feed rule recorded.",
    description: "Tells the calendar which register event (a permit issued, an IP right registered, an officer's term ending) should ask the jurisdiction service for a legal deadline. With no rule there is no clock: the event is listed as having no certified deadline. A rule only produces a clock once jurisdiction-rules-svc holds the named obligation rule in a verified pack and calculates a due date; it never supplies a date itself.",
    fields: [
      { name: "source_service", label: "Source service", required: true, placeholder: "filing-tracker-svc", hint: "The service that emits the event." },
      { name: "event_type", label: "Event type", required: true, placeholder: "permit.issued", hint: "As the source service publishes it." },
      optional("jurisdiction_code", "Jurisdiction", { placeholder: "*", hint: "A jurisdiction code, or * (or blank) for whichever jurisdiction the event names." }),
      optional("jurisdiction_path", "Where the event names its jurisdiction", { hint: "A field path in the event, when it carries the jurisdiction. Officer events carry none, so a rule for them needs this or a fixed jurisdiction." }),
      { name: "anchor_path", label: "Where the date is", required: true, placeholder: "payload.asset.registered_on", hint: "The field of the event the due date is counted from." },
      { name: "anchor_kind", label: "What that date is", kind: SEL, required: true, options: FEED_ANCHOR_KINDS },
      { name: "rule_obligation_code", label: "Jurisdiction obligation code", required: true, hint: "The code of an obligation rule that jurisdiction-rules-svc holds. It is not invented here: if no such rule exists the event shows as having no rule." },
      { name: "obligation_definition_id", label: "Obligation definition id", required: true, hint: "The catalogue definition (an active one) the obligation is raised from." },
      { name: "clock_class", label: "Clock class", kind: SEL, required: true, options: FEED_CLOCK_CLASSES },
      optional("due_soon_days", "Due-soon window (days)", { kind: "number", hint: "0 to 366. Left blank, the service's default applies." }),
      reason("Why this event should become a deadline"),
    ] },
  { key: "feed_rule_retire", kind: "feedrule", when: ["ACTIVE"], title: "Retire this rule", service: "obligations", path: "/v1/register-feed/rules/{id}/retire", danger: true, done: "Feed rule retired.",
    description: "New register events stop being matched to it. Clocks and outcomes it already produced stay as they are, and the rule stays listed as retired.",
    fields: [reason("Why it is retired")] },
  // ── parked outbox events (corporate-actions-svc) ──
  { key: "outbox_requeue", kind: "outbox", title: "Requeue this event", service: "corporateActions", path: "/v1/admin/outbox/{id}/requeue", danger: true, done: "Event requeued. The relay will deliver it again; reload the list to see it leave.",
    description: "Puts an event that could not be delivered back in the queue, after the cause (the broker, a topic, a credential) has been fixed. The event is sent again exactly as it was committed, so a consumer may see it twice and must treat the repeat as the same event. Every requeue is kept: who, why and what the event had failed with.",
    fields: [reason("Why it is safe to send again"), { name: "evidence_ref", label: "Evidence reference", hint: "The incident or change that fixed the cause. Optional; carried as given." }] },
  { key: "feed_reevaluate", kind: "entity", title: "Look again at the gaps of this entity", service: "obligations", path: "/v1/register-feed:reevaluate", withEntity: true, done: "Gaps looked at again. Reload the section to see what changed.",
    description: "Run after a rule or jurisdiction content has been added: it asks the jurisdiction service again for this entity's register events that had no rule, no certified pack or a refused calculation. It starts a clock only where a certified due date now exists; the rest stay listed as gaps. A missing date or jurisdiction in the event itself does not change by looking again.",
    fields: [optional("limit", "How many to look at", { kind: "number", hint: "1 to 200. Left blank, 100." })] },
];

/**
 * The service's refusal, with one sentence of what to do about it for the refusals that have a fix. The service's own
 * message is always kept after it: this only adds, and never replaces what the service said.
 */
export function explainConflict(message: string): string {
  const resolution = explainResolutionRefusal(message);
  if (resolution) return resolution;
  const governance = explainGovernanceRefusal(message);
  if (governance) return governance;
  const m = message.toLowerCase();
  if (m.includes("active encumbrance")) {
    return `Blocked by an active encumbrance. Release it in the Encumbrances section of this asset, then try again. ${message}`;
  }
  if (m.includes("must take effect after the latest recorded change")) {
    return `That date is not after the latest recorded ownership change. Check the ownership history and use a later date. ${message}`;
  }
  if (m.includes("another record in this series is already in force")) {
    return `A version is already in force. Supersede it with this record instead of making this one effective. ${message}`;
  }
  if (m.includes("register_feed_rule_retired")) {
    return `That rule is already retired and cannot be changed. Map the event again with a new rule if it should become a deadline. ${message}`;
  }
  if (m.includes("obligation_definition_retired")) {
    return `That obligation definition is retired. Choose an active one. ${message}`;
  }
  if (m.includes("outbox event is not parked")) {
    return `That event is no longer parked: it was delivered, or it is still being retried. Reload the list. ${message}`;
  }
  if (m.includes("names no legal entity")) {
    return `This event is not tied to a legal entity, so it cannot be authorized from here. It needs a platform operator. ${message}`;
  }
  if (m.includes("register_feed_refused")) {
    return `The service refused the rule. ${message}`;
  }
  return message;
}
