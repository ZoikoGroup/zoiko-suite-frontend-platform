"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import {
  SESSION_COOKIE,
  decodeSession,
  type SessionIdentity,
} from "@/lib/auth";
import {
  calculatePayrollRun,
  assignPayrollException,
  decidePayrollException,
  finalizePayrollRun,
  getPaymentReadiness,
  getReleaseBlockers,
  decideRunApproval,
  getCoverage,
  getRunApprovals,
  type RunApprovals,
  getPaymentSettlement,
  getRunAuditTrail,
  getRunFilings,
  getRunTranslation,
  getEngineBoundary,
  type EngineBoundary,
  type RunTranslation,
  type RunFilings,
  type Coverage,
  type RunAuditTrail,
  listPaymentInstructions,
  listReconExceptions,
  listReconRuns,
  type ReconException,
  type ReconRun,
  type PaymentInstruction,
  initiatePayrollRun,
  listPaySlips,
  type PaySlip,
  type ReleaseBlockers,
  type PaymentReadiness,
} from "@/lib/api/payroll";
import type { SettlementMap } from "@/lib/payroll-settlement";
import {
  confirmFiling,
  createFilingRequirement,
  rejectFiling,
  submitFiling,
} from "@/lib/api/compliance";

export type RunActionState = { ok: boolean; message: string };

const EXPIRED: RunActionState = {
  ok: false,
  message: "Your session has expired — sign in again.",
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function identityOrNull(): Promise<SessionIdentity | null> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.email) return null;
  return {
    principalId: session.principalId,
    tenantId: session.tenantId,
    legalEntityId: session.legalEntityId,
  };
}

/** Start a run for a pay period (payroll-run-svc POST /v1/payroll/runs). */
export async function startRunAction(input: {
  periodStart: string;
  periodEnd: string;
  payDate: string;
  shadow: boolean;
  jurisdiction?: string;
  currency?: string;
  packVersion?: string;
  packEffective?: string;
  payerAccount?: string;
}): Promise<RunActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!identity.legalEntityId)
    return { ok: false, message: "No legal entity in your session." };
  if (
    ![input.periodStart, input.periodEnd, input.payDate].every((d) =>
      DATE.test(d),
    )
  ) {
    return {
      ok: false,
      message: "Period start, period end and pay date are required.",
    };
  }
  if (input.periodEnd < input.periodStart) {
    return { ok: false, message: "The period must end on or after it starts." };
  }
  const jurisdiction = (input.jurisdiction ?? "").trim().toUpperCase();
  const currency = (input.currency ?? "").trim().toUpperCase();
  const packVersion = (input.packVersion ?? "").trim();
  const packEffective = (input.packEffective ?? "").trim();
  const payerAccount = (input.payerAccount ?? "").trim();
  if (payerAccount.length > 100)
    return { ok: false, message: "Payer account reference is too long." };
  if (jurisdiction && !/^[A-Z]{2}$/.test(jurisdiction))
    return {
      ok: false,
      message: "Jurisdiction must be a 2-letter code such as GB.",
    };
  if (currency && !/^[A-Z]{3}$/.test(currency))
    return {
      ok: false,
      message: "Currency must be a 3-letter code such as GBP.",
    };
  if (Boolean(packVersion) !== Boolean(packEffective))
    return {
      ok: false,
      message: "Give the country pack version and its effective date together.",
    };
  if (packEffective && !DATE.test(packEffective))
    return { ok: false, message: "Pack effective date must be a date." };
  const res = await initiatePayrollRun(
    {
      pay_period_start: input.periodStart,
      pay_period_end: input.periodEnd,
      pay_date: input.payDate,
      is_shadow_run: input.shadow,
      ...(jurisdiction && { jurisdiction_code: jurisdiction }),
      ...(currency && { payment_currency: currency }),
      ...(payerAccount && { payer_account_ref: payerAccount }),
      ...(packVersion && {
        country_pack_version: packVersion,
        country_pack_effective_date: packEffective,
      }),
    },
    identity,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return {
    ok: true,
    message: `Run ${res.data.pay_period_code} started (${res.data.status.toLowerCase()}).`,
  };
}

