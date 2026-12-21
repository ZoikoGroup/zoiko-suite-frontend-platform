// The write commands of the Corporate & Legal Registers console, as data.
//
// One table drives both the form a reader sees and the request the server action sends. The action only runs a
// command named here (a whitelist), so a crafted POST cannot reach any other route through it. The services
// authorize every command themselves; the console adds no permission logic of its own and shows the service's
// refusal as it is.
//
// Pure data with no server imports, so a client form can read the field list.

import type { ServiceName } from "@/lib/api/config";
import { LEGAL_OPS_COMMANDS } from "@/lib/legal-ops-commands";
import { LEGAL_EXTRA_COMMANDS } from "@/lib/legal-extra-commands";
import { GOVERNANCE_COMMANDS } from "@/lib/legal-governance-commands";
import { LEGAL_RESOLUTION_COMMANDS } from "@/lib/legal-resolution-commands";
import { SIGNATURE_COMMANDS } from "@/lib/legal-signature-commands";
import { LEGAL_DIRECTIVE_COMMANDS } from "@/lib/legal-directive-commands";
import { LEGAL_POLICY_COMMANDS } from "@/lib/legal-policy-commands";
import { LEGAL_DISPUTE_COMMANDS } from "@/lib/legal-dispute-commands";
import { LEGAL_EVIDENCE_REVIEW_COMMANDS } from "@/lib/legal-evidence-review-commands";
import { LEGAL_SHARE_FILING_COMMANDS } from "@/lib/legal-share-filing-commands";
import { LEGAL_EVIDENCE_LINK_COMMANDS } from "@/lib/legal-evidence-link-commands";
import { LEGAL_ROSTER_COMMANDS } from "@/lib/legal-roster-commands";
import { LEGAL_LICENCE_COMMANDS } from "@/lib/legal-licence-commands";

/** "list" is a comma- or line-separated list, sent as an array of strings. "json" is parsed and sent as the structure it states. */
export type FieldKind = "text" | "textarea" | "date" | "number" | "select" | "checkbox" | "list" | "json";

export type Field = {
  name: string;
  label: string;
  kind?: FieldKind;
  required?: boolean;
  options?: readonly (readonly [string, string])[];
  hint?: string;
  placeholder?: string;
  /** Sent inside this object of the body (`particulars`), not at its top level. */
  group?: string;
  /** A date field the service reads as a timestamp (RFC 3339): sent as midnight UTC of the chosen day. */
  timestamp?: boolean;
  /** Not sent in the body: it fills the `{name}` of the path (the id of a proposal the route is under). */
  inPath?: boolean;
};

export type RegisterKind =
  | "entity" | "officer" | "owner" | "matter" | "ip" | "permit"
  // contracts, clauses, counterparties, ownership and corporate actions (lib/legal-ops-commands.ts)
  | "contract" | "clause" | "template" | "deviation" | "relationship" | "opportunity" | "share_txn" | "caction" | "obligation"
  // board meetings and the corporate record (lib/legal-extra-commands.ts)
  | "meeting" | "crecord"
  // board and shareholder resolutions (lib/legal-resolution-commands.ts)
  | "resolution"
  // signature envelopes of esignature-integration-svc (lib/legal-signature-commands.ts)
  | "envelope"
  // LEG-12 register feed rules (obligations-svc)
  | "feedrule"
  // contract review policies (lib/legal-governance-commands.ts)
  | "review_policy"
  // voting policies, identity bindings, execution policies and IP review cadence policies (lib/legal-policy-commands.ts)
  | "voting_policy" | "identity_binding" | "execution_policy" | "ip_review_policy"
  // parked outbox events of corporate-actions-svc
  | "outbox";

export type Command = {
  key: string;
  /** Which record the command acts on. "entity" commands create a record for the selected legal entity. */
  kind: RegisterKind;
  title: string;
  description: string;
  service: ServiceName;
  /** `{id}` is the open record; `{sub}` is a child record picked from the drawer (a deadline, licence, condition). */
  path: string;
  fields: readonly Field[];
  /** Adds legal_entity_id to the body (creation commands). */
  withEntity?: boolean;
  /** Body fields the command always sends with a fixed value (a draft flag), so a form cannot change them. */
  fixed?: Readonly<Record<string, unknown>>;
  /**
   * The statuses of the open record in which the command is offered, as the drawer shows them. Left out, the command is
   * always offered. This only keeps the list to what can apply: the service still decides, and refuses a step that is
   * out of order whatever the console offered.
   */
  when?: readonly string[];
  /** Final or hard-to-reverse: the form asks for an explicit confirmation. */
  danger?: boolean;
  needsSub?: boolean;
  /** The body field that carries the picked item's id (a filing's submission_id), so the form never asks for it twice. */
  subAs?: string;
  /** The version sent is the picked item's own (a link's link_version), not the open record's. */
  subVersioned?: boolean;
  /** The body field that carries the open record's id (permit_id), for a route that is not under the record. */
  idAs?: string;
  /** The version sent is the latest of a chain the drawer read (the newest evaluation's sequence), not the record's. */
  versionFrom?: "chain";
  /** HTTP method. POST unless the service takes the change as a PUT. */
  method?: "POST" | "PUT";
  /**
   * The body field that names the acting principal (proposed_by, decided_by, updated_by). The services refuse an actor
   * that is not the calling principal, so the console sets it from the session and never from the form.
   */
  actor?: string;
  /** Sends the selected legal entity as ?legal_entity_id= on the path, for routes that authorize on the entity named there. */
  entityQuery?: boolean;
  /** X-Purpose-Context, for the services that require one on writes. */
  purpose?: string;
  /** A short success sentence. */
  done: string;
};

const DATE = "date" as const;
const TXT = "textarea" as const;

