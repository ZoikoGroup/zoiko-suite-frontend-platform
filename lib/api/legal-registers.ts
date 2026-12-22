// Read clients for the Legal / Corporate / Commercial registers added to existing services:
//
//   corporate-actions-svc   share register + cap table (LEG-03), officer / director register (LEG-02)
//   contract-lifecycle-svc  legal matters (LEG-09), IP register (LEG-11)
//   filing-tracker-svc      permits and licences (LEG-10)
//   obligations-svc         obligation calendar (LEG-12)
//
// Every read is tenant- and entity-scoped by the service. Each function returns an ApiResult so one unavailable
// service degrades only its own tab. Fields a service marks UNVERIFIED / NOT_CHECKED are carried through to the
// screen as they are: this console never presents an unchecked fact as checked.

import { apiGet, type ApiResult, type Identity } from "./client";
import { versionOf } from "@/lib/versioned-commands";

// ── LEG-03 share register ───────────────────────────────────────────────────

export type HolderPosition = { holder_id: string; quantity: number; percent: number };

export type ClassCapTable = {
  share_class_id: string;
  class_code: string;
  name: string;
  voting_rights: boolean;
  authorized_quantity: number;
  issued_quantity: number;
  holders: HolderPosition[];
  reconciled: boolean;
};

export type CapTable = {
  legal_entity_id: string;
  as_of: string;
  classes: ClassCapTable[];
  reconciled: boolean;
  /** Always UNVERIFIED: holder ids are carried as given; the organisation party service is not integrated. */
  holder_identity: string;
};

export function getCapTable(identity: Identity, entityId: string, asOf?: string): Promise<ApiResult<CapTable>> {
  return apiGet<CapTable>("corporateActions", "/v1/cap-table", {
    identity,
    query: { legal_entity_id: entityId, as_of: asOf },
  });
}

// ── LEG-03 beneficial owners ────────────────────────────────────────────────

export type BeneficialOwner = {
  ubo_id: string;
  legal_entity_id: string;
  owner_type: string;
  owner_name: string;
  source_holder_id?: string;
  ownership_percentage?: number;
  control_type: string;
  basis?: string;
  status: "DECLARED" | "CONFIRMED" | "CEASED";
  evidence_ref?: string;
  /** Always NOT_CONNECTED: no sanctions screening service is integrated. */
  sanctions_screening_status: string;
  declared_by: string;
  confirmed_by?: string;
  ceased_on?: string;
  cease_reason?: string;
};

export type ReviewFinding = {
  code: "UNDECLARED_OVER_THRESHOLD" | "PERCENTAGE_MISMATCH" | "DECLARATION_UNCONFIRMED";
  holder_id?: string;
  ubo_id?: string;
  register_percent?: number;
  declared_percent?: number;
  detail: string;
};

export type BeneficialOwnerReview = {
  as_of: string;
  threshold_percent: number;
  findings: ReviewFinding[];
  /** NOT_PERFORMED: holders that are entities are not looked through. */
  chain_tracing: string;
  sanctions_screening: string;
};

export function listBeneficialOwners(identity: Identity, entityId: string): Promise<ApiResult<{ beneficial_owners: BeneficialOwner[]; total: number }>> {
  return apiGet("corporateActions", "/v1/beneficial-owners", { identity, query: { legal_entity_id: entityId } });
}

export function reviewBeneficialOwners(identity: Identity, entityId: string): Promise<ApiResult<BeneficialOwnerReview>> {
  return apiGet("corporateActions", "/v1/beneficial-owners/review", { identity, query: { legal_entity_id: entityId } });
}

// ── LEG-02 officer register ─────────────────────────────────────────────────

export type OfficerAppointment = {
  appointment_id: string;
  legal_entity_id: string;
  person_id: string;
  office_category: string;
  office_title: string;
  status: string;
  /** Derived from the dates: ACTIVE, EXPIRED, ENDED ... never stored. */
  effective_status: string;
  term_start: string;
  term_end?: string;
  ended_on?: string;
  end_basis?: string;
  /** UNVERIFIED: the person id is carried as given. */
  person_identity: string;
  /** NOT_CHECKED: no jurisdiction eligibility profile is connected. */
  eligibility: string;
};

export function listOfficers(identity: Identity, entityId: string): Promise<ApiResult<{ officers: OfficerAppointment[]; count: number }>> {
  return apiGet("corporateActions", "/v1/officers", { identity, query: { legal_entity_id: entityId, limit: 200 } });
}

export function getBoard(identity: Identity, entityId: string, asOf?: string): Promise<ApiResult<{ directors: OfficerAppointment[]; count: number; as_of: string }>> {
  return apiGet("corporateActions", "/v1/board", { identity, query: { legal_entity_id: entityId, as_of: asOf } });
}

