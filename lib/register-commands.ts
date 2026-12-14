// The write commands of the Corporate & Legal Registers console, as data.
//
// One table drives both the form a reader sees and the request the server action sends. The action only runs a
// command named here (a whitelist), so a crafted POST cannot reach any other route through it. The services
// authorize every command themselves; the console adds no permission logic of its own and shows the service's
// refusal as it is.
//
// Pure data with no server imports, so a client form can read the field list.

import type { ServiceName } from "@/lib/api/config";

export type FieldKind = "text" | "textarea" | "date" | "number" | "select" | "checkbox";

export type Field = {
  name: string;
  label: string;
  kind?: FieldKind;
  required?: boolean;
  options?: readonly (readonly [string, string])[];
  hint?: string;
  placeholder?: string;
};

export type RegisterKind = "entity" | "officer" | "matter" | "ip" | "permit";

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
  /** Final or hard-to-reverse: the form asks for an explicit confirmation. */
  danger?: boolean;
  needsSub?: boolean;
  /** A short success sentence. */
  done: string;
};

const DATE = "date" as const;
const TXT = "textarea" as const;

const MATTER_TYPES = [["LITIGATION", "Litigation"], ["REGULATORY", "Regulatory"], ["EMPLOYMENT", "Employment"], ["IP", "Intellectual property"], ["COMMERCIAL", "Commercial"], ["ADVISORY", "Advisory"], ["OTHER", "Other"]] as const;
const PRIVILEGE = [["STANDARD", "Standard"], ["CONFIDENTIAL", "Confidential"], ["PRIVILEGED", "Privileged"]] as const;
const IP_TYPES = [["PATENT", "Patent"], ["TRADEMARK", "Trademark"], ["COPYRIGHT", "Copyright"], ["DESIGN", "Design"], ["DOMAIN", "Domain"], ["TRADE_SECRET", "Trade secret"], ["OTHER", "Other"]] as const;
const PERMIT_TYPES = [["BUSINESS_LICENCE", "Business licence"], ["OPERATING_PERMIT", "Operating permit"], ["ENVIRONMENTAL", "Environmental"], ["HEALTH_SAFETY", "Health & safety"], ["TAX_REGISTRATION", "Tax registration"], ["PROFESSIONAL", "Professional"], ["DATA_PROTECTION", "Data protection"], ["OTHER", "Other"]] as const;

const evidence = (hint?: string): Field => ({ name: "evidence_ref", label: "Evidence reference", required: true, hint: hint ?? "A document-vault reference. It is carried as given and not checked against the vault." });
const reason = (label = "Reason"): Field => ({ name: "reason", label, kind: TXT, required: true });

