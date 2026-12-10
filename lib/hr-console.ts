// View-model for Dashboard 20, HR & Workforce Console (ZS-PP-HR-020-R V2.0).
//
// Pure functions over what the owning services return. Rules taken from the
// spec:
//  - F02/F04/F05: every count derives from one workforce population; the
//    lifecycle statuses are mutually exclusive and sum to it; composition
//    sums to the active population with an explicit "Unclassified" bucket.
//  - Section 05: action states are OPEN, IN_PROGRESS, WAITING_REVIEW, BLOCKED,
//    COMPLETED, CANCELLED. "Overdue" is a derived flag and never replaces the
//    business status.
//  - AT-08: an eligibility status is never labelled verified from the absence
//    of an alert, so the checklist says "No open alert".
//  - AT-15: overdue is judged on the calendar date in a configured IANA zone.
// Nothing is invented: where a service gives no data the value is null or the
// line says it is not read.
import type {
  WorkforceAction,
  WorkforceActionType,
  RegisterWorkforceActionBody,
} from "@/lib/api/workforce";
import type {
  ComplianceAlert,
  Department,
  Employee,
  HrCase,
  LeaveRequest,
  Termination,
} from "@/lib/api/hr";
import {
  HR_CASE_TARGET_DAYS,
  isOpenAlert,
  isOpenCase,
  isOpenLeave,
  isWorkEligibilityAlert,
  nameOf,
} from "@/lib/hr-workspace";

// ── States ──────────────────────────────────────────────────────────────────

export type ActionState =
  | "OPEN"
  | "IN_PROGRESS"
  | "WAITING_REVIEW"
  | "BLOCKED"
  | "COMPLETED"
  | "CANCELLED";

export const ACTION_STATE_LABEL: Record<ActionState, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  WAITING_REVIEW: "Waiting review",
  BLOCKED: "Blocked",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

/** Text mark so the state is never conveyed by colour alone (F12, AT-18). */
export const ACTION_STATE_MARK: Record<ActionState, string> = {
  OPEN: "○",
  IN_PROGRESS: "◐",
  WAITING_REVIEW: "◔",
  BLOCKED: "■",
  COMPLETED: "✓",
  CANCELLED: "✕",
};

/** workflow-svc case states mapped onto the spec's six. */
export function caseActionState(s: HrCase["case_state"]): ActionState {
  switch (s) {
    case "OPEN":
    case "TRIAGED":
    case "REOPENED":
      return "OPEN";
    case "IN_PROGRESS":
      return "IN_PROGRESS";
    case "WAITING_INTERNAL":
    case "RESOLVED":
      return "WAITING_REVIEW";
    case "WAITING_EXTERNAL":
      return "BLOCKED";
    case "CLOSED":
      return "COMPLETED";
    default:
      return "OPEN";
  }
}

// ── Time ────────────────────────────────────────────────────────────────────

/** Calendar date (YYYY-MM-DD) of `now` in an IANA zone. */
export function todayIn(timeZone: string, now: Date): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** A due date is overdue once the calendar date has passed it in `timeZone`. */
export function isPastDue(due: string, timeZone: string, now: Date): boolean {
  if (!due) return false;
  return due.slice(0, 10) < todayIn(timeZone, now);
}

// ── Workforce population, lifecycle and composition ────────────────────────

export type Lifecycle = {
  active: number;
  onboarding: number;
  exiting: number;
  other: number;
  /** Everyone on record; the four statuses above sum to this. */
  population: number;
};

const OPEN_TERMINATION = new Set(["INITIATED", "APPROVED"]);

/**
 * One status per employee, in precedence order: onboarding, exiting (an open
 * termination), active, other. ON_LEAVE, SUSPENDED and the rest fall into
 * "other"; what counts as the population is spec decision D02.
 */
export function lifecycleOf(
  employees: Employee[],
  terminations: Termination[],
): Lifecycle {
  const exiting = new Set(
    terminations
      .filter((t) => OPEN_TERMINATION.has(t.status))
      .map((t) => t.employee_id),
  );
  const out: Lifecycle = {
    active: 0,
    onboarding: 0,
    exiting: 0,
    other: 0,
    population: employees.length,
  };
  for (const e of employees) {
    if (e.status === "ONBOARDING") out.onboarding++;
    else if (exiting.has(e.employee_id)) out.exiting++;
    else if (e.status === "ACTIVE") out.active++;
    else out.other++;
  }
  return out;
}

export type CompositionBy = "department" | "employmentType";
export type CompositionRow = { label: string; count: number };

export const UNCLASSIFIED = "Unclassified";