// ── LEG-09 legal matters ────────────────────────────────────────────────────

export type LegalMatter = {
  matter_id: string;
  legal_entity_id: string;
  matter_type: string;
  title: string;
  forum?: string;
  jurisdiction?: string;
  status: "OPEN" | "ACTIVE" | "SETTLING" | "CLOSED" | string;
  privilege_class: "STANDARD" | "CONFIDENTIAL" | "PRIVILEGED" | string;
  opened_by: string;
  opened_at: string;
  closed_at?: string;
  reopen_count: number;
};

/** Restricted matters the caller is not on the access list of are not returned at all, and not counted. */
export function listMatters(identity: Identity, entityId: string, status?: string): Promise<ApiResult<{ matters: LegalMatter[]; count: number }>> {
  return apiGet("contracts", "/v1/legal-matters", { identity, query: { legal_entity_id: entityId, status, limit: 200 } });
}

// ── LEG-11 IP register ──────────────────────────────────────────────────────

export type IPAsset = {
  asset_id: string;
  ip_type: string;
  title: string;
  jurisdiction?: string;
  status: string;
  /** Adds the derived EXPIRED to the stored status. */
  effective_status: string;
  registration_no?: string;
  application_no?: string;
  expires_on?: string;
  days_to_expiry?: number;
  /** AUTHORITY_EVIDENCE when the office recorded the expiry, DATE_ONLY when it is only calculated from the expiry date. */
  expiry_basis?: string;
  /** Always false: the registration is not checked with the IP office. */
  registry_verified: boolean;
};

export function listIPAssets(identity: Identity, entityId: string): Promise<ApiResult<{ assets: IPAsset[]; count: number }>> {
  return apiGet("contracts", "/v1/ip-assets", { identity, query: { legal_entity_id: entityId, limit: 200 } });
}

export type IPDeadline = {
  deadline_id: string;
  asset_id: string;
  asset_title?: string;
  kind: string;
  title: string;
  due_date: string;
  effective_status: string;
};

export function listIPDeadlines(identity: Identity, entityId: string): Promise<ApiResult<{ deadlines: IPDeadline[]; count: number }>> {
  return apiGet("contracts", "/v1/ip-deadlines", { identity, query: { legal_entity_id: entityId } });
}

export type MatterDeadline = {
  deadline_id: string;
  matter_id: string;
  matter_title?: string;
  title: string;
  due_date: string;
  basis: string;
  effective_status: string;
};

/** Open deadlines on the matters the caller may see. A restricted matter's deadlines are not returned to anyone off its access list. */
export function listMatterDeadlines(identity: Identity, entityId: string): Promise<ApiResult<{ deadlines: MatterDeadline[]; count: number }>> {
  return apiGet("contracts", "/v1/legal-matter-deadlines", { identity, query: { legal_entity_id: entityId } });
}

export type PermitConditionRow = {
  condition_id: string;
  permit_id: string;
  permit_title?: string;
  description: string;
  due_date?: string;
  effective_status: string;
};

export function listPermitConditions(identity: Identity, entityId: string): Promise<ApiResult<{ conditions: PermitConditionRow[]; count: number }>> {
  return apiGet("filingTracker", "/v1/permit-conditions", { identity, query: { legal_entity_id: entityId } });
}

export type IPFeeRow = {
  fee_id: string;
  asset_id: string;
  asset_title?: string;
  fee_type: string;
  description: string;
  amount: string;
  currency: string;
  due_date: string;
  status: string;
  effective_status: string;
  /** Always false: a payment reference is carried as given. */
  payment_verified: boolean;
};

/** Fees on the entity's live IP assets. Totals are per currency: no exchange rate is applied. */
export function listIPFees(identity: Identity, entityId: string): Promise<ApiResult<{ fees: IPFeeRow[]; count: number; outstanding_by_currency: Record<string, string> }>> {
  return apiGet("contracts", "/v1/ip-fees", { identity, query: { legal_entity_id: entityId } });
}

// ── LEG-10 permits ──────────────────────────────────────────────────────────

export type Permit = {
  permit_id: string;
  permit_type: string;
  title: string;
  authority: string;
  jurisdiction_id: string;
  status: string;
  /** Adds the derived EXPIRED and RENEWAL_PENDING to the stored status. */
  effective_status: string;
  permit_no?: string;
  expires_on?: string;
  days_to_expiry?: number;
  /** AUTHORITY_EVIDENCE when the authority recorded the expiry, DATE_ONLY when it is only calculated from the expiry date. */
  expiry_basis?: string;
  /** Always false: the permit is not checked with the authority. */
  authority_verified: boolean;
};

