import {
  apiGet,
  apiPost,
  apiPut,
  type ApiResult,
  type Identity,
} from "./client";

// ─── 1. Employee Master ──────────────────────────────────────────────────────

export type Employee = {
  employee_id: string;
  tenant_id?: string;
  legal_entity_id?: string;
  first_name: string;
  last_name: string;
  email: string;
  employment_type?: string;
  worker_type?: string;
  status: string;
  hire_date: string;
  job_title?: string;
  department_id?: string;
  created_at?: string;
};

type EmployeesResponse = { employees?: Employee[]; total?: number };

export async function listEmployees(
  identity?: Identity,
): Promise<ApiResult<Employee[]>> {
  // employee-master-svc scopes the list by legal entity and answers 400
  // missing_fields without it, which the employee panel used to show as an
  // empty register.
  const res = await apiGet<EmployeesResponse | Employee[]>(
    "employeeMaster",
    "/v1/employees",
    {
      identity,
      query: { legal_entity_id: identity?.legalEntityId },
    },
  );
  if (!res.ok) return res;
  const list = Array.isArray(res.data) ? res.data : (res.data.employees ?? []);
  return { ok: true, data: list };
}

export async function getEmployee(
  employeeId: string,
  identity?: Identity,
): Promise<ApiResult<Employee>> {
  const res = await apiGet<{ employee?: Employee } | Employee>(
    "employeeMaster",
    `/v1/employees/${employeeId}`,
    { identity },
  );
  if (!res.ok) return res;
  const emp =
    (res.data as { employee?: Employee }).employee ?? (res.data as Employee);
  return { ok: true, data: emp };
}

export async function createEmployee(
  body: {
    first_name: string;
    last_name: string;
    email: string;
    worker_type: string;
    hire_date: string;
    job_title?: string;
    department_id?: string;
  },
  identity?: Identity,
): Promise<ApiResult<Employee>> {
  const res = await apiPost<{ employee?: Employee } | Employee>(
    "employeeMaster",
    "/v1/employees",
    body,
    { identity },
  );
  if (!res.ok) return res;
  const emp =
    (res.data as { employee?: Employee }).employee ?? (res.data as Employee);
  return { ok: true, data: emp };
}

// ─── 2. Leave & Absence ──────────────────────────────────────────────────────

export type LeaveRequest = {
  request_id: string;
  tenant_id?: string;
  employee_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  days_requested?: number;
  total_hours?: number;
  status: string;
  reason?: string;
  created_at?: string;
};

type LeaveRequestsResponse = { requests?: LeaveRequest[]; total?: number };

export async function listLeaveRequests(
  identity?: Identity,
): Promise<ApiResult<LeaveRequest[]>> {
  const res = await apiGet<LeaveRequestsResponse | LeaveRequest[]>(
    "leaveAbsence",
    "/v1/leave/requests",
    { identity },
  );
  if (!res.ok) return res;
  const list = Array.isArray(res.data) ? res.data : (res.data.requests ?? []);
  return { ok: true, data: list };
}

export async function submitLeaveRequest(
  body: {
    employee_id: string;
    leave_type_id: string;
    start_date: string;
    end_date: string;
    total_hours: number;
    reason?: string;
  },
  identity?: Identity,
): Promise<ApiResult<LeaveRequest>> {
  const res = await apiPost<{ request?: LeaveRequest } | LeaveRequest>(
    "leaveAbsence",
    "/v1/leave/requests",
    body,
    { identity },
  );
  if (!res.ok) return res;
  const req =
    (res.data as { request?: LeaveRequest }).request ??
    (res.data as LeaveRequest);
  return { ok: true, data: req };
}

// ─── 3. Org Structure ────────────────────────────────────────────────────────

export type Department = {
  department_id: string;
  tenant_id?: string;
  legal_entity_id?: string;
  code: string;
  name: string;
  manager_id?: string;
  created_at?: string;
};

type DepartmentsResponse = { departments?: Department[]; total?: number };

export async function listDepartments(
  identity?: Identity,
): Promise<ApiResult<Department[]>> {
  const res = await apiGet<DepartmentsResponse | Department[]>(
    "orgStructure",
    "/v1/org/departments",
    { identity },
  );
  if (!res.ok) return res;
  const list = Array.isArray(res.data)
    ? res.data
    : (res.data.departments ?? []);
  return { ok: true, data: list };
}