export const COMMANDS: readonly Command[] = [
  // ── ownership (entity level) ──
  { key: "share_class_create", kind: "entity", title: "Add a share class", description: "A class of share with an authorised quantity. Issues past it are refused.", service: "corporateActions", path: "/v1/share-classes", withEntity: true, done: "Share class recorded.",
    fields: [{ name: "class_code", label: "Class code", required: true, placeholder: "ORD" }, { name: "name", label: "Name", required: true, placeholder: "Ordinary shares" }, { name: "authorized_quantity", label: "Authorised quantity", kind: "number", required: true }, { name: "nominal_value", label: "Nominal value" }, { name: "currency", label: "Currency", placeholder: "GBP" }, { name: "voting_rights", label: "Carries voting rights", kind: "checkbox" }] },
  { key: "share_txn_propose", kind: "entity", title: "Propose a share transaction", description: "Issue, transfer or cancel. It takes effect only after a second person approves it and it is effected.", service: "corporateActions", path: "/v1/share-transactions", withEntity: true, done: "Share transaction proposed.",
    fields: [{ name: "share_class_id", label: "Share class id", required: true }, { name: "txn_type", label: "Type", kind: "select", required: true, options: [["ISSUE", "Issue"], ["TRANSFER", "Transfer"], ["CANCEL", "Cancel"]] }, { name: "quantity", label: "Quantity", kind: "number", required: true }, { name: "from_holder_id", label: "From holder", hint: "Transfers and cancellations." }, { name: "to_holder_id", label: "To holder", hint: "Issues and transfers." }, { name: "effective_date", label: "Effective date", kind: DATE, required: true }, { name: "resolution_id", label: "Resolution id" }, { name: "consideration_ref", label: "Consideration reference" }, { name: "instrument_ref", label: "Instrument reference" }] },

  // ── officers ──
  { key: "officer_propose", kind: "entity", title: "Propose an appointment", description: "A director or officer appointment. A second person approves it; it is recorded as made with the officer's consent.", service: "corporateActions", path: "/v1/officers", withEntity: true, done: "Appointment proposed.",
    fields: [{ name: "person_id", label: "Person id", required: true, hint: "Carried as given: the party service that would confirm it is not integrated." }, { name: "office_category", label: "Category", kind: "select", required: true, options: [["DIRECTOR", "Director"], ["OFFICER", "Officer"]] }, { name: "office_title", label: "Office title", required: true, placeholder: "Non-executive director" }, { name: "term_start", label: "Term starts", kind: DATE, required: true }, { name: "term_end", label: "Term ends", kind: DATE }, { name: "resolution_id", label: "Resolution id" }] },
  { key: "officer_approve", kind: "officer", title: "Approve", description: "Approve the proposed appointment. The approver cannot be the proposer.", service: "corporateActions", path: "/v1/officers/{id}/approve", done: "Appointment approved.", fields: [{ name: "resolution_id", label: "Resolution id" }] },
  { key: "officer_appoint", kind: "officer", title: "Record appointment", description: "Record the appointment as made, with the officer's consent.", service: "corporateActions", path: "/v1/officers/{id}/appoint", done: "Appointment recorded.", fields: [{ name: "consent_ref", label: "Consent reference", required: true }] },
  { key: "officer_resign", kind: "officer", title: "Record resignation", description: "A resignation is a recorded fact with its evidence.", service: "corporateActions", path: "/v1/officers/{id}/resign", done: "Resignation recorded.", fields: [{ name: "resigned_on", label: "Resigned on", kind: DATE, required: true }, { name: "reason", label: "Reason", kind: TXT }, evidence()] },
  { key: "officer_remove", kind: "officer", title: "Remove", description: "Removal is a governance act under a passed resolution.", service: "corporateActions", path: "/v1/officers/{id}/remove", danger: true, done: "Officer removed.", fields: [{ name: "removed_on", label: "Removed on", kind: DATE, required: true }, reason(), { name: "resolution_id", label: "Resolution id", required: true }] },

  // ── legal matters ──
  { key: "matter_open", kind: "entity", title: "Open a matter", description: "A privileged or confidential matter is visible only to its access list, from the first moment.", service: "contracts", path: "/v1/legal-matters", withEntity: true, done: "Matter opened.",
    fields: [{ name: "matter_type", label: "Type", kind: "select", required: true, options: MATTER_TYPES }, { name: "title", label: "Title", required: true }, { name: "privilege_class", label: "Privilege", kind: "select", options: PRIVILEGE }, { name: "forum", label: "Forum" }, { name: "jurisdiction", label: "Jurisdiction" }, { name: "description", label: "Description", kind: TXT }, { name: "contract_id", label: "Related contract id" }] },
  { key: "matter_counsel", kind: "matter", title: "Assign counsel", description: "External counsel must have an end date and a scope; the end of the window ends their access.", service: "contracts", path: "/v1/legal-matters/{id}/counsel", done: "Counsel assigned.",
    fields: [{ name: "kind", label: "Kind", kind: "select", required: true, options: [["INTERNAL", "Internal"], ["EXTERNAL", "External"]] }, { name: "display_name", label: "Name", required: true }, { name: "principal_id", label: "Principal id", hint: "Gives them access to a restricted matter." }, { name: "access_from", label: "Access from", kind: DATE }, { name: "access_until", label: "Access until", kind: DATE }, { name: "scope", label: "Scope" }] },
  { key: "matter_issue", kind: "matter", title: "Add an issue", description: "An issue in dispute.", service: "contracts", path: "/v1/legal-matters/{id}/issues", done: "Issue added.", fields: [{ name: "title", label: "Title", required: true }, { name: "description", label: "Description", kind: TXT }] },
  { key: "matter_deadline", kind: "matter", title: "Add a deadline", description: "A court-set or agreed date. It names what set it.", service: "contracts", path: "/v1/legal-matters/{id}/deadlines", done: "Deadline added.", fields: [{ name: "title", label: "Title", required: true }, { name: "due_date", label: "Due date", kind: DATE, required: true }, { name: "basis", label: "Basis", required: true, hint: "The order, rule or agreement that fixed the date." }, { name: "owner_principal_id", label: "Owner principal id" }] },
  { key: "matter_deadline_complete", kind: "matter", needsSub: true, title: "Complete deadline", description: "Completing a deadline needs evidence, not a tick.", service: "contracts", path: "/v1/legal-matters/{id}/deadlines/{sub}/complete", done: "Deadline completed.", fields: [{ name: "completed_on", label: "Completed on", kind: DATE }, evidence()] },
  { key: "matter_privilege", kind: "matter", title: "Change privilege", description: "Changes who may see the matter.", service: "contracts", path: "/v1/legal-matters/{id}/privilege", done: "Privilege class changed.", fields: [{ name: "privilege_class", label: "Privilege", kind: "select", required: true, options: PRIVILEGE }, reason()] },
  { key: "matter_evidence", kind: "matter", title: "Link evidence", description: "Evidence links are readable only by people on the access list.", service: "contracts", path: "/v1/legal-matters/{id}/evidence", done: "Evidence linked.", fields: [{ name: "document_ref", label: "Document reference", required: true, hint: "Carried as given; not checked against the vault." }, { name: "description", label: "Description" }] },
  { key: "matter_hold", kind: "matter", title: "Request a legal hold", description: "Asks the retention registry to create a DRAFT hold. A draft protects nothing until a second person approves it there.", service: "contracts", path: "/v1/legal-matters/{id}/hold-requests", done: "Hold requested as a draft.", fields: [reason(), { name: "scope_description", label: "Scope", kind: TXT, required: true }, { name: "authority", label: "Authority", required: true }] },
  { key: "matter_settlement", kind: "matter", title: "Record settlement", description: "Moves the matter to settling.", service: "contracts", path: "/v1/legal-matters/{id}/settlement", done: "Settlement recorded.", fields: [{ name: "settlement_ref", label: "Settlement reference", required: true }, { name: "settled_on", label: "Settled on", kind: DATE, required: true }, { name: "amount", label: "Amount", kind: "number" }, { name: "currency", label: "Currency", placeholder: "USD" }] },
  { key: "matter_close", kind: "matter", title: "Close", description: "Refused while a deadline is open or a requested hold is pending, draft or active. Closing never releases a hold.", service: "contracts", path: "/v1/legal-matters/{id}/close", danger: true, done: "Matter closed.", fields: [{ name: "close_basis", label: "Basis for closing", kind: TXT, required: true }] },
  { key: "matter_reopen", kind: "matter", title: "Reopen", description: "Reopening is controlled; the closure stays in the history.", service: "contracts", path: "/v1/legal-matters/{id}/reopen", danger: true, done: "Matter reopened.", fields: [reason()] },

  // ── intellectual property ──
  { key: "ip_create", kind: "entity", title: "Add an IP asset", description: "Registration details make it REGISTERED, an application number alone makes it PENDING, neither leaves it UNREGISTERED.", service: "contracts", path: "/v1/ip-assets", withEntity: true, done: "IP asset recorded.",
    fields: [{ name: "ip_type", label: "Type", kind: "select", required: true, options: IP_TYPES }, { name: "title", label: "Title", required: true }, { name: "jurisdiction", label: "Jurisdiction" }, { name: "application_no", label: "Application no." }, { name: "filed_on", label: "Filed on", kind: DATE }, { name: "registration_no", label: "Registration no." }, { name: "registered_on", label: "Registered on", kind: DATE }, { name: "expires_on", label: "Expires on", kind: DATE }, { name: "description", label: "Description", kind: TXT }] },
  { key: "ip_register", kind: "ip", title: "Record registration", description: "For a pending or unregistered asset that has been granted.", service: "contracts", path: "/v1/ip-assets/{id}/registration", done: "Registration recorded.", fields: [{ name: "registration_no", label: "Registration no.", required: true }, { name: "registered_on", label: "Registered on", kind: DATE, required: true }, { name: "expires_on", label: "Expires on", kind: DATE }] },
  { key: "ip_deadline", kind: "ip", title: "Add a deadline", description: "A renewal, maintenance fee or office action.", service: "contracts", path: "/v1/ip-assets/{id}/deadlines", done: "Deadline added.", fields: [{ name: "kind", label: "Kind", kind: "select", required: true, options: [["RENEWAL", "Renewal"], ["MAINTENANCE_FEE", "Maintenance fee"], ["OFFICE_ACTION", "Office action"], ["OTHER", "Other"]] }, { name: "title", label: "Title", required: true }, { name: "due_date", label: "Due date", kind: DATE, required: true }, { name: "basis", label: "Basis", required: true, hint: "What fixed the date: the statute, the office notice." }] },
  { key: "ip_deadline_complete", kind: "ip", needsSub: true, title: "Complete deadline", description: "Completing a renewal moves the asset's expiry to the date you give.", service: "contracts", path: "/v1/ip-assets/{id}/deadlines/{sub}/complete", done: "Deadline completed.", fields: [{ name: "completed_on", label: "Completed on", kind: DATE }, evidence("The receipt or filing."), { name: "new_expires_on", label: "New expiry date", kind: DATE, hint: "Required for a renewal." }] },
  { key: "ip_licence", kind: "ip", title: "Add a licence", description: "An exclusive outbound licence may not overlap another outbound licence for the same territory.", service: "contracts", path: "/v1/ip-assets/{id}/licences", done: "Licence added.", fields: [{ name: "direction", label: "Direction", kind: "select", required: true, options: [["OUT", "Outbound (we license it)"], ["IN", "Inbound (licensed to us)"]] }, { name: "counterparty_name", label: "Counterparty", required: true }, { name: "territory", label: "Territory", required: true }, { name: "starts_on", label: "Starts on", kind: DATE, required: true }, { name: "ends_on", label: "Ends on", kind: DATE }, { name: "field_of_use", label: "Field of use" }, { name: "exclusive", label: "Exclusive", kind: "checkbox" }, { name: "contract_id", label: "Contract id" }] },
  { key: "ip_licence_end", kind: "ip", needsSub: true, title: "Terminate licence", description: "Licence terms are never edited, only terminated.", service: "contracts", path: "/v1/ip-assets/{id}/licences/{sub}/terminate", danger: true, done: "Licence terminated.", fields: [{ name: "terminated_on", label: "Terminated on", kind: DATE }, reason()] },
  { key: "ip_evidence", kind: "ip", title: "Link evidence", description: "A certificate, filing receipt or deed.", service: "contracts", path: "/v1/ip-assets/{id}/evidence", done: "Evidence linked.", fields: [{ name: "document_ref", label: "Document reference", required: true }, { name: "description", label: "Description" }] },
  { key: "ip_assign", kind: "ip", title: "Assign out", description: "Records the transfer of the asset to another party. Final.", service: "contracts", path: "/v1/ip-assets/{id}/assign", danger: true, done: "Asset assigned out.", fields: [{ name: "assignee", label: "Assignee", required: true }, { name: "assigned_on", label: "Assigned on", kind: DATE, required: true }, { name: "assignment_ref", label: "Assignment deed reference", required: true }] },
  { key: "ip_abandon", kind: "ip", title: "Abandon", description: "The entity stops pursuing or maintaining the asset. Final.", service: "contracts", path: "/v1/ip-assets/{id}/abandon", danger: true, done: "Asset abandoned.", fields: [{ name: "abandoned_on", label: "Abandoned on", kind: DATE }, reason()] },

  // ── permits ──
  { key: "permit_create", kind: "entity", title: "Add a permit", description: "Starts as an application. Recording the grant needs the permit document.", service: "filingTracker", path: "/v1/permits", withEntity: true, done: "Permit application recorded.",
    fields: [{ name: "permit_type", label: "Type", kind: "select", required: true, options: PERMIT_TYPES }, { name: "title", label: "Title", required: true }, { name: "authority", label: "Granting authority", required: true }, { name: "jurisdiction_id", label: "Jurisdiction", required: true, placeholder: "GB" }, { name: "scope", label: "Site or scope" }, { name: "applied_on", label: "Applied on", kind: DATE }] },
  { key: "permit_issue", kind: "permit", title: "Record grant", description: "The permit as granted, against the permit document.", service: "filingTracker", path: "/v1/permits/{id}/issue", done: "Permit recorded as granted.", fields: [{ name: "permit_no", label: "Permit number", required: true }, { name: "issued_on", label: "Issued on", kind: DATE, required: true }, { name: "valid_from", label: "Valid from", kind: DATE }, { name: "expires_on", label: "Expires on", kind: DATE }, evidence("The permit document.")] },
  { key: "permit_renewal_app", kind: "permit", title: "Renewal applied for", description: "A lodged renewal shows the permit as renewal pending; it does not hide an expiry that has passed.", service: "filingTracker", path: "/v1/permits/{id}/renewal-application", done: "Renewal application recorded.", fields: [{ name: "application_ref", label: "Application reference", required: true }, { name: "applied_on", label: "Applied on", kind: DATE }] },
  { key: "permit_renew", kind: "permit", title: "Record renewal", description: "The authority renewed it: the expiry moves later and the application closes.", service: "filingTracker", path: "/v1/permits/{id}/renew", done: "Permit renewed.", fields: [{ name: "new_expires_on", label: "New expiry date", kind: DATE, required: true }, { name: "renewed_on", label: "Renewed on", kind: DATE }, evidence("The renewed permit or the authority's notice.")] },
  { key: "permit_suspend", kind: "permit", title: "Suspend", description: "An interim act by the authority.", service: "filingTracker", path: "/v1/permits/{id}/suspend", done: "Permit suspended.", fields: [reason(), { name: "effective_on", label: "Effective on", kind: DATE }, { name: "evidence_ref", label: "Evidence reference" }] },
  { key: "permit_reinstate", kind: "permit", title: "Reinstate", description: "The suspension is lifted.", service: "filingTracker", path: "/v1/permits/{id}/reinstate", done: "Permit reinstated.", fields: [reason(), { name: "effective_on", label: "Effective on", kind: DATE }, { name: "evidence_ref", label: "Evidence reference" }] },
  { key: "permit_revoke", kind: "permit", title: "Record revocation", description: "The authority revoked the permit. Final.", service: "filingTracker", path: "/v1/permits/{id}/revoke", danger: true, done: "Permit revoked.", fields: [reason(), { name: "effective_on", label: "Effective on", kind: DATE }, { name: "evidence_ref", label: "Evidence reference" }] },
  { key: "permit_surrender", kind: "permit", title: "Surrender", description: "The entity gives the permit up. Final.", service: "filingTracker", path: "/v1/permits/{id}/surrender", danger: true, done: "Permit surrendered.", fields: [reason(), { name: "effective_on", label: "Effective on", kind: DATE }, { name: "evidence_ref", label: "Evidence reference" }] },
  { key: "permit_condition", kind: "permit", title: "Add a condition", description: "A condition attached to the permit, dated or standing.", service: "filingTracker", path: "/v1/permits/{id}/conditions", done: "Condition added.", fields: [{ name: "description", label: "Condition", kind: TXT, required: true }, { name: "due_date", label: "Due date", kind: DATE, hint: "Leave blank for a standing condition." }] },
  { key: "permit_condition_meet", kind: "permit", needsSub: true, title: "Mark condition met", description: "Met against evidence, not a tick. A late completion is recorded as late.", service: "filingTracker", path: "/v1/permits/{id}/conditions/{sub}/meet", done: "Condition recorded as met.", fields: [{ name: "met_on", label: "Met on", kind: DATE }, evidence()] },
  { key: "permit_evidence", kind: "permit", title: "Link evidence", description: "A supporting document.", service: "filingTracker", path: "/v1/permits/{id}/evidence", done: "Evidence linked.", fields: [{ name: "document_ref", label: "Document reference", required: true }, { name: "description", label: "Description" }] },
];

