"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import {
  SESSION_COOKIE,
  decodeSession,
  type SessionIdentity,
} from "@/lib/auth";
import {
  getLeaveBalances,
  getLeaveRequest,
  listEmployees,
  listHrCases,
  listLeaveRequests,
  listWorkforceAlerts,
} from "@/lib/api/hr";
import {
  assignWorkforceAction,
  createWorkforceHandoff,
  getWorkforceAction,
  listWorkforceActions,
  listWorkforceAudit,
  listWorkforceHandoffAudit,
  listWorkforceHandoffs,
  registerWorkforceAction,
  retryWorkforceHandoff,
  transitionWorkforceAction,
  type WorkforceHandoff,
  type WorkforceHandoffReceipt,
  type WorkforcePermitted,
  type WorkforceReceipt,
  type WorkforceState,
} from "@/lib/api/workforce";
import type { ApiError } from "@/lib/api/client";
import { previewLeave } from "@/lib/hr-leave-preview";
import {
  buildRegister,
  type ChecklistItem,
  mergeWithRegister,
  registrationBody,
  transitionNeedsReason,
} from "@/lib/hr-console";

export type WorkforceActionResult = { ok: boolean; message: string };

const EXPIRED: WorkforceActionResult = {
  ok: false,
  message: "Your session has expired — sign in again.",
};

const STATES = new Set<string>([
  "OPEN",
  "IN_PROGRESS",
  "WAITING_REVIEW",
  "BLOCKED",
  "COMPLETED",
  "CANCELLED",
]);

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

/** The service's own refusal code, when it sent one. */
function refusalCode(error: ApiError): string {
  const body = error.body as { error_code?: string } | undefined;
  return body?.error_code ?? "";
}

/**
 * Say what actually happened. Each refusal the service can give for a command
 * gets its own sentence, so a lost version race, a missing grant and a
 * separation-of-duties refusal are never all reported as "failed".
 */
function describeRefusal(error: ApiError): string {
  switch (refusalCode(error)) {
    case "version_conflict":
      return "This action changed since you loaded it. Nothing was overwritten; the list was refreshed, so review it and try again.";
    case "invalid_transition":
      return "That move is not allowed from the action's current state.";
    case "action_final":
      return "This action is completed or cancelled and can no longer change.";
    case "separation_of_duties":
      return "A different person must verify this: the verifier cannot be the person who submitted it for review.";
    case "not_assigned":
      return "Only the assigned person can start this action. Assign it first.";
    case "reason_required":
      return "A reason is required for this move.";
    case "evidence_required":
      return "Add evidence before submitting this action for review.";
    case "idempotency_key_reuse":
      return "This request was already used for a different command. Reload and try again.";
    case "forbidden":
      return "You are not authorised to do that on this action.";
    case "authz_unavailable":
      return "Authorisation could not be checked, so nothing was done. Try again shortly.";
    case "action_not_completed":
      return "HR has not completed this action yet, so there is nothing to hand off.";
    case "handoff_exists":
      return "This action was already handed off. Reload to see where it stands.";
    case "handoff_invalid_transition":
      return "The handoff has already moved on. Reload to see where it stands.";
    case "not_handoff_type":
      return "This kind of action is not handed off to Payroll.";
    case "prerequisites_unmet":
      return "A mandatory onboarding prerequisite is not met: this worker has an open work-eligibility alert. Resolve it in Compliance, then try again. Nothing was changed.";
    case "prerequisites_unavailable":
      return "The onboarding prerequisites could not be checked, so nothing was changed. Try again shortly.";
    case "no_employee_link":
      return "This action has no employee link, so there is nobody to hand off.";
    case "no_completion_record":
    case "source_event_mismatch":
      return "The HR decision this handoff depends on could not be confirmed. Nothing was sent.";
    case "handoff_not_found":
      return "That handoff no longer exists in your scope.";
    case "action_not_found":
      return "That action no longer exists in your scope.";
  }
  if (error.kind === "unreachable" || error.kind === "timeout") {
    return "The register could not be reached. Nothing was done; check the connection and retry.";
  }
  return error.message;
}

/**
 * Register every open source record that is not in the register yet.
 *
 * Re-derived on the server from the owning services, never from what the
 * browser sends, so a client cannot register something that is not really open.
 * Idempotent: a record already registered resolves to its existing entry.
 */
