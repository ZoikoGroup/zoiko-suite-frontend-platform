// obligations-svc (:8088) — the statutory / regulatory obligation registry, and
// the filing requirements scoped under each obligation.
//
// Six endpoints, all wired here and all verified live. Five properties of this
// service shape the console and are easy to get wrong. Three of them USED to
// read very differently, and the old text is kept alongside because it is the
// clearest statement of what changed:
//
//  1. IDENTITY AND TENANT ARE BOTH REQUIRED. Every call sends X-Tenant-Id and
//     X-Principal-Id; without either the service answers 401. This used to read
//     "NO TENANT HEADER. This service reads no X-Tenant-Id and has no RLS…an
//     unfiltered list returns every entity's obligations" — accurate then, and
//     the reason the register had to send a legal-entity filter and hope. There
//     is a tenant column and forced row-level security now.
//
//  2. DEDUP IS SCOPED TO THE TENANT. obligation_code is unique within a tenant,
//     not globally. It used to be global, and creation is idempotent on it — so
//     a second tenant posting an ordinary code was handed the FIRST tenant's
//     obligation as a 200. Within one tenant the old behaviour still holds and
//     still matters: a repeat differing in legal_entity_id, jurisdiction_id,
//     obligation_type or due_date is 409, and a repeat differing only in
//     severity_level, responsible_function or source_reference returns 200 with
//     the ORIGINAL row and silently discards the new values. A 200 is never
//     "saved" — it is "one with that code already exists, here it is, unchanged".
//
//  3. JURISDICTION VALIDATION FAILS CLOSED — 404 for an unknown id, 503 when
//     jurisdiction-rules-svc cannot be reached. The second is an outage, not a
//     bad input, and the two are reported apart. Note a deactivated jurisdiction
//     reads as 404 here: that lookup is active-only, by design.
//
//  4. A MALFORMED UUID IN THE PATH IS 404, not 503. It used to die in the pg
//     driver and surface as `store_unavailable` — an outage status for a typo.
//     The console still pre-validates, which now saves a round trip rather than
//     covering for the service.
//
//  5. AN UNKNOWN STATUS STRING IS 409 `invalid_transition`, not 400. The status
//     field is not validated against a vocabulary; it simply fails to match any
//     legal transition. Verified with "BANANA".
//
// WRITES ARE AUTHORIZED. OBLIGATION_CREATE, OBLIGATION_STATUS_UPDATE and
// FILING_REQUIREMENT_CREATE are checked against authorization-svc on the
// obligation's own legal entity, and fail closed. There was no authorization of
// any kind before: every write succeeded for any caller the gateway admitted.
//
// Filing requirements move through their own lifecycle (FILING_NEXT below):
// SUBMITTED only through …/submit (records the submission reference),
// CONFIRMED only through …/confirm (records the authority's confirmation
// reference), every other move through …/status, where REJECTED and WITHDRAWN
// must say why. Each move names the row_version it was read at (If-Match).

import { apiGet, apiPatch, apiPost, type ApiResult, type ApiWriteResult, type Identity } from "./client";

/** Wire shape from the backend. Field names match the Go json tags exactly. */
export type Obligation = {
  obligation_id: string;
  legal_entity_id: string;
  jurisdiction_id: string;
  obligation_source_type: string;
  obligation_source_id: string;
  obligation_code: string;
  obligation_type: string;
  obligation_status: string;
  due_date: string;
  severity_level: string;
  responsible_function: string;
  source_reference: string;
  created_at: string;
  created_by_principal_id: string;
  updated_at: string;
  closed_at: string | null;
  /** Optimistic-lock version; PATCH sends it back as If-Match. */
  version?: number;
  workflow_id?: string | null;
  obligation_definition_id?: string;
  /** LEGACY (OPEN/IN_PROGRESS/OVERDUE/CLOSED) or EXTENDED (WFC-05 states). */
  lifecycle_model?: string;
  clock_class?: string;
  /** EXTENDED + AI-extracted: starts as CANDIDATE awaiting human validation. */
  extracted_by_ai?: boolean;
  validated_at?: string | null;
  fulfilled_at?: string | null;
  fulfillment_evidence_ref?: string | null;
  waived_at?: string | null;
  not_applicable_at?: string | null;
  trigger_description?: string | null;
  // 000018 (30 Nov 2026): null on rows recorded before it.
  title?: string | null;
  description?: string | null;
  owner_principal_id?: string | null;
};

export type FilingRequirement = {
  filing_requirement_id: string;
  obligation_id: string;
  filing_type: string;
  filing_authority: string;
  submission_channel: string;
  /** Moves along FILING_NEXT; created PENDING. */
  filing_status: string;
  created_at: string;
  updated_at?: string;
  row_version?: number;
  period_key?: string | null;
  due_date?: string | null;
  submission_reference?: string | null;
  submitted_at?: string | null;
  submitted_by?: string | null;
  confirmation_reference?: string | null;
  confirmed_at?: string | null;
  rejection_reason?: string | null;
  notes?: string | null;
};

