"use server";

// Payment actions for a finalized run: promote it to a payment-ready result,
// create the per-worker payment instructions, then validate, approve and submit
// them. There is no single "release": every instruction is approved by an
// independent approver and handed to Banking on its own, and the services (not
// this file) enforce the payee, paying account, approval threshold and
// separation of duties. A hand-off is not settlement.

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import {
  SESSION_COOKIE,
  decodeSession,
  type SessionIdentity,
} from "@/lib/auth";
import {
  approveInstruction,
  createNetPayInstruction,
  getPaymentReadiness,
  getPayrollRun,
  listPaymentInstructions,
  listResultWorkers,
  promotePayrollRun,
  resolveRuleManifest,
  submitInstruction,
  validateInstruction,
  type PaymentInstruction,
} from "@/lib/api/payroll";
import {
  bulkMessage,
  instructionKey,
  instructionsFor,
  paymentDefaults,
  promotionInputs,
  workersToPay,
  type BulkOutcome,
  type BulkStep,
} from "@/lib/payroll-payments";

export type PaymentActionState = { ok: boolean; message: string };

const EXPIRED: PaymentActionState = {
  ok: false,
  message: "Your session has expired — sign in again.",
};
const MAX_BULK = 500;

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

/** Promote a finalized run to a WFP result, finding its rule manifest from the run. */
export async function promoteRunAction(
  runId: string,
): Promise<PaymentActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const runRes = await getPayrollRun(runId, identity);
  if (!runRes.ok) return { ok: false, message: runRes.error.message };
  const plan = promotionInputs(runRes.data);
  if (!plan.ok) return { ok: false, message: plan.message };

  const manifest = await resolveRuleManifest(
    plan.value.jurisdiction,
    plan.value.asOf,
    identity,
  );
  if (!manifest.ok) {
    if (manifest.error.kind === "http" && manifest.error.status === 404) {
      return {
        ok: false,
        message: `No rule manifest is registered for ${plan.value.jurisdiction} as of ${plan.value.asOf}. An operator must register one before this run can be paid.`,
      };
    }
    return { ok: false, message: manifest.error.message };
  }

  const res = await promotePayrollRun(
    {
      payroll_run_id: runId,
      payroll_period_id: plan.value.periodId,
      rule_manifest_id: manifest.data.manifest_id,
    },
    identity,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return {
    ok: true,
    message: `Run promoted for payment (manifest ${manifest.data.manifest_version}).`,
  };
}

/** The run-ref and instructions for a run, or a message saying why not. */
async function context(runId: string, identity: SessionIdentity) {
  const readiness = await getPaymentReadiness(runId, identity);
  if (!readiness.ok)
    return { ok: false as const, message: readiness.error.message };
  const ref = readiness.data.run_ref;
  if (!readiness.data.promoted || !ref)
    return {
      ok: false as const,
      message: "Promote the run for payment first.",
    };
  if (ref.acceptance_state !== "ACCEPTED")
    return {
      ok: false as const,
      message: `The payroll result is ${ref.acceptance_state}, not ACCEPTED, so nothing can be paid.`,
    };
  const list = await listPaymentInstructions(ref.run_ref_id, identity);
  if (!list.ok) return { ok: false as const, message: list.error.message };
  return {
    ok: true as const,
    runRefId: ref.run_ref_id,
    instructions: list.data,
  };
}

/** Create one NET_PAY instruction per worker that has none yet. */
export async function createInstructionsAction(
  runId: string,
): Promise<PaymentActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const runRes = await getPayrollRun(runId, identity);
  if (!runRes.ok) return { ok: false, message: runRes.error.message };
  const defaults = paymentDefaults(runRes.data);
  if (!defaults.ok) return { ok: false, message: defaults.message };
  const ctx = await context(runId, identity);
  if (!ctx.ok) return { ok: false, message: ctx.message };

  const workers = await listResultWorkers(ctx.runRefId, identity);
  if (!workers.ok) return { ok: false, message: workers.error.message };
  const todo = workersToPay(workers.data, ctx.instructions).slice(0, MAX_BULK);
  if (todo.length === 0)
    return { ok: true, message: "Every worker already has an instruction." };

  const out: BulkOutcome = { done: 0, failed: [] };
  for (const w of todo) {
    const res = await createNetPayInstruction(
      {
        run_ref_id: ctx.runRefId,
        worker_id: w.worker_id,
        payer_account_ref: defaults.value.payer,
        value_date: defaults.value.valueDate,
        idempotency_key: instructionKey(ctx.runRefId, w.worker_id),
      },
      identity,
    );
    if (res.ok) out.done++;
    else out.failed.push(res.error.message);
  }
  refresh();
  return { ok: out.failed.length === 0, message: bulkMessage("Create", out) };
}

async function bulk(
  runId: string,
  step: BulkStep,
  verb: string,
): Promise<PaymentActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const ctx = await context(runId, identity);
  if (!ctx.ok) return { ok: false, message: ctx.message };
  const todo = instructionsFor(step, ctx.instructions).slice(0, MAX_BULK);
  if (todo.length === 0)
    return { ok: true, message: `Nothing to ${verb.toLowerCase()}.` };

  const out: BulkOutcome = { done: 0, failed: [] };
  for (const i of todo) {
    const res = await command(step, i, identity);
    if (res.ok) out.done++;
    else out.failed.push(res.error.message);
  }
  refresh();
  return { ok: out.failed.length === 0, message: bulkMessage(verb, out) };
}

function command(
  step: BulkStep,
  i: PaymentInstruction,
  identity: SessionIdentity,
) {
  switch (step) {
    case "validate":
      return validateInstruction(i.instruction_id, i.version, identity);
    case "approve":
      // The fingerprint that was read: a changed instruction is refused.
      return approveInstruction(i.instruction_id, i.fingerprint, identity);
    case "submit":
      return submitInstruction(i.instruction_id, i.version, identity);
  }
}

export async function validateInstructionsAction(
  runId: string,
): Promise<PaymentActionState> {
  return bulk(runId, "validate", "Validate");
}
export async function approveInstructionsAction(
  runId: string,
): Promise<PaymentActionState> {
  return bulk(runId, "approve", "Approve");
}
export async function submitInstructionsAction(
  runId: string,
): Promise<PaymentActionState> {
  return bulk(runId, "submit", "Submit to Banking");
}

/** Instructions for a run, read on demand for the Payments tab. */
export async function loadInstructionsAction(
  runId: string,
): Promise<
  | { ok: true; instructions: PaymentInstruction[] }
  | { ok: false; message: string }
> {
  const identity = await identityOrNull();
  if (!identity) return { ok: false, message: EXPIRED.message };
  const ctx = await context(runId, identity);
  if (!ctx.ok) return { ok: false, message: ctx.message };
  return { ok: true, instructions: ctx.instructions };
}
