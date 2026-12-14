// Planning for the payment actions: what a run supplies, which instructions are
// still to be created and which command applies to which state. Pure functions;
// the services stay the authority (payee, paying account, approval threshold and
// separation of duties are all checked server-side).

import type {
  PaymentInstruction,
  PayrollRun,
  ResultWorker,
} from "@/lib/api/payroll";
import { periodKey } from "@/lib/payroll-console";

export type Planned<T> =
  { ok: true; value: T } | { ok: false; message: string };

/** What promoting a finalized run needs from the run itself. */
export function promotionInputs(
  run: PayrollRun,
): Planned<{ jurisdiction: string; asOf: string; periodId: string }> {
  if (run.is_shadow_run)
    return { ok: false, message: "A shadow run is never paid." };
  if (run.status !== "COMPLETED")
    return {
      ok: false,
      message: "Finalize the run before it can be promoted for payment.",
    };
  if (!run.jurisdiction_code)
    return {
      ok: false,
      message:
        "This run has no jurisdiction recorded, so the rule manifest cannot be found. Nothing is guessed.",
    };
  const periodId = periodKey(run);
  if (!periodId)
    return { ok: false, message: "The run has no pay period or pay date." };
  return {
    ok: true,
    value: {
      jurisdiction: run.jurisdiction_code,
      asOf: run.payment_date,
      periodId,
    },
  };
}

/** Payer account and value date, defaulted from the run. */
export function paymentDefaults(
  run: PayrollRun,
): Planned<{ payer: string; valueDate: string }> {
  if (!run.payer_account_ref)
    return {
      ok: false,
      message:
        "This run has no payer account recorded. Start runs with a payer account reference; it is not guessed.",
    };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(run.payment_date))
    return { ok: false, message: "The run has no valid pay date." };
  return {
    ok: true,
    value: { payer: run.payer_account_ref, valueDate: run.payment_date },
  };
}

const LIVE = (i: PaymentInstruction) =>
  i.state !== "CANCELLED" && i.state !== "SUPERSEDED";

/** Workers with a payable net pay and no live instruction yet. */
export function workersToPay(
  workers: ResultWorker[],
  existing: PaymentInstruction[],
): ResultWorker[] {
  const have = new Set(existing.filter(LIVE).map((i) => i.worker_id ?? ""));
  return workers.filter((w) => !have.has(w.worker_id) && Number(w.net_pay) > 0);
}

/** Stable key so a retried create resolves to the same instruction, never a second payment. */
export function instructionKey(runRefId: string, workerId: string): string {
  return `console:${runRefId}:${workerId}`.slice(0, 128);
}

export type BulkStep = "validate" | "approve" | "submit";

/** The state each bulk command applies to. */
export const STEP_STATE: Record<BulkStep, string> = {
  validate: "DRAFT",
  approve: "VALIDATED",
  submit: "APPROVED",
};

export function instructionsFor(
  step: BulkStep,
  all: PaymentInstruction[],
): PaymentInstruction[] {
  return all.filter((i) => i.state === STEP_STATE[step]);
}

export type BulkOutcome = { done: number; failed: string[] };

/** One line for the banner: counts first, then up to three distinct reasons. */
export function bulkMessage(verb: string, o: BulkOutcome): string {
  const head = `${verb}: ${o.done} done, ${o.failed.length} failed.`;
  if (o.failed.length === 0) return head;
  const reasons = [...new Set(o.failed)].slice(0, 3).join(" · ");
  return `${head} ${reasons}`;
}