/**
 * The filing lifecycle exactly as obligations-svc enforces it
 * (domain.FilingStatuses). CONFIRMED and WITHDRAWN are final.
 */
export const FILING_NEXT: Record<string, readonly string[]> = {
  PENDING: ["IN_PREPARATION", "SUBMITTED", "SCHEDULED", "WITHDRAWN"],
  IN_PREPARATION: ["SUBMITTED", "SCHEDULED", "WITHDRAWN"],
  SCHEDULED: ["DRAFT_READY", "SUBMITTED", "OVERDUE", "WITHDRAWN"],
  DRAFT_READY: ["SUBMITTED", "OVERDUE", "WITHDRAWN"],
  OVERDUE: ["DRAFT_READY", "SUBMITTED", "WITHDRAWN"],
  SUBMITTED: ["ACCEPTED", "REJECTED", "CONFIRMED"],
  REJECTED: ["IN_PREPARATION", "SUBMITTED", "WITHDRAWN"],
  ACCEPTED: ["CONFIRMED"],
  CONFIRMED: [],
  WITHDRAWN: [],
};

/** One recorded move of a filing requirement (GET …/transitions). */
export type FilingTransition = {
  transition_id: string;
  filing_requirement_id: string;
  from_status: string;
  to_status: string;
  reason?: string | null;
  actor_principal_id: string;
  correlation_id: string;
  created_at: string;
};

/**
 * The obligation_status state machine, exactly as the store enforces it.
 *
 * CLOSED is absent as a key because it is terminal. Requesting the status a row
 * is already in is a 200 no-op rather than an error, which is why "already there"
 * is not modelled as a transition.
 */
export const LEGAL_TRANSITIONS: Record<string, readonly string[]> = {
  OPEN: ["IN_PROGRESS", "OVERDUE", "CLOSED"],
  IN_PROGRESS: ["OVERDUE", "CLOSED"],
  OVERDUE: ["CLOSED"],
  CLOSED: [],
};

export const OBLIGATION_STATUSES = ["OPEN", "IN_PROGRESS", "OVERDUE", "CLOSED"] as const;

/** EXTENDED lifecycle (WFC-05) states. Terminal: FULFILLED, WAIVED, NOT_APPLICABLE, SUPERSEDED. */
export const EXTENDED_STATUSES = [
  "CANDIDATE",
  "PLANNED",
  "ACTIVE",
  "DUE_SOON",
  "DUE",
  "OVERDUE",
  "IN_PROGRESS",
  "FULFILLED",
  "WAIVED",
  "NOT_APPLICABLE",
  "SUPERSEDED",
  "BREACHED",
  "DISPUTED",
] as const;

/** Data-only tags in the backend — these constrain the console's own forms only. */
export const OBLIGATION_TYPES = [
  "FILING",
  "TAX_PAYMENT",
  "REGULATORY_REPORT",
  "DISCLOSURE",
  "LICENCE_RENEWAL",
  "CONTRACTUAL_DELIVERABLE",
] as const;

export const SOURCE_TYPES = [
  "CONTRACT_CLAUSE",
  "FILING_RULE",
  "POLICY_MANDATE",
  "JURISDICTION_RULE",
] as const;

export const SEVERITY_LEVELS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;

export const RESPONSIBLE_FUNCTIONS = [
  "Finance",
  "Legal",
  "Tax",
  "Compliance",
  "Payroll",
  "HR",
] as const;

export type ObligationStatus = typeof OBLIGATION_STATUSES[number];

/** Applicability check result from the backend. */
export type ApplicabilityDecision = {
  obligation_id: string;
  applicable: boolean;
  reason: string;
  checked_at: string;
  checked_by_principal_id: string;
};

/** Obligation definition from the registry. */
export type ObligationDefinition = {
  definition_id: string;
  obligation_code: string;
  obligation_type: string;
  description: string;
  default_severity: string;
  default_responsible_function: string;
  jurisdiction_id: string;
  source_type: string;
  source_reference: string;
  is_active: boolean;
};

/** Entity mapping for obligation definitions. */
export type ObligationEntityMapping = {
  definition_id: string;
  legal_entity_id: string;
  tenant_id: string;
  is_active: boolean;
  created_at: string;
};

/**
 * CLOSED is the only terminal state, and the only one that means the duty is
 * discharged. Named rather than compared inline so the register and the state
 * machine cannot drift apart.
 */
export function isTerminal(status: string): boolean {
  return status === "CLOSED";
}

// ── Reads ───────────────────────────────────────────────────────────────────

export type ListObligationsInput = {
  /** Required in practice: the service answers 401 without both a tenant and
   *  a principal. Optional in the type only so the overview panels can pass
   *  their own session through without restating it. */
  identity?: Identity;
  legalEntityId?: string;
  jurisdictionId?: string;
  obligationType?: string;
  status?: string;
  /** RFC3339. The service 400s on anything else and names the field. */
  dueBefore?: string;
  dueAfter?: string;
  /** 1–200, default 100. Values above 200 are clamped here: the service refuses them. */
  limit?: number;
  offset?: number;
};