export type PermitSummary = { by_status: Record<string, number>; expiring_within_90_days: number; overdue_conditions: number };

export function listPermits(identity: Identity, entityId: string): Promise<ApiResult<{ permits: Permit[]; count: number }>> {
  return apiGet("filingTracker", "/v1/permits", { identity, query: { legal_entity_id: entityId, limit: 200 } });
}

export function getPermitSummary(identity: Identity, entityId: string): Promise<ApiResult<PermitSummary>> {
  return apiGet("filingTracker", "/v1/permits/summary", { identity, query: { legal_entity_id: entityId } });
}

// ── notice lead times ───────────────────────────────────────────────────────
// How far ahead of a date the register announces it is the tenant's own preference, set per legal entity. It is not a
// statutory period. The current version of each profile is read; nothing is invented when none is set.

export type LeadProfile = {
  profile_id: string;
  legal_entity_id: string;
  /** Permits and IP only: a jurisdiction code, or "*" for the whole entity. Its jurisdiction_check says whether jurisdiction-rules-svc knows the code. */
  jurisdiction_id?: string;
  jurisdiction_check?: string;
  version: number;
  renewal_lead_days?: number;
  term_notice_lead_days?: number;
  reason: string;
  set_by: string;
  set_at: string;
};
export type RenewalScheduleItem = {
  permit_id: string;
  title: string;
  authority: string;
  jurisdiction_id: string;
  status: string;
  expires_on: string;
  days_to_expiry: number;
  lead_days: number;
  /** JURISDICTION_PROFILE, ENTITY_PROFILE or DEFAULT: where the lead time came from. */
  lead_source: string;
  notice_from: string;
  renewal_applied: boolean;
  renewal_application_ref?: string;
  /** Always DATE_ONLY: the stored expiry date, not the authority's word. */
  date_basis?: string;
};
export type RenewalSchedule = { schedule: RenewalScheduleItem[]; count: number; authority_verified?: boolean };

export function listPermitRenewalSchedule(identity: Identity, entityId: string): Promise<ApiResult<RenewalSchedule>> {
  return apiGet("filingTracker", "/v1/permit-renewal-schedule", { identity, query: { legal_entity_id: entityId } });
}

const LEAD_SOURCE: Record<string, string> = { JURISDICTION_PROFILE: "your setting for this jurisdiction", ENTITY_PROFILE: "your setting for the entity", DEFAULT: "the default, no setting made" };

/** Whether the renewal notice is still ahead, due today, or already past, from the dates the register holds. */
export function renewalNoticeText(i: Pick<RenewalScheduleItem, "notice_from" | "expires_on" | "days_to_expiry" | "renewal_applied">, today = new Date().toISOString().slice(0, 10)): string {
  if (i.days_to_expiry < 0) return `expired ${-i.days_to_expiry} days ago`;
  if (i.renewal_applied) return "renewal applied for";
  if (i.notice_from < today) return "notice date passed";
  return i.notice_from === today ? "notice due today" : `notice from ${i.notice_from}`;
}

export function renewalScheduleLines(i: RenewalScheduleItem): string[] {
  return [
    `expires ${i.expires_on}${i.days_to_expiry >= 0 ? ` (${i.days_to_expiry} days)` : ""}`,
    `notice ${i.lead_days} days ahead, from ${i.notice_from}: ${LEAD_SOURCE[i.lead_source] ?? i.lead_source}`,
    i.renewal_applied ? `renewal applied for${i.renewal_application_ref ? `, reference ${i.renewal_application_ref} (not verified)` : ""}` : "no renewal application recorded",
    "date as stored, not verified with the authority",
  ];
}

export type LeadProfiles = { profiles: LeadProfile[]; count: number; default_renewal_lead_days?: number };

export function listPermitLeadProfiles(identity: Identity, entityId: string): Promise<ApiResult<LeadProfiles>> {
  return apiGet("filingTracker", "/v1/permit-lead-profiles", { identity, query: { legal_entity_id: entityId } });
}
export function listIPLeadProfiles(identity: Identity, entityId: string): Promise<ApiResult<LeadProfiles>> {
  return apiGet("contracts", "/v1/ip-lead-profiles", { identity, query: { legal_entity_id: entityId } });
}
export function listOfficerLeadProfiles(identity: Identity, entityId: string): Promise<ApiResult<LeadProfiles>> {
  return apiGet("corporateActions", "/v1/officer-lead-profiles", { identity, query: { legal_entity_id: entityId } });
}

// ── LEG-12 obligation calendar ──────────────────────────────────────────────