/** Calculate a run from live services. Blockers are reported by the service. */
export async function calculateRunAction(
  runId: string,
): Promise<RunActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await calculatePayrollRun(runId, identity);
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return {
    ok: true,
    message: `Run ${res.data.pay_period_code} is ${res.data.status.toLowerCase()}: ${res.data.total_employee_count} employees, gross ${res.data.total_gross_pay.toLocaleString("en-GB")}.`,
  };
}

/** Finalize a calculated run. Irreversible: the service makes the run immutable. */
export async function finalizeRunAction(
  runId: string,
  note: string,
): Promise<RunActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await finalizePayrollRun(runId, note.trim(), identity);
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return { ok: true, message: `Run ${res.data.pay_period_code} finalized.` };
}

/** Resolve or waive an exception; the service requires notes. */
export async function decideExceptionAction(
  exceptionId: string,
  decision: "resolve" | "waive",
  notes: string,
  evidence?: string,
): Promise<RunActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!notes.trim())
    return { ok: false, message: "Resolution notes are required." };
  const res = await decidePayrollException(
    exceptionId,
    decision,
    notes.trim(),
    identity,
    evidence?.trim() || undefined,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return {
    ok: true,
    message: `Exception ${decision === "resolve" ? "resolved" : "waived"}.`,
  };
}

/** Give an open exception an owner and a deadline. */
export async function assignExceptionAction(
  exceptionId: string,
  assignee: string,
  dueAt: string,
): Promise<RunActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!assignee.trim()) return { ok: false, message: "Enter who owns this." };
  if (dueAt && !DATE.test(dueAt))
    return { ok: false, message: "The deadline must be a date." };
  const res = await assignPayrollException(
    exceptionId,
    assignee.trim(),
    dueAt,
    identity,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return { ok: true, message: "Exception assigned and moved to review." };
}

const MAX_SETTLEMENT_READS = 200;

/** Read settlement for each instruction Banking gave a payment id; a failed read is shown, never guessed. */
async function settlementFor(
  instructions: PaymentInstruction[] | null,
  identity: SessionIdentity,
): Promise<SettlementMap | null> {
  const withId = (instructions ?? [])
    .filter((i) => i.payment_id)
    .slice(0, MAX_SETTLEMENT_READS);
  if (withId.length === 0) return null;
  const out: SettlementMap = {};
  await Promise.all(
    withId.map(async (i) => {
      const r = await getPaymentSettlement(i.payment_id as string, identity);
      out[i.instruction_id] = r.ok
        ? r.data
        : { available: false, reason: r.error.message };
    }),
  );
  return out;
}

/** The run's approval state: current calculation snapshot, required signers and receipts. */
export async function loadApprovalsAction(
  runId: string,
): Promise<{ ok: true; data: RunApprovals } | { ok: false; message: string }> {
  const identity = await identityOrNull();
  if (!identity) return { ok: false, message: EXPIRED.message };
  const res = await getRunApprovals(runId, identity);
  return res.ok
    ? { ok: true, data: res.data }
    : { ok: false, message: res.error.message };
}

/** Sign or reject the snapshot the signer looked at. The service enforces who may sign. */
export async function decideRunApprovalAction(
  runId: string,
  decision: "APPROVE" | "REJECT",
  calculationHash: string,
  reason: string,
): Promise<RunActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!reason.trim()) return { ok: false, message: "A reason is required." };
  const res = await decideRunApproval(
    runId,
    {
      decision,
      expected_calculation_hash: calculationHash,
      reason: reason.trim(),
    },
    identity,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  const a = res.data.approvals;
  return {
    ok: true,
    message:
      decision === "REJECT"
        ? "Calculation rejected. It must be recalculated before it can be approved."
        : `Signed. ${a.approvals_collected} of ${a.required_approvals} required signatures${a.complete ? ": the run can be finalized." : "."}`,
  };
}