const MATTER_TYPES = [["LITIGATION", "Litigation"], ["REGULATORY", "Regulatory"], ["EMPLOYMENT", "Employment"], ["IP", "Intellectual property"], ["COMMERCIAL", "Commercial"], ["ADVISORY", "Advisory"], ["OTHER", "Other"]] as const;
const PRIVILEGE = [["STANDARD", "Standard"], ["CONFIDENTIAL", "Confidential"], ["PRIVILEGED", "Privileged"]] as const;
const IP_TYPES = [["PATENT", "Patent"], ["TRADEMARK", "Trademark"], ["COPYRIGHT", "Copyright"], ["DESIGN", "Design"], ["DOMAIN", "Domain"], ["TRADE_SECRET", "Trade secret"], ["OTHER", "Other"]] as const;
const PERMIT_TYPES = [["BUSINESS_LICENCE", "Business licence"], ["OPERATING_PERMIT", "Operating permit"], ["ENVIRONMENTAL", "Environmental"], ["HEALTH_SAFETY", "Health & safety"], ["TAX_REGISTRATION", "Tax registration"], ["PROFESSIONAL", "Professional"], ["DATA_PROTECTION", "Data protection"], ["OTHER", "Other"]] as const;

const PARTY_TYPES = [["ORGANISATION", "Organisation"], ["INDIVIDUAL", "Individual"]] as const;
const PARTY_ROLES = [["CLIENT", "Client"], ["COUNTERPARTY", "Counterparty"], ["CLAIMANT", "Claimant"], ["DEFENDANT", "Defendant"], ["RESPONDENT", "Respondent"], ["APPLICANT", "Applicant"], ["REGULATOR", "Regulator"], ["WITNESS", "Witness"], ["THIRD_PARTY", "Third party"], ["OTHER", "Other"]] as const;
const WORKSTREAM_STEPS = [["ACTIVE", "Active"], ["BLOCKED", "Blocked"], ["COMPLETED", "Completed (final)"], ["ABANDONED", "Abandoned (final)"]] as const;
const SPEND_KINDS = [["BUDGET", "Budget"], ["PURCHASE_ORDER", "Purchase order"], ["AP_INVOICE", "AP invoice"]] as const;

// Statuses in which a command applies, taken from the rules the services enforce.
const MATTER_LIVE = ["INTAKE", "OPEN", "ACTIVE", "SETTLING", "ON_HOLD"] as const; // not closed or archived
// An archived matter is read-only. The one thing still offered on it is revoking an access grant, because taking
// access away only reduces exposure (matter_access_revoke carries no status rule on purpose).
// An INTAKE matter is accepted or declined first: it cannot be paused, settled or closed directly.
const MATTER_NOT_PAUSED = ["OPEN", "ACTIVE", "SETTLING"] as const;
const IP_LIVE = ["UNREGISTERED", "PENDING", "REGISTERED", "EXPIRED"] as const; // not abandoned, assigned out or cancelled (an EXPIRED asset the office has recorded as expired is final; the service refuses it)
const PERMIT_GRANTED = ["ACTIVE", "RENEWAL_PENDING", "EXPIRED"] as const; // stored ACTIVE, standing derived from dates
const PERMIT_LIVE = ["APPLIED", "PENDING", "ACTIVE", "RENEWAL_PENDING", "EXPIRED", "SUSPENDED"] as const; // not revoked, surrendered or withdrawn

const evidence = (hint?: string): Field => ({ name: "evidence_ref", label: "Evidence reference", required: true, hint: hint ?? "A document-vault reference. It is carried as given and not checked against the vault." });
const reason = (label = "Reason"): Field => ({ name: "reason", label, kind: TXT, required: true });

const LEAD_DAYS = (name: string, hint: string): Field => ({ name, label: "Days ahead", kind: "number", required: true, hint });

