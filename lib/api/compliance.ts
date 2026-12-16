// Server-side API clients for Compliance domain microservices:
// - filing-tracker-svc (8131)
// - compliance-status-svc (8132)
// - exception-escalation-svc (8133)
// - anomaly-detection-svc (8134)
// - compliance-risk-scoring-svc (8136)
// - decision-support-svc (8138)
// - evidence-manifest-svc (8095)

import { apiGet, apiPost, type ApiResult, type ApiWriteResult, type Identity } from "./client";

// ─── 1. Filing Tracker (filing-tracker-svc, /v1/filing-tracker/requirements) ──
//
// SCHEDULED → submit → SUBMITTED → confirm → CONFIRMED, or → reject → REJECTED →
// submit again. The authority's answer (confirm or reject) is recorded by someone
// other than the submitter. "overdue" is a derived flag, not a status.

export type FilingStatus = "SCHEDULED" | "DRAFT_READY" | "SUBMITTED" | "CONFIRMED" | "OVERDUE" | "REJECTED";

/** Wire shape of domain.FilingRequirement. */
export type FilingRequirement = {
  filing_id: string;
  tenant_id: string;
  legal_entity_id: string;
  jurisdiction_id: string;
  filing_authority: string;
  filing_type: string;
  period_key: string;
  /** "YYYY-MM-DD". */
  due_date: string;
  status: FilingStatus;
  submission_reference?: string | null;
  submitted_at?: string | null;
  submitted_by?: string | null;
  confirmation_reference?: string | null;
  confirmed_at?: string | null;
  rejection_reason?: string;
  notes?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  /** Derived by the service: due date passed and not yet sent or acknowledged. */
  overdue?: boolean;
  /** The business object the filing reports on, e.g. PAYROLL_RUN + a run id. */
  source_type?: string | null;
  source_ref?: string | null;
  submission_evidence_ref?: string | null;
  confirmed_by?: string | null;
  confirmation_evidence_ref?: string | null;
  rejected_at?: string | null;
  rejected_by?: string | null;
  rejection_evidence_ref?: string | null;
};

const FILING_PURPOSE = "statutory.filing.tracking";

type WriteIdentity = Identity & { principalId: string; tenantId: string; legalEntityId?: string };

export async function listFilingRequirements(identity?: Identity): Promise<ApiResult<FilingRequirement[]>> {
  const res = await apiGet<{ filing_requirements?: FilingRequirement[] | null }>(
    "filingTracker",
    "/v1/filing-tracker/requirements",
    { identity },
  );
  if (!res.ok) return res;
  return { ok: true, data: res.data?.filing_requirements ?? [] };
}

export type CreateFilingRequirementInput = {
  identity: WriteIdentity & { legalEntityId: string };
  jurisdictionId: string;
  filingAuthority: string;
  filingType: string;
  /** e.g. "2026-Q3". */
  periodKey: string;
  /** "YYYY-MM-DD". */
  dueDate: string;
  notes?: string;
  /** Link to the object the filing reports on (both or neither). */
  source?: { type: string; ref: string };
};

export async function createFilingRequirement(
  input: CreateFilingRequirementInput,
): Promise<ApiWriteResult<FilingRequirement>> {
  return apiPost<FilingRequirement>(
    "filingTracker",
    "/v1/filing-tracker/requirements",
    {
      legal_entity_id: input.identity.legalEntityId,
      jurisdiction_id: input.jurisdictionId,
      filing_authority: input.filingAuthority,
      filing_type: input.filingType,
      period_key: input.periodKey,
      due_date: input.dueDate,
      ...(input.notes ? { notes: input.notes } : {}),
      ...(input.source ? { source_type: input.source.type, source_ref: input.source.ref } : {}),
      created_by: input.identity.principalId,
    },
    { identity: input.identity, purposeContext: FILING_PURPOSE },
  );
}

/** SCHEDULED → SUBMITTED, recording the submission reference. */
export async function submitFiling(
  filingId: string,
  submissionReference: string,
  identity: WriteIdentity,
  evidenceRef?: string,
): Promise<ApiWriteResult<FilingRequirement>> {
  return apiPost<FilingRequirement>(
    "filingTracker",
    `/v1/filing-tracker/requirements/${encodeURIComponent(filingId)}/submit`,
    {
      submission_reference: submissionReference,
      submitted_by: identity.principalId,
      ...(evidenceRef ? { evidence_ref: evidenceRef } : {}),
    },
    { identity, purposeContext: FILING_PURPOSE },
  );
}

