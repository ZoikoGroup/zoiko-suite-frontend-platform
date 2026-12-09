// Server-side API clients for Payroll domain microservices:
// - payroll-run-svc (8110)
// - compensation-svc (8111)
// - benefits-svc (8112)
// - payroll-tax-svc (8113)
// - payroll-exceptions-svc (8114)

import { type ApiResult, type Identity } from "./client";
import { serviceUrl } from "./config";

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

// ─── 1. Payroll Runs ─────────────────────────────────────────────────────────

export type PayrollRunStatus = "DRAFT" | "CALCULATING" | "CALCULATED" | "APPROVED" | "FINALIZED" | "CANCELLED";

export type PayrollRun = {
  payroll_run_id: string;
  tenant_id: string;
  legal_entity_id: string;
  pay_period_code: string;
  period_start_date: string;
  period_end_date: string;
  payment_date: string;
  status: PayrollRunStatus;
  total_gross_pay: number;
  total_net_pay: number;
  total_tax_deductions: number;
  total_employee_count: number;
  created_by: string;
  created_at: string;
  updated_at: string;
};

/** domain.PayrollRun as payroll-run-svc sends it (GET /v1/payroll/runs). */
type PayrollRunWire = {
  run_id: string;
  tenant_id: string;
  legal_entity_id: string;
  run_number: string;
  pay_period_start: string;
  pay_period_end: string;
  pay_date: string;
  status: PayrollRunStatus;
  total_gross_pay: number;
  total_net_pay: number;
  total_tax_deductions: number;
  employee_count: number;
  created_at: string;
  updated_at: string;
};

function fromWire(r: PayrollRunWire): PayrollRun {
  return {
    payroll_run_id: r.run_id,
    tenant_id: r.tenant_id,
    legal_entity_id: r.legal_entity_id,
    pay_period_code: r.run_number,
    period_start_date: r.pay_period_start,
    period_end_date: r.pay_period_end,
    payment_date: r.pay_date,
    status: r.status,
    total_gross_pay: r.total_gross_pay,
    total_net_pay: r.total_net_pay,
    total_tax_deductions: r.total_tax_deductions,
    total_employee_count: r.employee_count,
    // The service does not record a creator on the run.
    created_by: "",
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

/**
 * List payroll runs for the caller's legal entity.
 *
 * The route is /v1/payroll/runs and the body is a bare array of
 * domain.PayrollRun. This used to call /v1/payroll-runs (404) and read a
 * {payroll_runs} wrapper the service never sends. legal_entity_id is passed so
 * the service checks the caller's run-view grant on that entity.
 */
export async function listPayrollRuns(identity?: Identity): Promise<ApiResult<PayrollRun[]>> {
  const base = payrollRunUrl();
  const query = identity?.legalEntityId ? `?legal_entity_id=${encodeURIComponent(identity.legalEntityId)}` : "";
  const url = `${base}/v1/payroll/runs${query}`;
  return fetchDomainService<PayrollRunWire[], PayrollRun[]>(
    url,
    base,
    "payroll-run-svc",
    identity,
    (d) => {
      if (!Array.isArray(d)) throw new Error("payroll-run-svc returned a non-array run list");
      return d.map(fromWire);
    },
  );
}

// ─── 2. Compensation Structures ──────────────────────────────────────────────

export type WageType = "SALARY" | "HOURLY" | "COMMISSION" | "PIECE_RATE";

export type CompensationStructure = {
  structure_id: string;
  tenant_id: string;
  legal_entity_id: string;
  title: string;
  wage_type: WageType;
  base_pay: number;
  currency: string;
  pay_frequency: string;
  effective_from: string;
  created_at: string;
};

type CompStructuresResponse = { structures: CompensationStructure[]; total: number };

export async function listCompensationStructures(identity?: Identity): Promise<ApiResult<CompensationStructure[]>> {
  const base = compensationUrl();
  const url = `${base}/v1/compensation/structures`;
  return fetchDomainService<CompStructuresResponse, CompensationStructure[]>(
    url,
    base,
    "compensation-svc",
    identity,
    (d) => d.structures ?? [],
  );
}

// ─── 3. Benefits Plans ───────────────────────────────────────────────────────

export type BenefitPlan = {
  plan_id: string;
  tenant_id: string;
  legal_entity_id: string;
  name: string;
  benefit_type: string;
  provider_name: string;
  employer_contribution_percent: number;
  currency: string;
  status: string;
  created_at: string;
};

type BenefitPlansResponse = { plans: BenefitPlan[]; total: number };

export async function listBenefitPlans(identity?: Identity): Promise<ApiResult<BenefitPlan[]>> {
  const base = benefitsUrl();
  const url = `${base}/v1/benefits/plans`;
  return fetchDomainService<BenefitPlansResponse, BenefitPlan[]>(
    url,
    base,
    "benefits-svc",
    identity,
    (d) => d.plans ?? [],
  );
}

// ─── 4. Payroll Tax Profiles ──────────────────────────────────────────────────

export type TaxProfile = {
  profile_id: string;
  tenant_id: string;
  legal_entity_id: string;
  jurisdiction_id: string;
  tax_identifier: string;
  filing_status: string;
  withholding_allowances: number;
  additional_withholding_amount: number;
  currency: string;
  status: string;
  created_at: string;
};

type TaxProfilesResponse = { profiles: TaxProfile[]; total: number };

export async function listPayrollTaxProfiles(identity?: Identity): Promise<ApiResult<TaxProfile[]>> {
  const base = payrollTaxUrl();
  const url = `${base}/v1/payroll-tax/profiles`;
  return fetchDomainService<TaxProfilesResponse, TaxProfile[]>(
    url,
    base,
    "payroll-tax-svc",
    identity,
    (d) => d.profiles ?? [],
  );
}

// ─── 5. Payroll Exceptions ────────────────────────────────────────────────────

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
  /** Set once the exception is RESOLVED or WAIVED. */
  resolved_at?: string | null;
  resolved_by?: string | null;
  resolution_notes?: string | null;
};

/**
 * domain.PayrollException as payroll-exceptions-svc sends it. The service
 * returns a BARE ARRAY from GET /v1/payroll-exceptions and names the type
 * `exception_code`, so both are mapped here rather than assumed at the call
 * site — reading a `{exceptions}` wrapper from a bare array silently produced
 * an empty list no matter how many exceptions were open.
 */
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
};