export const COMMANDS: readonly Command[] = [
  // ── notice lead times (entity level) ──
  { key: "permit_set_lead", kind: "entity", title: "Set the permit renewal notice lead", description: "How many days before a permit's expiry date its renewal notice is sent. It is your own preference, not a statutory period. With none set the service uses 90 days and says so. A change is a new recorded version.", service: "filingTracker", path: "/v1/permit-lead-profiles", withEntity: true, done: "Permit notice lead recorded.",
    fields: [{ name: "jurisdiction_id", label: "Jurisdiction", required: true, hint: "A jurisdiction code, or * for every permit of the entity. The code is asked of the jurisdiction registry and the answer is recorded; a code it does not know is still saved, marked as unknown.", placeholder: "*" }, LEAD_DAYS("renewal_lead_days", "1 to 365."), reason()] },
  { key: "ip_set_lead", kind: "entity", title: "Set the IP renewal notice lead", description: "How many days before a registered right's expiry date its renewal notice is sent. It is your own preference, not a statutory period. With none set the service uses 90 days and says so.", service: "contracts", path: "/v1/ip-lead-profiles", withEntity: true, done: "IP notice lead recorded.",
    fields: [{ name: "jurisdiction_id", label: "Jurisdiction", required: true, hint: "A jurisdiction or office code, or * for every IP right of the entity. The code is asked of the jurisdiction registry and the answer is recorded; a code it does not know is still saved, marked as unknown.", placeholder: "*" }, LEAD_DAYS("renewal_lead_days", "1 to 365."), reason()] },
  { key: "officer_set_lead", kind: "entity", title: "Set the officer term-ending notice lead", description: "How many days before an appointment's scheduled end of term a notice is sent. With none set no early notice is sent. The notice reports the schedule only; a resignation or removal is recorded separately.", service: "corporateActions", path: "/v1/officer-lead-profiles", withEntity: true, done: "Officer notice lead recorded.",
    fields: [LEAD_DAYS("term_notice_lead_days", "1 to 365."), reason()] },

  // ── ownership (entity level) ──
  { key: "share_class_create", kind: "entity", title: "Add a share class", description: "A class of share with an authorised quantity. Issues past it are refused.", service: "corporateActions", path: "/v1/share-classes", withEntity: true, done: "Share class recorded.",
    fields: [{ name: "class_code", label: "Class code", required: true, placeholder: "ORD" }, { name: "name", label: "Name", required: true, placeholder: "Ordinary shares" }, { name: "authorized_quantity", label: "Authorised quantity", kind: "number", required: true }, { name: "nominal_value", label: "Nominal value" }, { name: "currency", label: "Currency", placeholder: "GBP" }, { name: "voting_rights", label: "Carries voting rights", kind: "checkbox" }] },
  { key: "share_txn_propose", kind: "entity", title: "Propose a share transaction", description: "Issue, transfer or cancel. It takes effect only after a second person approves it and it is effected.", service: "corporateActions", path: "/v1/share-transactions", withEntity: true, done: "Share transaction proposed.",
    fields: [{ name: "share_class_id", label: "Share class id", required: true }, { name: "txn_type", label: "Type", kind: "select", required: true, options: [["ISSUE", "Issue"], ["TRANSFER", "Transfer"], ["CANCEL", "Cancel"]] }, { name: "quantity", label: "Quantity", kind: "number", required: true }, { name: "from_holder_id", label: "From holder", hint: "Transfers and cancellations." }, { name: "to_holder_id", label: "To holder", hint: "Issues and transfers." }, { name: "effective_date", label: "Effective date", kind: DATE, required: true }, { name: "resolution_id", label: "Resolution id" }, { name: "consideration_ref", label: "Consideration reference" }, { name: "instrument_ref", label: "Instrument reference" }] },

  // ── beneficial owners (LEG-03) ──
  { key: "bo_declare", kind: "entity", title: "Declare a beneficial owner", description: "A recorded claim, not a finding. It stays DECLARED until a second person confirms it against evidence.", service: "corporateActions", path: "/v1/beneficial-owners", withEntity: true, done: "Beneficial owner declared.",
    fields: [{ name: "owner_type", label: "Owner type", kind: "select", required: true, options: [["PERSON", "Person"], ["ENTITY", "Entity"]] }, { name: "owner_name", label: "Owner name", required: true }, { name: "control_type", label: "Basis of control", kind: "select", required: true, options: [["SHARES", "Shares"], ["VOTING_RIGHTS", "Voting rights"], ["BOARD_APPOINTMENT", "Right to appoint the board"], ["OTHER_CONTROL", "Other control"]] }, { name: "ownership_percentage", label: "Ownership %", kind: "number", hint: "Required for a shares declaration." }, { name: "source_holder_id", label: "Holder id in the share register", hint: "Links the declaration to a holder so the review can compare it. Carried as given." }, { name: "basis", label: "Basis", kind: TXT }] },
  { key: "bo_confirm", kind: "owner", when: ["DECLARED"], title: "Confirm", description: "Confirm the declaration against evidence. The person who declared it cannot confirm it.", service: "corporateActions", path: "/v1/beneficial-owners/{id}/confirm", done: "Declaration confirmed.", fields: [evidence("The document that supports the declaration.")] },
  { key: "bo_cease", kind: "owner", when: ["DECLARED", "CONFIRMED"], title: "Cease", description: "The person no longer owns or controls the entity. Final: declare again if it changes.", service: "corporateActions", path: "/v1/beneficial-owners/{id}/cease", danger: true, done: "Declaration ceased.", fields: [{ name: "ceased_on", label: "Ceased on", kind: DATE, required: true }, reason()] },

  // ── officers ──
  { key: "officer_propose", kind: "entity", title: "Propose an appointment", description: "A director or officer appointment. A second person approves it; it is recorded as made with the officer's consent.", service: "corporateActions", path: "/v1/officers", withEntity: true, done: "Appointment proposed.",
    fields: [{ name: "person_id", label: "Person id", required: true, hint: "Carried as given: the party service that would confirm it is not integrated." }, { name: "office_category", label: "Category", kind: "select", required: true, options: [["DIRECTOR", "Director"], ["OFFICER", "Officer"]] }, { name: "office_title", label: "Office title", required: true, placeholder: "Non-executive director" }, { name: "term_start", label: "Term starts", kind: DATE, required: true }, { name: "term_end", label: "Term ends", kind: DATE }, { name: "resolution_id", label: "Resolution id" }] },
  { key: "officer_approve", kind: "officer", when: ["PROPOSED"], title: "Approve", description: "Approve the proposed appointment. The approver cannot be the proposer.", service: "corporateActions", path: "/v1/officers/{id}/approve", done: "Appointment approved.", fields: [{ name: "resolution_id", label: "Resolution id" }] },
  { key: "officer_appoint", kind: "officer", when: ["APPROVED"], title: "Record appointment", description: "Record the appointment as made, with the officer's consent.", service: "corporateActions", path: "/v1/officers/{id}/appoint", done: "Appointment recorded.", fields: [{ name: "consent_ref", label: "Consent reference", required: true }] },
  { key: "officer_resign", kind: "officer", when: ["ACTIVE", "EXPIRED"], title: "Record resignation", description: "A resignation is a recorded fact with its evidence.", service: "corporateActions", path: "/v1/officers/{id}/resign", done: "Resignation recorded.", fields: [{ name: "resigned_on", label: "Resigned on", kind: DATE, required: true }, { name: "reason", label: "Reason", kind: TXT }, evidence()] },
  { key: "officer_remove", kind: "officer", when: ["ACTIVE", "EXPIRED"], title: "Remove", description: "Removal is a governance act under a passed resolution.", service: "corporateActions", path: "/v1/officers/{id}/remove", danger: true, done: "Officer removed.", fields: [{ name: "removed_on", label: "Removed on", kind: DATE, required: true }, reason(), { name: "resolution_id", label: "Resolution id", required: true }] },

  // ── legal matters ──
  { key: "matter_open", kind: "entity", title: "Open a matter", description: "A privileged or confidential matter is visible only to its access list, from the first moment.", service: "contracts", path: "/v1/legal-matters", withEntity: true, done: "Matter opened.",
    fields: [{ name: "matter_type", label: "Type", kind: "select", required: true, options: MATTER_TYPES }, { name: "title", label: "Title", required: true }, { name: "privilege_class", label: "Privilege", kind: "select", options: PRIVILEGE }, { name: "forum", label: "Forum" }, { name: "jurisdiction", label: "Jurisdiction" }, { name: "description", label: "Description", kind: TXT }, { name: "contract_id", label: "Related contract id" }, { name: "as_intake", label: "Open as an intake request", kind: "checkbox", hint: "Not yet accepted by legal. It stays at intake until someone accepts or declines it." }] },
  { key: "matter_accept_intake", kind: "matter", when: ["INTAKE"], title: "Accept intake", description: "Legal takes the matter on. It becomes open.", service: "contracts", path: "/v1/legal-matters/{id}/accept-intake", done: "Intake accepted; the matter is open.", fields: [reason("Why it is accepted")] },
  { key: "matter_decline_intake", kind: "matter", when: ["INTAKE"], title: "Decline intake", description: "Legal does not take the matter on. It is closed, and the reason is kept as the basis for closing.", service: "contracts", path: "/v1/legal-matters/{id}/decline-intake", danger: true, done: "Intake declined; the matter is closed.", fields: [reason("Why it is declined")] },
  { key: "matter_counsel", kind: "matter", when: MATTER_LIVE, title: "Assign counsel", description: "External counsel must have an end date and a scope; the end of the window ends their access.", service: "contracts", path: "/v1/legal-matters/{id}/counsel", done: "Counsel assigned.",
    fields: [{ name: "kind", label: "Kind", kind: "select", required: true, options: [["INTERNAL", "Internal"], ["EXTERNAL", "External"]] }, { name: "display_name", label: "Name", required: true }, { name: "principal_id", label: "Principal id", hint: "Gives them access to a restricted matter." }, { name: "access_from", label: "Access from", kind: DATE }, { name: "access_until", label: "Access until", kind: DATE }, { name: "scope", label: "Scope" }] },
  { key: "matter_issue", kind: "matter", when: MATTER_LIVE, title: "Add an issue", description: "An issue in dispute.", service: "contracts", path: "/v1/legal-matters/{id}/issues", done: "Issue added.", fields: [{ name: "title", label: "Title", required: true }, { name: "description", label: "Description", kind: TXT }] },
  { key: "matter_deadline", kind: "matter", when: MATTER_LIVE, title: "Add a deadline", description: "A court-set or agreed date. It names what set it.", service: "contracts", path: "/v1/legal-matters/{id}/deadlines", done: "Deadline added.", fields: [{ name: "title", label: "Title", required: true }, { name: "due_date", label: "Due date", kind: DATE, required: true }, { name: "basis", label: "Basis", required: true, hint: "The order, rule or agreement that fixed the date." }, { name: "owner_principal_id", label: "Owner principal id" }] },
  { key: "matter_deadline_complete", kind: "matter", when: MATTER_LIVE, needsSub: true, title: "Complete deadline", description: "Completing a deadline needs evidence, not a tick.", service: "contracts", path: "/v1/legal-matters/{id}/deadlines/{sub}/complete", done: "Deadline completed.", fields: [{ name: "completed_on", label: "Completed on", kind: DATE }, evidence()] },
  { key: "matter_pause", kind: "matter", when: MATTER_NOT_PAUSED, title: "Pause (on hold)", description: "A stay, standstill or the other side's inaction. The matter stays readable and editable, and its open deadlines stop showing as overdue until it resumes. The dates are not changed.", service: "contracts", path: "/v1/legal-matters/{id}/pause", done: "Matter paused.", fields: [reason()] },
  { key: "matter_resume", kind: "matter", when: ["ON_HOLD"], title: "Resume", description: "Lift the pause. The matter returns to the status it was paused from and its deadlines count again.", service: "contracts", path: "/v1/legal-matters/{id}/resume", done: "Matter resumed.", fields: [reason()] },
  { key: "matter_archive", kind: "matter", when: ["CLOSED"], title: "Archive", description: "Put a closed matter away. It leaves the default list and becomes read-only. Only a closed matter can be archived.", service: "contracts", path: "/v1/legal-matters/{id}/archive", danger: true, done: "Matter archived.", fields: [reason()] },
  { key: "matter_unarchive", kind: "matter", when: ["ARCHIVED"], title: "Unarchive", description: "Bring an archived matter back to closed. It must be unarchived before it can be reopened.", service: "contracts", path: "/v1/legal-matters/{id}/unarchive", done: "Matter unarchived.", fields: [reason()] },
  { key: "matter_access_grant", kind: "matter", when: MATTER_LIVE, title: "Grant access", description: "Let a named principal see this matter, for reading (VIEW) or for reading and changing it (EDIT). It adds to the opener and counsel and is recorded.", service: "contracts", path: "/v1/legal-matters/{id}/access", done: "Access granted.", fields: [{ name: "principal_id", label: "Principal id", required: true }, { name: "role", label: "Role", kind: "select", required: true, options: [["VIEW", "View only"], ["EDIT", "View and change"]] }, { name: "access_until", label: "Access until", kind: DATE, hint: "Leave blank for no end date." }, { name: "access_from", label: "Access from", kind: DATE }, reason()] },
  { key: "matter_access_revoke", kind: "matter", needsSub: true, title: "Revoke access", description: "Takes the principal off the list at once. The grant stays in the history.", service: "contracts", path: "/v1/legal-matters/{id}/access/{sub}/revoke", danger: true, done: "Access revoked.", fields: [reason()] },
  { key: "matter_privilege", kind: "matter", when: [...MATTER_LIVE, "CLOSED"], title: "Change privilege", description: "Changes who may see the matter.", service: "contracts", path: "/v1/legal-matters/{id}/privilege", done: "Privilege class changed.", fields: [{ name: "privilege_class", label: "Privilege", kind: "select", required: true, options: PRIVILEGE }, reason()] },
  { key: "matter_evidence", kind: "matter", when: MATTER_LIVE, title: "Link evidence", description: "Evidence links are readable only by people on the access list.", service: "contracts", path: "/v1/legal-matters/{id}/evidence", done: "Evidence linked.", fields: [{ name: "document_ref", label: "Document reference", required: true, hint: "Carried as given; not checked against the vault." }, { name: "description", label: "Description" }] },
  { key: "matter_hold", kind: "matter", when: [...MATTER_LIVE, "CLOSED"], title: "Request a legal hold", description: "Asks the retention registry to create a DRAFT hold. A draft protects nothing until a second person approves it there.", service: "contracts", path: "/v1/legal-matters/{id}/hold-requests", done: "Hold requested as a draft.", fields: [reason(), { name: "scope_description", label: "Scope", kind: TXT, required: true }, { name: "authority", label: "Authority", required: true }] },
  { key: "matter_settlement", kind: "matter", when: MATTER_NOT_PAUSED, title: "Record settlement", description: "Moves the matter to settling.", service: "contracts", path: "/v1/legal-matters/{id}/settlement", done: "Settlement recorded.", fields: [{ name: "settlement_ref", label: "Settlement reference", required: true }, { name: "settled_on", label: "Settled on", kind: DATE, required: true }, { name: "amount", label: "Amount", kind: "number" }, { name: "currency", label: "Currency", placeholder: "USD" }] },
  { key: "matter_close", kind: "matter", when: [...MATTER_NOT_PAUSED, "ON_HOLD"], title: "Close", description: "Unless configured otherwise, refused while a deadline is open or a requested hold is pending, draft or active. Closing never releases a hold.", service: "contracts", path: "/v1/legal-matters/{id}/close", danger: true, done: "Matter closed.", fields: [{ name: "close_basis", label: "Basis for closing", kind: TXT, required: true }] },
  { key: "matter_reopen", kind: "matter", when: ["CLOSED"], title: "Reopen", description: "Reopening is controlled; the closure stays in the history.", service: "contracts", path: "/v1/legal-matters/{id}/reopen", danger: true, done: "Matter reopened.", fields: [reason()] },

  { key: "matter_party_add", kind: "matter", when: MATTER_LIVE, title: "Add a party", description: "An organisation or individual in the matter. The reference is carried as given and the identity stays UNVERIFIED.", service: "contracts", path: "/v1/legal-matters/{id}/parties", done: "Party added.", fields: [{ name: "party_type", label: "Kind", kind: "select", required: true, options: PARTY_TYPES }, { name: "role", label: "Role", kind: "select", required: true, options: PARTY_ROLES }, { name: "display_name", label: "Name", required: true }, { name: "party_ref", label: "Party reference", hint: "Organisation, counterparty or person id. Not checked." }] },
  { key: "matter_party_end", kind: "matter", when: MATTER_LIVE, needsSub: true, title: "End a party", description: "The party no longer takes part. It stays in the history.", service: "contracts", path: "/v1/legal-matters/{id}/parties/{sub}/end", done: "Party ended.", fields: [{ name: "ended_on", label: "Ended on", kind: DATE }, reason()] },
  { key: "matter_workstream_add", kind: "matter", when: MATTER_LIVE, title: "Add a workstream", description: "A strand of strategy with a named owner. Only the matter's access list can read it, whatever the privilege class.", service: "contracts", path: "/v1/legal-matters/{id}/workstreams", done: "Workstream added.", fields: [{ name: "title", label: "Title", required: true }, { name: "owner_principal_id", label: "Owner principal id", required: true }, { name: "strategy", label: "Strategy", kind: TXT }] },
  { key: "matter_workstream_status", kind: "matter", when: MATTER_LIVE, needsSub: true, title: "Move a workstream", description: "A planned workstream is started before it is blocked or completed. Completed and abandoned are final.", service: "contracts", path: "/v1/legal-matters/{id}/workstreams/{sub}/status", done: "Workstream moved.", fields: [{ name: "status", label: "New status", kind: "select", required: true, options: WORKSTREAM_STEPS }, reason()] },
  { key: "matter_workstream_note", kind: "matter", when: MATTER_LIVE, needsSub: true, title: "Add a workstream note", description: "Notes are added, never edited.", service: "contracts", path: "/v1/legal-matters/{id}/workstreams/{sub}/notes", done: "Note added.", fields: [{ name: "body", label: "Note", kind: TXT, required: true }] },
  { key: "matter_spend_add", kind: "matter", when: MATTER_LIVE, title: "Link legal spend", description: "A reference to a budget, purchase order or AP invoice, with the amount as recorded. It approves nothing and is NOT_CHECKED: approval belongs to AP and finance.", service: "contracts", path: "/v1/legal-matters/{id}/spend-links", done: "Spend linked.", fields: [{ name: "kind", label: "Kind", kind: "select", required: true, options: SPEND_KINDS }, { name: "reference", label: "Reference", required: true }, { name: "amount", label: "Amount", required: true, placeholder: "450.00", hint: "Up to two decimal places." }, { name: "currency", label: "Currency", required: true, placeholder: "GBP" }, { name: "description", label: "Description" }] },
  { key: "matter_spend_end", kind: "matter", when: MATTER_LIVE, needsSub: true, title: "End a spend link", description: "The reference was wrong or no longer applies. It stays in the history; nothing in AP or finance changes.", service: "contracts", path: "/v1/legal-matters/{id}/spend-links/{sub}/end", done: "Spend link ended.", fields: [reason()] },

  // ── intellectual property ──
  { key: "ip_create", kind: "entity", title: "Add an IP asset", description: "Registration details make it REGISTERED, an application number alone makes it PENDING, neither leaves it UNREGISTERED. An application or registration needs the office's document.", service: "contracts", path: "/v1/ip-assets", withEntity: true, done: "IP asset recorded.",
    fields: [{ name: "ip_type", label: "Type", kind: "select", required: true, options: IP_TYPES }, { name: "title", label: "Title", required: true }, { name: "jurisdiction", label: "Jurisdiction" }, { name: "application_no", label: "Application no." }, { name: "filed_on", label: "Filed on", kind: DATE }, { name: "registration_no", label: "Registration no." }, { name: "registered_on", label: "Registered on", kind: DATE }, { name: "expires_on", label: "Expires on", kind: DATE }, { name: "evidence_ref", label: "Office document reference", hint: "Required when you give an application or a registration number: the filing receipt or the certificate. Carried as given, not checked with the office." }, { name: "description", label: "Description", kind: TXT }] },
  { key: "ip_register", kind: "ip", when: ["UNREGISTERED", "PENDING"], title: "Record registration", description: "For a pending or unregistered asset that has been granted.", service: "contracts", path: "/v1/ip-assets/{id}/registration", done: "Registration recorded.", fields: [{ name: "registration_no", label: "Registration no.", required: true }, { name: "registered_on", label: "Registered on", kind: DATE, required: true }, { name: "expires_on", label: "Expires on", kind: DATE }, evidence("The registration certificate or the office's notice. A registration is not recorded on a number alone.")] },
  { key: "ip_deadline", kind: "ip", when: IP_LIVE, title: "Add a deadline", description: "A renewal, maintenance fee or office action.", service: "contracts", path: "/v1/ip-assets/{id}/deadlines", done: "Deadline added.", fields: [{ name: "kind", label: "Kind", kind: "select", required: true, options: [["RENEWAL", "Renewal"], ["MAINTENANCE_FEE", "Maintenance fee"], ["OFFICE_ACTION", "Office action"], ["OTHER", "Other"]] }, { name: "title", label: "Title", required: true }, { name: "due_date", label: "Due date", kind: DATE, required: true }, { name: "basis", label: "Basis", required: true, hint: "What fixed the date: the statute, the office notice." }] },
  { key: "ip_deadline_complete", kind: "ip", when: IP_LIVE, needsSub: true, title: "Complete deadline", description: "Completing a renewal moves the asset's expiry to the date you give.", service: "contracts", path: "/v1/ip-assets/{id}/deadlines/{sub}/complete", done: "Deadline completed.", fields: [{ name: "completed_on", label: "Completed on", kind: DATE }, evidence("The receipt or filing."), { name: "new_expires_on", label: "New expiry date", kind: DATE, hint: "Required for a renewal." }] },
  { key: "ip_licence", kind: "ip", when: IP_LIVE, title: "Add a licence", description: "An exclusive outbound licence may not overlap another outbound licence for the same territory.", service: "contracts", path: "/v1/ip-assets/{id}/licences", done: "Licence added.", fields: [{ name: "direction", label: "Direction", kind: "select", required: true, options: [["OUT", "Outbound (we license it)"], ["IN", "Inbound (licensed to us)"]] }, { name: "counterparty_name", label: "Counterparty", required: true }, { name: "territory", label: "Territory", required: true }, { name: "starts_on", label: "Starts on", kind: DATE, required: true }, { name: "ends_on", label: "Ends on", kind: DATE }, { name: "field_of_use", label: "Field of use" }, { name: "exclusive", label: "Exclusive", kind: "checkbox" }, { name: "contract_id", label: "Contract id", hint: "Optional. If given, it must be an executed contract of this legal entity." }] },
  { key: "ip_licence_end", kind: "ip", needsSub: true, title: "Terminate licence", description: "Licence terms are never edited, only terminated.", service: "contracts", path: "/v1/ip-assets/{id}/licences/{sub}/terminate", danger: true, done: "Licence terminated.", fields: [{ name: "terminated_on", label: "Terminated on", kind: DATE }, reason()] },
  { key: "ip_fee_add", kind: "ip", when: IP_LIVE, title: "Record a fee", description: "What is owed to the office or agent, and when. It moves no money.", service: "contracts", path: "/v1/ip-assets/{id}/fees", done: "Fee recorded.", fields: [{ name: "fee_type", label: "Type", kind: "select", required: true, options: [["RENEWAL", "Renewal"], ["MAINTENANCE", "Maintenance"], ["ANNUITY", "Annuity"], ["FILING", "Filing"], ["REGISTRATION", "Registration"], ["OTHER", "Other"]] }, { name: "description", label: "What it pays for", required: true }, { name: "amount", label: "Amount", required: true, placeholder: "450.00", hint: "Up to two decimal places." }, { name: "currency", label: "Currency", required: true, placeholder: "GBP" }, { name: "due_date", label: "Due date", kind: DATE, required: true }, { name: "deadline_id", label: "Deadline id", hint: "The renewal or maintenance deadline this fee belongs to, if any." }] },
  { key: "ip_fee_pay", kind: "ip", needsSub: true, title: "Record payment", description: "Recorded against the receipt or reference. It is not checked with the office or a bank.", service: "contracts", path: "/v1/ip-assets/{id}/fees/{sub}/pay", done: "Payment recorded.", fields: [{ name: "payment_ref", label: "Payment reference", required: true, hint: "The receipt or transaction reference." }, { name: "paid_on", label: "Paid on", kind: DATE }] },
  { key: "ip_fee_waive", kind: "ip", needsSub: true, title: "Waive fee", description: "The office waived it. Final: a waived fee cannot be reopened.", service: "contracts", path: "/v1/ip-assets/{id}/fees/{sub}/waive", danger: true, done: "Fee waived.", fields: [reason()] },
  { key: "ip_evidence", kind: "ip", title: "Link evidence", description: "A certificate, filing receipt or deed.", service: "contracts", path: "/v1/ip-assets/{id}/evidence", done: "Evidence linked.", fields: [{ name: "document_ref", label: "Document reference", required: true }, { name: "description", label: "Description" }] },
  { key: "ip_assign", kind: "ip", when: IP_LIVE, title: "Assign out", description: "Records the transfer of the asset to another party. Final.", service: "contracts", path: "/v1/ip-assets/{id}/assign", danger: true, done: "Asset assigned out.", fields: [{ name: "assignee", label: "Assignee", required: true }, { name: "assigned_on", label: "Assigned on", kind: DATE, required: true }, { name: "contract_id", label: "Assignment contract id", required: true, hint: "The executed contract that is the assignment instrument. A contract that was only drafted or approved is refused." }, { name: "assignment_ref", label: "Deed reference", hint: "Optional: identifies the deed within the contract." }] },
  { key: "ip_record_expiry", kind: "ip", when: ["REGISTERED"], title: "Record expiry", description: "The office has recorded the registration as expired, against its notice. Final, and it outranks a date calculated from the expiry field.", service: "contracts", path: "/v1/ip-assets/{id}/expiry", danger: true, done: "Expiry recorded.", fields: [{ name: "expired_on", label: "Expired on", kind: DATE, required: true }, evidence("The office's notice or the register extract."), { name: "reason", label: "Reason", kind: TXT }] },
  { key: "ip_cancel", kind: "ip", when: ["PENDING", "REGISTERED"], title: "Record cancellation", description: "The office cancelled the application or registration, or a court or tribunal ordered it. Final.", service: "contracts", path: "/v1/ip-assets/{id}/cancel", danger: true, done: "Cancellation recorded.", fields: [{ name: "cancelled_on", label: "Cancelled on", kind: DATE, required: true }, evidence("The office's decision or the order."), reason()] },
  { key: "ip_abandon", kind: "ip", when: IP_LIVE, title: "Abandon", description: "The entity stops pursuing or maintaining the asset. Final.", service: "contracts", path: "/v1/ip-assets/{id}/abandon", danger: true, done: "Asset abandoned.", fields: [{ name: "abandoned_on", label: "Abandoned on", kind: DATE }, reason()] },

  // ── permits ──
  { key: "permit_create", kind: "entity", title: "Add a permit", description: "Starts as an application. Recording the grant needs the permit document.", service: "filingTracker", path: "/v1/permits", withEntity: true, done: "Permit application recorded.",
    fields: [{ name: "permit_type", label: "Type", kind: "select", required: true, options: PERMIT_TYPES }, { name: "title", label: "Title", required: true }, { name: "authority", label: "Granting authority", required: true }, { name: "jurisdiction_id", label: "Jurisdiction", required: true, placeholder: "GB" }, { name: "scope", label: "Site or scope" }, { name: "applied_on", label: "Applied on", kind: DATE }] },
  { key: "permit_submit", kind: "permit", when: ["APPLIED"], title: "Record submission", description: "The application was lodged with the authority. It moves from applied to pending a decision.", service: "filingTracker", path: "/v1/permits/{id}/submit", done: "Submission recorded.", fields: [{ name: "submission_ref", label: "Submission reference", required: true, hint: "The authority's receipt or case number." }, { name: "submitted_on", label: "Submitted on", kind: DATE, required: true }] },
  { key: "permit_issue", kind: "permit", when: ["APPLIED", "PENDING"], title: "Record grant", description: "The permit as granted, against the permit document.", service: "filingTracker", path: "/v1/permits/{id}/issue", done: "Permit recorded as granted.", fields: [{ name: "permit_no", label: "Permit number", required: true }, { name: "issued_on", label: "Issued on", kind: DATE, required: true }, { name: "valid_from", label: "Valid from", kind: DATE }, { name: "expires_on", label: "Expires on", kind: DATE }, evidence("The permit document.")] },
  { key: "permit_renewal_app", kind: "permit", when: PERMIT_GRANTED, title: "Renewal applied for", description: "A lodged renewal shows the permit as renewal pending; it does not hide an expiry that has passed.", service: "filingTracker", path: "/v1/permits/{id}/renewal-application", done: "Renewal application recorded.", fields: [{ name: "application_ref", label: "Application reference", required: true }, { name: "applied_on", label: "Applied on", kind: DATE }] },
  { key: "permit_renew", kind: "permit", when: PERMIT_GRANTED, title: "Record renewal", description: "The authority renewed it: the expiry moves later and the application closes.", service: "filingTracker", path: "/v1/permits/{id}/renew", done: "Permit renewed.", fields: [{ name: "new_expires_on", label: "New expiry date", kind: DATE, required: true }, { name: "renewed_on", label: "Renewed on", kind: DATE }, evidence("The renewed permit or the authority's notice.")] },
  { key: "permit_suspend", kind: "permit", when: PERMIT_GRANTED, title: "Suspend", description: "An interim act by the authority.", service: "filingTracker", path: "/v1/permits/{id}/suspend", done: "Permit suspended.", fields: [reason(), { name: "effective_on", label: "Effective on", kind: DATE }, { name: "evidence_ref", label: "Evidence reference" }] },
  { key: "permit_reinstate", kind: "permit", when: ["SUSPENDED"], title: "Reinstate", description: "The suspension is lifted.", service: "filingTracker", path: "/v1/permits/{id}/reinstate", done: "Permit reinstated.", fields: [reason(), { name: "effective_on", label: "Effective on", kind: DATE }, { name: "evidence_ref", label: "Evidence reference" }] },
  { key: "permit_revoke", kind: "permit", when: [...PERMIT_GRANTED, "SUSPENDED"], title: "Record revocation", description: "The authority revoked the permit. Final.", service: "filingTracker", path: "/v1/permits/{id}/revoke", danger: true, done: "Permit revoked.", fields: [reason(), { name: "effective_on", label: "Effective on", kind: DATE }, { name: "evidence_ref", label: "Evidence reference" }] },
  { key: "permit_surrender", kind: "permit", when: [...PERMIT_GRANTED, "SUSPENDED"], title: "Surrender", description: "The entity gives the permit up. Final.", service: "filingTracker", path: "/v1/permits/{id}/surrender", danger: true, done: "Permit surrendered.", fields: [reason(), { name: "effective_on", label: "Effective on", kind: DATE }, { name: "evidence_ref", label: "Evidence reference" }] },
  { key: "permit_record_expiry", kind: "permit", when: ["ACTIVE", "RENEWAL_PENDING", "EXPIRED", "SUSPENDED"], title: "Record expiry", description: "The authority has recorded the permit as expired, against its notice. Final, and it outranks a date calculated from the expiry field.", service: "filingTracker", path: "/v1/permits/{id}/expiry", danger: true, done: "Expiry recorded.", fields: [{ name: "expired_on", label: "Expired on", kind: DATE, required: true }, evidence("The authority's notice."), { name: "reason", label: "Reason", kind: TXT }] },
  { key: "permit_withdraw", kind: "permit", when: ["APPLIED", "PENDING"], title: "Withdraw application", description: "The entity withdrew the application before the authority decided it. Final. Only an application can be withdrawn: a granted permit that is given up is surrendered.", service: "filingTracker", path: "/v1/permits/{id}/withdraw", danger: true, done: "Application withdrawn.", fields: [reason(), { name: "effective_on", label: "Withdrawn on", kind: DATE }] },
  { key: "permit_scope_add", kind: "permit", when: PERMIT_LIVE, title: "Add a scope item", description: "One thing the permit covers: a site, an activity, a product or an area. As stated to the register, not checked with the authority.", service: "filingTracker", path: "/v1/permits/{id}/scope", done: "Scope item added.", fields: [{ name: "kind", label: "Kind", kind: "select", required: true, options: [["SITE", "Site"], ["ACTIVITY", "Activity"], ["PRODUCT", "Product"], ["AREA", "Area"], ["OTHER", "Other"]] }, { name: "value", label: "What it covers", required: true, placeholder: "Plant 1, Leeds" }, { name: "detail", label: "Detail", kind: TXT }] },
  { key: "permit_scope_end", kind: "permit", when: PERMIT_LIVE, needsSub: true, title: "End a scope item", description: "The permit no longer covers it. The item stays in the history.", service: "filingTracker", path: "/v1/permits/{id}/scope/{sub}/end", done: "Scope item ended.", fields: [reason(), { name: "ended_on", label: "Ended on", kind: DATE }] },
  { key: "permit_condition", kind: "permit", when: PERMIT_LIVE, title: "Add a condition", description: "A condition attached to the permit, dated or standing.", service: "filingTracker", path: "/v1/permits/{id}/conditions", done: "Condition added.", fields: [{ name: "description", label: "Condition", kind: TXT, required: true }, { name: "due_date", label: "Due date", kind: DATE, hint: "Leave blank for a standing condition." }] },
  { key: "permit_condition_meet", kind: "permit", when: PERMIT_LIVE, needsSub: true, title: "Mark condition met", description: "Met against evidence, not a tick. A late completion is recorded as late.", service: "filingTracker", path: "/v1/permits/{id}/conditions/{sub}/meet", done: "Condition recorded as met.", fields: [{ name: "met_on", label: "Met on", kind: DATE }, evidence()] },
  { key: "permit_evidence", kind: "permit", title: "Link evidence", description: "A supporting document.", service: "filingTracker", path: "/v1/permits/{id}/evidence", done: "Evidence linked.", fields: [{ name: "document_ref", label: "Document reference", required: true }, { name: "description", label: "Description" }] },
];

