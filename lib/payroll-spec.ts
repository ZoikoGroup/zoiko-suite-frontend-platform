// Maps what payroll-run-svc and payroll-exceptions-svc actually hold onto the
// stages and gates of the company spec ZS-PP-PAY-021-R (Dashboard 21, Payroll
// Console). A stage or gate the services cannot answer is "unavailable" with the
// reason, never a green tick: spec AT-04 and AT-26 require failing closed.
//
// What is NOT available from the backend today (each needs backend work first):
//  - Reconcile / Pay / Close gates: payment, reconciliation and close live in the
//    WFP waves (/v1/payroll/wfp/*), not yet read by the console.
//  - Country pack version and effective date, jurisdiction and currency on a run.
//  - A signer matrix / approver on a run (finalize is one authorized action).
//  - Reporting-currency FX and a release endpoint. Filings are read per run from
//    filing-tracker-svc through payroll-run-svc (lib/payroll-filings.ts).

import type {
  ReconException,
  ReconRun,
  PaymentReadiness,
  PayrollException,
  PayrollRun,
  ReleaseBlockers,
  RunFilings,
} from "@/lib/api/payroll";
import { filingGate } from "@/lib/payroll-filings";
import { isOpenException } from "@/lib/payroll-console";
import { reconState } from "@/lib/payroll-recon";
import { allSettled, type SettlementSummary } from "@/lib/payroll-settlement";

export type GateState =
  "passed" | "blocked" | "pending" | "not_started" | "unavailable";

export type CycleStage = {
  key: string;
  label: string;
  state: GateState;
  note: string;
};
export type GateCheck = {
  key: string;
  label: string;
  state: GateState;
  note: string;
};

const TOTALS_TOLERANCE = 0.01;

/** Open BLOCKER exceptions raised against one run. */
export function openBlockersFor(
  runId: string,
  exceptions: PayrollException[],
): number {
  return exceptions.filter(
    (e) =>
      e.payroll_run_id === runId &&
      isOpenException(e) &&
      e.severity === "BLOCKER",
  ).length;
}

/**
 * Control check on the service's own totals: gross minus tax minus other
 * deductions equals net. This compares figures the service produced; it does
 * not calculate tax or pay (AT-08).
 */
