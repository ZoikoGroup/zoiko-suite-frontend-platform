// View-model for the Payroll console. Pure functions over the lists the page
// already reads, so every number on screen traces to a service record and the
// maths is unit-tested. Nothing here is invented: where the backend has no data
// (trends, cost by entity or country, payment method) the console says so.

import type {
  PayrollException,
  PayrollRun,
  PayrollRunStatus,
} from "@/lib/api/payroll";

export type RunStageGroup =
  "paid" | "processing" | "blocked" | "held" | "reversed";

/** How a run status reads on the console. Labels follow the service, not the mock-up. */
export const RUN_STATUS_LABEL: Record<PayrollRunStatus, string> = {
  INITIATED: "Initiated",
  CALCULATED: "Calculated",
  BLOCKED: "Blocked",
  COMPLETED: "Completed",
  REVERSED: "Reversed",
  ON_HOLD: "On hold",
};

export function stageGroup(status: PayrollRunStatus): RunStageGroup {
  switch (status) {
    case "COMPLETED":
      return "paid";
    case "INITIATED":
    case "CALCULATED":
      return "processing";
    case "BLOCKED":
      return "blocked";
    case "ON_HOLD":
      return "held";
    case "REVERSED":
      return "reversed";
  }
}

/** Service rules (payroll-run-svc): calculate from INITIATED, finalize from CALCULATED. */
export function canCalculate(run: PayrollRun): boolean {
  return run.status === "INITIATED" || run.status === "BLOCKED";
}
export function canFinalize(run: PayrollRun): boolean {
  return run.status === "CALCULATED";
}

/** "2026-10" for a run, taken from its pay date (the month money moves). */
/** An unresolved exception whose deadline has passed. Needs a deadline: none recorded means not overdue, never guessed. */
export function isOverdueException(
  e: { status: string; due_at?: string | null },
  now: Date,
): boolean {
  if (!e.due_at) return false;
  if (e.status === "RESOLVED" || e.status === "WAIVED") return false;
  const due = new Date(e.due_at).getTime();
  return Number.isFinite(due) && due < now.getTime();
}

export function periodKey(run: PayrollRun): string {
  return (run.payment_date || run.period_end_date || "").slice(0, 7);
}

/** Distinct periods that have runs, newest first. */
export function periodsOf(runs: PayrollRun[]): string[] {
  return [...new Set(runs.map(periodKey).filter(Boolean))].sort().reverse();
}

export function periodLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  if (!y || !m) return key;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function runsInPeriod(
  runs: PayrollRun[],
  period: string | "all",
): PayrollRun[] {
  return period === "all" ? runs : runs.filter((r) => periodKey(r) === period);
}

export function isOpenException(e: PayrollException): boolean {
  return e.status === "OPEN" || e.status === "IN_REVIEW";
}

export type PayrollKpis = {
  /** Largest employee count among the period's runs (runs repeat the same people). */
  employees: number;
  gross: number;
  net: number;
  taxesAndDeductions: number;
  openExceptions: number;
  blockers: number;
};

/** Shadow runs are comparisons, not payouts, so money totals leave them out. */
export function kpisFor(
  runs: PayrollRun[],
  exceptions: PayrollException[],
): PayrollKpis {
  const real = runs.filter((r) => !r.is_shadow_run);
  const runIds = new Set(runs.map((r) => r.payroll_run_id));
  const open = exceptions.filter(
    (e) => isOpenException(e) && runIds.has(e.payroll_run_id),
  );
  return {
    employees: runs.reduce((m, r) => Math.max(m, r.total_employee_count), 0),
    gross: real.reduce((s, r) => s + r.total_gross_pay, 0),
    net: real.reduce((s, r) => s + r.total_net_pay, 0),
    taxesAndDeductions: real.reduce(
      (s, r) => s + r.total_tax_deductions + r.total_other_deductions,
      0,
    ),
    openExceptions: open.length,
    blockers: open.filter((e) => e.severity === "BLOCKER").length,
  };
}

export type StageCount = { group: RunStageGroup; label: string; count: number };

const GROUP_LABEL: Record<RunStageGroup, string> = {
  paid: "Completed",
  processing: "Processing",
  blocked: "Blocked",
  held: "On hold",
  reversed: "Reversed",
};

export function stageMix(runs: PayrollRun[]): StageCount[] {
  const counts = new Map<RunStageGroup, number>();
  for (const r of runs) {
    const g = stageGroup(r.status);
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  return (
    ["paid", "processing", "blocked", "held", "reversed"] as RunStageGroup[]
  )
    .filter((g) => counts.has(g))
    .map((g) => ({
      group: g,
      label: GROUP_LABEL[g],
      count: counts.get(g) ?? 0,
    }));
}

export function matchesRunSearch(run: PayrollRun, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return [
    run.pay_period_code,
    run.payroll_run_id,
    run.status,
    RUN_STATUS_LABEL[run.status],
  ]
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

/** Exceptions raised against one run, open ones first, blockers first among them. */
export function exceptionsForRun(
  exceptions: PayrollException[],
  runId: string,
): PayrollException[] {
  const rank = (e: PayrollException) =>
    (isOpenException(e) ? 0 : 1) * 10 + (e.severity === "BLOCKER" ? 0 : 1);
  return exceptions
    .filter((e) => e.payroll_run_id === runId)
    .sort(
      (a, b) => rank(a) - rank(b) || b.created_at.localeCompare(a.created_at),
    );
}