const ALL_COMMANDS: readonly Command[] = [...COMMANDS, ...LEGAL_OPS_COMMANDS, ...LEGAL_EXTRA_COMMANDS, ...GOVERNANCE_COMMANDS, ...LEGAL_RESOLUTION_COMMANDS, ...SIGNATURE_COMMANDS, ...LEGAL_DIRECTIVE_COMMANDS, ...LEGAL_POLICY_COMMANDS, ...LEGAL_DISPUTE_COMMANDS, ...LEGAL_EVIDENCE_REVIEW_COMMANDS, ...LEGAL_SHARE_FILING_COMMANDS, ...LEGAL_EVIDENCE_LINK_COMMANDS, ...LEGAL_ROSTER_COMMANDS, ...LEGAL_LICENCE_COMMANDS];

export const COMMAND_BY_KEY: ReadonlyMap<string, Command> = new Map(ALL_COMMANDS.map((c) => [c.key, c]));

/** The commands for a kind of record. With a status, only those that apply to a record in that status. */
export function commandsFor(kind: RegisterKind, status?: string): Command[] {
  return ALL_COMMANDS.filter((c) => c.kind === kind && (status === undefined || !c.when || c.when.includes(status)));
}

/** Fill `{id}` and `{sub}` in a command's path. Both are encoded, so an id cannot carry a path of its own. */
export function resolvePath(cmd: Command, id: string, sub: string, values: Record<string, string> = {}): string {
  let p = cmd.path.replace("{id}", encodeURIComponent(id)).replace("{sub}", encodeURIComponent(sub));
  for (const f of cmd.fields) if (f.inPath) p = p.replace(`{${f.name}}`, encodeURIComponent((values[f.name] ?? "").trim()));
  return p;
}