export type AuditView =
  | {
      ok: true;
      audit: RunAuditTrail | null;
      coverage: Coverage | null;
      note?: string;
    }
  | { ok: false; message: string };

/** The run's recorded events and the country coverage register, read on demand. */
export async function loadAuditAction(
  runId: string | null,
): Promise<AuditView> {
  const identity = await identityOrNull();
  if (!identity) return { ok: false, message: EXPIRED.message };
  const [audit, coverage] = await Promise.all([
    runId ? getRunAuditTrail(runId, identity) : Promise.resolve(null),
    getCoverage(identity),
  ]);
  const notes = [
    audit && !audit.ok && `Audit trail: ${audit.error.message}`,
    !coverage.ok && `Coverage: ${coverage.error.message}`,
  ].filter(Boolean);
  return {
    ok: true,
    audit: audit?.ok ? audit.data : null,
    coverage: coverage.ok ? coverage.data : null,
    note: notes.length ? notes.join(" · ") : undefined,
  };
}

export type RunDetail =
  | {
      ok: true;
      slips: PaySlip[] | null;
      blockers: ReleaseBlockers | null;
      readiness: PaymentReadiness | null;
      instructions: PaymentInstruction[] | null;
      /** Per instruction, from payment-status-svc; null when there is nothing to read. */
      settlement: SettlementMap | null;
      recon: { runs: ReconRun[]; exceptions: ReconException[] } | null;
      /** Statutory filings for the run; null with filingsError when unreadable. */
      filings: RunFilings | null;
      filingsError?: string;
      note?: string;
    }
  | { ok: false; message: string };

/** Pay slips and release blockers for one run, read on demand when a row opens. */
export async function loadRunDetailAction(runId: string): Promise<RunDetail> {
  const identity = await identityOrNull();
  if (!identity) return { ok: false, message: EXPIRED.message };
  const [slips, blockers, readiness, filings] = await Promise.all([
    listPaySlips(runId, identity),
    getReleaseBlockers(runId, identity),
    getPaymentReadiness(runId, identity),
    getRunFilings(runId, identity),
  ]);
  // Instructions exist only once the run is promoted to a payroll result.
  const refId = readiness.ok ? readiness.data.run_ref?.run_ref_id : undefined;
  const [instr, rRuns, rExc] = refId
    ? await Promise.all([
        listPaymentInstructions(refId, identity),
        listReconRuns(refId, identity),
        listReconExceptions(refId, identity),
      ])
    : [null, null, null];
  const instructions = instr?.ok ? instr.data : null;
  return {
    ok: true,
    instructions,
    settlement: await settlementFor(instructions, identity),
    recon:
      rRuns?.ok && rExc?.ok
        ? { runs: rRuns.data, exceptions: rExc.data }
        : null,
    slips: slips.ok ? slips.data : null,
    blockers: blockers.ok ? blockers.data : null,
    readiness: readiness.ok ? readiness.data : null,
    filings: filings.ok ? filings.data : null,
    filingsError: filings.ok ? undefined : filings.error.message,
    note:
      !slips.ok || !blockers.ok || !readiness.ok
        ? [
            !slips.ok && slips.error.message,
            !blockers.ok && blockers.error.message,
            !readiness.ok && readiness.error.message,
          ]
            .filter(Boolean)
            .join(" · ")
        : undefined,
  };
}

export async function loadEngineBoundaryAction(): Promise<
  { ok: true; data: EngineBoundary } | { ok: false; message: string }
> {
  const identity = await identityOrNull();
  if (!identity) return { ok: false, message: EXPIRED.message };
  const res = await getEngineBoundary(identity);
  return res.ok
    ? { ok: true, data: res.data }
    : { ok: false, message: res.error.message };
}