/**
 * List obligations, soonest-due first.
 *
 * The service orders by created_at DESC and offers no sort parameter, but a
 * compliance register is read by deadline — so the ordering is applied here,
 * over one page rather than over the whole register.
 *
 * Paging is real now. This comment used to read "there is also no pagination
 * anywhere on this service (no limit/offset), so a long register renders in
 * full rather than silently truncating" — true when written, and the reason the
 * register was unbounded: every obligation a tenant had ever recorded, in one
 * response, forever.
 */
export async function listObligations(
  input: ListObligationsInput = {},
): Promise<ApiResult<Obligation[]>> {
  const limit = input.limit === undefined ? undefined : Math.min(Math.max(input.limit, 1), 200);
  const result = await apiGet<Obligation[]>("obligations", "/v1/obligations", {
    identity: input.identity,
    query: {
      limit,
      offset: input.offset,
      legal_entity_id: input.legalEntityId,
      jurisdiction_id: input.jurisdictionId,
      obligation_type: input.obligationType,
      status: input.status,
      due_before: input.dueBefore,
      due_after: input.dueAfter,
    },
  });

  if (!result.ok) return result;

  if (!Array.isArray(result.data)) {
    return {
      ok: false,
      error: { kind: "malformed", message: "obligations returned a non-array list" },
    };
  }

  return {
    ok: true,
    data: [...result.data].sort(
      (a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime(),
    ),
  };
}

export async function getObligation(
  obligationId: string,
  identity?: Identity,
): Promise<ApiResult<Obligation>> {
  return apiGet<Obligation>(
    "obligations",
    `/v1/obligations/${encodeURIComponent(obligationId)}`,
    { identity },
  );
}

/**
 * List the filing requirements under one obligation.
 *
 * Unlike the contract version ledger, this DOES 404 for an unknown obligation
 * rather than returning an empty array — so "no such obligation" and "no filings
 * yet" stay distinguishable. Verified live.
 */
export async function listFilingRequirements(
  obligationId: string,
  identity?: Identity,
): Promise<ApiResult<FilingRequirement[]>> {
  const result = await apiGet<FilingRequirement[]>(
    "obligations",
    `/v1/obligations/${encodeURIComponent(obligationId)}/filing-requirements`,
    { identity },
  );

  if (!result.ok) return result;

  if (!Array.isArray(result.data)) {
    return {
      ok: false,
      error: {
        kind: "malformed",
        message: "obligations returned a non-array filing requirement list",
      },
    };
  }

  return { ok: true, data: result.data };
}

// ── Writes ──────────────────────────────────────────────────────────────────

export type RaiseObligationInput = {
  /** Sent as headers. The service authorizes the principal and scopes the row
   *  to the tenant; created_by_principal_id below must match this principal or
   *  the write is refused, so the two can never disagree. */
  identity: Identity;
  principalId: string;
  legalEntityId: string;
  jurisdictionId: string;
  obligationSourceType: string;
  obligationSourceId: string;
  obligationCode: string;
  obligationType: string;
  /** RFC3339 — the service decodes into time.Time and rejects a bare date. */
  dueDate: string;
  severityLevel: string;
  responsibleFunction: string;
  sourceReference: string;
  correlationId?: string;
  /** 000018 attributes, optional. */
  title?: string;
  description?: string;
  ownerPrincipalId?: string;
  /** Same key on a resubmit of the same draft collapses the retry. */
  idempotencyKey?: string;
};

/**
 * Raise an obligation.
 *
 * 201 means a row was written. 200 means obligation_code already existed with
 * matching key attributes and the response is the EXISTING row — see note 2 at
 * the top of this file. Callers must not report 200 as a save.
 *
 * obligation_id is deliberately not sent: the service generates one. Supplying
 * it would let a caller pick the primary key while dedup still keys on
 * obligation_code, so two different ids could contend for one code.
 */
export async function raiseObligation(
  input: RaiseObligationInput,
): Promise<ApiWriteResult<Obligation>> {
  return apiPost<Obligation>(
    "obligations",
    "/v1/obligations",
    {
      legal_entity_id: input.legalEntityId,
      jurisdiction_id: input.jurisdictionId,
      obligation_source_type: input.obligationSourceType,
      obligation_source_id: input.obligationSourceId,
      obligation_code: input.obligationCode,
      obligation_type: input.obligationType,
      due_date: input.dueDate,
      severity_level: input.severityLevel,
      responsible_function: input.responsibleFunction,
      source_reference: input.sourceReference,
      created_by_principal_id: input.principalId,
      title: input.title || undefined,
      description: input.description || undefined,
      owner_principal_id: input.ownerPrincipalId || undefined,
    },
    { correlationId: input.correlationId, identity: input.identity, idempotencyKey: input.idempotencyKey },
  );
}

/**
 * Transition an obligation's status.
 *
 * Always 200 on success, whether a real transition happened or the row was
 * already in that status — the response body carries only the obligation, with
 * no `transitioned` flag, so the two are indistinguishable from the response
 * alone. The caller passes the status it last read as `expectedStatus` and this
 * module reports which of the two occurred; see `describeTransition`.
 */
export async function transitionObligation(input: {
  obligationId: string;
  status: string;
  identity: Identity;
  correlationId?: string;
}): Promise<ApiWriteResult<Obligation>> {
  return apiPost<Obligation>(
    "obligations",
    `/v1/obligations/${encodeURIComponent(input.obligationId)}/status`,
    { obligation_status: input.status },
    { correlationId: input.correlationId, identity: input.identity },
  );
}

export async function addFilingRequirement(input: {
  obligationId: string;
  filingType: string;
  filingAuthority: string;
  submissionChannel: string;
  identity: Identity;
  correlationId?: string;
}): Promise<ApiWriteResult<FilingRequirement>> {
  return apiPost<FilingRequirement>(
    "obligations",
    `/v1/obligations/${encodeURIComponent(input.obligationId)}/filing-requirements`,
    {
      filing_type: input.filingType,
      filing_authority: input.filingAuthority,
      submission_channel: input.submissionChannel,
    },
    { correlationId: input.correlationId, identity: input.identity },
  );
}

const filingPath = (obligationId: string, filingId: string) =>
  `/v1/obligations/${encodeURIComponent(obligationId)}/filing-requirements/${encodeURIComponent(filingId)}`;

/** One filing requirement as stored now (its ETag is the row_version). */
export async function getFilingRequirement(obligationId: string, filingId: string, identity: Identity): Promise<ApiResult<FilingRequirement>> {
  return apiGet<FilingRequirement>("obligations", filingPath(obligationId, filingId), { identity });
}

/** Every recorded move of one filing requirement, oldest first. */
export async function listFilingTransitions(obligationId: string, filingId: string, identity: Identity): Promise<ApiResult<FilingTransition[]>> {
  const r = await apiGet<FilingTransition[]>("obligations", `${filingPath(obligationId, filingId)}/transitions`, { identity });
  if (!r.ok) return r;
  if (!Array.isArray(r.data)) return { ok: false, error: { kind: "malformed", message: "obligations returned a non-array filing history" } };
  return { ok: true, data: r.data };
}

/**
 * Move a filing requirement. SUBMITTED goes through …/submit with the
 * submission reference, CONFIRMED through …/confirm with the confirmation
 * reference, everything else through …/status (REJECTED and WITHDRAWN with a
 * reason). `version` is the row_version the caller read: a stale one is 409.
 */
export async function moveFiling(input: {
  obligationId: string;
  filingId: string;
  target: string;
  version: number;
  /** Submission reference (SUBMITTED), confirmation reference (CONFIRMED) or reason (REJECTED, WITHDRAWN). */
  text?: string;
  identity: Identity;
}): Promise<ApiWriteResult<FilingRequirement>> {
  const base = filingPath(input.obligationId, input.filingId);
  const options = { identity: input.identity, ifMatch: `"${input.version}"` };
  if (input.target === "SUBMITTED") return apiPost<FilingRequirement>("obligations", `${base}/submit`, { submission_reference: input.text ?? "" }, options);
  if (input.target === "CONFIRMED") return apiPost<FilingRequirement>("obligations", `${base}/confirm`, { confirmation_reference: input.text ?? "" }, options);
  return apiPost<FilingRequirement>("obligations", `${base}/status`, { filing_status: input.target, ...(input.text ? { reason: input.text } : {}) }, options);
}

// ── Deadline clocks (WFC-05) ─────────────────────────────────────────────────
//
// The wire shape of obligations-svc's clocks since migration 000016. A clock's
// due instant is jurisdiction-rules-svc's calculated answer, never typed in;
// `clock_state` is computed at read time (an ACTIVE clock past its due_at reads
// OVERDUE without any sweep), `stored_state` is what the row last persisted.

export const CLOCK_STATES = [
  "PLANNED",
  "ACTIVE",
  "DUE_SOON",
  "DUE",
  "OVERDUE",
  "FULFILLED",
  "WAIVED",
  "NOT_APPLICABLE",
  "SUPERSEDED",
] as const;
export type ClockState = typeof CLOCK_STATES[number];

export const CLOCK_STATE_LABEL: Record<ClockState, { label: string; tone: "neutral" | "success" | "warning" | "danger" | "info" }> = {
  PLANNED: { label: "Planned", tone: "neutral" },
  ACTIVE: { label: "Active", tone: "info" },
  DUE_SOON: { label: "Due Soon", tone: "warning" },
  DUE: { label: "Due", tone: "warning" },
  OVERDUE: { label: "Overdue", tone: "danger" },
  FULFILLED: { label: "Fulfilled", tone: "success" },
  WAIVED: { label: "Waived", tone: "neutral" },
  NOT_APPLICABLE: { label: "Not Applicable", tone: "neutral" },
  SUPERSEDED: { label: "Superseded", tone: "neutral" },
};

export type Clock = {
  clock_id: string;
  obligation_id: string;
  legal_entity_id: string;
  clock_class: string;
  stored_state: ClockState;
  clock_state: ClockState;
  jurisdiction_code?: string;
  rule_obligation_code?: string;
  calendar_code?: string;
  timezone?: string;
  local_due_date?: string;
  due_at: string;
  due_soon_at?: string | null;
  satisfied_at?: string | null;
  satisfied_by?: string | null;
  evidence_refs?: string[] | null;
  evidence_outcome?: string | null;
  waived_at?: string | null;
  not_applicable_at?: string | null;
  superseded_at?: string | null;
  overdue_since?: string | null;
  created_at: string;
  row_version?: number;
};

function nextCursorOf(headers: Headers | undefined): string | undefined {
  return headers?.get("X-Next-Cursor") || undefined;
}

/** Every clock of one legal entity (GET /v1/obligation-clocks), up to `cap`. */
export async function listEntityClocks(
  legalEntityId: string,
  identity: Identity,
  cap = 2000,
): Promise<ApiResult<{ clocks: Clock[]; truncated: boolean }>> {
  const clocks: Clock[] = [];
  let cursor: string | undefined;
  while (clocks.length < cap) {
    let headers: Headers | undefined;
    const r = await apiGet<Clock[]>("obligations", "/v1/obligation-clocks", {
      identity,
      query: { legal_entity_id: legalEntityId, limit: 200, cursor },
      onHeaders: (h) => {
        headers = h;
      },
    });
    if (!r.ok) return r;
    if (!Array.isArray(r.data)) return { ok: false, error: { kind: "malformed", message: "obligations returned a non-array clock list" } };
    clocks.push(...r.data);
    cursor = nextCursorOf(headers);
    if (!cursor) return { ok: true, data: { clocks, truncated: false } };
  }
  return { ok: true, data: { clocks, truncated: true } };
}

/** The clocks of one obligation (GET /v1/obligations/{id}/clocks). */
export async function listObligationClocks(obligationId: string, identity: Identity): Promise<ApiResult<Clock[]>> {
  const r = await apiGet<Clock[]>("obligations", `/v1/obligations/${encodeURIComponent(obligationId)}/clocks`, {
    identity,
    query: { limit: 200 },
  });
  if (!r.ok) return r;
  if (!Array.isArray(r.data)) return { ok: false, error: { kind: "malformed", message: "obligations returned a non-array clock list" } };
  return { ok: true, data: r.data };
}

/** GET /v1/obligations/summary (OBLIGATION_READ at platform scope). */
export type ObligationSummary = {
  as_of: string;
  obligations_by_status: Record<string, number>;
  obligations_by_source: Record<string, number>;
  /** Count per legal_entity_id: the entities worth reading. */
  obligations_by_entity?: Record<string, number>;
  applicable_obligations: number;
  due_within_30_days: number;
  overdue_clocks: number;
  clocks_by_state: Record<string, number>;
  clocks_by_class: Record<string, number>;
  fulfilled_clocks: number;
  fulfilled_with_evidence: number;
  fulfilled_late: number;
  /** null: this service cannot count it (the approvals live in workflow-svc). */
  awaiting_review: number | null;
  awaiting_review_note?: string;
};

export async function getObligationSummary(identity: Identity): Promise<ApiResult<ObligationSummary>> {
  return apiGet<ObligationSummary>("obligations", "/v1/obligations/summary", { identity });
}

// ── Control links (000018) ───────────────────────────────────────────────────

/** A policy-svc control that evidences the obligation. Ended, never deleted. */
export type ControlLink = {
  link_id: string;
  obligation_id: string;
  control_ref: string;
  control_title: string | null;
  linked_by: string;
  linked_at: string;
  ended_at: string | null;
  ended_by: string | null;
  end_reason: string | null;
};

export async function listControlLinks(obligationId: string, identity: Identity, liveOnly = false): Promise<ApiResult<ControlLink[]>> {
  const r = await apiGet<ControlLink[]>("obligations", `/v1/obligations/${encodeURIComponent(obligationId)}/controls`, {
    identity,
    query: { live: liveOnly ? "true" : undefined },
  });
  if (!r.ok) return r;
  if (!Array.isArray(r.data)) return { ok: false, error: { kind: "malformed", message: "obligations returned a non-array control link list" } };
  return { ok: true, data: r.data };
}

/** Link a control (OBLIGATION_UPDATE on the obligation's entity; policy-svc must hold the control). */
export async function linkControl(input: {
  obligationId: string;
  controlRef: string;
  /** The obligation's own legal entity: writes carry it as X-Legal-Entity-Id. */
  identity: Identity;
  idempotencyKey?: string;
}): Promise<ApiWriteResult<ControlLink>> {
  return apiPost<ControlLink>(
    "obligations",
    `/v1/obligations/${encodeURIComponent(input.obligationId)}/controls`,
    { control_ref: input.controlRef },
    { identity: input.identity, idempotencyKey: input.idempotencyKey },
  );
}

export async function endControlLink(input: {
  obligationId: string;
  linkId: string;
  reason: string;
  identity: Identity;
}): Promise<ApiWriteResult<ControlLink>> {
  return apiPost<ControlLink>(
    "obligations",
    `/v1/obligations/${encodeURIComponent(input.obligationId)}/controls/${encodeURIComponent(input.linkId)}/end`,
    { reason: input.reason },
    { identity: input.identity },
  );
}

/** PATCH /v1/obligations/{id}: attribute edits under If-Match (the version last read). */
export async function patchObligation(input: {
  obligationId: string;
  version: number;
  identity: Identity;
  changes: {
    title?: string;
    description?: string;
    owner_principal_id?: string;
    due_date?: string;
    severity_level?: string;
    responsible_function?: string;
  };
}): Promise<ApiWriteResult<Obligation>> {
  return apiPatch<Obligation>("obligations", `/v1/obligations/${encodeURIComponent(input.obligationId)}`, input.changes, {
    identity: input.identity,
    ifMatch: `"${input.version}"`,
  });
}

/** One applicability decision (append-only; the latest in force is current). */
export type ApplicabilityRecord = {
  applicability_decision_id: string;
  obligation_id: string;
  jurisdiction_code: string;
  entity_ref: string;
  decision: string;
  source_rule_ref?: string;
  effective_from?: string;
  effective_to?: string | null;
  confidence?: number | null;
  decided_by_principal_id?: string | null;
  decided_by_system?: string | null;
  review_required?: boolean;
  source_rule_version?: string;
  uncertainty_notes?: string | null;
  created_by_principal_id?: string;
  created_at: string;
};

/** The answer in force for one (jurisdiction, entity) pair; UNASSESSED when nothing was ever decided. */
export type CurrentApplicability = {
  obligation_id: string;
  jurisdiction_code: string;
  entity_ref: string;
  status: "UNASSESSED" | "APPLICABLE" | "NOT_APPLICABLE" | "UNCERTAIN" | string;
  decision?: ApplicabilityRecord | null;
};

export async function getCurrentApplicability(
  obligationId: string,
  identity: Identity,
  scope: { jurisdictionCode: string; entityRef: string },
): Promise<ApiResult<CurrentApplicability>> {
  return apiGet<CurrentApplicability>("obligations", `/v1/obligations/${encodeURIComponent(obligationId)}/applicability`, {
    identity,
    query: { jurisdiction_code: scope.jurisdictionCode, entity_ref: scope.entityRef },
  });
}

/**
 * Record an applicability decision (append-only: a new one supersedes the one
 * in force from its effective_from). The caller is both recorder and decider:
 * obligations-svc refuses a decision attributed to anyone else.
 */
export async function recordApplicability(input: {
  obligationId: string;
  principalId: string;
  jurisdictionCode: string;
  entityRef: string;
  decision: string;
  sourceRuleRef: string;
  sourceRuleVersion: string;
  effectiveFrom: string;
  effectiveTo?: string;
  confidence?: number;
  uncertaintyNotes?: string;
  reviewRequired?: boolean;
  identity: Identity;
  idempotencyKey?: string;
}): Promise<ApiWriteResult<ApplicabilityRecord>> {
  return apiPost<ApplicabilityRecord>(
    "obligations",
    `/v1/obligations/${encodeURIComponent(input.obligationId)}/applicability-decisions`,
    {
      jurisdiction_code: input.jurisdictionCode,
      entity_ref: input.entityRef,
      decision: input.decision,
      source_rule_ref: input.sourceRuleRef,
      source_rule_version: input.sourceRuleVersion,
      effective_from: input.effectiveFrom,
      ...(input.effectiveTo ? { effective_to: input.effectiveTo } : {}),
      ...(input.confidence !== undefined ? { confidence: input.confidence } : {}),
      ...(input.uncertaintyNotes ? { uncertainty_notes: input.uncertaintyNotes } : {}),
      ...(input.reviewRequired ? { review_required: true } : {}),
      decided_by_principal_id: input.principalId,
      created_by_principal_id: input.principalId,
    },
    { identity: input.identity, idempotencyKey: input.idempotencyKey },
  );
}

/**
 * The applicability decisions for one (jurisdiction, entity) pair of an
 * obligation. obligations-svc requires both: without them every read was a
 * 400 missing_field (live walk, 21 Dec 2026).
 */
export async function listApplicability(
  obligationId: string,
  identity: Identity,
  scope: { jurisdictionCode: string; entityRef: string },
): Promise<ApiResult<ApplicabilityRecord[]>> {
  const r = await apiGet<ApplicabilityRecord[]>("obligations", `/v1/obligations/${encodeURIComponent(obligationId)}/applicability-decisions`, {
    identity,
    query: { jurisdiction_code: scope.jurisdictionCode, entity_ref: scope.entityRef, limit: 200 },
  });
  if (!r.ok) return r;
  if (!Array.isArray(r.data)) return { ok: false, error: { kind: "malformed", message: "obligations returned a non-array decision list" } };
  return { ok: true, data: r.data };
}

/** EXTENDED lifecycle move (POST /v1/obligations/{id}/transition) with its evidence fields. */
export async function transitionExtended(input: {
  obligationId: string;
  status: string;
  identity: Identity;
  evidence?: {
    trigger_description?: string;
    calculation_method?: string;
    fulfillment_evidence_ref?: string;
    waiver_authority_reference?: string;
    waiver_reason_code?: string;
    not_applicable_reason?: string;
    breach_note?: string;
    dispute_reason?: string;
    superseded_by_obligation_id?: string;
  };
}): Promise<ApiWriteResult<Obligation>> {
  return apiPost<Obligation>(
    "obligations",
    `/v1/obligations/${encodeURIComponent(input.obligationId)}/transition`,
    { obligation_status: input.status, ...(input.evidence ?? {}) },
    { identity: input.identity },
  );
}

/** Validate an AI-extracted CANDIDATE (moves it to PLANNED). */
export async function validateCandidate(input: { obligationId: string; principalId: string; identity: Identity }): Promise<ApiWriteResult<Obligation>> {
  return apiPost<Obligation>(
    "obligations",
    `/v1/obligations/${encodeURIComponent(input.obligationId)}/validate`,
    { validated_by: input.principalId },
    { identity: input.identity },
  );
}

/** Every obligation of one legal entity, following X-Next-Cursor, up to `cap`. */
export async function listAllObligations(
  legalEntityId: string,
  identity: Identity,
  cap = 2000,
  /** Only this owner's rows: obligations-svc lets an owner list their own without a read grant. */
  ownerPrincipalId?: string,
): Promise<ApiResult<{ obligations: Obligation[]; truncated: boolean }>> {
  const obligations: Obligation[] = [];
  let cursor: string | undefined;
  while (obligations.length < cap) {
    let headers: Headers | undefined;
    const r = await apiGet<Obligation[]>("obligations", "/v1/obligations", {
      identity,
      query: { legal_entity_id: legalEntityId, owner_principal_id: ownerPrincipalId, limit: 200, cursor },
      onHeaders: (h) => {
        headers = h;
      },
    });
    if (!r.ok) return r;
    if (!Array.isArray(r.data)) return { ok: false, error: { kind: "malformed", message: "obligations returned a non-array list" } };
    obligations.push(...r.data);
    cursor = nextCursorOf(headers);
    if (!cursor) return { ok: true, data: { obligations, truncated: false } };
  }
  return { ok: true, data: { obligations, truncated: true } };
}

// ── Interpretation ──────────────────────────────────────────────────────────

/**
 * Did the status call change anything?
 *
 * `expected` is the status the console last read for this row. Equal to the
 * requested status means the caller asked for what was already there, which the
 * service treats as an idempotent no-op. This is accurate unless another writer
 * moved the row between the render and the submit — in which case it reports a
 * transition that this caller did not cause, which is why the copy says "is now"
 * rather than "you moved it".
 */
export function describeTransition(
  expected: string,
  requested: string,
  returned: string,
): { changed: boolean; message: string } {
  if (requested === expected) {
    return {
      changed: false,
      message: `Already ${requested} — the service accepted the request and changed nothing.`,
    };
  }
  if (returned === requested) {
    return {
      changed: true,
      message: `Moved from ${expected} to ${returned}.`,
    };
  }
  // Should not happen: a 200 with neither the requested nor the expected status.
  return {
    changed: true,
    message: `The service returned ${returned} after a request for ${requested}.`,
  };
}

/**
 * Turn a backend error string into something a reader can act on.
 *
 * apiGet/apiPost fold `error`, `field`, `message` and `detail` into one string,
 * so this matches on the machine code inside it.
 */
export function explainObligationError(message: string): string {
  if (message.includes("jurisdiction_not_found")) {
    return "That jurisdiction does not exist in jurisdiction-rules-svc. An obligation must be jurisdiction-bound, so the write was refused rather than stored unvalidated.";
  }
  if (message.includes("jurisdiction_service_unavailable")) {
    return "jurisdiction-rules-svc could not be reached, so the jurisdiction could not be validated. This service fails closed and refused the write — it did not store an unvalidated jurisdiction. This is an outage, not a problem with what you entered.";
  }
  if (message.includes("obligation_conflict")) {
    return "An obligation with that code already exists with a different legal entity, jurisdiction, type, or due date. Codes are the dedup key and are global, so pick a different code — or correct the four fields to match the existing record.";
  }
  if (message.includes("invalid_transition")) {
    return "That status transition is not legal. OPEN can move to IN_PROGRESS, OVERDUE or CLOSED; IN_PROGRESS to OVERDUE or CLOSED; OVERDUE to CLOSED. CLOSED is terminal. An unrecognised status value also lands here rather than as a validation error.";
  }
  if (message.includes("obligation_not_found")) {
    return "No obligation with that ID. This service has no tenant scoping, so this genuinely means the ID does not exist rather than that it belongs to someone else.";
  }
  if (message.includes("missing_field")) {
    return `A required field was missing — ${message}. Every field on an obligation is mandatory, including source_reference, which is what makes an obligation traceable to what created it.`;
  }
  if (message.includes("invalid_field")) {
    return `A filter was rejected — ${message}. Date filters must be full RFC3339 timestamps, not bare dates.`;
  }
  if (message.includes("store_unavailable")) {
    return "obligations-svc could not reach its database. Note that a malformed UUID also produces this, because the ID is rejected by the driver rather than by validation — check the ID before assuming an outage.";
  }
  return message;
}

// ── Roll-ups ────────────────────────────────────────────────────────────────

export type ObligationStats = {
  total: number;
  open: number;
  inProgress: number;
  overdue: number;
  closed: number;
  /** OPEN or IN_PROGRESS rows whose due_date has passed but which are not marked
   *  OVERDUE. Real and expected: nothing in this service sweeps deadlines. */
  pastDueNotFlagged: number;
  dueWithin7Days: number;
};

export function summariseObligations(obligations: Obligation[]): ObligationStats {
  let open = 0;
  let inProgress = 0;
  let overdue = 0;
  let closed = 0;
  let pastDueNotFlagged = 0;
  let dueWithin7Days = 0;

  for (const o of obligations) {
    switch (o.obligation_status) {
      case "OPEN":
        open += 1;
        break;
      case "IN_PROGRESS":
        inProgress += 1;
        break;
      case "OVERDUE":
        overdue += 1;
        break;
      case "CLOSED":
        closed += 1;
        break;
    }

    if (o.obligation_status === "CLOSED") continue;

    const days = daysUntil(o.due_date);
    if (days < 0 && o.obligation_status !== "OVERDUE") pastDueNotFlagged += 1;
    if (days >= 0 && days <= 7) dueWithin7Days += 1;
  }

  return {
    total: obligations.length,
    open,
    inProgress,
    overdue,
    closed,
    pastDueNotFlagged,
    dueWithin7Days,
  };
}

// ── Overview-page helpers (kept — consumed by KpiCardGrid and ObligationsPanel) ──

export type UpcomingObligation = {
  id: string;
  title: string;
  entity: string;
  dueInDays: number;
  overdue: boolean;
};

/**
 * Fetch obligations, sorted soonest-due first and mapped for the UI.
 *
 * "Not closed" is read from obligation_status rather than from closed_at. Both
 * agree today — closed_at is stamped by the same UPDATE that sets CLOSED — but
 * status is the field the state machine actually enforces.
 */
export async function listUpcomingObligations(
  limit = 5,
  identity?: Identity,
): Promise<ApiResult<UpcomingObligation[]>> {
  const result = await apiGet<Obligation[]>("obligations", "/v1/obligations", { identity });

  if (!result.ok) return result;

  if (!Array.isArray(result.data)) {
    return {
      ok: false,
      error: { kind: "malformed", message: "obligations returned a non-array list" },
    };
  }

  const upcoming = result.data
    .filter((o) => o.obligation_status !== "CLOSED")
    .map(toUpcoming)
    .sort((a, b) => a.dueInDays - b.dueInDays)
    .slice(0, limit);

  return { ok: true, data: upcoming };
}

export type ObligationKpiStats = {
  open: number;
  overdue: number;
  dueWithin7Days: number;
  /** Share of open obligations that are not overdue, 0–100. Null when none are open. */
  onTrackPercent: number | null;
};

/**
 * Roll up the obligation registry for the Overview KPIs.
 *
 * obligations-svc has no count or aggregate endpoint, so this reads the list and
 * counts locally.
 */
export async function getObligationStats(
  identity?: Identity,
): Promise<ApiResult<ObligationKpiStats>> {
  const result = await apiGet<Obligation[]>("obligations", "/v1/obligations", { identity });

  if (!result.ok) return result;
  if (!Array.isArray(result.data)) {
    return {
      ok: false,
      error: { kind: "malformed", message: "obligations returned a non-array list" },
    };
  }

  const open = result.data.filter((o) => o.obligation_status !== "CLOSED");
  const days = open.map((o) => daysUntil(o.due_date));
  const overdue = days.filter((d) => d < 0).length;

  return {
    ok: true,
    data: {
      open: open.length,
      overdue,
      dueWithin7Days: days.filter((d) => d >= 0 && d <= 7).length,
      onTrackPercent:
        open.length === 0 ? null : Math.round(((open.length - overdue) / open.length) * 100),
    },
  };
}

function toUpcoming(obligation: Obligation): UpcomingObligation {
  const dueInDays = daysUntil(obligation.due_date);

  return {
    id: obligation.obligation_id,
    // obligation_code is the human-recognisable identifier (e.g. VAT-RETURN-Q2);
    // obligation_type is the category. Prefer the code, fall back to the type.
    title: obligation.obligation_code || obligation.obligation_type || "Untitled obligation",
    entity: obligation.legal_entity_id,
    dueInDays,
    overdue: dueInDays < 0,
  };
}

export function daysUntil(isoDate: string): number {
  const due = new Date(isoDate).getTime();
  if (Number.isNaN(due)) return 0;
  return Math.ceil((due - Date.now()) / (24 * 60 * 60 * 1000));
}
