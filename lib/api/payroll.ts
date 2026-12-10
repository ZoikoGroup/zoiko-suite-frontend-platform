// Server-side API clients for Payroll domain microservices:
// - payroll-run-svc (8110)
// - compensation-svc (8111)
// - benefits-svc (8112)
// - payroll-tax-svc (8113)
// - payroll-exceptions-svc (8114)

import { apiGet, type ApiResult, type Identity } from "./client";
import type { FilingRequirement } from "./compliance";
import { settlementFromWire, type SettlementView } from "../payroll-settlement";
import { envelopeHeaders } from "./envelope";
import { serviceUrl, WRITE_TIMEOUT_MS } from "./config";

// Resolved through serviceUrl() so the gateway setting and the
// ZOIKO_<SERVICE>_URL overrides apply here as they do to every other client.
// These used to read the overrides directly and fall back to localhost ports,
// so with ZOIKO_USE_GATEWAY=true every payroll read went around the gateway and
// failed as "unreachable" while the service was up.
function payrollRunUrl(): string {
  return serviceUrl("payrollRun");
}

function compensationUrl(): string {
  return serviceUrl("compensation");
}

function benefitsUrl(): string {
  return serviceUrl("benefits");
}

function payrollTaxUrl(): string {
  return serviceUrl("payrollTax");
}

function payrollExceptionsUrl(): string {
  return serviceUrl("payrollExceptions");
}

// Every type and route below was checked against the Go handlers and domain
// structs in zoiko-suite-backend/services/<service>/internal. Verify again
// against the Go source before trusting a field here: this file used to carry
// wrong routes, wrong list wrappers and wrong field names for four of the five
// services, so those lists always rendered empty.

// ─── 1. Payroll runs ─────────────────────────────────────────────────────────

/** domain.PayrollRunStatus in payroll-run-svc. */
export type PayrollRunStatus =
  "INITIATED" | "CALCULATED" | "BLOCKED" | "COMPLETED" | "REVERSED" | "ON_HOLD";