/** Active workers grouped by department or employment type. Sums to the active population. */
export function composition(
  employees: Employee[],
  departments: Department[],
  by: CompositionBy,
  terminations: Termination[] = [],
): { rows: CompositionRow[]; total: number } {
  const exiting = new Set(
    terminations
      .filter((t) => OPEN_TERMINATION.has(t.status))
      .map((t) => t.employee_id),
  );
  const deptName = new Map(departments.map((d) => [d.department_id, d.name]));
  const map = new Map<string, number>();
  let total = 0;
  for (const e of employees) {
    if (e.status !== "ACTIVE" || exiting.has(e.employee_id)) continue;
    total++;
    let key: string | undefined;
    if (by === "department") {
      key = e.department_id ? deptName.get(e.department_id) : undefined;
    } else {
      const raw = e.employment_type || e.worker_type;
      key = raw
        ? raw
            .replace(/_/g, " ")
            .toLowerCase()
            .replace(/^./, (c) => c.toUpperCase())
        : undefined;
    }
    const k = key || UNCLASSIFIED;
    map.set(k, (map.get(k) ?? 0) + 1);
  }
  const rows = [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    // Unclassified is always last so it stays visible but never leads.
    .sort(
      (a, b) =>
        Number(a.label === UNCLASSIFIED) - Number(b.label === UNCLASSIFIED) ||
        b.count - a.count,
    );
  return { rows, total };
}

// ── Action register ─────────────────────────────────────────────────────────

export type ActionCategory = "onboarding" | "leave" | "eligibility" | "case";

export const CATEGORY_LABEL: Record<ActionCategory, string> = {
  onboarding: "Onboarding",
  leave: "Leave",
  eligibility: "Eligibility",
  case: "HR case",
};

const CATEGORY_CODE: Record<ActionCategory, string> = {
  onboarding: "ONB",
  leave: "LVE",
  eligibility: "ELG",
  case: "CASE",
};

export type ChecklistStatus = "attention" | "clear" | "not_read";

export type ChecklistItem = {
  label: string;
  status: ChecklistStatus;
  text: string;
};

export type RegisterRow = {
  id: string;
  /** Human reference, derived from the record id (not a stored field). */
  ref: string;
  category: ActionCategory;
  title: string;
  employeeId: string;
  employeeName: string;
  entityId: string;
  /** Who acts next, in words; "Unassigned" when the service names no owner. */
  owner: string;
  /** ISO date the item is due, or "" when the owning service records none. */
  dueAt: string;
  /** Where the due date comes from, so it is never mistaken for an SLA. */
  dueBasis: string;
  state: ActionState;
  /** Derived flag; does not replace `state`. */
  overdue: boolean;
  /** Workspace tab where the record is worked. */
  workTab: "leave" | "compliance" | "cases" | "directory";
  detail: { label: string; value: string }[];
  checklist: ChecklistItem[];
  /** The record this row is about, in the service that owns it. */
  sourceService: string;
  sourceRef: string;
  /** Sensitivity the register stores it under; never lower than the source. */
  privacy: "INTERNAL" | "RESTRICTED" | "PRIVILEGED";
  /** Set when the row is an entry in workforce-console-svc. */
  registered?: RegisteredInfo;
};

/** What the register adds: its own state, version, owner and evidence. */
export type RegisteredInfo = {
  actionId: string;
  version: number;
  assignedTo?: string;
  evidenceRefs: string[];
  /** The service withheld privileged fields from this caller. */
  redacted: boolean;
  submittedBy?: string;
};

export function refOf(category: ActionCategory, id: string): string {
  return `HR-${CATEGORY_CODE[category]}-${id.replace(/-/g, "").slice(0, 4).toUpperCase()}`;
}

/**
 * `blocking` is true for onboarding rows: identity & eligibility is a mandatory
 * prerequisite there (AT-10, decision D04) and the service refuses to submit or
 * complete the action while an alert is open. For other rows it is information.
 */
function checklistFor(
  employeeId: string,
  alerts: ComplianceAlert[],
  blocking = false,
): ChecklistItem[] {
  const open = alerts.filter(
    (a) =>
      a.employee_id === employeeId &&
      isOpenAlert(a) &&
      isWorkEligibilityAlert(a),
  );
  return [
    open.length > 0
      ? {
          label: "Identity & eligibility",
          status: "attention",
          text: `${open.length} open alert${open.length > 1 ? "s" : ""}${blocking ? ", blocks completion" : ""}`,
        }
      : {
          label: "Identity & eligibility",
          status: "clear",
          text: "No open alert",
        },
    {
      label: "Contract documents",
      status: "not_read",
      text: "Not read here",
    },
    {
      label: "Policy acknowledgement",
      status: "not_read",
      text: "Not read here",
    },
    {
      label: "Payroll handoff",
      status: "not_read",
      text: "Not read here",
    },
  ];
}

export type RegisterInput = {
  employees: Employee[];
  leave: LeaveRequest[];
  alerts: ComplianceAlert[];
  cases: HrCase[];
  /** Entity the session is scoped to. */
  entityId: string;
  timeZone: string;
  now: Date;
};

const CASE_OWNER_UNASSIGNED = "Unassigned";

export function buildRegister(input: RegisterInput): RegisterRow[] {
  const { employees, leave, alerts, cases, entityId, timeZone, now } = input;
  const rows: RegisterRow[] = [];

  for (const e of employees.filter((x) => x.status === "ONBOARDING")) {
    const who = nameOf(employees, e.employee_id);
    rows.push({
      id: e.employee_id,
      ref: refOf("onboarding", e.employee_id),
      category: "onboarding",
      title: "New hire onboarding",
      employeeId: e.employee_id,
      employeeName: who,
      entityId: e.legal_entity_id ?? entityId,
      owner: "HR specialist",
      dueAt: e.hire_date ?? "",
      dueBasis: "Start date on the employee record",
      state: "IN_PROGRESS",
      overdue: isPastDue(e.hire_date ?? "", timeZone, now),
      workTab: "directory",
      sourceService: "employee-master-svc",
      sourceRef: e.employee_id,
      privacy: "RESTRICTED",
      detail: [
        { label: "Job title", value: e.job_title || "—" },
        { label: "Start date", value: e.hire_date || "—" },
      ],
      checklist: checklistFor(e.employee_id, alerts, true),
    });
  }

  for (const r of leave.filter((x) => isOpenLeave(x.status))) {
    const who = nameOf(employees, r.employee_id);
    rows.push({
      id: r.request_id,
      ref: refOf("leave", r.request_id),
      category: "leave",
      title: "Leave approval",
      employeeId: r.employee_id,
      employeeName: who,
      entityId,
      owner: "Line manager",
      dueAt: r.start_date,
      dueBasis: "First day of the leave",
      state: "WAITING_REVIEW",
      overdue: isPastDue(r.start_date, timeZone, now),
      workTab: "leave",
      sourceService: "leave-absence-svc",
      sourceRef: r.request_id,
      privacy: "INTERNAL",
      detail: [
        { label: "Period", value: `${r.start_date} → ${r.end_date}` },
        {
          label: "Days requested",
          value: r.days_requested != null ? String(r.days_requested) : "—",
        },
        { label: "Reason", value: r.reason || "—" },
      ],
      checklist: checklistFor(r.employee_id, alerts),
    });
  }

  for (const a of alerts.filter(
    (x) => isOpenAlert(x) && isWorkEligibilityAlert(x),
  )) {
    const who = nameOf(employees, a.employee_id);
    rows.push({
      id: a.alert_id,
      ref: refOf("eligibility", a.alert_id),
      category: "eligibility",
      title: "Eligibility review",
      employeeId: a.employee_id,
      employeeName: who,
      entityId: a.legal_entity_id ?? entityId,
      owner: "HR compliance reviewer",
      dueAt: "",
      dueBasis: "The service records no due date for an alert",
      state: /CRITICAL|HIGH/i.test(a.severity) ? "BLOCKED" : "OPEN",
      overdue: false,
      workTab: "compliance",
      sourceService: "workforce-compliance-svc",
      sourceRef: a.alert_id,
      privacy: "RESTRICTED",
      detail: [
        { label: "Severity", value: a.severity },
        { label: "Finding", value: a.message || "—" },
        { label: "Raised", value: a.created_at },
      ],
      checklist: checklistFor(a.employee_id, alerts),
    });
  }

  for (const c of cases.filter(isOpenCase)) {
    const due = addDays(c.opened_at, HR_CASE_TARGET_DAYS[c.severity] ?? 5);
    rows.push({
      id: c.case_id,
      ref: refOf("case", c.case_id),
      category: "case",
      title: c.title || c.case_type,
      employeeId: "",
      employeeName: "—",
      entityId: c.legal_entity_id ?? entityId,
      owner: c.assigned_to_principal
        ? `Principal ${c.assigned_to_principal.slice(0, 8)}`
        : CASE_OWNER_UNASSIGNED,
      dueAt: due,
      dueBasis: `Console target for ${c.severity.toLowerCase()} cases, not a service SLA`,
      state: caseActionState(c.case_state),
      overdue: isPastDue(due, timeZone, now),
      workTab: "cases",
      sourceService: "workflow-svc",
      sourceRef: c.case_id,
      privacy: c.confidentiality,
      detail: [
        { label: "Case type", value: c.case_type },
        { label: "Severity", value: c.severity },
        { label: "Confidentiality", value: c.confidentiality },
        { label: "Opened", value: c.opened_at },
      ],
      checklist: [],
    });
  }

  // Stable order: overdue first, then earliest due, then reference.
  return rows.sort(
    (a, b) =>
      Number(b.overdue) - Number(a.overdue) ||
      (a.dueAt || "9999").localeCompare(b.dueAt || "9999") ||
      a.ref.localeCompare(b.ref),
  );
}

export type RegisterFilter = {
  category: ActionCategory | "all";
  entityId: string;
  state: ActionState | "all";
  owner: string;
  q: string;
};

export function filterRegister(
  rows: RegisterRow[],
  f: RegisterFilter,
): RegisterRow[] {
  const needle = f.q.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (f.category === "all" || r.category === f.category) &&
      (f.entityId === "all" || r.entityId === f.entityId) &&
      (f.state === "all" || r.state === f.state) &&
      (f.owner === "all" || r.owner === f.owner) &&
      (!needle ||
        `${r.ref} ${r.title} ${r.employeeName}`.toLowerCase().includes(needle)),
  );
}

