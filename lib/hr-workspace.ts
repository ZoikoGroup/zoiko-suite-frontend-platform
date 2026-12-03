// Derives the HR command-center view model from what the owning services
// actually return. Nothing here is invented: an "HR action" is a real leave
// request awaiting a decision or a real workforce-compliance alert that is
// still open. Onboarding / offboarding queues have no list endpoint in the
// console yet and are deliberately not synthesised.
import type { ComplianceAlert, Employee, LeaveRequest } from "@/lib/api/hr";

export type HrActionTone =
  "success" | "warning" | "danger" | "neutral" | "info";

export type HrAction = {
  id: string;
  title: string;
  workflow: "Leave & absence" | "Work eligibility" | "Workforce compliance";
  employeeId: string;
  employeeName: string;
  targetDate: string; // ISO date or ""
  stage: string;
  tone: HrActionTone;
  urgent: boolean;
  /** Workspace tab where this case is worked. */
  caseTab: "leave" | "compliance";
  /** Who has to decide, in words. */
  approvalGate: string;
  detail: { label: string; value: string }[];
};

const OPEN_LEAVE = new Set(["PENDING", "SUBMITTED", "AWAITING_APPROVAL"]);

export function isOpenLeave(status: string): boolean {
  return OPEN_LEAVE.has(status.toUpperCase());
}

export function isOpenAlert(a: ComplianceAlert): boolean {
  return !a.is_resolved;
}

export function isWorkEligibilityAlert(a: ComplianceAlert): boolean {
  return /WORK_AUTH|VISA|RIGHT_TO_WORK|I9|ELIGIB/i.test(a.category);
}

export function isHighSeverity(severity: string): boolean {
  return /HIGH|CRITICAL|BLOCKER/i.test(severity);
}

function sentence(code: string): string {
  const s = code.replace(/_/g, " ").toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function nameOf(employees: Employee[], id: string): string {
  const e = employees.find((x) => x.employee_id === id);
  return e ? `${e.first_name} ${e.last_name}` : id.slice(0, 8);
}

export function buildHrActions(
  employees: Employee[],
  leave: LeaveRequest[],
  alerts: ComplianceAlert[],
): HrAction[] {
  const out: HrAction[] = [];
  for (const r of leave.filter((x) => isOpenLeave(x.status))) {
    const who = nameOf(employees, r.employee_id);
    out.push({
      id: r.request_id,
      title: `Approve leave request — ${who}`,
      workflow: "Leave & absence",
      employeeId: r.employee_id,
      employeeName: who,
      targetDate: r.start_date,
      stage: "Manager review",
      tone: "warning",
      urgent: false,
      caseTab: "leave",
      approvalGate:
        "Manager approval required. Approve or reject it in the Leave & absence tab.",
      detail: [
        { label: "Period", value: `${r.start_date} → ${r.end_date}` },
        {
          label: "Days requested",
          value: r.days_requested != null ? String(r.days_requested) : "—",
        },
        { label: "Reason", value: r.reason || "—" },
      ],
    });
  }
  for (const a of alerts.filter((x) => isOpenAlert(x))) {
    const who = nameOf(employees, a.employee_id);
    const high = isHighSeverity(a.severity);
    out.push({
      id: a.alert_id,
      title: `${sentence(a.category)} — ${who}`,
      workflow: isWorkEligibilityAlert(a)
        ? "Work eligibility"
        : "Workforce compliance",
      employeeId: a.employee_id,
      employeeName: who,
      targetDate: a.created_at,
      stage: high ? "Urgent review" : "In review",
      tone: high ? "danger" : "info",
      urgent: high,
      caseTab: "compliance",
      approvalGate:
        "No approval step. A compliance officer resolves the alert in the Compliance tab.",
      detail: [
        { label: "Severity", value: sentence(a.severity) },
        { label: "Description", value: a.message || "—" },
        { label: "Raised", value: a.created_at },
      ],
    });
  }
  return out.sort((a, b) => Number(b.urgent) - Number(a.urgent));
}

export function compositionOf(
  employees: Employee[],
): { label: string; count: number }[] {
  const map = new Map<string, number>();
  for (const e of employees.filter((x) => x.status === "ACTIVE")) {
    const k = sentence(e.employment_type || e.worker_type || "unclassified");
    map.set(k, (map.get(k) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
}

// ── HR cases ────────────────────────────────────────────────────────────────

import type { HrCase, HrCaseSeverity } from "@/lib/api/hr";

/**
 * Days an HR case may stay open before it counts as overdue, by severity.
 * workflow-svc cases carry no due date, so this is a console policy, not a
 * service SLA — the UI says "open longer than target", never "SLA breached".
 */
export const HR_CASE_TARGET_DAYS: Record<HrCaseSeverity, number> = {
  CRITICAL: 1,
  HIGH: 3,
  MEDIUM: 5,
  LOW: 10,
};

const DONE_STATES = new Set(["RESOLVED", "CLOSED"]);

export function isOpenCase(c: HrCase): boolean {
  return !DONE_STATES.has(c.case_state);
}

export function caseAgeDays(c: HrCase, now: Date): number {
  return Math.floor(
    (now.getTime() - new Date(c.opened_at).getTime()) / 86_400_000,
  );
}

export function isOverdueCase(c: HrCase, now: Date): boolean {
  return (
    isOpenCase(c) &&
    caseAgeDays(c, now) > (HR_CASE_TARGET_DAYS[c.severity] ?? 5)
  );
}

/**
 * The states a case may move to next. Mirrors workflow-svc's
 * domain.CaseStateTransitions exactly; the service enforces it and answers
 * invalid_case_transition for anything else.
 */
const CASE_TRANSITIONS: Record<HrCase["case_state"], HrCase["case_state"][]> = {
  OPEN: ["TRIAGED", "CLOSED"],
  TRIAGED: ["IN_PROGRESS", "WAITING_INTERNAL", "WAITING_EXTERNAL", "CLOSED"],
  IN_PROGRESS: ["WAITING_INTERNAL", "WAITING_EXTERNAL", "RESOLVED", "CLOSED"],
  WAITING_INTERNAL: ["IN_PROGRESS", "RESOLVED", "CLOSED"],
  WAITING_EXTERNAL: ["IN_PROGRESS", "RESOLVED", "CLOSED"],
  RESOLVED: ["CLOSED", "REOPENED"],
  CLOSED: ["REOPENED"],
  REOPENED: [
    "TRIAGED",
    "IN_PROGRESS",
    "WAITING_INTERNAL",
    "WAITING_EXTERNAL",
    "CLOSED",
  ],
};

export function nextCaseStates(
  state: HrCase["case_state"],
): HrCase["case_state"][] {
  return CASE_TRANSITIONS[state] ?? [];
}