export type PayrollRun = {
  payroll_run_id: string;
  tenant_id: string;
  legal_entity_id: string;
  pay_period_code: string;
  period_start_date: string;
  period_end_date: string;
  payment_date: string;
  status: PayrollRunStatus;
  is_shadow_run: boolean;
  total_gross_pay: number;
  total_net_pay: number;
  total_tax_deductions: number;
  total_other_deductions: number;
  total_employee_count: number;
  finalized_at: string | null;
  /** Run context; null when the run was created without it (never inferred). */
  jurisdiction_code: string | null;
  payment_currency: string | null;
  country_pack_version: string | null;
  country_pack_effective_date: string | null;
  /** Treasury account payments are drawn from; verified by treasury at payment time. */
  payer_account_ref: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

/** domain.PayrollRun as payroll-run-svc sends it. */
type PayrollRunWire = {
  run_id: string;
  tenant_id: string;
  legal_entity_id: string;
  run_number: string;
  pay_period_start: string;
  pay_period_end: string;
  pay_date: string;
  status: PayrollRunStatus;
  is_shadow_run?: boolean;
  total_gross_pay: number;
  total_net_pay: number;
  total_tax_deductions: number;
  total_other_deductions?: number;
  employee_count: number;
  finalized_at?: string | null;
  processed_by?: string | null;
  jurisdiction_code?: string | null;
  payment_currency?: string | null;
  country_pack_version?: string | null;
  country_pack_effective_date?: string | null;
  payer_account_ref?: string | null;
  created_at: string;
  updated_at: string;
};

function runFromWire(r: PayrollRunWire): PayrollRun {
  return {
    payroll_run_id: r.run_id,
    tenant_id: r.tenant_id,
    legal_entity_id: r.legal_entity_id,
    pay_period_code: r.run_number,
    period_start_date: r.pay_period_start,
    period_end_date: r.pay_period_end,
    payment_date: r.pay_date,
    status: r.status,
    is_shadow_run: r.is_shadow_run ?? false,
    total_gross_pay: r.total_gross_pay,
    total_net_pay: r.total_net_pay,
    total_tax_deductions: r.total_tax_deductions,
    total_other_deductions: r.total_other_deductions ?? 0,
    total_employee_count: r.employee_count,
    finalized_at: r.finalized_at ?? null,
    jurisdiction_code: r.jurisdiction_code ?? null,
    payment_currency: r.payment_currency ?? null,
    country_pack_version: r.country_pack_version ?? null,
    country_pack_effective_date: r.country_pack_effective_date ?? null,
    payer_account_ref: r.payer_account_ref ?? null,
    created_by: r.processed_by ?? "",
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

function bareArray<T>(d: unknown, service: string, what: string): T[] {
  if (!Array.isArray(d))
    throw new Error(`${service} returned a non-array ${what}`);
  return d as T[];
}

/**
 * GET /v1/payroll/runs: a bare array of domain.PayrollRun. legal_entity_id makes
 * the service check the caller's PAYROLL_RUN_VIEW grant on that entity.
 */
export async function listPayrollRuns(
  identity?: Identity,
): Promise<ApiResult<PayrollRun[]>> {
  const base = payrollRunUrl();
  const query = identity?.legalEntityId
    ? `?legal_entity_id=${encodeURIComponent(identity.legalEntityId)}`
    : "";
  return fetchDomainService<unknown, PayrollRun[]>(
    `${base}/v1/payroll/runs${query}`,
    base,
    "payroll-run-svc",
    identity,
    (d) =>
      bareArray<PayrollRunWire>(d, "payroll-run-svc", "run list").map(
        runFromWire,
      ),
  );
}

/** GET /v1/payroll/runs/{id} */
export async function getPayrollRun(
  runId: string,
  identity?: Identity,
): Promise<ApiResult<PayrollRun>> {
  const base = payrollRunUrl();
  return fetchDomainService<PayrollRunWire, PayrollRun>(
    `${base}/v1/payroll/runs/${encodeURIComponent(runId)}`,
    base,
    "payroll-run-svc",
    identity,
    runFromWire,
  );
}

/**
 * POST /v1/payroll/runs. The service requires legal_entity_id and
 * correlation_id and answers with the bare run (201 created, 200 when the same
 * correlation_id was already used).
 */
export async function initiatePayrollRun(
  body: {
    pay_period_start: string;
    pay_period_end: string;
    pay_date: string;
    run_number?: string;
    is_shadow_run?: boolean;
    jurisdiction_code?: string;
    payment_currency?: string;
    country_pack_version?: string;
    country_pack_effective_date?: string;
    payer_account_ref?: string;
  },
  identity: Identity,
): Promise<ApiResult<PayrollRun>> {
  const base = payrollRunUrl();
  return fetchDomainServicePost<PayrollRunWire, PayrollRun>(
    `${base}/v1/payroll/runs`,
    base,
    "payroll-run-svc",
    {
      ...body,
      legal_entity_id: identity.legalEntityId,
      correlation_id: crypto.randomUUID(),
    },
    identity,
    runFromWire,
  );
}

/** domain.PaySlip (the fields the console shows). */
export type PaySlip = {
  slip_id: string;
  run_id: string;
  employee_id: string;
  employee_number: string;
  employee_name: string;
  gross_pay: number;
  tax_withheld: number;
  benefits_deductions: number;
  net_pay: number;
  currency: string;
  effective_date: string;
};

/** GET /v1/payroll/runs/{id}/slips */
export async function listPaySlips(
  runId: string,
  identity?: Identity,
): Promise<ApiResult<PaySlip[]>> {
  const base = payrollRunUrl();
  return fetchDomainService<unknown, PaySlip[]>(
    `${base}/v1/payroll/runs/${encodeURIComponent(runId)}/slips`,
    base,
    "payroll-run-svc",
    identity,
    (d) => bareArray<PaySlip>(d, "payroll-run-svc", "slip list"),
  );
}

export type ShadowSummary = {
  run_id: string;
  total_compared: number;
  equivalent_count: number;
  is_all_equivalent: boolean;
};

/** GET /v1/payroll/runs/{id}/shadow-comparison (summary members only). */
export async function getShadowSummary(
  runId: string,
  identity?: Identity,
): Promise<ApiResult<ShadowSummary>> {
  const base = payrollRunUrl();
  return fetchDomainService<ShadowSummary, ShadowSummary>(
    `${base}/v1/payroll/runs/${encodeURIComponent(runId)}/shadow-comparison`,
    base,
    "payroll-run-svc",
    identity,
    (d) => ({
      run_id: d.run_id,
      total_compared: d.total_compared,
      equivalent_count: d.equivalent_count,
      is_all_equivalent: d.is_all_equivalent,
    }),
  );
}

/**
 * POST /v1/payroll/runs/{id}/calculate. An empty body calculates from the live
 * services; input_batch_id names a FROZEN WFP input batch instead. The service
 * answers {run, pay_slips, shadow_comparisons, input_batch_id}; the run is what
 * the console needs. A blocked calculation answers a non-2xx the caller shows.
 */
export async function calculatePayrollRun(
  runId: string,
  identity: Identity,
  inputBatchId?: string,
): Promise<ApiResult<PayrollRun>> {
  const base = payrollRunUrl();
  return fetchDomainServicePost<{ run: PayrollRunWire }, PayrollRun>(
    `${base}/v1/payroll/runs/${encodeURIComponent(runId)}/calculate`,
    base,
    "payroll-run-svc",
    inputBatchId ? { input_batch_id: inputBatchId } : {},
    identity,
    (d) => runFromWire(d.run),
    30000,
  );
}

/**
 * POST /v1/payroll/runs/{id}/finalize. 409 already_finalized, 400 not_calculated.
 */
export async function finalizePayrollRun(
  runId: string,
  confirmationNote: string,
  identity: Identity,
): Promise<ApiResult<PayrollRun>> {
  const base = payrollRunUrl();
  return fetchDomainServicePost<PayrollRunWire, PayrollRun>(
    `${base}/v1/payroll/runs/${encodeURIComponent(runId)}/finalize`,
    base,
    "payroll-run-svc",
    confirmationNote ? { confirmation_note: confirmationNote } : {},
    identity,
    runFromWire,
  );
}

/** One append-only signer receipt on a run's calculation snapshot. */
export type RunApprovalReceipt = {
  receipt_id: string;
  payroll_run_id: string;
  calculation_version: number;
  calculation_hash: string;
  decision: "APPROVE" | "REJECT";
  approver_id: string;
  reason: string;
  amount_basis: string;
  amount: string;
  currency: string;
  access_decision_id: string;
  decision_basis: string;
  policy_set_version?: string;
  decided_at: string;
};

/** How the authority stands on a run's filings; only an acknowledgement counts as done. */
export type RunFilingSummary = {
  total: number;
  confirmed: number;
  awaiting_authority: number;
  rejected: number;
  not_submitted: number;
  overdue: number;
  state:
    "NONE_REGISTERED" | "COMPLETE" | "AWAITING_AUTHORITY" | "ACTION_REQUIRED";
};

/** GET /v1/payroll/runs/{id}/filings: filings registered against the run in filing-tracker-svc. */
export type RunFilings = {
  payroll_run_id: string;
  filings: FilingRequirement[];
  summary: RunFilingSummary;
  note: string;
};

export async function getRunFilings(
  runId: string,
  identity?: Identity,
): Promise<ApiResult<RunFilings>> {
  const base = payrollRunUrl();
  return fetchDomainService<RunFilings, RunFilings>(
    `${base}/v1/payroll/runs/${encodeURIComponent(runId)}/filings`,
    base,
    "payroll-run-svc",
    identity,
    (d) => ({ ...d, filings: d.filings ?? [] }),
  );
}

/** Amounts as exact decimal strings (never floats). */
export type TranslationAmounts = {
  total_gross_pay: string;
  total_net_pay: string;
  total_tax_deductions: string;
  total_other_deductions: string;
  total_employer_contributions?: string;
};

export type TranslationStatus =
  | "NOT_CONFIGURED"
  | "POLICY_INVALID"
  | "LOCAL_CURRENCY_UNKNOWN"
  | "MIXED_CURRENCY"
  | "SAME_CURRENCY"
  | "RATE_MISSING"
  | "REFUSED"
  | "UNAVAILABLE"
  | "TRANSLATED";

/** GET /v1/payroll/runs/{id}/translation: the reporting-currency view (spec F10, AT-10). */
export type RunTranslation = {
  payroll_run_id: string;
  local_currency?: string;
  local: TranslationAmounts;
  reporting_currency?: string;
  valuation_date?: string;
  status: TranslationStatus;
  reason: string;
  policy: { rate_type?: string; date_basis?: string; set_name?: string };
  rate?: {
    rate: string;
    method: string;
    formula: string;
    rate_type: string;
    market_date: string;
    components: {
      observation_id: string;
      source_id: string;
      set_id: string;
      set_version: number;
      market_date: string;
      direction: string;
    }[];
  };
  translated?: TranslationAmounts;
  rounding: string;
  presentation_only: boolean;
  note: string;
};

export async function getRunTranslation(
  runId: string,
  identity?: Identity,
): Promise<ApiResult<RunTranslation>> {
  const base = payrollRunUrl();
  return fetchDomainService<RunTranslation, RunTranslation>(
    `${base}/v1/payroll/runs/${encodeURIComponent(runId)}/translation`,
    base,
    "payroll-run-svc",
    identity,
    (d) => d,
  );
}

/** GET /v1/payroll/runs/{id}/approvals: the current snapshot and every receipt. */
export type RunApprovals = {
  payroll_run_id: string;
  run_status: string;
  calculation_version: number;
  calculation_hash?: string;
  required_approvals: number;
  approvals_collected: number;
  rejected: boolean;
  complete: boolean;
  initiated_by?: string;
  calculated_by?: string;
  receipts: RunApprovalReceipt[];
  note: string;
};

export async function getRunApprovals(
  runId: string,
  identity?: Identity,
): Promise<ApiResult<RunApprovals>> {
  const base = payrollRunUrl();
  return fetchDomainService<RunApprovals, RunApprovals>(
    `${base}/v1/payroll/runs/${encodeURIComponent(runId)}/approvals`,
    base,
    "payroll-run-svc",
    identity,
    (d) => d,
  );
}

/**
 * POST /v1/payroll/runs/{id}/approval: sign (or reject) the exact calculation snapshot.
 * The service decides whether this person may sign (authority limit, delegation, not the
 * preparer) and refuses a stale snapshot; nothing here decides it.
 */
export async function decideRunApproval(
  runId: string,
  body: {
    decision: "APPROVE" | "REJECT";
    expected_calculation_hash: string;
    reason: string;
  },
  identity: Identity,
): Promise<
  ApiResult<{
    receipt: RunApprovalReceipt;
    approvals: RunApprovals;
    replayed: boolean;
  }>
> {
  const base = payrollRunUrl();
  return fetchDomainServicePost<
    { receipt: RunApprovalReceipt; approvals: RunApprovals; replayed: boolean },
    { receipt: RunApprovalReceipt; approvals: RunApprovals; replayed: boolean }
  >(
    `${base}/v1/payroll/runs/${encodeURIComponent(runId)}/approval`,
    base,
    "payroll-run-svc",
    body,
    identity,
    (d) => d,
  );
}

// ─── 2. Compensation ─────────────────────────────────────────────────────────

/** compensation-svc accepts SALARY or HOURLY only. */
export type PayType = "SALARY" | "HOURLY";

/** domain.CompensationStructure in compensation-svc (bare array from the list). */
export type CompensationStructure = {
  structure_id: string;
  tenant_id: string;
  legal_entity_id: string;
  name: string;
  pay_type: PayType;
  min_amount: number;
  max_amount: number;
  currency: string;
  overtime_multiplier: number;
  grade_code?: string | null;
  level_code?: string | null;
  is_default: boolean;
  created_at: string;
};

export async function listCompensationStructures(
  identity?: Identity,
): Promise<ApiResult<CompensationStructure[]>> {
  const base = compensationUrl();
  const query = identity?.legalEntityId
    ? `?legal_entity_id=${encodeURIComponent(identity.legalEntityId)}`
    : "";
  return fetchDomainService<unknown, CompensationStructure[]>(
    `${base}/v1/compensation/structures${query}`,
    base,
    "compensation-svc",
    identity,
    (d) =>
      bareArray<CompensationStructure>(d, "compensation-svc", "structure list"),
  );
}

/** POST /v1/compensation/structures needs legal_entity_id and correlation_id. */
export async function createCompensationStructure(
  body: {
    name: string;
    pay_type: string;
    min_amount: number;
    max_amount: number;
    currency: string;
  },
  identity: Identity,
): Promise<ApiResult<CompensationStructure>> {
  const base = compensationUrl();
  return fetchDomainServicePost<CompensationStructure, CompensationStructure>(
    `${base}/v1/compensation/structures`,
    base,
    "compensation-svc",
    {
      ...body,
      legal_entity_id: identity.legalEntityId,
      correlation_id: crypto.randomUUID(),
    },
    identity,
    (d) => d,
  );
}

// ─── 3. Benefits ─────────────────────────────────────────────────────────────

/** domain.BenefitPlan in benefits-svc (bare array from the list). */
export type BenefitPlan = {
  plan_id: string;
  tenant_id: string;
  legal_entity_id: string;
  name: string;
  plan_type: string;
  provider_name: string;
  deduction_tax_treatment: string;
  employer_contribution_pct: number;
  employee_contribution_amount: number;
  currency: string;
  status: string;
  created_at: string;
};

export async function listBenefitPlans(
  identity?: Identity,
): Promise<ApiResult<BenefitPlan[]>> {
  const base = benefitsUrl();
  const query = identity?.legalEntityId
    ? `?legal_entity_id=${encodeURIComponent(identity.legalEntityId)}`
    : "";
  return fetchDomainService<unknown, BenefitPlan[]>(
    `${base}/v1/benefits/plans${query}`,
    base,
    "benefits-svc",
    identity,
    (d) => bareArray<BenefitPlan>(d, "benefits-svc", "plan list"),
  );
}

// ─── 4. Payroll tax ──────────────────────────────────────────────────────────

/** domain.TaxJurisdictionProfile in payroll-tax-svc (bare array from the list). */
export type TaxProfile = {
  profile_id: string;
  tenant_id: string;
  legal_entity_id: string;
  jurisdiction_code: string;
  tax_engine_type: string;
  provider_endpoint?: string | null;
  status: string;
  created_at: string;
};

export async function listPayrollTaxProfiles(
  identity?: Identity,
): Promise<ApiResult<TaxProfile[]>> {
  const base = payrollTaxUrl();
  const query = identity?.legalEntityId
    ? `?legal_entity_id=${encodeURIComponent(identity.legalEntityId)}`
    : "";
  return fetchDomainService<unknown, TaxProfile[]>(
    `${base}/v1/payroll-tax/profiles${query}`,
    base,
    "payroll-tax-svc",
    identity,
    (d) => bareArray<TaxProfile>(d, "payroll-tax-svc", "profile list"),
  );
}

// ─── 5. Payroll exceptions ───────────────────────────────────────────────────

export type ExceptionSeverity = "INFO" | "WARNING" | "CRITICAL" | "BLOCKER";
export type ExceptionStatus = "OPEN" | "IN_REVIEW" | "RESOLVED" | "WAIVED";

export type PayrollException = {
  exception_id: string;
  tenant_id: string;
  payroll_run_id: string;
  employee_id: string;
  exception_type: string;
  severity: ExceptionSeverity;
  status: ExceptionStatus;
  description: string;
  created_at: string;
  resolved_at?: string | null;
  resolved_by?: string | null;
  resolution_notes?: string | null;
  /** Triage fields; null when none was recorded. */
  assignee?: string | null;
  due_at?: string | null;
  evidence_ref?: string | null;
};

/** domain.PayrollException; the service names the type `exception_code`. */
type PayrollExceptionWire = {
  exception_id: string;
  tenant_id: string;
  payroll_run_id: string;
  employee_id?: string;
  exception_code: string;
  severity: ExceptionSeverity;
  status: string;
  description: string;
  created_at: string;
  resolved_at?: string | null;
  resolved_by?: string | null;
  resolution_notes?: string | null;
  assignee?: string | null;
  due_at?: string | null;
  evidence_ref?: string | null;
};

function exceptionFromWire(e: PayrollExceptionWire): PayrollException {
  return {
    exception_id: e.exception_id,
    tenant_id: e.tenant_id,
    payroll_run_id: e.payroll_run_id,
    employee_id: e.employee_id ?? "",
    exception_type: e.exception_code,
    severity: e.severity,
    status: e.status as ExceptionStatus,
    description: e.description,
    created_at: e.created_at,
    resolved_at: e.resolved_at ?? null,
    resolved_by: e.resolved_by ?? null,
    resolution_notes: e.resolution_notes ?? null,
    assignee: e.assignee ?? null,
    due_at: e.due_at ?? null,
    evidence_ref: e.evidence_ref ?? null,
  };
}

export async function listPayrollExceptions(
  identity?: Identity,
): Promise<ApiResult<PayrollException[]>> {
  const base = payrollExceptionsUrl();
  return fetchDomainService<unknown, PayrollException[]>(
    `${base}/v1/payroll-exceptions`,
    base,
    "payroll-exceptions-svc",
    identity,
    (d) =>
      bareArray<PayrollExceptionWire>(
        d,
        "payroll-exceptions-svc",
        "exception list",
      ).map(exceptionFromWire),
  );
}

/** domain.ReleaseBlockerSummary: GET /v1/payroll-exceptions/blockers/{run}. */
export type ReleaseBlockers = {
  payroll_run_id: string;
  total_exceptions: number;
  blocker_count: number;
  warning_count: number;
  can_release: boolean;
};

export async function getReleaseBlockers(
  runId: string,
  identity?: Identity,
): Promise<ApiResult<ReleaseBlockers>> {
  const base = payrollExceptionsUrl();
  return fetchDomainService<ReleaseBlockers, ReleaseBlockers>(
    `${base}/v1/payroll-exceptions/blockers/${encodeURIComponent(runId)}`,
    base,
    "payroll-exceptions-svc",
    identity,
    (d) => d,
  );
}

/** payroll-run-svc GET /v1/payroll/wfp/payment-readiness/{run_id}. Read-only. */
export type CloseGateBlocker = {
  code: string;
  detail: string;
  subject?: string;
};
export type PaymentReadiness = {
  payroll_run_id: string;
  run_status: string;
  promoted: boolean;
  run_ref?: {
    run_ref_id: string;
    acceptance_state: string;
    payroll_period_id: string;
    pay_date: string;
  };
  instructions?: {
    total: number;
    truncated: boolean;
    by_state: Record<string, number>;
    /** Banking attempt status as recorded. A handoff is not settlement. */
    banking_by_status: Record<string, number>;
    approvals_missing: number;
    /** Never summed across currencies. */
    by_currency: {
      currency: string;
      instruction_count: number;
      amount: string;
    }[];
  };
  close_gate?: {
    open: boolean;
    period_id: string;
    accepted_results: number;
    blockers: CloseGateBlocker[];
    warnings: CloseGateBlocker[];
  };
  close_gate_note?: string;
  note: string;
};

export async function getPaymentReadiness(
  runId: string,
  identity?: Identity,
): Promise<ApiResult<PaymentReadiness>> {
  const base = payrollRunUrl();
  return fetchDomainService<PaymentReadiness, PaymentReadiness>(
    `${base}/v1/payroll/wfp/payment-readiness/${encodeURIComponent(runId)}`,
    base,
    "payroll-run-svc",
    identity,
    (d) => d,
  );
}

// ── run audit trail and country coverage ──────────────────────────────────────

export type RunAuditEntry = {
  sequence: number;
  object_id: string;
  event_type: string;
  emitted_at?: string | null;
  recorded_at: string;
  actor_id?: string;
  correlation_id?: string;
  published: boolean;
};

export type RunAuditTrail = {
  payroll_run_id: string;
  entries: RunAuditEntry[];
  truncated: boolean;
  note: string;
};

export type CoverageEntry = {
  jurisdiction_id: string;
  manifest_count: number;
  effective_manifests: number;
  latest_version?: string;
  earliest_effective_from?: string;
  source_systems: string[];
  run_count: number;
  covered: boolean;
  status: string;
};

export type Coverage = {
  as_of: string;
  entries: CoverageEntry[];
  note: string;
};

/** GET /v1/payroll/runs/{id}/audit-trail */
export async function getRunAuditTrail(
  runId: string,
  identity?: Identity,
): Promise<ApiResult<RunAuditTrail>> {
  const base = payrollRunUrl();
  return fetchDomainService<RunAuditTrail, RunAuditTrail>(
    `${base}/v1/payroll/runs/${encodeURIComponent(runId)}/audit-trail`,
    base,
    "payroll-run-svc",
    identity,
    (d) => d,
  );
}

/** GET /v1/payroll/coverage */
/** GET /v1/payroll/engine: how this deployment splits orchestration from the calculation engine (D01, D03). */
export type EngineBoundary = {
  orchestration: { service: string; owns: string[] };
  calculation_engine: {
    service: string;
    mode: string;
    certified_declared: boolean;
    statutory_amounts: string;
    warning?: string;
  };
  reconciliation: { tolerance: string; exact: boolean; basis: string };
  approvals: {
    required_signers: number;
    calculation_digest_format: string;
    signing: string;
  };
  open_decisions: string[];
  note: string;
};

export async function getEngineBoundary(
  identity?: Identity,
): Promise<ApiResult<EngineBoundary>> {
  const base = payrollRunUrl();
  return fetchDomainService<EngineBoundary, EngineBoundary>(
    `${base}/v1/payroll/engine`,
    base,
    "payroll-run-svc",
    identity,
    (d) => d,
  );
}

export async function getCoverage(
  identity?: Identity,
): Promise<ApiResult<Coverage>> {
  const base = payrollRunUrl();
  return fetchDomainService<Coverage, Coverage>(
    `${base}/v1/payroll/coverage`,
    base,
    "payroll-run-svc",
    identity,
    (d) => d,
  );
}

// ── payment actions (WFP-07 payment instructions, WFP-02 results) ─────────────

/** payroll-run-svc source system id for this platform's own payroll. */
export const ZOIKO_SOURCE_SYSTEM = "zoiko-payroll";

export type RuleManifest = {
  manifest_id: string;
  jurisdiction_id: string;
  manifest_version: string;
  effective_from: string;
  effective_to?: string | null;
};

/** GET /v1/payroll/wfp/rule-manifests/resolve: 404 when none is effective. */
export async function resolveRuleManifest(
  jurisdiction: string,
  asOf: string,
  identity?: Identity,
): Promise<ApiResult<RuleManifest>> {
  const base = payrollRunUrl();
  const q = new URLSearchParams({
    source_system_id: ZOIKO_SOURCE_SYSTEM,
    jurisdiction_id: jurisdiction,
    as_of: asOf,
  });
  return fetchDomainService<RuleManifest, RuleManifest>(
    `${base}/v1/payroll/wfp/rule-manifests/resolve?${q}`,
    base,
    "payroll-run-svc",
    identity,
    (d) => d,
  );
}

/** POST /v1/payroll/wfp/results/from-run: promote a COMPLETED run to a WFP result. */
export async function promotePayrollRun(
  body: {
    payroll_run_id: string;
    payroll_period_id: string;
    rule_manifest_id: string;
  },
  identity: Identity,
): Promise<
  ApiResult<{
    run_ref: { run_ref_id: string; acceptance_state: string };
    result: { outcome: string };
  }>
> {
  const base = payrollRunUrl();
  return fetchDomainServicePost(
    `${base}/v1/payroll/wfp/results/from-run`,
    base,
    "payroll-run-svc",
    body,
    identity,
    (d) => d as never,
    30000,
  );
}

export type ResultWorker = {
  worker_id: string;
  net_pay: string;
  currency: string;
};

/** GET /v1/payroll/wfp/results/{run_ref_id}/workers */
export async function listResultWorkers(
  runRefId: string,
  identity?: Identity,
): Promise<ApiResult<ResultWorker[]>> {
  const base = payrollRunUrl();
  return fetchDomainService<{ workers: ResultWorker[] | null }, ResultWorker[]>(
    `${base}/v1/payroll/wfp/results/${encodeURIComponent(runRefId)}/workers`,
    base,
    "payroll-run-svc",
    identity,
    (d) => d.workers ?? [],
  );
}

export type PaymentInstruction = {
  instruction_id: string;
  instruction_type: string;
  worker_id?: string | null;
  amount: string;
  currency: string;
  value_date: string;
  state: string;
  fingerprint: string;
  required_signatures: number;
  signatures_collected: number;
  banking_status?: string | null;
  banking_error?: string | null;
  /** The payment id Banking returned; the key for settlement in payment-status-svc. */
  payment_id?: string | null;
  version: number;
  approvals?: { approver: string; invalidated_at?: string | null }[];
};

/**
 * GET /bnk07/payments/{payment_id} on payment-status-svc: where a payment stands
 * after the Banking hand-off. Settlement and finality belong to that service.
 */
export async function getPaymentSettlement(
  paymentId: string,
  identity?: Identity,
): Promise<ApiResult<SettlementView>> {
  const res = await apiGet<unknown>(
    "paymentStatus",
    `/bnk07/payments/${encodeURIComponent(paymentId)}`,
    { identity },
  );
  if (!res.ok) return res;
  return { ok: true, data: settlementFromWire(res.data) };
}

/** GET /v1/payroll/wfp/payment-instructions?run_ref_id= */
export async function listPaymentInstructions(
  runRefId: string,
  identity?: Identity,
): Promise<ApiResult<PaymentInstruction[]>> {
  const base = payrollRunUrl();
  return fetchDomainService<
    { data: PaymentInstruction[] | null },
    PaymentInstruction[]
  >(
    `${base}/v1/payroll/wfp/payment-instructions?run_ref_id=${encodeURIComponent(runRefId)}`,
    base,
    "payroll-run-svc",
    identity,
    (d) => d.data ?? [],
  );
}

/** POST /v1/payroll/wfp/payment-instructions: one NET_PAY instruction. */
export async function createNetPayInstruction(
  body: {
    run_ref_id: string;
    worker_id: string;
    payer_account_ref: string;
    value_date: string;
    idempotency_key: string;
  },
  identity: Identity,
): Promise<ApiResult<PaymentInstruction>> {
  const base = payrollRunUrl();
  return fetchDomainServicePost<PaymentInstruction, PaymentInstruction>(
    `${base}/v1/payroll/wfp/payment-instructions`,
    base,
    "payroll-run-svc",
    { ...body, instruction_type: "NET_PAY" },
    identity,
    (d) => d,
  );
}

function instructionCommand(
  id: string,
  verb: "validate" | "approve" | "submit",
  body: Record<string, unknown>,
  identity: Identity,
  timeoutMs?: number,
): Promise<ApiResult<PaymentInstruction>> {
  const base = payrollRunUrl();
  return fetchDomainServicePost<PaymentInstruction, PaymentInstruction>(
    `${base}/v1/payroll/wfp/payment-instructions/${encodeURIComponent(id)}/${verb}`,
    base,
    "payroll-run-svc",
    body,
    identity,
    (d) => d,
    timeoutMs,
  );
}

export const validateInstruction = (
  id: string,
  expectedVersion: number,
  identity: Identity,
) =>
  instructionCommand(
    id,
    "validate",
    { expected_version: expectedVersion },
    identity,
    15000,
  );

/** Approve the fingerprint that was read: a changed instruction is refused. */
export const approveInstruction = (
  id: string,
  fingerprint: string,
  identity: Identity,
) => instructionCommand(id, "approve", { fingerprint }, identity, 15000);

export const submitInstruction = (
  id: string,
  expectedVersion: number,
  identity: Identity,
) =>
  instructionCommand(
    id,
    "submit",
    { expected_version: expectedVersion },
    identity,
    30000,
  );

// ── reconciliation (WFP-08) ───────────────────────────────────────────────────

export type ReconRun = {
  recon_run_id: string;
  run_ref_id: string;
  outcome: "MATCHED" | "BREAK" | string;
  population_hash: string;
  assertions: {
    name: string;
    control: string;
    matched: boolean;
    /** Absolute tolerance applied (D03); "0.0000" is an exact comparison. */
    tolerance?: string;
    lines?: {
      key: string;
      expected: string;
      actual: string;
      matches: boolean;
      within_tolerance?: boolean;
      difference?: string;
    }[];
  }[];
  exception_count: number;
  executed_by: string;
  executed_at: string;
  certified_by?: string | null;
  certified_at?: string | null;
};

export type ReconException = {
  exception_id: string;
  run_ref_id: string;
  recon_run_id: string;
  code: string;
  subject_key: string;
  severity: string;
  amount?: string | null;
  detail: string;
  state: "OPEN" | "ASSIGNED" | "RESOLVED" | "WAIVED" | string;
  owner?: string | null;
  waiver_reason?: string | null;
  waiver_evidence_ref?: string | null;
  raised_by: string;
  created_at: string;
};

/** GET /v1/payroll/wfp/reconciliation/runs?run_ref_id= (bare array, newest last or first: sort on executed_at). */
export async function listReconRuns(
  runRefId: string,
  identity?: Identity,
): Promise<ApiResult<ReconRun[]>> {
  const base = payrollRunUrl();
  return fetchDomainService<ReconRun[] | null, ReconRun[]>(
    `${base}/v1/payroll/wfp/reconciliation/runs?run_ref_id=${encodeURIComponent(runRefId)}`,
    base,
    "payroll-run-svc",
    identity,
    (d) => d ?? [],
  );
}

/** GET /v1/payroll/wfp/reconciliation/exceptions?run_ref_id= */
export async function listReconExceptions(
  runRefId: string,
  identity?: Identity,
): Promise<ApiResult<ReconException[]>> {
  const base = payrollRunUrl();
  return fetchDomainService<ReconException[] | null, ReconException[]>(
    `${base}/v1/payroll/wfp/reconciliation/exceptions?run_ref_id=${encodeURIComponent(runRefId)}`,
    base,
    "payroll-run-svc",
    identity,
    (d) => d ?? [],
  );
}

function reconPost<T>(
  path: string,
  body: Record<string, unknown>,
  identity: Identity,
  timeoutMs?: number,
): Promise<ApiResult<T>> {
  const base = payrollRunUrl();
  return fetchDomainServicePost<T, T>(
    `${base}/v1/payroll/wfp/reconciliation${path}`,
    base,
    "payroll-run-svc",
    body,
    identity,
    (d) => d,
    timeoutMs,
  );
}

/** Compare the frozen population across accounting, liabilities, payments and Banking. */
export const executeReconciliation = (
  runRefId: string,
  reperform: boolean,
  identity: Identity,
) =>
  reconPost<{ run: ReconRun }>(
    "/runs",
    { run_ref_id: runRefId, reperform },
    identity,
    30000,
  );

/** Certify a MATCHED run; the service refuses the principal who executed it. */
export const certifyReconRun = (reconRunId: string, identity: Identity) =>
  reconPost<ReconRun>(
    `/runs/${encodeURIComponent(reconRunId)}/certify`,
    {},
    identity,
  );

export const assignReconException = (
  exceptionId: string,
  owner: string,
  identity: Identity,
) =>
  reconPost<ReconException>(
    `/exceptions/${encodeURIComponent(exceptionId)}/assign`,
    { owner },
    identity,
  );

/** Waive with a reason and evidence; the service refuses the principal who raised it. */
export const waiveReconException = (
  exceptionId: string,
  reason: string,
  evidenceRef: string,
  identity: Identity,
) =>
  reconPost<ReconException>(
    `/exceptions/${encodeURIComponent(exceptionId)}/waive`,
    { reason, evidence_ref: evidenceRef },
    identity,
  );

/** POST /v1/payroll-exceptions needs correlation_id. */
export async function raisePayrollException(
  body: {
    payroll_run_id: string;
    exception_code: string;
    severity: string;
    description: string;
    employee_id?: string;
  },
  identity: Identity,
): Promise<ApiResult<PayrollException>> {
  const base = payrollExceptionsUrl();
  return fetchDomainServicePost<PayrollExceptionWire, PayrollException>(
    `${base}/v1/payroll-exceptions`,
    base,
    "payroll-exceptions-svc",
    { ...body, correlation_id: crypto.randomUUID() },
    identity,
    exceptionFromWire,
  );
}

/**
 * POST /v1/payroll-exceptions/{id}/resolve or /waive. Notes are required;
 * 409 when already resolved; PAYROLL_EXCEPTION_RESOLVE / _WAIVE at the
 * employee's entity.
 */
export async function decidePayrollException(
  exceptionId: string,
  decision: "resolve" | "waive",
  resolutionNotes: string,
  identity: Identity,
  evidenceRef?: string,
): Promise<ApiResult<PayrollException>> {
  const base = payrollExceptionsUrl();
  return fetchDomainServicePost<PayrollExceptionWire, PayrollException>(
    `${base}/v1/payroll-exceptions/${encodeURIComponent(exceptionId)}/${decision}`,
    base,
    "payroll-exceptions-svc",
    {
      resolution_notes: resolutionNotes,
      ...(evidenceRef ? { evidence_ref: evidenceRef } : {}),
    },
    identity,
    exceptionFromWire,
  );
}

/** POST /v1/payroll-exceptions/{id}/assign: owner and deadline; moves it to IN_REVIEW. */
export async function assignPayrollException(
  exceptionId: string,
  assignee: string,
  dueAt: string,
  identity: Identity,
): Promise<ApiResult<PayrollException>> {
  const base = payrollExceptionsUrl();
  return fetchDomainServicePost<PayrollExceptionWire, PayrollException>(
    `${base}/v1/payroll-exceptions/${encodeURIComponent(exceptionId)}/assign`,
    base,
    "payroll-exceptions-svc",
    { assignee, ...(dueAt ? { due_at: dueAt } : {}) },
    identity,
    exceptionFromWire,
  );
}

// ─── 6. Compensation writes ──────────────────────────────────────────────────

/** domain.WageRevision: GET /v1/compensation/revisions/employee/{id} (bare array). */
export type WageRevision = {
  revision_id: string;
  employee_id: string;
  structure_id?: string | null;
  pay_type: string;
  amount: number;
  currency: string;
  effective_from: string;
  effective_to?: string | null;
  reason: string;
  revised_by: string;
  status: string;
  revision_type?: string;
  previous_amount?: number | null;
  created_at: string;
};

export const REVISION_TYPES = [
  "MERIT",
  "PROMOTION",
  "ADJUSTMENT",
  "COLA",
  "MARKET",
] as const;

export async function listWageHistory(
  employeeId: string,
  identity?: Identity,
): Promise<ApiResult<WageRevision[]>> {
  const base = compensationUrl();
  return fetchDomainService<unknown, WageRevision[]>(
    `${base}/v1/compensation/revisions/employee/${encodeURIComponent(employeeId)}`,
    base,
    "compensation-svc",
    identity,
    (d) => bareArray<WageRevision>(d, "compensation-svc", "wage history"),
  );
}

/**
 * POST /v1/compensation/revisions. pay_type is SALARY or HOURLY only. The
 * service authorizes WAGE_REVISE at the employee's own legal entity, supersedes
 * the previous active revision, and answers 409 concurrent_revision when two
 * revisions race.
 */
export async function reviseWage(
  body: {
    employee_id: string;
    pay_type: string;
    amount: number;
    currency: string;
    effective_from: string;
    reason: string;
    revision_type?: string;
    structure_id?: string;
  },
  identity: Identity,
): Promise<ApiResult<WageRevision>> {
  const base = compensationUrl();
  return fetchDomainServicePost<WageRevision, WageRevision>(
    `${base}/v1/compensation/revisions`,
    base,
    "compensation-svc",
    { ...body, correlation_id: crypto.randomUUID() },
    identity,
    (d) => d,
  );
}

export const BONUS_TYPES = [
  "PERFORMANCE",
  "ANNUAL",
  "SIGNING",
  "RETENTION",
] as const;

/** domain.BonusGrant. Status runs PENDING, APPROVED, PAID, CANCELLED. */
export type BonusGrant = {
  grant_id: string;
  employee_id: string;
  bonus_type: string;
  amount: number;
  currency: string;
  grant_date: string;
  status: string;
  approved_by?: string | null;
  payout_period?: string | null;
  notes?: string | null;
  created_at: string;
};

/** GET /v1/compensation/bonuses requires employee_id (400 without it). */
export async function listBonuses(
  employeeId: string,
  identity?: Identity,
): Promise<ApiResult<BonusGrant[]>> {
  const base = compensationUrl();
  return fetchDomainService<unknown, BonusGrant[]>(
    `${base}/v1/compensation/bonuses?employee_id=${encodeURIComponent(employeeId)}`,
    base,
    "compensation-svc",
    identity,
    (d) => bareArray<BonusGrant>(d, "compensation-svc", "bonus list"),
  );
}

export async function grantBonus(
  body: {
    employee_id: string;
    bonus_type: string;
    amount: number;
    currency: string;
    grant_date: string;
    notes?: string;
  },
  identity: Identity,
): Promise<ApiResult<BonusGrant>> {
  const base = compensationUrl();
  return fetchDomainServicePost<BonusGrant, BonusGrant>(
    `${base}/v1/compensation/bonuses`,
    base,
    "compensation-svc",
    { ...body, correlation_id: crypto.randomUUID() },
    identity,
    (d) => d,
  );
}

/** POST /v1/compensation/bonuses/{id}/approve; 409 invalid_status unless PENDING. */
export async function approveBonus(
  grantId: string,
  confirmationNote: string,
  identity: Identity,
): Promise<ApiResult<BonusGrant>> {
  const base = compensationUrl();
  return fetchDomainServicePost<BonusGrant, BonusGrant>(
    `${base}/v1/compensation/bonuses/${encodeURIComponent(grantId)}/approve`,
    base,
    "compensation-svc",
    confirmationNote ? { confirmation_note: confirmationNote } : {},
    identity,
    (d) => d,
  );
}

// ─── 7. Benefits writes ──────────────────────────────────────────────────────

export const COVERAGE_LEVELS = [
  "EMPLOYEE_ONLY",
  "EMPLOYEE_PLUS_SPOUSE",
  "EMPLOYEE_PLUS_FAMILY",
] as const;
export const PLAN_TYPES = [
  "HEALTH_INSURANCE",
  "DENTAL",
  "VISION",
  "RETIREMENT_401K",
  "HSA",
  "LIFE_INSURANCE",
] as const;

/** domain.BenefitElection. Status ACTIVE or CANCELLED. */
export type BenefitElection = {
  election_id: string;
  employee_id: string;
  plan_id: string;
  coverage_level: string;
  employee_contribution_amount: number;
  employer_contribution_amount: number;
  effective_from: string;
  effective_to?: string | null;
  status: string;
  created_at: string;
};

/** domain.DeductionSummary: what payroll will take for one employee. */
export type DeductionSummary = {
  employee_id: string;
  pre_tax_deduction_total: number;
  post_tax_deduction_total: number;
  employer_contribution_total: number;
  currency: string;
  elections_count: number;
};

export async function listEmployeeElections(
  employeeId: string,
  identity?: Identity,
): Promise<ApiResult<BenefitElection[]>> {
  const base = benefitsUrl();
  return fetchDomainService<unknown, BenefitElection[]>(
    `${base}/v1/benefits/elections/employee/${encodeURIComponent(employeeId)}`,
    base,
    "benefits-svc",
    identity,
    (d) => bareArray<BenefitElection>(d, "benefits-svc", "election list"),
  );
}

export async function getDeductionSummary(
  employeeId: string,
  identity?: Identity,
): Promise<ApiResult<DeductionSummary>> {
  const base = benefitsUrl();
  return fetchDomainService<DeductionSummary, DeductionSummary>(
    `${base}/v1/benefits/deductions/employee/${encodeURIComponent(employeeId)}`,
    base,
    "benefits-svc",
    identity,
    (d) => d,
  );
}

/** POST /v1/benefits/plans: PRE_TAX or POST_TAX treatment, BENEFITS_CREATE at the entity. */
export async function createBenefitPlan(
  body: {
    name: string;
    plan_type: string;
    provider_name: string;
    deduction_tax_treatment: string;
    currency: string;
    employer_contribution_pct?: number;
    employee_contribution_amount?: number;
  },
  identity: Identity,
): Promise<ApiResult<BenefitPlan>> {
  const base = benefitsUrl();
  return fetchDomainServicePost<BenefitPlan, BenefitPlan>(
    `${base}/v1/benefits/plans`,
    base,
    "benefits-svc",
    {
      ...body,
      legal_entity_id: identity.legalEntityId,
      correlation_id: crypto.randomUUID(),
    },
    identity,
    (d) => d,
  );
}

/** POST /v1/benefits/elections: enrol an employee in a plan. */
export async function enrollBenefit(
  body: {
    employee_id: string;
    plan_id: string;
    coverage_level: string;
    effective_from: string;
    employee_contribution_amount?: number;
  },
  identity: Identity,
): Promise<ApiResult<BenefitElection>> {
  const base = benefitsUrl();
  return fetchDomainServicePost<BenefitElection, BenefitElection>(
    `${base}/v1/benefits/elections`,
    base,
    "benefits-svc",
    { ...body, correlation_id: crypto.randomUUID() },
    identity,
    (d) => d,
  );
}

/** POST /v1/benefits/elections/{id}/cancel; 409 already_cancelled. */
export async function cancelElection(
  electionId: string,
  identity: Identity,
): Promise<ApiResult<BenefitElection>> {
  const base = benefitsUrl();
  return fetchDomainServicePost<BenefitElection, BenefitElection>(
    `${base}/v1/benefits/elections/${encodeURIComponent(electionId)}/cancel`,
    base,
    "benefits-svc",
    {},
    identity,
    (d) => d,
  );
}

// ─── Shared Fetch Helper with Fallback ────────────────────────────────────────

/**
 * GET a JSON resource from a domain service and report what actually happened.
 *
 * This replaces `fetchServiceWithFallback`, which substituted hardcoded sample
 * data and reported it as `{ ok: true }`. It did so in three cases — a non-OK
 * status, a thrown request, AND **a successful response whose list was empty** —
 * and that last one is the dangerous one: a healthy service with no records
 * displayed invented rows indistinguishable from real ones. There was no way for a
 * caller, or a reader of the page, to tell.
 *
 * It also made the panels' own error handling unreachable. Every consumer of these
 * functions already branches on `!res.ok` to render a "service unavailable" state;
 * because the helper never returned `ok: false`, that branch was dead code. Failing
 * honestly is what makes it live again.
 *
 * An empty list is now an empty list. An unreachable service is an error.
 */
async function fetchDomainService<TRaw, TOut>(
  urlStr: string,
  base: string,
  serviceName: string,
  identity: Identity | undefined,
  transform: (raw: TRaw) => TOut,
): Promise<ApiResult<TOut>> {
  const correlationId = crypto.randomUUID();
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Correlation-ID": correlationId,
  };
  if (identity?.tenantId) headers["X-Tenant-Id"] = identity.tenantId;
  if (identity?.principalId) headers["X-Principal-Id"] = identity.principalId;
  if (identity?.legalEntityId)
    headers["X-Legal-Entity-Id"] = identity.legalEntityId;

  let res: Response;
  try {
    res = await fetch(urlStr, { headers, signal: AbortSignal.timeout(3000) });
  } catch (cause) {
    const isTimeout =
      cause instanceof DOMException && cause.name === "TimeoutError";
    return {
      ok: false,
      error: {
        kind: isTimeout ? "timeout" : "unreachable",
        message: isTimeout
          ? `${serviceName} did not respond within 3000ms`
          : `${serviceName} is unreachable at ${base}`,
      },
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      error: {
        kind: "http",
        status: res.status,
        message: `${serviceName} returned ${res.status} for ${urlStr.slice(base.length)}`,
      },
    };
  }

  try {
    return { ok: true, data: transform((await res.json()) as TRaw) };
  } catch {
    return {
      ok: false,
      error: {
        kind: "malformed",
        message: `${serviceName} returned a non-JSON body`,
      },
    };
  }
}

/** The purpose the payroll services record for a write made from the console. */
const PAYROLL_WRITE_PURPOSE = "payroll.run.processing";

async function fetchDomainServicePost<TRaw, TOut>(
  urlStr: string,
  base: string,
  serviceName: string,
  body: unknown,
  identity: Identity | undefined,
  transform: (raw: TRaw) => TOut,
  timeoutMs?: number,
): Promise<ApiResult<TOut>> {
  // Every payroll write is a material state change, so it carries the full
  // request envelope (request id, source channel, idempotency key, legal
  // entity and purpose). The services refuse a write without it.
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    ...envelopeHeaders({
      identity,
      purposeContext: PAYROLL_WRITE_PURPOSE,
      materialWrite: true,
    }),
  };

  let res: Response;
  try {
    res = await fetch(urlStr, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs ?? WRITE_TIMEOUT_MS),
    });
  } catch (cause) {
    const isTimeout =
      cause instanceof DOMException && cause.name === "TimeoutError";
    return {
      ok: false,
      error: {
        kind: isTimeout ? "timeout" : "unreachable",
        message: isTimeout
          ? `${serviceName} did not confirm in time; the change may still have been applied, so refresh before retrying`
          : `${serviceName} is unreachable at ${base}`,
      },
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      error: {
        kind: "http",
        status: res.status,
        message: await serviceErrorMessage(
          res,
          serviceName,
          urlStr.slice(base.length),
        ),
      },
    };
  }

  try {
    return { ok: true, data: transform((await res.json()) as TRaw) };
  } catch {
    return {
      ok: false,
      error: {
        kind: "malformed",
        message: `${serviceName} returned a non-JSON body`,
      },
    };
  }
}

/** The service's own {error, detail} when it sent one, else the status line. */
async function serviceErrorMessage(
  res: Response,
  serviceName: string,
  path: string,
): Promise<string> {
  const fallback = `${serviceName} returned ${res.status} for ${path}`;
  try {
    const b = (await res.json()) as {
      error?: string;
      detail?: string;
      message?: string;
      // payroll-run-svc: {error_code, error_message}; a rejected result also
      // carries result.rejection_reasons.
      error_code?: string;
      error_message?: string;
      result?: { rejection_reasons?: { code: string; detail?: string }[] };
    };
    const reasons = (b.result?.rejection_reasons ?? [])
      .map((r) => (r.detail ? `${r.code} (${r.detail})` : r.code))
      .join("; ");
    const text = [
      b.error ?? b.error_code,
      b.detail ?? b.message ?? b.error_message,
      reasons,
    ]
      .filter(Boolean)
      .join(": ");
    return text ? `${serviceName}: ${text} (${res.status})` : fallback;
  } catch {
    return fallback;
  }
}