export async function createDepartment(
  body: {
    code: string;
    name: string;
    manager_id?: string;
    legal_entity_id?: string;
  },
  identity?: Identity,
): Promise<ApiResult<Department>> {
  const res = await apiPost<{ department?: Department } | Department>(
    "orgStructure",
    "/v1/org/departments",
    body,
    { identity },
  );
  if (!res.ok) return res;
  const dep =
    (res.data as { department?: Department }).department ??
    (res.data as Department);
  return { ok: true, data: dep };
}

// ─── 4. Performance Reviews ──────────────────────────────────────────────────
// performance-review-svc: /v1/review-cycles (OPEN → CLOSED) and
// /v1/review-records (DRAFT → SUBMITTED → COMPLETED). Lists are bare arrays.

export type ReviewCycle = {
  cycle_id: string;
  legal_entity_id?: string;
  cycle_name: string;
  period_start: string;
  period_end: string;
  status: "OPEN" | "CLOSED";
  created_at?: string;
  closed_at?: string | null;
};

export type ReviewRecord = {
  review_id: string;
  cycle_id: string;
  employee_id: string;
  reviewer_principal_id?: string;
  rating?: number | null;
  comments?: string;
  status: "DRAFT" | "SUBMITTED" | "COMPLETED";
  created_at?: string;
  submitted_at?: string | null;
  completed_at?: string | null;
};

function asList<T>(
  data: T[] | Record<string, unknown> | null | undefined,
  key: string,
): T[] {
  if (Array.isArray(data)) return data;
  const inner = data?.[key];
  return Array.isArray(inner) ? (inner as T[]) : [];
}

export async function listReviewCycles(
  identity?: Identity,
): Promise<ApiResult<ReviewCycle[]>> {
  const res = await apiGet<ReviewCycle[] | { cycles?: ReviewCycle[] }>(
    "performanceReview",
    "/v1/review-cycles",
    {
      identity,
      query: { legal_entity_id: identity?.legalEntityId },
    },
  );
  if (!res.ok) return res;
  return { ok: true, data: asList(res.data, "cycles") };
}

export async function createReviewCycle(
  body: {
    cycle_name: string;
    period_start: string;
    period_end: string;
    legal_entity_id: string;
  },
  identity?: Identity,
): Promise<ApiResult<ReviewCycle>> {
  return apiPost<ReviewCycle>(
    "performanceReview",
    "/v1/review-cycles",
    { ...body, correlation_id: crypto.randomUUID() },
    { identity },
  );
}

export async function closeReviewCycle(
  cycleId: string,
  identity?: Identity,
): Promise<ApiResult<unknown>> {
  return apiPost<unknown>(
    "performanceReview",
    `/v1/review-cycles/${encodeURIComponent(cycleId)}/close`,
    {},
    { identity },
  );
}

export async function listReviews(
  identity?: Identity,
): Promise<ApiResult<ReviewRecord[]>> {
  const res = await apiGet<ReviewRecord[] | { reviews?: ReviewRecord[] }>(
    "performanceReview",
    "/v1/review-records",
    {
      identity,
      query: { legal_entity_id: identity?.legalEntityId },
    },
  );
  if (!res.ok) return res;
  return { ok: true, data: asList(res.data, "reviews") };
}

export async function createReview(
  body: {
    legal_entity_id: string;
    cycle_id: string;
    employee_id: string;
    reviewer_principal_id: string;
  },
  identity?: Identity,
): Promise<ApiResult<ReviewRecord>> {
  return apiPost<ReviewRecord>(
    "performanceReview",
    "/v1/review-records",
    { ...body, correlation_id: crypto.randomUUID() },
    { identity },
  );
}

export async function submitReviewFeedback(
  reviewId: string,
  body: { rating: number; comments: string },
  identity?: Identity,
): Promise<ApiResult<ReviewRecord>> {
  return apiPost<ReviewRecord>(
    "performanceReview",
    `/v1/review-records/${encodeURIComponent(reviewId)}/submit`,
    body,
    { identity },
  );
}