/** SUBMITTED → CONFIRMED, recording the authority confirmation reference. */
export async function confirmFiling(
  filingId: string,
  confirmationReference: string,
  identity: WriteIdentity,
  evidenceRef?: string,
): Promise<ApiWriteResult<FilingRequirement>> {
  return apiPost<FilingRequirement>(
    "filingTracker",
    `/v1/filing-tracker/requirements/${encodeURIComponent(filingId)}/confirm`,
    {
      confirmation_reference: confirmationReference,
      ...(evidenceRef ? { evidence_ref: evidenceRef } : {}),
    },
    { identity, purposeContext: FILING_PURPOSE },
  );
}

/** SUBMITTED → REJECTED: the authority rejected the submission. It can be submitted again. */
export async function rejectFiling(
  filingId: string,
  rejectionReason: string,
  identity: WriteIdentity,
  evidenceRef?: string,
): Promise<ApiWriteResult<FilingRequirement>> {
  return apiPost<FilingRequirement>(
    "filingTracker",
    `/v1/filing-tracker/requirements/${encodeURIComponent(filingId)}/reject`,
    {
      rejection_reason: rejectionReason,
      ...(evidenceRef ? { evidence_ref: evidenceRef } : {}),
    },
    { identity, purposeContext: FILING_PURPOSE },
  );
}

// ─── 2. Compliance Status (compliance-status-svc, /v1/compliance-status) ─────

export type ComplianceOverallStatus = "COMPLIANT" | "WARNING" | "NON_COMPLIANT" | "UNDER_REVIEW";

