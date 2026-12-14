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
  return matters.filter((m) => m.status !== "CLOSED").length;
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