export function countByCategory(
  rows: RegisterRow[],
): Record<ActionCategory | "all", number> {
  const out = {
    all: rows.length,
    onboarding: 0,
    leave: 0,
    eligibility: 0,
    case: 0,
  };
  for (const r of rows) out[r.category]++;
  return out;
}

// ── Summary cards ───────────────────────────────────────────────────────────

export type Summary = {
  /** null = the owning service could not be read. */
  activeEmployees: number | null;
  onboarding: number | null;
  leavePending: number | null;
  overdueActions: number | null;
  population: number | null;
};

export function summarise(
  lifecycle: Lifecycle | null,
  leave: LeaveRequest[] | null,
  register: RegisterRow[] | null,
): Summary {
  return {
    activeEmployees: lifecycle ? lifecycle.active : null,
    onboarding: lifecycle ? lifecycle.onboarding : null,
    leavePending: leave
      ? leave.filter((l) => isOpenLeave(l.status)).length
      : null,
    overdueActions: register ? register.filter((r) => r.overdue).length : null,
    population: lifecycle ? lifecycle.population : null,
  };
}

// ── Live register (workforce-console-svc) ───────────────────────────────────

const TYPE_OF: Record<ActionCategory, WorkforceActionType> = {
  onboarding: "ONBOARDING",
  leave: "LEAVE",
  eligibility: "ELIGIBILITY",
  case: "HR_CASE",
};
const CATEGORY_OF: Record<WorkforceActionType, ActionCategory> = {
  ONBOARDING: "onboarding",
  LEAVE: "leave",
  ELIGIBILITY: "eligibility",
  HR_CASE: "case",
  // A lifecycle event has no source tab of its own; it is worked as onboarding.
  LIFECYCLE: "onboarding",
};
const TAB_OF: Record<ActionCategory, RegisterRow["workTab"]> = {
  onboarding: "directory",
  leave: "leave",
  eligibility: "compliance",
  case: "cases",
};