export type BodyResult = { ok: true; body: Record<string, unknown> } | { ok: false; message: string };

/** Build a command's request body from submitted form values. Empty optional fields are left out. */
export function buildBody(cmd: Command, values: Record<string, string>, entityId: string, principalId = "", sub = "", id = ""): BodyResult {
  const body: Record<string, unknown> = {};
  if (cmd.actor) {
    if (!principalId) return { ok: false, message: "No signed-in principal: the service needs to know who is acting." };
    body[cmd.actor] = principalId;
  }
  if (cmd.withEntity) {
    if (!entityId) return { ok: false, message: "No legal entity is selected." };
    body.legal_entity_id = entityId;
  }
  if (cmd.fixed) Object.assign(body, cmd.fixed);
  if (cmd.idAs) {
    if (!id) return { ok: false, message: "No record is selected." };
    body[cmd.idAs] = id;
  }
  if (cmd.subAs) {
    if (!sub) return { ok: false, message: "Pick the item this applies to." };
    body[cmd.subAs] = sub;
  }
  const put = (f: Field, v: unknown) => {
    if (!f.group) {
      body[f.name] = v;
      return;
    }
    const g = (body[f.group] ?? {}) as Record<string, unknown>;
    g[f.name] = v;
    body[f.group] = g;
  };
  for (const f of cmd.fields) {
    const raw = (values[f.name] ?? "").trim();
    if (f.kind === "checkbox") {
      put(f, raw === "on");
      continue;
    }
    if (f.inPath) {
      if (!raw) return { ok: false, message: `${f.label} is required.` };
      continue;
    }
    if (!raw) {
      if (f.required) return { ok: false, message: `${f.label} is required.` };
      continue;
    }
    if (f.kind === "list") {
      const items = raw.split(/[\s,]+/).filter(Boolean);
      if (items.length === 0 && f.required) return { ok: false, message: `${f.label} is required.` };
      put(f, items);
    } else if (f.kind === "json") {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return { ok: false, message: `${f.label} must be valid JSON.` };
      }
      if (parsed === null || typeof parsed !== "object") return { ok: false, message: `${f.label} must be a JSON list or object.` };
      put(f, parsed);
    } else if (f.kind === "number") {
      const n = Number(raw);
      if (!Number.isFinite(n)) return { ok: false, message: `${f.label} must be a number.` };
      put(f, n);
    } else {
      put(f, f.timestamp && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00Z` : raw);
    }
  }
  return { ok: true, body };
}