export type CalendarClock = {
  clock_id: string;
  clock_class: string;
  clock_state: string;
  rule_obligation_code: string;
  jurisdiction_code: string;
  local_due_date: string;
  due_at: string;
};

export function listCalendar(identity: Identity, entityId: string, view: "upcoming" | "overdue"): Promise<ApiResult<CalendarClock[]>> {
  return apiGet("obligations", "/v1/obligation-calendar", { identity, query: { legal_entity_id: entityId, view, limit: 100 } });
}

export type LicenceEvaluation = {
  evaluation_id: string;
  jurisdiction_code: string;
  licence_code: string;
  issue_date?: string;
  stated_expiry_date?: string;
  as_of?: string;
  outcome: string;
  licence_status?: string;
  valid_until?: string;
  renewal_window_opens?: string;
  grace_ends_on?: string;
  days_to_expiry?: number;
  explanation?: string[];
  created_by?: string;
  created_at?: string;
  /** Always LEGACY_UNVERIFIED: the window is recorded as the jurisdiction service answered it. */
  certification_status?: string;
};

export function listLicenceEvaluations(identity: Identity, entityId: string): Promise<ApiResult<{ items: LicenceEvaluation[] }>> {
  return apiGet("obligations", "/v1/licence-evaluations", { identity, query: { legal_entity_id: entityId, limit: 100 } });
}

/** Dates only when the service gave them. A refusal or no rule is said as such, never shown as a blank window. */
export function licenceEvaluationLines(e: LicenceEvaluation): string[] {
  const dated = e.outcome === "LICENCE_EVALUATED";
  return [
    `issued ${(e.issue_date ?? "").slice(0, 10) || "—"}${e.stated_expiry_date ? `, stated expiry ${e.stated_expiry_date.slice(0, 10)}` : ""}, as of ${(e.as_of ?? "").slice(0, 10) || "—"}`,
    dated ? `valid until ${(e.valid_until ?? "").slice(0, 10) || "—"}${e.renewal_window_opens ? `, renewal window opens ${e.renewal_window_opens.slice(0, 10)}` : ""}${e.grace_ends_on ? `, grace ends ${e.grace_ends_on.slice(0, 10)}` : ""}${typeof e.days_to_expiry === "number" ? ` (${e.days_to_expiry} days to expiry)` : ""}` : `no dates: ${e.outcome.replaceAll("_", " ").toLowerCase()}`,
    ...(e.explanation ?? []),
    `${e.certification_status ?? "LEGACY_UNVERIFIED"}${e.created_by ? `, recorded by ${e.created_by}` : ""}`,
  ];
}

/** One evaluation in a permit's chain. A date is shown only for a CERTIFIED result: any other result states what is missing and who must act. */
export function deadlineEvaluationItem(r: Rec): SubItem {
  const certified = s(r.result) === "CERTIFIED";
  const reasons = (Array.isArray(r.reasons) ? (r.reasons as Rec[]) : []).map((x) => `${s(x.code)}${x.field ? ` (${s(x.field)})` : ""}${x.detail ? `: ${s(x.detail)}` : ""}`);
  const action = (r.action_required ?? null) as Rec | null;
  const changes = Array.isArray(r.change_reasons) ? (r.change_reasons as unknown[]).map(s).join(", ") : "";
  return {
    id: s(r.evaluation_id), title: `Evaluation ${s(r.sequence)}: ${s(r.result)}`, status: s(r.result),
    lines: join(
      `${s(r.created_at).slice(0, 10)} by ${s(r.created_by)}`,
      changes && `why: ${changes.toLowerCase().replace(/_/g, " ")}`,
      certified ? `deadline ${s(r.due_instant)}${r.base_date ? ` counted from ${s(r.base_date)}` : ""}` : "no deadline certified",
      certified && r.rule_hash ? `rule hash ${s(r.rule_hash)}` : "",
      `permit version ${s(r.permit_version)}, ${s(r.permit_status).toLowerCase()}`,
      ...reasons.map((x) => `reason ${x}`),
      action && `action: ${s(action.summary)} (route to ${s(action.assignee)})`,
      r.note && `note: ${s(r.note)}`,
    ),
  };
}

// ── record detail (drawers) ─────────────────────────────────────────────────

export type SubItem = {
  id: string;
  title: string;
  /** Short facts, already phrased for display. */
  lines: string[];
  status?: string;
  /** Set when the item can be the target of a "complete / terminate / meet" command. */
  actionable?: boolean;
};

export type RecordKind = "matter" | "ip" | "permit";