function registeredInfo(a: WorkforceAction): RegisteredInfo {
  return {
    actionId: a.action_id,
    version: a.row_version,
    assignedTo: a.assigned_to,
    evidenceRefs: a.evidence_refs ?? [],
    redacted: !!a.redacted,
    submittedBy: a.submitted_by,
  };
}

function ownerLabel(a: WorkforceAction): string {
  return a.assigned_to
    ? `${a.owner_role} (${a.assigned_to.slice(0, 8)})`
    : a.owner_role;
}

function dueBasisOf(a: WorkforceAction): string {
  return a.due_at
    ? "Due date held in the register"
    : "The register holds no due date";
}

/**
 * Overlay the live register on the rows derived from the source services.
 *
 * - A derived row with a register entry takes the register's state, version,
 *   due date, overdue flag and owner: the register is where the work is tracked.
 * - A derived row with no entry stays as derived and is reported unregistered.
 * - A register entry whose source record is no longer open (a leave request
 *   decided elsewhere, say) stays visible so it can be closed here; nothing is
 *   dropped silently.
 */
export function mergeWithRegister(
  derived: RegisterRow[],
  registered: WorkforceAction[],
  employees: Employee[],
): { rows: RegisterRow[]; unregistered: RegisterRow[] } {
  const byKey = new Map(
    registered.map((a) => [`${a.action_type}|${a.source_ref}`, a]),
  );
  const used = new Set<string>();
  const rows: RegisterRow[] = [];
  const unregistered: RegisterRow[] = [];

  for (const r of derived) {
    const key = `${TYPE_OF[r.category]}|${r.sourceRef}`;
    const a = byKey.get(key);
    if (!a) {
      rows.push(r);
      unregistered.push(r);
      continue;
    }
    used.add(key);
    rows.push({
      ...r,
      state: a.action_state,
      dueAt: a.due_at ?? "",
      dueBasis: dueBasisOf(a),
      overdue: a.overdue,
      owner: ownerLabel(a),
      registered: registeredInfo(a),
    });
  }

  for (const a of registered) {
    if (used.has(`${a.action_type}|${a.source_ref}`)) continue;
    const category = CATEGORY_OF[a.action_type];
    rows.push({
      id: a.action_id,
      ref: refOf(category, a.source_ref || a.action_id),
      category,
      title: a.title,
      employeeId: a.employee_id ?? "",
      employeeName: a.employee_id ? nameOf(employees, a.employee_id) : "—",
      entityId: a.legal_entity_id,
      owner: ownerLabel(a),
      dueAt: a.due_at ?? "",
      dueBasis: dueBasisOf(a),
      state: a.action_state,
      overdue: a.overdue,
      workTab: TAB_OF[category],
      detail: [
        {
          label: "Source",
          value: a.redacted ? "Restricted" : a.source_service,
        },
        { label: "Registered", value: a.created_at },
      ],
      // The source record is no longer open, so no alert lines are known; the
      // Payroll handoff is still a fact the console can read for this action.
      checklist:
        (category === "onboarding" || category === "leave") && a.employee_id
          ? [
              {
                label: "Payroll handoff",
                status: "not_read",
                text: "Not read here",
              },
            ]
          : [],
      sourceService: a.source_service,
      sourceRef: a.source_ref,
      privacy: a.privacy_class,
      registered: registeredInfo(a),
    });
  }

  return {
    rows: rows.sort(
      (x, y) =>
        Number(y.overdue) - Number(x.overdue) ||
        (x.dueAt || "9999").localeCompare(y.dueAt || "9999") ||
        x.ref.localeCompare(y.ref),
    ),
    unregistered,
  };
}