export function totalsDelta(run: PayrollRun): number {
  return round2(
    run.total_gross_pay -
      run.total_tax_deductions -
      run.total_other_deductions -
      run.total_net_pay,
  );
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function totalsReconcile(run: PayrollRun): boolean {
  return Math.abs(totalsDelta(run)) <= TOTALS_TOLERANCE;
}

const NO_WFP =
  "Not read from the service yet (WFP payment and reconciliation are not wired into this console).";

/**
 * Pay stage from the payment-readiness read. Handing an instruction to Banking is
 * not settlement (spec: APPROVED is not SENT is not SETTLED), so this is never
 * "passed": the most it reports is "pending" with the counts.
 */
export function payStage(
  readiness: PaymentReadiness | null | undefined,
  settlement?: SettlementSummary | null,
): Pick<CycleStage, "state" | "note"> {
  if (!readiness) return { state: "unavailable", note: NO_WFP };
  if (!readiness.promoted) {
    return {
      state: "not_started",
      note: "The run has not been promoted to a payroll result, so there is nothing to pay yet.",
    };
  }
  const i = readiness.instructions;
  if (!i || i.total === 0) {
    return { state: "not_started", note: "No payment instructions exist yet." };
  }
  if (settlement && settlement.payable > 0) {
    const s = settlement;
    const counts = `${s.settled} of ${s.payable} settled, ${s.inFlight} in flight, ${s.failed} rejected or returned, ${s.unknown} not yet known`;
    if (s.failed > 0)
      return {
        state: "blocked",
        note: `${counts}. A rejected or returned payment needs action; nothing is retried here.`,
      };
    if (allSettled(s))
      return {
        state: "passed",
        note: `All ${s.payable} payment(s) are SETTLED according to payment-status-svc. This is the provider's finality, not a bank statement match.`,
      };
    return {
      state: "pending",
      note: `${counts}${s.conflicts > 0 ? `; ${s.conflicts} in status conflict` : ""}.`,
    };
  }
  const handed =
    (i.by_state["HANDED_OFF"] ?? 0) + (i.by_state["SUBMITTED_TO_BANKING"] ?? 0);
  const approved = i.by_state["APPROVED"] ?? 0;
  const bits = [
    `${i.total} instruction(s)${i.truncated ? " or more" : ""}`,
    `${approved} approved, not yet sent`,
    `${handed} handed to Banking`,
    i.approvals_missing > 0 ? `${i.approvals_missing} approval(s) missing` : "",
  ].filter(Boolean);
  return {
    state: "pending",
    note: `${bits.join("; ")}. Settlement is not read, so no payment is shown as paid.`,
  };
}

/** Close stage from the service's own close gate; never inferred. */
export function closeStage(
  readiness: PaymentReadiness | null | undefined,
): Pick<CycleStage, "state" | "note"> {
  if (!readiness) {
    return {
      state: "unavailable",
      note: "Period close needs payment and reconciliation evidence, which could not be read.",
    };
  }
  const g = readiness.close_gate;
  if (!g) {
    return {
      state: "unavailable",
      note: readiness.close_gate_note ?? "The close gate is not available.",
    };
  }
  if (g.open) {
    return {
      state: "passed",
      note: "The close gate is open: reconciliation is certified and no blocking item remains.",
    };
  }
  const first = g.blockers[0];
  return {
    state: "blocked",
    note: first
      ? `${g.blockers.length} blocker(s) on the close gate, e.g. ${first.code}: ${first.detail}`
      : "The close gate is closed.",
  };
}

export type ReconView = { runs: ReconRun[]; exceptions: ReconException[] };

/**
 * Reconcile stage once the run has a WFP reconciliation to read. Only a
 * certified, exception-free run passes; a matched run still awaits a second
 * person's certification.
 */
export function reconStage(
  recon: ReconView,
): Pick<CycleStage, "state" | "note"> {
  const s = reconState(recon.runs, recon.exceptions);
  switch (s.kind) {
    case "not_run":
      return {
        state: "pending",
        note: "Run totals are consistent, but the payment reconciliation has not been run.",
      };
    case "break":
      return {
        state: "blocked",
        note: s.open
          ? `${s.open} reconciliation exception(s) are open.`
          : "The latest reconciliation found differences.",
      };
    case "awaiting_certification":
      return {
        state: "pending",
        note: "Reconciliation matched and is awaiting certification by a second person.",
      };
    case "certified":
      return {
        state: "passed",
        note: "Reconciliation is matched and certified.",
      };
  }
}

/** The six spec stages for one run. Prepare to Approve come from the run status; Pay and Close from the readiness read when available. */
export function cycleStages(
  run: PayrollRun,
  openBlockers: number,
  readiness?: PaymentReadiness | null,
  recon?: ReconView | null,
  settlement?: SettlementSummary | null,
): CycleStage[] {
  const s = run.status;
  const reversed = s === "REVERSED";
  const calculated = s === "CALCULATED" || s === "COMPLETED";

  const validate: CycleStage = {
    key: "validate",
    label: "Validate",
    state: reversed
      ? "pending"
      : s === "BLOCKED" || openBlockers > 0
        ? "blocked"
        : calculated
          ? "passed"
          : s === "ON_HOLD"
            ? "pending"
            : "not_started",
    note:
      s === "BLOCKED"
        ? "The calculation was blocked by anomalies."
        : openBlockers > 0
          ? `${openBlockers} blocking exception(s) open.`
          : calculated
            ? "Calculation completed without a blocker."
            : "Calculate the run to validate it.",
  };

  const approve: CycleStage = {
    key: "approve",
    label: "Approve",
    state:
      s === "COMPLETED"
        ? "passed"
        : s === "CALCULATED" && openBlockers === 0
          ? "pending"
          : "not_started",
    note:
      s === "COMPLETED"
        ? "Finalized after the required independent signers approved its calculation snapshot."
        : s === "CALCULATED"
          ? "Awaiting the required independent signatures on the calculation snapshot."
          : "Not reached.",
  };

  return [
    {
      key: "prepare",
      label: "Prepare",
      state: reversed ? "pending" : "passed",
      note: "The run exists for this pay period.",
    },
    validate,
    {
      key: "reconcile",
      label: "Reconcile",
      ...(calculated && totalsReconcile(run) && recon
        ? reconStage(recon)
        : {
            state: calculated
              ? totalsReconcile(run)
                ? ("passed" as const)
                : ("blocked" as const)
              : ("not_started" as const),
            note: calculated
              ? totalsReconcile(run)
                ? "Run totals are internally consistent. GL and bank control totals are not read."
                : `Run totals differ by ${totalsDelta(run)}.`
              : "Not reached.",
          }),
    },
    approve,
    { key: "pay", label: "Pay", ...payStage(readiness, settlement) },
    { key: "close", label: "Close", ...closeStage(readiness) },
  ];
}

/** The gate checks shown for a selected run. */
export function gateChecks(
  run: PayrollRun,
  blockers: ReleaseBlockers | null,
  openBlockers: number,
  readiness?: PaymentReadiness | null,
  recon?: ReconView | null,
  settlement?: SettlementSummary | null,
  filings?: { view: RunFilings | null; error?: string } | null,
): GateCheck[] {
  const stages = cycleStages(
    run,
    blockers ? blockers.blocker_count : openBlockers,
    readiness,
    recon,
    settlement,
  );
  const by = (k: string) => stages.find((x) => x.key === k) as CycleStage;
  const calculated = run.status === "CALCULATED" || run.status === "COMPLETED";
  return [
    {
      key: "data",
      label: "Employee and pay-data validation",
      state: by("validate").state,
      note: by("validate").note,
    },
    {
      key: "pack",
      label: "Statutory pack and deductions",
      // A recorded pack is a reference only: certification is not verified here, so it is never "passed".
      state: run.country_pack_version ? "pending" : "unavailable",
      note: run.country_pack_version
        ? `Pack ${run.country_pack_version} effective ${run.country_pack_effective_date ?? "?"} is recorded. Certification is not verified by the service.`
        : "No country pack version or effective date was recorded on this run.",
    },
    {
      key: "g2n",
      label: "Gross-to-net totals",
      state: calculated
        ? totalsReconcile(run)
          ? "passed"
          : "blocked"
        : "not_started",
      note: by("reconcile").note,
    },
    {
      key: "approval",
      label: "Authorized final approval",
      state:
        by("approve").state === "pending" ? "not_started" : by("approve").state,
      note: by("approve").note,
    },
    {
      key: "bank",
      label: "Bank / payment confirmation",
      state: by("pay").state,
      note: by("pay").note,
    },
    {
      key: "filings",
      label: "Statutory filings acknowledged",
      ...filingGate(filings?.view, filings?.error),
    },
  ];
}

/**
 * Release is never offered as one action: payments are approved and submitted
 * per instruction (WFP-07), and the spec requires release to stay blocked until
 * every gate is evidenced.
 */
export function releaseDecision(
  run: PayrollRun,
  checks: GateCheck[],
): { allowed: false; reason: string } {
  if (run.status === "REVERSED")
    return { allowed: false, reason: "This run was reversed." };
  const bad = checks.find((c) => c.state === "blocked");
  if (bad) return { allowed: false, reason: `${bad.label} is blocked.` };
  const missing = checks.find((c) => c.state === "unavailable");
  if (missing) {
    return {
      allowed: false,
      reason: `${missing.label} cannot be verified: its source is not available or not evidenced.`,
    };
  }
  return {
    allowed: false,
    reason:
      "There is no single release action: payments are approved by an independent approver and submitted per payment instruction.",
  };
}

export type ValidationPill = { label: string; state: GateState };
export type ReleasePill = { label: string; state: GateState };

export function validationPill(
  run: PayrollRun,
  openBlockers: number,
): ValidationPill {
  switch (run.status) {
    case "BLOCKED":
      return { label: "Exceptions", state: "blocked" };
    case "INITIATED":
      return { label: "Not calculated", state: "not_started" };
    case "ON_HOLD":
      return { label: "On hold", state: "pending" };
    case "REVERSED":
      return { label: "Reversed", state: "pending" };
    default:
      return openBlockers > 0
        ? { label: "Exceptions", state: "blocked" }
        : { label: "Validated", state: "passed" };
  }
}

/** The release column: blocked until the run is finalized, never "released" (no release route). */
export function releasePill(
  run: PayrollRun,
  openBlockers: number,
): ReleasePill {
  if (run.status === "COMPLETED")
    return { label: "Finalized", state: "passed" };
  if (run.status === "CALCULATED" && openBlockers === 0)
    return { label: "Review", state: "pending" };
  return { label: "Blocked", state: "blocked" };
}

export type SpecKpis = {
  runs: number;
  employees: number;
  blockingExceptions: number;
  awaitingApproval: number;
};

/**
 * The four spec cards. Employees count each legal entity once (its largest
 * run) so two runs for the same people are not added together. Shadow runs are
 * comparisons and are excluded.
 */
export function specKpis(
  runs: PayrollRun[],
  exceptions: PayrollException[],
): SpecKpis {
  const real = runs.filter((r) => !r.is_shadow_run);
  const perEntity = new Map<string, number>();
  for (const r of real) {
    perEntity.set(
      r.legal_entity_id,
      Math.max(perEntity.get(r.legal_entity_id) ?? 0, r.total_employee_count),
    );
  }
  const ids = new Set(real.map((r) => r.payroll_run_id));
  return {
    runs: real.length,
    employees: [...perEntity.values()].reduce((s, n) => s + n, 0),
    blockingExceptions: exceptions.filter(
      (e) =>
        ids.has(e.payroll_run_id) &&
        isOpenException(e) &&
        e.severity === "BLOCKER",
    ).length,
    awaitingApproval: real.filter((r) => r.status === "CALCULATED").length,
  };
}

/** Text that goes with a state so status never relies on colour alone (spec section 9). */
export const STATE_TEXT: Record<GateState, string> = {
  passed: "Passed",
  blocked: "Blocked",
  pending: "Awaiting",
  not_started: "Not started",
  unavailable: "Not available",
};

/** Backend work the spec needs that does not exist yet, for the handoff and the page footer. */
export const BACKEND_GAPS: string[] = [
  "Payslip delivery and authorized payslip download (spec AT-20): payslips are calculated and listed, but no delivery or download service exists.",
  "A single release command (spec POST …/release): payment release is split across payment approval, hand-off to Banking and settlement.",
  "A cryptographic signature on the calculation digest (open decision D03): signers' receipts are bound to the digest, which is not signed itself.",
  "Validate and reconcile commands, and a signed reconciliation result.",
];

/**
 * A short note for a reconciliation assertion that used the approved tolerance (D03).
 * Differences inside the tolerance still match, and are always counted here so they are
 * never silent. Empty when the comparison was exact and nothing needed it.
 */
export function toleranceNote(a: {
  tolerance?: string;
  lines?: { within_tolerance?: boolean; difference?: string }[];
}): string {
  const within = (a.lines ?? []).filter((l) => l.within_tolerance);
  if (within.length === 0) return "";
  const diffs = within.map((l) => l.difference).join(", ");
  return ` (${within.length} line${within.length === 1 ? "" : "s"} within tolerance ${a.tolerance}: difference ${diffs})`;
}