export async function syncRegisterAction(
  timeZone: string,
): Promise<WorkforceActionResult> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const entityId = identity.legalEntityId;
  if (!entityId)
    return { ok: false, message: "No legal entity in your session." };

  const [employees, leave, alerts, cases, register] = await Promise.all([
    listEmployees(identity),
    listLeaveRequests(identity),
    listWorkforceAlerts(identity),
    listHrCases(identity),
    listWorkforceActions(entityId, identity),
  ]);
  // Registering from a partial read could register against a stale picture,
  // so any unreadable source stops the run.
  if (!employees.ok || !leave.ok || !alerts.ok || !cases.ok) {
    return {
      ok: false,
      message:
        "A source service could not be read, so nothing was registered. Try again when it is reachable.",
    };
  }
  if (!register.ok)
    return { ok: false, message: describeRefusal(register.error) };

  const derived = buildRegister({
    employees: employees.data,
    leave: leave.data,
    alerts: alerts.data,
    cases: cases.data,
    entityId,
    timeZone,
    now: new Date(),
  });
  const { unregistered } = mergeWithRegister(
    derived,
    register.data.items,
    employees.data,
  );
  if (unregistered.length === 0) {
    return { ok: true, message: "Everything open is already in the register." };
  }

  let created = 0;
  const failures = new Map<string, number>();
  for (const row of unregistered.slice(0, 100)) {
    const res = await registerWorkforceAction(
      registrationBody(row, entityId, timeZone),
      identity,
    );
    if (res.ok) created++;
    else {
      const why = describeRefusal(res.error);
      failures.set(why, (failures.get(why) ?? 0) + 1);
    }
  }
  refresh();
  if (failures.size === 0) {
    const left = unregistered.length - 100;
    return {
      ok: true,
      message: `Registered ${created} item${created === 1 ? "" : "s"}.${left > 0 ? ` ${left} more remain; run it again.` : ""}`,
    };
  }
  const detail = [...failures.entries()]
    .map(([why, n]) => `${n}× ${why}`)
    .join(" ");
  return {
    ok: false,
    message: `Registered ${created} of ${unregistered.length}. ${detail}`,
  };
}

/**
 * Move a registered action. `attemptKey` identifies THIS decision (the browser
 * makes one when the form opens), so a double click or a retry after a lost
 * response replays the same command instead of recording it twice.
 */
export async function transitionWorkforceActionAction(input: {
  actionId: string;
  nextState: string;
  expectedVersion: number;
  reason: string;
  evidenceRef: string;
  fromState: string;
  attemptKey: string;
}): Promise<WorkforceActionResult> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!STATES.has(input.nextState) || !STATES.has(input.fromState))
    return { ok: false, message: "Choose a valid next state." };
  if (!input.attemptKey)
    return {
      ok: false,
      message: "The request has no identity; reload and try again.",
    };
  const next = input.nextState as WorkforceState;
  const reason = input.reason.trim();
  if (transitionNeedsReason(input.fromState as WorkforceState, next) && !reason)
    return { ok: false, message: "A reason is required for this move." };

  const res = await transitionWorkforceAction(
    input.actionId,
    {
      expected_version: input.expectedVersion,
      next_state: next,
      reason: reason || undefined,
      evidence_ref: input.evidenceRef.trim() || undefined,
    },
    input.attemptKey,
    identity,
  );
  if (!res.ok) {
    if (refusalCode(res.error) === "version_conflict") refresh();
    return { ok: false, message: describeRefusal(res.error) };
  }
  refresh();
  const r = res.data;
  return {
    ok: true,
    message: r.replayed
      ? `Already applied: this request had been recorded (receipt ${r.receipt.receipt_id.slice(0, 8)}).`
      : `Moved to ${r.action.action_state.toLowerCase().replace(/_/g, " ")} (receipt ${r.receipt.receipt_id.slice(0, 8)}, version ${r.action.row_version}).`,
  };
}

export async function assignWorkforceActionAction(input: {
  actionId: string;
  assignTo: "me" | string;
  expectedVersion: number;
  reason: string;
  attemptKey: string;
}): Promise<WorkforceActionResult> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const who =
    input.assignTo === "me" ? identity.principalId : input.assignTo.trim();
  if (!who) return { ok: false, message: "Choose who to assign it to." };
  const res = await assignWorkforceAction(
    input.actionId,
    {
      expected_version: input.expectedVersion,
      assigned_to: who,
      reason: input.reason.trim() || undefined,
    },
    input.attemptKey,
    identity,
  );
  if (!res.ok) {
    if (refusalCode(res.error) === "version_conflict") refresh();
    return { ok: false, message: describeRefusal(res.error) };
  }
  refresh();
  return {
    ok: true,
    message: res.data.replayed
      ? "Already assigned: this request had been recorded."
      : `Assigned (receipt ${res.data.receipt.receipt_id.slice(0, 8)}).`,
  };
}

export type WorkforceDetailResult =
  | {
      ok: true;
      permitted: WorkforcePermitted[];
      receipts: WorkforceReceipt[];
    }
  | { ok: false; message: string };