export type RecordDetail = {
  /** The record's row_version when it was read; sent back as expected_version by commands that support it. */
  rowVersion?: number;
  /** The `sequence` of the newest evaluation in the record's chain, sent back as expected_version by the evaluation command. Absent when there is none. */
  chainVersion?: number;
  kind: RecordKind;
  id: string;
  title: string;
  status: string;
  facts: [string, string][];
  /** Sections that could not be read keep their error, so they are not drawn as empty. */
  sections: { label: string; items: SubItem[]; error?: string; subCommand?: string | string[] }[];
};

type Rec = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
// A false or empty part is left out, so `condition && "text"` never prints the word false.
const join = (...p: unknown[]): string[] => p.filter((x) => x !== false && x !== true).map(s).filter(Boolean);

async function list(service: "contracts" | "filingTracker" | "obligations", path: string, key: string, identity: Identity): Promise<{ rows: Rec[] } | { error: string }> {
  const r = await apiGet<Rec>(service, path, { identity });
  if (!r.ok) return { error: explainRegisterError(r.error.message) };
  const v = r.data[key];
  return { rows: Array.isArray(v) ? (v as Rec[]) : [] };
}

function section(label: string, got: { rows: Rec[] } | { error: string }, map: (r: Rec) => SubItem, subCommand?: string | string[]): RecordDetail["sections"][number] {
  return "error" in got ? { label, items: [], error: got.error } : { label, items: got.rows.map(map), subCommand };
}

const evidenceItem = (r: Rec): SubItem => ({ id: s(r.evidence_id), title: s(r.document_ref), lines: join(r.description, "Link not verified against the vault") });
const eventItem = (r: Rec): SubItem => ({ id: s(r.event_id), title: s(r.event_type).replace(/_/g, " ").toLowerCase(), lines: join(`${s(r.occurred_at).slice(0, 10)} by ${s(r.actor_id)}`) });

// ── matter parties, workstreams and spend links ─────────────────────────────
// The service's markers are shown as it gave them: a missing one is not read as checked.

export const partyItem = (r: Rec): SubItem => ({
  id: s(r.party_id),
  title: s(r.display_name),
  status: r.ended_on ? "ENDED" : undefined,
  actionable: !r.ended_on,
  lines: join(`${s(r.party_type)}, ${s(r.role)}`, r.party_ref && `ref ${s(r.party_ref)}`, `Identity: ${s(r.identity_verification) || "UNVERIFIED"}`, r.ended_on && `ended ${s(r.ended_on)}: ${s(r.end_reason)}`),
});

export const workstreamItem = (r: Rec): SubItem => {
  const notes = Array.isArray(r.notes) ? (r.notes as Rec[]) : [];
  const history = Array.isArray(r.history) ? (r.history as Rec[]) : [];
  return {
    id: s(r.workstream_id),
    title: s(r.title),
    status: s(r.status),
    actionable: s(r.status) !== "COMPLETED" && s(r.status) !== "ABANDONED",
    lines: join(
      `owner ${s(r.owner_principal_id)}`,
      r.strategy,
      ...history.filter((h) => h.reason).map((h) => `${s(h.to_status)} on ${day10(h.changed_at)}: ${s(h.reason)}`),
      ...notes.map((n) => `note ${day10(n.added_at)} by ${s(n.added_by)}: ${s(n.body)}`),
    ),
  };
};

export const spendItem = (r: Rec): SubItem => ({
  id: s(r.link_id),
  title: `${s(r.kind)} ${s(r.reference)}: ${s(r.amount)} ${s(r.currency)}`,
  status: r.ended_at ? "ENDED" : undefined,
  actionable: !r.ended_at,
  lines: join(r.description, `Verification: ${s(r.verification) || "NOT_CHECKED"}`, r.ended_at && `ended ${day10(r.ended_at)}: ${s(r.end_reason)}`),
});

// ── IP model (priority, ownership, classes, territories, encumbrances) ─────────

const words = (v: string): string => v.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const day10 = (v: unknown): string => s(v).slice(0, 10);

/** What jurisdiction-rules-svc said about a code the register stores. Only its own confirmation reads as known: an unknown, retired or ambiguous code is saved and shown as such, and a code nobody asked about stays "Not checked". */
export function jurisdictionCheckText(v: unknown): string {
  switch (s(v)) {
    case "VERIFIED":
      return "Known to the jurisdiction registry";
    case "UNKNOWN_TO_RULES_SERVICE":
      return "Not known to the jurisdiction registry";
    case "RETIRED":
      return "Retired in the jurisdiction registry";
    case "AMBIGUOUS":
      return "Ambiguous in the jurisdiction registry";
    case "NOT_APPLICABLE":
      return "Whole entity";
    default:
      return "Not checked";
  }
}