export async function listPayrollExceptions(identity?: Identity): Promise<ApiResult<PayrollException[]>> {
  const base = payrollExceptionsUrl();
  const url = `${base}/v1/payroll-exceptions`;
  return fetchDomainService<PayrollExceptionWire[], PayrollException[]>(
    url,
    base,
    "payroll-exceptions-svc",
    identity,
    (d) => {
      if (!Array.isArray(d)) throw new Error("payroll-exceptions-svc returned a non-array exception list");
      return d.map((e) => ({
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
      }));
    },
  );
}

// ─── POST Operations ─────────────────────────────────────────────────────────

export async function initiatePayrollRun(
  body: {
    pay_period_start: string;
    pay_period_end: string;
    pay_date: string;
    is_shadow_run?: boolean;
  },
  identity?: Identity,
): Promise<ApiResult<PayrollRun>> {
  const base = payrollRunUrl();
  const url = `${base}/v1/payroll/runs`;
  return fetchDomainServicePost<{ payroll_run: PayrollRun }, PayrollRun>(
    url,
    base,
    "payroll-run-svc",
    body,
    identity,
    (d) => d.payroll_run,
  );
}

export async function createCompensationStructure(
  body: {
    name: string;
    pay_type: string;
    min_amount: number;
    max_amount: number;
    currency: string;
  },
  identity?: Identity,
): Promise<ApiResult<CompensationStructure>> {
  const base = compensationUrl();
  const url = `${base}/v1/compensation/structures`;
  return fetchDomainServicePost<{ structure: CompensationStructure }, CompensationStructure>(
    url,
    base,
    "compensation-svc",
    body,
    identity,
    (d) => d.structure,
  );
}

export async function raisePayrollException(
  body: {
    payroll_run_id: string;
    exception_code: string;
    severity: string;
    description: string;
    employee_id?: string;
  },
  identity?: Identity,
): Promise<ApiResult<PayrollException>> {
  const base = payrollExceptionsUrl();
  const url = `${base}/v1/payroll-exceptions`;
  return fetchDomainServicePost<{ exception: PayrollException }, PayrollException>(
    url,
    base,
    "payroll-exceptions-svc",
    body,
    identity,
    (d) => d.exception,
  );
}