export async function completeReview(
  reviewId: string,
  identity?: Identity,
): Promise<ApiResult<ReviewRecord>> {
  return apiPost<ReviewRecord>(
    "performanceReview",
    `/v1/review-records/${encodeURIComponent(reviewId)}/complete`,
    {},
    { identity },
  );
}

// ─── 5. Workforce Compliance ─────────────────────────────────────────────────
// workforce-compliance-svc: /v1/compliance/{work-auth,visas,hours,alerts}.
// Alerts are raised by the service itself (visa flagging, hour breaches); there is no
// create-alert route. work-auth and visas are read per employee (latest record).

export type ComplianceAlert = {
  alert_id: string;
  legal_entity_id?: string;
  employee_id: string;
  /** VISA_EXPIRATION, HOUR_LIMIT_BREACH, I9_VERIFICATION_REQUIRED, … */
  category: string;
  severity: "INFO" | "WARNING" | "CRITICAL" | string;
  message: string;
  is_resolved: boolean;
  resolved_by?: string | null;
  resolved_at?: string | null;
  created_at: string;
};

export type VerificationStatus =
  "PENDING" | "VERIFIED" | "EXPIRED" | "REJECTED";

export type WorkAuthorization = {
  auth_id: string;
  employee_id: string;
  legal_entity_id?: string;
  document_type: string;
  document_number: string;
  issue_date: string;
  expiry_date?: string | null;
  status: VerificationStatus;
  verified_by?: string | null;
  verified_at?: string | null;
  effective_from: string;
  created_at?: string;
};

export type VisaRecord = {
  visa_id: string;
  employee_id: string;
  legal_entity_id?: string;
  visa_type: string;
  issuing_country: string;
  expiration_date: string;
  grace_period_days: number;
  status: VerificationStatus;
  flagged_for_expiry: boolean;
  created_at?: string;
};

export type WorkingHourLog = {
  log_id: string;
  employee_id: string;
  work_date: string;
  hours_worked: number;
  overtime_hours: number;
  weekly_accumulated: number;
  is_breached: boolean;
  max_allowed_hours: number;
};

export async function listWorkforceAlerts(
  identity?: Identity,
): Promise<ApiResult<ComplianceAlert[]>> {
  const res = await apiGet<ComplianceAlert[] | { alerts?: ComplianceAlert[] }>(
    "workforceCompliance",
    "/v1/compliance/alerts",
    { identity, query: { legal_entity_id: identity?.legalEntityId } },
  );
  if (!res.ok) return res;
  return {
    ok: true,
    data: Array.isArray(res.data) ? res.data : (res.data.alerts ?? []),
  };
}

export async function resolveWorkforceAlert(
  alertId: string,
  identity?: Identity,
): Promise<ApiResult<unknown>> {
  return apiPost<unknown>(
    "workforceCompliance",
    `/v1/compliance/alerts/${encodeURIComponent(alertId)}/resolve`,
    {},
    { identity },
  );
}

/** `data: null` when the employee has no record yet (404). */
async function latestFor<T>(
  path: string,
  employeeId: string,
  identity?: Identity,
): Promise<ApiResult<T | null>> {
  const res = await apiGet<T>(
    "workforceCompliance",
    `${path}/employee/${encodeURIComponent(employeeId)}`,
    { identity },
  );
  if (res.ok) return res;
  if (res.error.status === 404) return { ok: true, data: null };
  return res;
}

export function getWorkAuthorization(employeeId: string, identity?: Identity) {
  return latestFor<WorkAuthorization>(
    "/v1/compliance/work-auth",
    employeeId,
    identity,
  );
}

export function getVisaRecord(employeeId: string, identity?: Identity) {
  return latestFor<VisaRecord>("/v1/compliance/visas", employeeId, identity);
}

export async function recordWorkAuthorization(
  body: {
    legal_entity_id: string;
    employee_id: string;
    document_type: string;
    document_number: string;
    issue_date: string;
    expiry_date?: string;
    effective_from: string;
  },
  identity?: Identity,
): Promise<ApiResult<WorkAuthorization>> {
  return apiPost<WorkAuthorization>(
    "workforceCompliance",
    "/v1/compliance/work-auth",
    { ...body, correlation_id: crypto.randomUUID() },
    { identity },
  );
}