// ─── Reporting-currency translation (rates from the tenant registry) ─────────

export async function loadTranslationAction(
  runId: string,
): Promise<
  { ok: true; data: RunTranslation } | { ok: false; message: string }
> {
  const identity = await identityOrNull();
  if (!identity) return { ok: false, message: EXPIRED.message };
  const res = await getRunTranslation(runId, identity);
  return res.ok
    ? { ok: true, data: res.data }
    : { ok: false, message: res.error.message };
}

// ─── Statutory filings (filing-tracker-svc, linked to the run) ───────────────

/** The run's filings, read through payroll-run-svc. */
export async function loadFilingsAction(
  runId: string,
): Promise<{ ok: true; data: RunFilings } | { ok: false; message: string }> {
  const identity = await identityOrNull();
  if (!identity) return { ok: false, message: EXPIRED.message };
  const res = await getRunFilings(runId, identity);
  return res.ok
    ? { ok: true, data: res.data }
    : { ok: false, message: res.error.message };
}

/**
 * Register a filing the run owes. Which returns a jurisdiction requires is entered
 * by the person (or restricted by filing-tracker's FILING_TYPES), never inferred here.
 */
export async function registerFilingAction(input: {
  runId: string;
  jurisdictionId: string;
  filingAuthority: string;
  filingType: string;
  periodKey: string;
  dueDate: string;
  notes?: string;
}): Promise<RunActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const f = {
    jurisdictionId: input.jurisdictionId.trim(),
    filingAuthority: input.filingAuthority.trim(),
    filingType: input.filingType.trim(),
    periodKey: input.periodKey.trim(),
    dueDate: input.dueDate.trim(),
  };
  if (!f.jurisdictionId || !f.filingAuthority || !f.filingType || !f.periodKey)
    return {
      ok: false,
      message: "Jurisdiction, authority, filing type and period are required.",
    };
  if (!DATE.test(f.dueDate))
    return { ok: false, message: "The due date must be YYYY-MM-DD." };
  const res = await createFilingRequirement({
    identity,
    ...f,
    notes: input.notes?.trim() || undefined,
    source: { type: "PAYROLL_RUN", ref: input.runId },
  });
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return {
    ok: true,
    message: `Filing ${f.filingType} to ${f.filingAuthority} registered against this run.`,
  };
}

/** Record that the filing was sent, with the submission reference and optional evidence. */
export async function submitFilingAction(input: {
  filingId: string;
  reference: string;
  evidenceRef?: string;
}): Promise<RunActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!input.reference.trim())
    return { ok: false, message: "A submission reference is required." };
  const res = await submitFiling(
    input.filingId,
    input.reference.trim(),
    identity,
    input.evidenceRef?.trim() || undefined,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return {
    ok: true,
    message:
      "Recorded as sent. It stays awaiting until the authority's answer is recorded.",
  };
}

/** Record the authority's answer: an acknowledgement or a rejection. */
export async function respondFilingAction(input: {
  filingId: string;
  decision: "CONFIRM" | "REJECT";
  text: string;
  evidenceRef?: string;
}): Promise<RunActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const text = input.text.trim();
  const evidence = input.evidenceRef?.trim() || undefined;
  if (!text)
    return {
      ok: false,
      message:
        input.decision === "CONFIRM"
          ? "The acknowledgement reference is required."
          : "The rejection reason is required.",
    };
  const res =
    input.decision === "CONFIRM"
      ? await confirmFiling(input.filingId, text, identity, evidence)
      : await rejectFiling(input.filingId, text, identity, evidence);
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return {
    ok: true,
    message:
      input.decision === "CONFIRM"
        ? "Acknowledgement recorded. The filing is complete."
        : "Rejection recorded. Correct the return and send it again.",
  };
}