/** What the office has not been asked. Every one of these is stated, never dropped, so a recorded fact is not read as a verified one. */
const NOT_CHECKED = "Not checked";

/** The facts line of an IP asset, with the basis of its expiry and who owns it stated as the service gave them. */
export function ipFacts(a: Rec): [string, string][] {
  const owner = (a.current_owner ?? null) as Rec | null;
  const basis = s(a.expiry_basis);
  const facts: [string, string][] = [
    ["Type", s(a.ip_type)],
    ["Jurisdiction", s(a.jurisdiction) || "—"],
    ["Registration no.", s(a.registration_no) || "—"],
    ["Application no.", s(a.application_no) || "—"],
    ["Expires", s(a.expires_on) || "—"],
    ["Expiry basis", basis === "DATE_ONLY" ? "Calculated from the expiry date; not the office's own finding" : basis === "" ? "—" : words(basis)],
    ["Owner", owner ? `${s(owner.owner_name)} (${s(owner.source) === "LEGAL_ENTITY_DEFAULT" ? "the owning legal entity; no change of owner recorded" : `recorded${owner.since ? ` since ${s(owner.since)}` : ""}`})` : "—"],
    ["Priority", s(a.priority_date) ? `${s(a.priority_date)}, ${s(a.priority_country)}, application ${s(a.priority_application_no)}${s(a.priority_period_check) ? " (period not checked)" : ""} (country: ${jurisdictionCheckText(a.priority_country_check).toLowerCase()})` : "None recorded"],
    ["Ownership changes", s(a.ownership_changes) || "0"],
    ["Active classes", s(a.active_classes) || "0"],
    ["Territories", s(a.territories) || "0"],
    ["Active encumbrances", s(a.active_encumbrances) || "0"],
    ["Registry check", "Not verified"],
  ];
  return facts;
}

const ownershipItem = (r: Rec): SubItem => ({
  id: s(r.ownership_id),
  title: s(r.owner_name),
  status: r.current ? "CURRENT" : undefined,
  lines: join(words(s(r.basis)), `from ${day10(r.effective_from)}${r.effective_to ? ` to ${day10(r.effective_to)}` : ""}`, r.contract_id && `contract ${s(r.contract_id)}`, r.evidence_ref && `evidence ${s(r.evidence_ref)} (carried as given)`, `Office record: ${s(r.office_record_check) === "NOT_CHECKED" || !r.office_record_check ? NOT_CHECKED : s(r.office_record_check)}`),
});

const classItem = (r: Rec): SubItem => ({
  id: s(r.class_id),
  title: `${s(r.scheme)} ${s(r.class_code)}`,
  status: s(r.status),
  actionable: s(r.status) === "ACTIVE",
  lines: join(r.description, r.withdrawn_on && `withdrawn ${day10(r.withdrawn_on)}: ${s(r.withdraw_reason)}`, `Classification: ${NOT_CHECKED}`),
});

const TERRITORY_FINAL = ["REFUSED", "LAPSED"];
const territoryItem = (r: Rec): SubItem => ({
  id: s(r.territory_id),
  title: s(r.territory),
  status: s(r.status),
  actionable: !TERRITORY_FINAL.includes(s(r.status)),
  lines: join(r.status_on && `since ${day10(r.status_on)}`, r.reference_no && `no. ${s(r.reference_no)}`, `Territory code: ${jurisdictionCheckText(r.code_check)}`),
});

const encumbranceItem = (r: Rec): SubItem => ({
  id: s(r.encumbrance_id),
  title: `${words(s(r.kind))}: ${s(r.holder_name)}`,
  status: s(r.status),
  actionable: s(r.status) === "ACTIVE",
  lines: join(r.description, `granted ${day10(r.granted_on)}`, r.contract_id && `contract ${s(r.contract_id)}`, r.released_on && `released ${day10(r.released_on)}: ${s(r.release_reason)}`, `Security register: ${NOT_CHECKED}`),
});