/** Authorised next steps and the full receipt trail for the drawer. */
export async function loadWorkforceDetailAction(
  actionId: string,
): Promise<WorkforceDetailResult> {
  const identity = await identityOrNull();
  if (!identity) return { ok: false, message: EXPIRED.message };
  const [detail, audit] = await Promise.all([
    getWorkforceAction(actionId, identity),
    listWorkforceAudit(actionId, identity),
  ]);
  if (!detail.ok) return { ok: false, message: describeRefusal(detail.error) };
  if (!audit.ok) return { ok: false, message: describeRefusal(audit.error) };
  return {
    ok: true,
    permitted: detail.data.permitted_actions,
    receipts: audit.data,
  };
}

export type WorkforceHandoffRead =
  | {
      ok: true;
      /** null when the action has not been handed off yet. */
      handoff: WorkforceHandoff | null;
      receipts: WorkforceHandoffReceipt[];
    }
  | { ok: false; message: string };

/** The handoff of one action and its receipt trail, for the drawer. */
export async function loadHandoffAction(
  actionId: string,
): Promise<WorkforceHandoffRead> {
  const identity = await identityOrNull();
  if (!identity) return { ok: false, message: EXPIRED.message };
  const entityId = identity.legalEntityId;
  if (!entityId)
    return { ok: false, message: "No legal entity in your session." };
  const list = await listWorkforceHandoffs(entityId, identity, { actionId });
  if (!list.ok) return { ok: false, message: describeRefusal(list.error) };
  const handoff = list.data[0] ?? null;
  if (!handoff) return { ok: true, handoff: null, receipts: [] };
  const audit = await listWorkforceHandoffAudit(handoff.handoff_id, identity);
  if (!audit.ok) return { ok: false, message: describeRefusal(audit.error) };
  return { ok: true, handoff, receipts: audit.data };
}

/**
 * Hand a completed action to Payroll. `attemptKey` identifies THIS request, so a
 * double click or a retry after a lost response replays it instead of sending
 * twice. HR completion is untouched: this only publishes it.
 */
export async function requestHandoffAction(input: {
  actionId: string;
  version: number;
  attemptKey: string;
}): Promise<WorkforceActionResult> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!input.attemptKey)
    return {
      ok: false,
      message: "The request has no identity; reload and try again.",
    };
  const res = await createWorkforceHandoff(
    {
      action_id: input.actionId,
      destination: "PAYROLL",
      version: input.version,
    },
    input.attemptKey,
    identity,
  );
  if (!res.ok) {
    if (refusalCode(res.error) === "version_conflict") refresh();
    return { ok: false, message: describeRefusal(res.error) };
  }
  refresh();
  return {
    ok: true,
    message: res.data.replayed
      ? "Already sent: this request had been recorded."
      : "Sent to Payroll. It is not complete until Payroll answers.",
  };
}

/** Send a rejected handoff again. Only a rejected handoff can be retried. */
export async function retryHandoffAction(input: {
  handoffId: string;
  expectedVersion: number;
  attemptKey: string;
}): Promise<WorkforceActionResult> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!input.attemptKey)
    return {
      ok: false,
      message: "The request has no identity; reload and try again.",
    };
  const res = await retryWorkforceHandoff(
    input.handoffId,
    { expected_version: input.expectedVersion },
    input.attemptKey,
    identity,
  );
  if (!res.ok) {
    if (refusalCode(res.error) === "version_conflict") refresh();
    return { ok: false, message: describeRefusal(res.error) };
  }
  refresh();
  return {
    ok: true,
    message: res.data.replayed
      ? "Already sent again: this request had been recorded."
      : `Sent to Payroll again (attempt ${res.data.handoff.attempts}).`,
  };
}

// ── Leave decision preview (reads only) ──────────────────────────────────────

export type LeavePreviewRead =
  { ok: true; lines: ChecklistItem[] } | { ok: false; message: string };

/**
 * What leave-absence-svc holds about one pending leave request, as preview
 * lines. It reads and decides nothing. A balance that cannot be read becomes a
 * "not read" line, never a zero; a request that cannot be read is an error.
 */
export async function loadLeavePreviewAction(
  requestId: string,
): Promise<LeavePreviewRead> {
  const identity = await identityOrNull();
  if (!identity) return { ok: false, message: EXPIRED.message };
  if (!requestId) return { ok: false, message: "No leave request given." };
  const req = await getLeaveRequest(requestId, identity);
  if (!req.ok)
    return {
      ok: false,
      message:
        "The leave request could not be read, so nothing can be previewed.",
    };
  const balances = await getLeaveBalances(req.data.employee_id, identity);
  return {
    ok: true,
    lines: previewLeave(
      req.data,
      balances.ok
        ? balances.data
        : balances.error.status === 403
          ? "forbidden"
          : undefined,
    ),
  };
}