export async function verifyWorkAuthorization(
  authId: string,
  identity?: Identity,
): Promise<ApiResult<WorkAuthorization>> {
  return apiPost<WorkAuthorization>(
    "workforceCompliance",
    `/v1/compliance/work-auth/${encodeURIComponent(authId)}/verify`,
    {},
    { identity },
  );
}

export async function recordVisa(
  body: {
    legal_entity_id: string;
    employee_id: string;
    visa_type: string;
    issuing_country: string;
    expiration_date: string;
    grace_period_days: number;
  },
  identity?: Identity,
): Promise<ApiResult<VisaRecord>> {
  return apiPost<VisaRecord>(
    "workforceCompliance",
    "/v1/compliance/visas",
    { ...body, correlation_id: crypto.randomUUID() },
    { identity },
  );
}

export async function flagVisaExpiry(
  visaId: string,
  identity?: Identity,
): Promise<ApiResult<VisaRecord>> {
  return apiPost<VisaRecord>(
    "workforceCompliance",
    `/v1/compliance/visas/${encodeURIComponent(visaId)}/flag-expiry`,
    {},
    { identity },
  );
}

export async function logWorkingHours(
  body: {
    legal_entity_id: string;
    employee_id: string;
    work_date: string;
    hours_worked: number;
    overtime_hours: number;
  },
  identity?: Identity,
): Promise<ApiResult<WorkingHourLog>> {
  return apiPost<WorkingHourLog>(
    "workforceCompliance",
    "/v1/compliance/hours",
    { ...body, correlation_id: crypto.randomUUID() },
    { identity },
  );
}

// ─── 6. Offboarding & Severance ──────────────────────────────────────────────

export async function initiateTermination(
  body: {
    employee_id: string;
    termination_type: string;
    reason_code: string;
    last_working_day: string;
    effective_from: string;
    reason_details?: string;
  },
  identity?: Identity,
): Promise<ApiResult<unknown>> {
  return apiPost<unknown>("offboardingSeverance", "/v1/terminations", body, {
    identity,
  });
}

// ─── 7. Leave review & termination lifecycle ────────────────────────────────

export async function reviewLeaveRequest(
  requestId: string,
  decision: "approve" | "reject",
  reviewerNotes: string,
  identity?: Identity,
): Promise<ApiResult<unknown>> {
  return apiPost<unknown>(
    "leaveAbsence",
    `/v1/leave/requests/${encodeURIComponent(requestId)}/${decision}`,
    { reviewer_notes: reviewerNotes },
    { identity },
  );
}

export type Termination = {
  termination_id: string;
  employee_id: string;
  legal_entity_id?: string;
  termination_type: string;
  reason_code: string;
  last_working_day: string;
  status: string;
  initiated_by?: string;
  approved_by?: string | null;
  severance_amount?: number;
  currency?: string;
  created_at?: string;
};

export async function listTerminations(
  identity?: Identity,
): Promise<ApiResult<Termination[]>> {
  const res = await apiGet<Termination[] | { terminations?: Termination[] }>(
    "offboardingSeverance",
    "/v1/terminations",
    { identity, query: { legal_entity_id: identity?.legalEntityId } },
  );
  if (!res.ok) return res;
  const list = Array.isArray(res.data)
    ? res.data
    : (res.data.terminations ?? []);
  return { ok: true, data: list };
}

export async function advanceTermination(
  terminationId: string,
  step: "approve" | "finalize",
  identity?: Identity,
): Promise<ApiResult<unknown>> {
  return apiPost<unknown>(
    "offboardingSeverance",
    `/v1/terminations/${encodeURIComponent(terminationId)}/${step}`,
    {},
    { identity },
  );
}

// ─── 8. Offboarding checklist ───────────────────────────────────────────────

export type ChecklistItemStatus =
  "PENDING" | "IN_PROGRESS" | "COMPLETED" | "WAIVED";

export type ChecklistItem = {
  item_id: string;
  category: string;
  description: string;
  status: ChecklistItemStatus;
  completed_by?: string | null;
  completed_at?: string | null;
};

export type OffboardingChecklist = {
  checklist_id: string;
  employee_id: string;
  termination_id: string;
  status: string;
  items: ChecklistItem[];
};

