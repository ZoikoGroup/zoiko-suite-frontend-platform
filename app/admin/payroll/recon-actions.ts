"use server";

// Reconciliation actions for a promoted run. The service compares the frozen
// population across accounting, liabilities, payments and Banking, records any
// difference as an exception and never repairs it. Certifying and waiving are
// separation-of-duties controls the service enforces (the executor cannot
// certify, the raiser cannot waive); this file only relays the answer.

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import {
  SESSION_COOKIE,
  decodeSession,
  type SessionIdentity,
} from "@/lib/auth";
import {
  assignReconException,
  certifyReconRun,
  executeReconciliation,
  getPaymentReadiness,
  listReconRuns,
  waiveReconException,
} from "@/lib/api/payroll";
import { certifiableRun } from "@/lib/payroll-recon";

export type ReconActionState = { ok: boolean; message: string };

const EXPIRED: ReconActionState = {
  ok: false,
  message: "Your session has expired — sign in again.",
};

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

async function runRefOf(runId: string, identity: SessionIdentity) {
  const r = await getPaymentReadiness(runId, identity);
  if (!r.ok) return { ok: false as const, message: r.error.message };
  const ref = r.data.run_ref;
  if (!r.data.promoted || !ref)
    return {
      ok: false as const,
      message: "Promote the run for payment before reconciling it.",
    };
  return { ok: true as const, runRefId: ref.run_ref_id };
}

/** Run (or re-perform) reconciliation for the run's payroll result. */
export async function runReconciliationAction(
  runId: string,
  reperform: boolean,
): Promise<ReconActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const ref = await runRefOf(runId, identity);
  if (!ref.ok) return { ok: false, message: ref.message };
  const res = await executeReconciliation(ref.runRefId, reperform, identity);
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  const run = res.data.run;
  return {
    ok: run.outcome === "MATCHED",
    message:
      run.outcome === "MATCHED"
        ? "Reconciliation matched. It still needs certification by a second person."
        : `Reconciliation found ${run.exception_count} difference(s). Nothing was changed; each is recorded as an exception.`,
  };
}

/** Certify the latest MATCHED reconciliation run. */
export async function certifyReconciliationAction(
  runId: string,
): Promise<ReconActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const ref = await runRefOf(runId, identity);
  if (!ref.ok) return { ok: false, message: ref.message };
  const runs = await listReconRuns(ref.runRefId, identity);
  if (!runs.ok) return { ok: false, message: runs.error.message };
  const target = certifiableRun(runs.data);
  if (!target)
    return {
      ok: false,
      message:
        "There is no matched, uncertified reconciliation run to certify.",
    };
  const res = await certifyReconRun(target.recon_run_id, identity);
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return { ok: true, message: "Reconciliation certified." };
}

export async function assignReconExceptionAction(
  exceptionId: string,
  owner: string,
): Promise<ReconActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!owner.trim()) return { ok: false, message: "Enter who owns this." };
  const res = await assignReconException(exceptionId, owner.trim(), identity);
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return { ok: true, message: "Reconciliation exception assigned." };
}

export async function waiveReconExceptionAction(
  exceptionId: string,
  reason: string,
  evidenceRef: string,
): Promise<ReconActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!reason.trim() || !evidenceRef.trim())
    return {
      ok: false,
      message: "A waiver needs both a reason and an evidence reference.",
    };
  const res = await waiveReconException(
    exceptionId,
    reason.trim(),
    evidenceRef.trim(),
    identity,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return { ok: true, message: "Exception waived. The waiver stays on record." };
}