/** Wire shape of domain.ComplianceHealth — one evaluated health record. */
export type ComplianceEvaluation = {
  status_id: string;
  tenant_id: string;
  legal_entity_id: string;
  jurisdiction_id: string;
  domain_name: string;
  overall_status: ComplianceOverallStatus;
  /** 0–100, computed by the service from the obligation counts. */
  health_score: number;
  total_obligations: number;
  fulfilled_obligations: number;
  pending_obligations: number;
  overdue_obligations: number;
  open_exceptions: number;
  last_evaluated_at: string;
  notes?: string;
  effective_from: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

/**
 * Evaluations (GET /v1/compliance-status/evaluations). On backend main
 * GET /v1/compliance-status lists the Doc 04 §13.1 status records instead
 * (listComplianceStatusRecords); evaluations moved beside them.
 */
export async function listComplianceEvaluations(identity?: Identity): Promise<ApiResult<ComplianceEvaluation[]>> {
  const res = await apiGet<{ compliance_status_records?: ComplianceEvaluation[] | null }>(
    "complianceStatus",
    "/v1/compliance-status/evaluations",
    { identity },
  );
  if (!res.ok) return res;
  return { ok: true, data: res.data?.compliance_status_records ?? [] };
}

// ─── 2a. Compliance status records (Doc 04 §13.1, GET/POST /v1/compliance-status) ──

export const COMPLIANCE_DOMAIN_CODES = ["TAX", "PAYROLL", "HR", "FINANCE", "LEGAL", "COMMERCIAL"] as const;
export const COMPLIANCE_STATUS_CODES = ["COMPLIANT", "NON_COMPLIANT", "AT_RISK", "UNKNOWN", "WAIVED"] as const;
export const EVIDENCE_SUFFICIENCY_STATES = ["SUFFICIENT", "INSUFFICIENT", "PENDING", "NOT_APPLICABLE"] as const;

/** Wire shape of domain.ComplianceStatus: the recorded status of one compliance domain. */
export type ComplianceStatusRecord = {
  compliance_status_id: string;
  tenant_id: string;
  legal_entity_id: string;
  domain_code: (typeof COMPLIANCE_DOMAIN_CODES)[number] | string;
  status_code: (typeof COMPLIANCE_STATUS_CODES)[number] | string;
  status_reason: string;
  evaluated_at: string;
  evidence_sufficiency_state: (typeof EVIDENCE_SUFFICIENCY_STATES)[number] | string;
  created_at: string;
  created_by_principal_id: string;
  updated_at: string;
  version: number;
};

export async function listComplianceStatusRecords(identity?: Identity): Promise<ApiResult<ComplianceStatusRecord[]>> {
  const res = await apiGet<{ compliance_statuses?: ComplianceStatusRecord[] | null }>(
    "complianceStatus",
    "/v1/compliance-status",
    { identity, ...(identity?.legalEntityId ? { query: { legal_entity_id: identity.legalEntityId } } : {}) },
  );
  if (!res.ok) return res;
  return { ok: true, data: res.data?.compliance_statuses ?? [] };
}

export type CreateComplianceStatusInput = {
  identity: WriteIdentity & { legalEntityId: string };
  domainCode: string;
  statusCode: string;
  statusReason: string;
  evidenceSufficiencyState: string;
  /** RFC 3339, when the status was evaluated. The reader's, never defaulted. */
  evaluatedAt: string;
};

/** Record a domain's status. The legal entity and author are the session's. */
export async function createComplianceStatusRecord(
  input: CreateComplianceStatusInput,
): Promise<ApiWriteResult<ComplianceStatusRecord>> {
  return apiPost<ComplianceStatusRecord>(
    "complianceStatus",
    "/v1/compliance-status",
    {
      legal_entity_id: input.identity.legalEntityId,
      domain_code: input.domainCode,
      status_code: input.statusCode,
      status_reason: input.statusReason,
      evidence_sufficiency_state: input.evidenceSufficiencyState,
      evaluated_at: input.evaluatedAt,
      created_by_principal_id: input.identity.principalId,
    },
    { identity: input.identity },
  );
}

export type EvaluateComplianceInput = {
  identity: WriteIdentity & { legalEntityId: string };
  jurisdictionId: string;
  domainName: string;
  totalObligations: number;
  fulfilledObligations: number;
  pendingObligations: number;
  overdueObligations: number;
  openExceptions: number;
  /** "YYYY-MM-DD". */
  effectiveFrom: string;
  notes?: string;
};

/** Record an evaluation; the service derives overall_status and health_score. */
export async function evaluateCompliance(
  input: EvaluateComplianceInput,
): Promise<ApiWriteResult<ComplianceEvaluation>> {
  return apiPost<ComplianceEvaluation>(
    "complianceStatus",
    "/v1/compliance-status/evaluate",
    {
      legal_entity_id: input.identity.legalEntityId,
      jurisdiction_id: input.jurisdictionId,
      domain_name: input.domainName,
      total_obligations: input.totalObligations,
      fulfilled_obligations: input.fulfilledObligations,
      pending_obligations: input.pendingObligations,
      overdue_obligations: input.overdueObligations,
      open_exceptions: input.openExceptions,
      effective_from: input.effectiveFrom,
      ...(input.notes ? { notes: input.notes } : {}),
      created_by: input.identity.principalId,
    },
    { identity: input.identity },
  );
}

// ─── 2b. Compliance gaps (compliance-status-svc, /v1/compliance-status/gaps) ──

export type ComplianceGapStatus = "OPEN" | "IN_REMEDIATION" | "RESOLVED" | "DISMISSED";

/** Wire shape of a compliance gap. */
export type ComplianceGap = {
  gap_id: string;
  legal_entity_id: string;
  jurisdiction_id: string;
  domain_name: string;
  gap_type: string;
  severity: string;
  status: ComplianceGapStatus | string;
  description?: string;
  remediation_plan?: string;
  source_reference?: string;
  created_at?: string;
};

export async function listComplianceGaps(identity?: Identity): Promise<ApiResult<ComplianceGap[]>> {
  const res = await apiGet<{ compliance_gaps?: ComplianceGap[] | null }>(
    "complianceStatus",
    "/v1/compliance-status/gaps",
    { identity, ...(identity?.legalEntityId ? { query: { legal_entity_id: identity.legalEntityId } } : {}) },
  );
  if (!res.ok) return res;
  return { ok: true, data: res.data?.compliance_gaps ?? [] };
}

export type CreateComplianceGapInput = {
  identity: WriteIdentity & { legalEntityId: string };
  jurisdictionId: string;
  domainName: string;
  gapType: string;
  severity?: string;
  description?: string;
  remediationPlan?: string;
  sourceReference?: string;
};

/** Record a gap; the service opens it as OPEN. The legal entity is the session's. */
export async function createComplianceGap(input: CreateComplianceGapInput): Promise<ApiWriteResult<ComplianceGap>> {
  return apiPost<ComplianceGap>(
    "complianceStatus",
    "/v1/compliance-status/gaps",
    {
      legal_entity_id: input.identity.legalEntityId,
      jurisdiction_id: input.jurisdictionId,
      domain_name: input.domainName,
      gap_type: input.gapType,
      ...(input.severity ? { severity: input.severity } : {}),
      ...(input.description ? { description: input.description } : {}),
      ...(input.remediationPlan ? { remediation_plan: input.remediationPlan } : {}),
      ...(input.sourceReference ? { source_reference: input.sourceReference } : {}),
    },
    { identity: input.identity },
  );
}

// ─── 3. Exception Escalation (exception-escalation-svc, /v1/exception-escalation) ─

export type ExceptionSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type ExceptionCaseStatus = "OPEN" | "INVESTIGATING" | "ESCALATED" | "RESOLVED" | "CLOSED";

/** Wire shape of domain.ExceptionCase. */
export type EscalatedException = {
  exception_case_id: string;
  tenant_id: string;
  legal_entity_id: string;
  exception_type: string;
  severity_level: ExceptionSeverity;
  linked_object_type: string;
  linked_object_id: string;
  /** The jurisdiction the case was raised under; the backend may not echo it back. */
  jurisdiction_id?: string;
  /** Backend does not currently send a description; kept optional so panels can render it defensively. */
  description?: string;
  case_status: ExceptionCaseStatus;
  assigned_to_role?: string;
  assigned_to_user?: string;
  escalated_at?: string | null;
  closed_at?: string | null;
  closed_by?: string | null;
  closure_reason?: string | null;
  /** Backend sends this as `created_by_principal_id`. */
  created_by_principal_id: string;
  created_at: string;
  updated_at: string;
};

export async function listEscalatedExceptions(
  identity?: Identity,
  options: {
    status?: ExceptionCaseStatus;
    assignedToUser?: string;
    limit?: number;
    offset?: number;
  } = {},
): Promise<ApiResult<EscalatedException[]>> {
  const res = await apiGet<{ exception_cases?: EscalatedException[] | null }>(
    "exceptionEscalation",
    "/v1/exceptions",
    {
      identity,
      query: {
        case_status: options.status,
        assigned_to_user: options.assignedToUser,
        limit: options.limit,
        offset: options.offset,
      },
    },
  );
  if (!res.ok) return res;
  return { ok: true, data: res.data?.exception_cases ?? [] };
}

/**
 * A case as exception-escalation-svc on backend main takes it (Doc 04 §13.1).
 * It stores no jurisdiction and no description, so neither is asked for: a
 * field the service drops would read as recorded when it was not.
 */
export type CreateExceptionInput = {
  identity: WriteIdentity & { legalEntityId: string };
  /** MISSED_DEADLINE, INSUFFICIENT_EVIDENCE, RULE_CONFLICT, JURISDICTION_CHANGE or DATA_QUALITY. */
  exceptionType: string;
  severityLevel: ExceptionSeverity;
  /** What the exception is about: OBLIGATION, FILING, POLICY or CONTRACT, and its id. */
  linkedObjectType: string;
  linkedObjectId: string;
  assignedToRole?: string;
};

export async function createEscalatedException(
  input: CreateExceptionInput,
): Promise<ApiWriteResult<EscalatedException>> {
  return apiPost<EscalatedException>(
    "exceptionEscalation",
    "/v1/exceptions",
    {
      legal_entity_id: input.identity.legalEntityId,
      exception_type: input.exceptionType,
      severity_level: input.severityLevel,
      linked_object_type: input.linkedObjectType,
      linked_object_id: input.linkedObjectId,
      ...(input.assignedToRole ? { assigned_to_role: input.assignedToRole } : {}),
      created_by_principal_id: input.identity.principalId,
    },
    { identity: input.identity },
  );
}

/** One case, read fresh (GET /v1/exceptions/{id}; EXCEPTION_READ at its entity). */
export async function getExceptionCase(
  exceptionCaseId: string,
  identity: Identity,
): Promise<ApiResult<EscalatedException & { version?: number }>> {
  return apiGet<EscalatedException & { version?: number }>(
    "exceptionEscalation",
    `/v1/exceptions/${encodeURIComponent(exceptionCaseId)}`,
    { identity },
  );
}

/**
 * Raise a case with exactly the fields exception-escalation-svc stores
 * (createExceptionCaseRequest): it keeps no description or jurisdiction, so
 * none is asked for. created_by is the caller; the service checks
 * EXCEPTION_CREATE at the entity.
 */
export async function logExceptionCase(input: {
  identity: WriteIdentity;
  legalEntityId: string;
  exceptionType: string;
  severityLevel: ExceptionSeverity;
  linkedObjectType: string;
  linkedObjectId: string;
  assignedToRole?: string;
  assignedToUser?: string;
}): Promise<ApiWriteResult<EscalatedException>> {
  return apiPost<EscalatedException>(
    "exceptionEscalation",
    "/v1/exceptions",
    {
      legal_entity_id: input.legalEntityId,
      exception_type: input.exceptionType,
      severity_level: input.severityLevel,
      linked_object_type: input.linkedObjectType,
      linked_object_id: input.linkedObjectId,
      ...(input.assignedToRole ? { assigned_to_role: input.assignedToRole } : {}),
      ...(input.assignedToUser ? { assigned_to_user: input.assignedToUser } : {}),
      created_by_principal_id: input.identity.principalId,
    },
    { identity: { ...input.identity, legalEntityId: input.legalEntityId } },
  );
}

/**
 * Move a case (POST /v1/exceptions/{id}/status). expected_version makes a
 * stale move fail instead of overwriting someone else's; EXCEPTION_UPDATE is
 * checked at the case's entity.
 */
export async function setExceptionCaseStatus(input: {
  identity: WriteIdentity;
  exceptionCaseId: string;
  status: ExceptionCaseStatus;
  expectedVersion?: number;
}): Promise<ApiWriteResult<EscalatedException & { version?: number }>> {
  return apiPost<EscalatedException & { version?: number }>(
    "exceptionEscalation",
    `/v1/exceptions/${encodeURIComponent(input.exceptionCaseId)}/status`,
    { case_status: input.status, ...(input.expectedVersion ? { expected_version: input.expectedVersion } : {}) },
    { identity: input.identity },
  );
}

export type EscalationRecord = {
  escalation_record_id: string;
  exception_case_id: string;
  escalated_to_role: string;
  escalation_reason: string;
  escalation_status: string;
  escalated_at: string;
  created_at: string;
  created_by_principal_id: string;
};

/** Record who a case is escalated to and why (ESCALATION_CREATE at its entity). */
export async function createEscalationRecord(input: {
  identity: WriteIdentity;
  exceptionCaseId: string;
  escalatedToRole: string;
  reason: string;
}): Promise<ApiWriteResult<EscalationRecord>> {
  return apiPost<EscalationRecord>(
    "exceptionEscalation",
    `/v1/exceptions/${encodeURIComponent(input.exceptionCaseId)}/escalations`,
    {
      exception_case_id: input.exceptionCaseId,
      escalated_to_role: input.escalatedToRole,
      escalation_reason: input.reason,
      created_by_principal_id: input.identity.principalId,
    },
    { identity: input.identity },
  );
}

export async function listEscalationRecords(exceptionCaseId: string, identity: Identity): Promise<ApiResult<EscalationRecord[]>> {
  const res = await apiGet<{ escalation_records?: EscalationRecord[] | null }>(
    "exceptionEscalation",
    `/v1/exceptions/${encodeURIComponent(exceptionCaseId)}/escalations`,
    { identity },
  );
  if (!res.ok) return res;
  return { ok: true, data: res.data?.escalation_records ?? [] };
}

// ─── 6. Evidence Manifest ────────────────────────────────────────────────────

export type ManifestScenario = "AUDIT" | "REGULATOR" | "LEGAL_DISCOVERY" | "COMPLIANCE_REVIEW";

/** Wire shape of evidence-manifest-svc's domain.EvidenceManifest. */
export type EvidenceManifest = {
  manifest_id: string;
  tenant_id: string;
  legal_entity_id: string;
  scenario_type: ManifestScenario;
  requested_by: string;
  status: "PENDING" | "GENERATED" | "FAILED";
  checksum_sha256?: string;
  failure_reason?: string;
  requested_at: string;
  generated_at?: string;
};

/**
 * POST /v1/evidence-manifests on evidence-manifest-svc (8095). This used to
 * target the evidence-requirements service at /v1/manifests, which does not
 * exist. tenant_id must equal the caller's tenant header. The service cannot
 * scope a manifest to one obligation: governance decisions are discovered by
 * entity and date range, other sources by explicit id.
 */
export async function generateEvidenceManifest(
  body: {
    tenant_id: string;
    legal_entity_id: string;
    scenario_type: ManifestScenario;
    requested_by?: string;
    governance_decisions_from?: string;
    governance_decisions_to?: string;
  },
  identity?: Identity
): Promise<ApiResult<EvidenceManifest>> {
  const res = await apiPost<EvidenceManifest>(
    "evidenceManifest",
    "/v1/evidence-manifests",
    body,
    { identity }
  );
  if (!res.ok) return res;
  return { ok: true, data: res.data };
}