export async function getRecordDetail(identity: Identity, kind: RecordKind, id: string): Promise<ApiResult<RecordDetail>> {
  const e = encodeURIComponent(id);
  if (kind === "matter") {
    const head = await apiGet<Rec>("contracts", `/v1/legal-matters/${e}`, { identity });
    if (!head.ok) return head;
    const m = head.data;
    const base = `/v1/legal-matters/${e}`;
    const [counsel, issues, deadlines, holds, evidence, events, access, parties, workstreams, spend] = await Promise.all(
      ["counsel", "issues", "deadlines", "hold-requests", "evidence", "events", "access", "parties", "workstreams", "spend-links"].map((p) => list("contracts", `${base}/${p}`, p.replace("-", "_"), identity)),
    );
    return {
      ok: true,
      data: {
        kind, rowVersion: versionOf(head.data), id, title: s(m.title), status: s(m.status),
        facts: [["Type", s(m.matter_type)], ["Privilege", s(m.privilege_class)], ["Forum", s(m.forum) || "—"], ["Jurisdiction", s(m.jurisdiction) || "—"], ["Open deadlines", s(m.open_deadlines)], ["Overdue deadlines", s(m.overdue_deadlines)], ...(s(m.status) === "ON_HOLD" ? ([["Paused because", s(m.hold_reason)], ["Paused by", s(m.held_by)], ["Resumes to", s(m.resume_status)]] as [string, string][]) : []), ...(s(m.status) === "ARCHIVED" ? ([["Archived because", s(m.archive_reason)], ["Archived by", s(m.archived_by)]] as [string, string][]) : [])],
        sections: [
          section("Parties", parties, partyItem, "matter_party_end"),
          section("Counsel", counsel, (r) => ({ id: s(r.counsel_id), title: s(r.display_name), lines: join(r.kind, r.scope, `access ${s(r.access_from)} → ${s(r.access_until) || "open"}`) })),
          section("Issues", issues, (r) => ({ id: s(r.issue_id), title: s(r.title), lines: join(r.description) })),
          section("Deadlines", deadlines, (r) => ({ id: s(r.deadline_id), title: s(r.title), status: s(r.effective_status), actionable: s(r.status) !== "COMPLETED", lines: join(`due ${s(r.due_date)}`, r.basis, r.completed_on && `completed ${s(r.completed_on)}`) }), "matter_deadline_complete"),
          section("Strategy workstreams", workstreams, workstreamItem, ["matter_workstream_status", "matter_workstream_note"]),
          section("Legal spend", spend, spendItem, "matter_spend_end"),
          section("Access list", access, (r) => ({ id: s(r.access_id), title: `${s(r.principal_id)} — ${s(r.role) === "EDIT" ? "view and change" : "view only"}`, status: s(r.effective_status), actionable: !r.revoked_at, lines: join(r.reason, `${s(r.access_from)} → ${s(r.access_until) || "open"}`, r.revoked_at && `revoked: ${s(r.revoke_reason)}`) }), "matter_access_revoke"),
          section("Hold requests", holds, (r) => ({ id: s(r.request_id), title: s(r.reason), status: s(r.hold_status) || s(r.status), lines: join(r.scope_description, r.authority, r.failure) })),
          section("Evidence", evidence, evidenceItem),
          section("History", events, eventItem),
        ],
      },
    };
  }
  if (kind === "ip") {
    const base = `/v1/ip-assets/${e}`;
    const head = await apiGet<Rec>("contracts", base, { identity });
    if (!head.ok) return head;
    const a = head.data;
    const [deadlines, licences, fees, evidence, events, ownership, classes, territories, encumbrances] = await Promise.all(["deadlines", "licences", "fees", "evidence", "events", "ownership", "classes", "territories", "encumbrances"].map((p) => list("contracts", `${base}/${p}`, p, identity)));
    return {
      ok: true,
      data: {
        kind, rowVersion: versionOf(head.data), id, title: s(a.title), status: s(a.effective_status) || s(a.status),
        facts: ipFacts(a),
        sections: [
          section("Deadlines", deadlines, (r) => ({ id: s(r.deadline_id), title: s(r.title), status: s(r.effective_status), actionable: s(r.status) !== "COMPLETED", lines: join(r.kind, `due ${s(r.due_date)}`, r.basis, r.completed_on && `completed ${s(r.completed_on)}`) }), "ip_deadline_complete"),
          section("Licences", licences, (r) => ({ id: s(r.licence_id), title: `${s(r.direction) === "IN" ? "From" : "To"} ${s(r.counterparty_name)}`, status: s(r.effective_status), actionable: !r.terminated_on, lines: join(r.territory, r.exclusive ? "exclusive" : "non-exclusive", `${s(r.starts_on)} → ${s(r.ends_on) || "open"}`, r.terminated_on && `terminated ${s(r.terminated_on)}`) }), "ip_licence_end"),
          section("Fees", fees, (r) => ({ id: s(r.fee_id), title: `${s(r.fee_type).toLowerCase()} — ${s(r.amount)} ${s(r.currency)}`, status: s(r.effective_status), actionable: s(r.status) === "DUE", lines: join(r.description, `due ${s(r.due_date)}`, r.paid_on && `paid ${s(r.paid_on)} (ref ${s(r.payment_ref)}, not verified)`, r.waive_reason && `waived: ${s(r.waive_reason)}`) }), ["ip_fee_pay", "ip_fee_waive"]),
          section("Ownership history", ownership, ownershipItem),
          section("Classes", classes, classItem, "ip_class_withdraw"),
          section("Territories", territories, territoryItem, "ip_territory_status"),
          section("Encumbrances", encumbrances, encumbranceItem, "ip_encumbrance_release"),
          section("Evidence", evidence, evidenceItem),
          section("History", events, eventItem),
        ],
      },
    };
  }
  const base = `/v1/permits/${e}`;
  const head = await apiGet<Rec>("filingTracker", base, { identity });
  if (!head.ok) return head;
  const p = head.data;
  const [scope, conditions, evidence, events] = await Promise.all(["scope", "conditions", "evidence", "events"].map((x) => list("filingTracker", `${base}/${x}`, x, identity)));
  const evaluations = await list("obligations", `/v1/licence-deadline-evaluations?legal_entity_id=${encodeURIComponent(s(p.legal_entity_id))}&permit_id=${e}&limit=50`, "items", identity);
  const sequences = "rows" in evaluations ? evaluations.rows.map((r) => Number(r.sequence)).filter((n) => Number.isInteger(n) && n >= 1) : [];
  return {
    ok: true,
    data: {
      kind, rowVersion: versionOf(head.data), chainVersion: sequences.length ? Math.max(...sequences) : undefined, id, title: s(p.title), status: s(p.effective_status) || s(p.status),
      facts: [["Type", s(p.permit_type)], ["Authority", s(p.authority)], ["Jurisdiction", `${s(p.jurisdiction_id)} (${jurisdictionCheckText(p.jurisdiction_check).toLowerCase()})`], ["Permit no.", s(p.permit_no) || "—"], ["Expires", s(p.expires_on) || "—"], ["Authority check", "Not verified"]],
      sections: [
        section("Scope", scope, (r) => ({ id: s(r.scope_id), title: `${s(r.kind).toLowerCase()}: ${s(r.value)}`, status: s(r.effective_status), actionable: !r.ended_on, lines: join(r.detail, r.ended_on && `ended ${s(r.ended_on)}: ${s(r.end_reason)}`, "As stated, not checked with the authority") }), "permit_scope_end"),
        section("Conditions", conditions, (r) => ({ id: s(r.condition_id), title: s(r.description), status: s(r.effective_status), actionable: s(r.status) !== "MET", lines: join(r.due_date ? `due ${s(r.due_date)}` : "standing", r.met_on && `met ${s(r.met_on)}`) }), ["permit_condition_meet", "permit_condition_waive"]),
        section("Certified deadline evaluations (only CERTIFIED carries a deadline)", evaluations, deadlineEvaluationItem),
        section("Evidence", evidence, evidenceItem),
        section("History", events, eventItem),
      ],
    },
  };
}