/**
 * Resolve or waive a payroll exception (POST /v1/payroll-exceptions/{id}/resolve
 * or /waive). The service requires resolution notes, checks
 * PAYROLL_EXCEPTION_RESOLVE / _WAIVE at the employee's entity, answers 409 when
 * the exception is already resolved, and returns the exception itself.
 */
export async function decidePayrollException(
  exceptionId: string,
  decision: "resolve" | "waive",
  resolutionNotes: string,
  identity: Identity,
): Promise<ApiResult<PayrollException>> {
  const base = payrollExceptionsUrl();
  return fetchDomainServicePost<PayrollExceptionWire, PayrollException>(
    `${base}/v1/payroll-exceptions/${encodeURIComponent(exceptionId)}/${decision}`,
    base,
    "payroll-exceptions-svc",
    { resolution_notes: resolutionNotes },
    identity,
    (e) => ({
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
    }),
  );
}

// ─── Convenience aliases for the service-inputs POST handler ─────────────────

/** Create (initiate) a payroll run — maps service-inputs payload to the svc contract. */
export async function createPayrollRun(
  body: {
    pay_period_code?: string;
    period_start_date: string;
    period_end_date: string;
    payment_date: string;
    total_employee_count?: number;
    total_gross_pay?: number;
    total_net_pay?: number;
    total_tax_deductions?: number;
    status?: string;
  },
  identity?: Identity,
): Promise<ApiResult<PayrollRun>> {
  return fetchDomainServicePost<{ payroll_run: PayrollRun }, PayrollRun>(
    `${payrollRunUrl()}/v1/payroll-runs`,
    payrollRunUrl(),
    "payroll-run-svc",
    body,
    identity,
    (d) => d.payroll_run,
  );
}

/** Enroll a new benefit plan. */
export async function createBenefitPlan(
  body: {
    name: string;
    type?: string;
    provider?: string;
    employer_contribution_pct?: number;
    enrolled_count?: number;
  },
  identity?: Identity,
): Promise<ApiResult<BenefitPlan>> {
  return fetchDomainServicePost<{ plan: BenefitPlan }, BenefitPlan>(
    `${benefitsUrl()}/v1/benefits/plans`,
    benefitsUrl(),
    "benefits-svc",
    body,
    identity,
    (d) => d.plan,
  );
}

/** Raise a payroll exception — direct alias with service-inputs field names. */
export async function createPayrollException(
  body: {
    employee_id: string;
    type?: string;
    severity: string;
    period?: string;
    description: string;
    status?: string;
  },
  identity?: Identity,
): Promise<ApiResult<PayrollException>> {
  return fetchDomainServicePost<{ exception: PayrollException }, PayrollException>(
    `${payrollExceptionsUrl()}/v1/payroll-exceptions`,
    payrollExceptionsUrl(),
    "payroll-exceptions-svc",
    body,
    identity,
    (d) => d.exception,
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
  if (identity?.legalEntityId) headers["X-Legal-Entity-Id"] = identity.legalEntityId;

  let res: Response;
  try {
    res = await fetch(urlStr, { headers, signal: AbortSignal.timeout(3000) });
  } catch (cause) {
    const isTimeout = cause instanceof DOMException && cause.name === "TimeoutError";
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
      error: { kind: "malformed", message: `${serviceName} returned a non-JSON body` },
    };
  }
}

async function fetchDomainServicePost<TRaw, TOut>(
  urlStr: string,
  base: string,
  serviceName: string,
  body: unknown,
  identity: Identity | undefined,
  transform: (raw: TRaw) => TOut,
): Promise<ApiResult<TOut>> {
  const correlationId = crypto.randomUUID();
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    "X-Correlation-ID": correlationId,
  };
  if (identity?.tenantId) headers["X-Tenant-Id"] = identity.tenantId;
  if (identity?.principalId) headers["X-Principal-Id"] = identity.principalId;
  if (identity?.legalEntityId) headers["X-Legal-Entity-Id"] = identity.legalEntityId;

  let res: Response;
  try {
    res = await fetch(urlStr, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(Number(process.env.ZOIKO_API_TIMEOUT_MS ?? 1200)),
    });
  } catch (cause) {
    const isTimeout = cause instanceof DOMException && cause.name === "TimeoutError";
    return {
      ok: false,
      error: {
        kind: isTimeout ? "timeout" : "unreachable",
        message: isTimeout
          ? `${serviceName} timed out`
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
      error: { kind: "malformed", message: `${serviceName} returned a non-JSON body` },
    };
  }
}