/** Resolves to `data: null` when no checklist exists yet (the service answers 404). */
export async function getOffboardingChecklist(
  employeeId: string,
  identity?: Identity,
): Promise<ApiResult<OffboardingChecklist | null>> {
  const res = await apiGet<OffboardingChecklist>(
    "offboardingSeverance",
    `/v1/offboarding/checklists/employee/${encodeURIComponent(employeeId)}`,
    { identity },
  );
  if (res.ok)
    return { ok: true, data: { ...res.data, items: res.data.items ?? [] } };
  if (res.error.status === 404) return { ok: true, data: null };
  return res;
}

/** The service supplies its default four items when `items` is omitted. */
export async function createOffboardingChecklist(
  body: {
    legal_entity_id: string;
    employee_id: string;
    termination_id: string;
  },
  identity?: Identity,
): Promise<ApiResult<OffboardingChecklist>> {
  return apiPost<OffboardingChecklist>(
    "offboardingSeverance",
    "/v1/offboarding/checklists",
    { ...body, correlation_id: crypto.randomUUID() },
    { identity },
  );
}

export async function updateChecklistItem(
  itemId: string,
  status: ChecklistItemStatus,
  identity?: Identity,
): Promise<ApiResult<unknown>> {
  return apiPut<unknown>(
    "offboardingSeverance",
    `/v1/offboarding/checklists/items/${encodeURIComponent(itemId)}`,
    { status },
    { identity },
  );
}

// ─── 9. Org positions & assignments ─────────────────────────────────────────

export type Position = {
  position_id: string;
  department_id: string;
  title: string;
  code: string;
  job_level: string;
  max_headcount: number;
  current_headcount: number;
  status: string;
};

export type OrgAssignment = {
  assignment_id: string;
  employee_id: string;
  department_id: string;
  department_name?: string;
  position_id: string;
  position_title?: string;
  manager_employee_id?: string | null;
  effective_from: string;
  effective_to?: string | null;
  status: string;
};

/** org-structure-svc answers 400 without a department_id, so positions are read per department. */
export async function listPositions(
  departmentId: string,
  identity?: Identity,
): Promise<ApiResult<Position[]>> {
  const res = await apiGet<Position[] | { positions?: Position[] }>(
    "orgStructure",
    "/v1/org/positions",
    {
      identity,
      query: { department_id: departmentId },
    },
  );
  if (!res.ok) return res;
  return {
    ok: true,
    data: Array.isArray(res.data) ? res.data : (res.data.positions ?? []),
  };
}

export async function createPosition(
  body: {
    legal_entity_id: string;
    department_id: string;
    title: string;
    code: string;
    job_level: string;
    max_headcount: number;
  },
  identity?: Identity,
): Promise<ApiResult<Position>> {
  return apiPost<Position>(
    "orgStructure",
    "/v1/org/positions",
    { ...body, correlation_id: crypto.randomUUID() },
    { identity },
  );
}

export async function assignEmployee(
  body: {
    employee_id: string;
    department_id: string;
    position_id: string;
    manager_employee_id?: string;
    effective_from: string;
  },
  identity?: Identity,
): Promise<ApiResult<OrgAssignment>> {
  return apiPost<OrgAssignment>(
    "orgStructure",
    "/v1/org/assignments",
    { ...body, correlation_id: crypto.randomUUID() },
    { identity },
  );
}

/** `data: null` when the worker has no assignment yet (404). */
export async function getEmployeeAssignment(
  employeeId: string,
  identity?: Identity,
): Promise<ApiResult<OrgAssignment | null>> {
  const res = await apiGet<OrgAssignment>(
    "orgStructure",
    `/v1/org/assignments/employee/${encodeURIComponent(employeeId)}`,
    { identity },
  );
  if (res.ok) return res;
  if (res.error.status === 404) return { ok: true, data: null };
  return res;
}

// ─── 10. HR cases (workflow-svc, case_family = PAYROLL_HR) ──────────────────
// HR cases are not a separate service: workflow-svc's case engine carries a
// PAYROLL_HR family. States: OPEN → TRIAGED → IN_PROGRESS ⇄ WAITING_* → RESOLVED → CLOSED
// (REOPENED from resolved/closed). Every transition carries the case's row_version.