// ── summaries (pure, so they are tested without a service) ──────────────────

export type RegistersSummary = {
  directors: number | null;
  openMatters: number | null;
  ipExpiring: number | null;
  permitsNeedingAttention: number | null;
  overdueObligations: number | null;
};

/** An asset or permit that is live and expires within `days` days (not already expired). */
export function expiringWithin(items: { effective_status: string; status: string; days_to_expiry?: number }[], days: number): number {
  return items.filter(
    (i) => i.status === "REGISTERED" || i.status === "ACTIVE"
      ? i.effective_status !== "EXPIRED" && i.days_to_expiry !== undefined && i.days_to_expiry >= 0 && i.days_to_expiry <= days
      : false,
  ).length;
}

export function openMatterCount(matters: LegalMatter[]): number {
  return matters.filter((m) => m.status !== "CLOSED" && m.status !== "ARCHIVED").length;
}

/** Permits that need someone: expired, or expiring within 90 days. A permit under renewal still counts while it is in the window. */
export function permitsNeedingAttention(permits: Permit[]): number {
  return permits.filter(
    (p) => p.effective_status === "EXPIRED" || (p.status === "ACTIVE" && p.days_to_expiry !== undefined && p.days_to_expiry >= 0 && p.days_to_expiry <= 90),
  ).length;
}

export function explainRegisterError(message: string): string {
  if (message.includes("not authorized")) {
    return "You hold no grant to read this register for this legal entity. Reads are checked against authorization-svc and fail closed.";
  }
  if (message.includes("authorization service unavailable")) {
    return "authorization-svc could not be reached, so your permission could not be determined. Nothing was shown rather than guessing you are allowed.";
  }
  if (message.includes("legal_entity_id")) {
    return "No legal entity is selected for this session. Choose one to read its registers.";
  }
  return message;
}