export const COMMAND_BY_KEY: ReadonlyMap<string, Command> = new Map(COMMANDS.map((c) => [c.key, c]));

export function commandsFor(kind: RegisterKind): Command[] {
  return COMMANDS.filter((c) => c.kind === kind);
}

/** Fill `{id}` and `{sub}` in a command's path. Both are encoded, so an id cannot carry a path of its own. */
export function resolvePath(cmd: Command, id: string, sub: string): string {
  return cmd.path.replace("{id}", encodeURIComponent(id)).replace("{sub}", encodeURIComponent(sub));
}

export type BodyResult = { ok: true; body: Record<string, unknown> } | { ok: false; message: string };

/** Build a command's request body from submitted form values. Empty optional fields are left out. */
export function buildBody(cmd: Command, values: Record<string, string>, entityId: string): BodyResult {
  const body: Record<string, unknown> = {};
  if (cmd.withEntity) {
    if (!entityId) return { ok: false, message: "No legal entity is selected." };
    body.legal_entity_id = entityId;
  }
  for (const f of cmd.fields) {
    const raw = (values[f.name] ?? "").trim();
    if (f.kind === "checkbox") {
      body[f.name] = raw === "on";
      continue;
    }
    if (!raw) {
      if (f.required) return { ok: false, message: `${f.label} is required.` };
      continue;
    }
    if (f.kind === "number") {
      const n = Number(raw);
      if (!Number.isFinite(n)) return { ok: false, message: `${f.label} must be a number.` };
      body[f.name] = n;
    } else {
      body[f.name] = raw;
    }
  }
  return { ok: true, body };
}
