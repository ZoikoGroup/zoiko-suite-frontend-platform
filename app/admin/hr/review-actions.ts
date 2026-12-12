"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import {
  SESSION_COOKIE,
  decodeSession,
  type SessionIdentity,
} from "@/lib/auth";
import {
  createOffboardingChecklist,
  getOffboardingChecklist,
  updateChecklistItem,
  type ChecklistItemStatus,
  type OffboardingChecklist,
  advanceTermination,
  reviewLeaveRequest,
} from "@/lib/api/hr";

export type ReviewActionState = { ok: boolean; message: string };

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

const EXPIRED = {
  ok: false as const,
  message: "Your session has expired — sign in again.",
};

export async function reviewLeaveAction(
  requestId: string,
  decision: "approve" | "reject",
  notes: string,
): Promise<ReviewActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await reviewLeaveRequest(
    requestId,
    decision,
    notes.trim(),
    identity,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return {
    ok: true,
    message: `Leave request ${decision === "approve" ? "approved" : "rejected"}.`,
  };
}

export async function advanceTerminationAction(
  terminationId: string,
  step: "approve" | "finalize",
): Promise<ReviewActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await advanceTermination(terminationId, step, identity);
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return {
    ok: true,
    message:
      step === "approve" ? "Termination approved." : "Termination finalized.",
  };
}

// ── Offboarding checklist ────────────────────────────────────────────────────

export type ChecklistLoad =
  | { ok: true; checklist: OffboardingChecklist | null }
  | { ok: false; message: string };

export async function loadChecklistAction(
  employeeId: string,
): Promise<ChecklistLoad> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await getOffboardingChecklist(employeeId, identity);
  if (!res.ok) return { ok: false, message: res.error.message };
  return { ok: true, checklist: res.data };
}

export async function createChecklistAction(
  employeeId: string,
  terminationId: string,
): Promise<ChecklistLoad> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!identity.legalEntityId)
    return { ok: false, message: "No legal entity in your session." };
  const res = await createOffboardingChecklist(
    {
      legal_entity_id: identity.legalEntityId,
      employee_id: employeeId,
      termination_id: terminationId,
    },
    identity,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  return loadChecklistAction(employeeId);
}

export async function setChecklistItemAction(
  employeeId: string,
  itemId: string,
  status: ChecklistItemStatus,
): Promise<ChecklistLoad> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await updateChecklistItem(itemId, status, identity);
  if (!res.ok) return { ok: false, message: res.error.message };
  return loadChecklistAction(employeeId);
}