export type HrCaseState =
  | "OPEN"
  | "TRIAGED"
  | "IN_PROGRESS"
  | "WAITING_INTERNAL"
  | "WAITING_EXTERNAL"
  | "RESOLVED"
  | "CLOSED"
  | "REOPENED";

export type HrCaseSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type HrCase = {
  case_id: string;
  legal_entity_id: string;
  case_family: string;
  case_type: string;
  case_state: HrCaseState;
  severity: HrCaseSeverity;
  confidentiality: "INTERNAL" | "RESTRICTED" | "PRIVILEGED";
  title: string;
  description: string;
  assigned_to_principal?: string | null;
  opened_at: string;
  resolved_at?: string | null;
  closed_at?: string | null;
  row_version: number;
};

/** The most pages of 200 the console reads before it stops (1,000 cases). */
export const HR_CASE_PAGE_LIMIT = 5;

type HrCasePage = HrCase[] | { records?: HrCase[]; cases?: HrCase[]; next_cursor?: string };

export async function listHrCases(
  identity?: Identity,
): Promise<ApiResult<HrCase[]>> {
  // workflow-svc answers {records, next_cursor} since 28 Dec 2026 and a bare
  // array before that (read as one page). Follow next_cursor, newest first,
  // up to HR_CASE_PAGE_LIMIT pages.
  const all: HrCase[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < HR_CASE_PAGE_LIMIT; page++) {
    const res = await apiGet<HrCasePage>("workflow", "/v1/cases", {
      identity,
      query: {
        case_family: "PAYROLL_HR",
        legal_entity_id: identity?.legalEntityId,
        limit: 200,
        cursor,
      },
    });
    // Any page failing fails the read: a partial list would look complete.
    if (!res.ok) return res;
    if (Array.isArray(res.data)) {
      all.push(...res.data);
      break;
    }
    all.push(...(res.data.records ?? res.data.cases ?? []));
    cursor = res.data.next_cursor || undefined;
    if (!cursor) break;
  }
  // A workflow-svc build from before the case_family filter ignores the query
  // parameter and returns every family, so narrow here as well.
  return { ok: true, data: all.filter((c) => c.case_family === "PAYROLL_HR") };
}

export async function openHrCase(
  body: {
    legal_entity_id: string;
    case_type: string;
    title: string;
    description: string;
    severity: HrCaseSeverity;
    confidentiality: "INTERNAL" | "RESTRICTED" | "PRIVILEGED";
  },
  identity?: Identity,
): Promise<ApiResult<HrCase>> {
  return apiPost<HrCase>(
    "workflow",
    "/v1/cases",
    { ...body, case_family: "PAYROLL_HR" },
    { identity },
  );
}

export async function transitionHrCase(
  caseId: string,
  body: { case_state: HrCaseState; expected_version: number; reason?: string },
  identity?: Identity,
): Promise<ApiResult<HrCase>> {
  return apiPost<HrCase>(
    "workflow",
    `/v1/cases/${encodeURIComponent(caseId)}/status`,
    body,
    { identity },
  );
}

// ─── 9. Leave decision preview (reads only) ─────────────────────────────────

/** One leave request, with its type and hours. */
export async function getLeaveRequest(
  requestId: string,
  identity?: Identity,
): Promise<ApiResult<LeaveRequest & { leave_type_name?: string }>> {
  return apiGet<LeaveRequest & { leave_type_name?: string }>(
    "leaveAbsence",
    `/v1/leave/requests/${encodeURIComponent(requestId)}`,
    { identity },
  );
}

export type LeaveBalance = {
  leave_type_id: string;
  leave_type_name?: string;
  allocated_hours: number;
  used_hours: number;
  pending_hours: number;
  available_hours: number;
};

/** An employee's balances per leave type. The service answers a bare array. */
export async function getLeaveBalances(
  employeeId: string,
  identity?: Identity,
): Promise<ApiResult<LeaveBalance[]>> {
  const res = await apiGet<LeaveBalance[] | { balances?: LeaveBalance[] }>(
    "leaveAbsence",
    `/v1/leave/balances/employee/${encodeURIComponent(employeeId)}`,
    { identity },
  );
  if (!res.ok) return res;
  const list = Array.isArray(res.data) ? res.data : (res.data.balances ?? []);
  return { ok: true, data: list };
}