/**
 * The body that registers a derived row. The title is the generic one and the
 * employee is a link: the register never copies a name, a reason or a finding
 * out of the source service (spec section 07: references, not personal data).
 */
export function registrationBody(
  r: RegisterRow,
  entityId: string,
  timeZone: string,
): RegisterWorkforceActionBody {
  const unowned = r.owner.startsWith("Principal ") || r.owner === "Unassigned";
  return {
    legal_entity_id: r.entityId || entityId,
    action_type: TYPE_OF[r.category],
    source_service: r.sourceService,
    source_ref: r.sourceRef,
    employee_id: r.employeeId || undefined,
    title: r.category === "case" ? "HR case" : r.title,
    owner_role: unowned ? "HR specialist" : r.owner,
    due_at: r.dueAt ? r.dueAt.slice(0, 10) : undefined,
    timezone: timeZone,
    privacy_class: r.privacy,
  };
}

// ── Transition rules (mirror of workforce-console-svc domain.NextStates) ────

const NEXT_STATES: Record<ActionState, ActionState[]> = {
  OPEN: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["WAITING_REVIEW", "BLOCKED", "CANCELLED"],
  WAITING_REVIEW: ["IN_PROGRESS", "COMPLETED"],
  BLOCKED: ["IN_PROGRESS"],
  COMPLETED: [],
  CANCELLED: [],
};

/**
 * Where an action may move next. Mirrors the Go service's edge table (spec
 * section 05); the service enforces it and refuses anything else, so this only
 * decides which buttons are worth offering.
 */
export function nextWorkStates(from: ActionState): ActionState[] {
  return NEXT_STATES[from] ?? [];
}

/** Starting work and submitting for review need no reason; every other move does. */
export function transitionNeedsReason(
  from: ActionState,
  to: ActionState,
): boolean {
  if (from === "OPEN" && to === "IN_PROGRESS") return false;
  if (from === "IN_PROGRESS" && to === "WAITING_REVIEW") return false;
  return true;
}

/** Submitting for review is the move that must carry evidence. */
export function transitionTakesEvidence(
  from: ActionState,
  to: ActionState,
): boolean {
  return from === "IN_PROGRESS" && to === "WAITING_REVIEW";
}
