"use server";

// Exceptions console: the changes a reader can make from the page. Each one
// goes to the service that owns the exception, with the reader's own session;
// the service checks the grant (EXCEPTION_CREATE / _UPDATE, ESCALATION_CREATE,
// PAYROLL_EXCEPTION_RESOLVE / _WAIVE) and its refusal is shown as it came.
//
// A case is read fresh before it is moved, so the move carries the version
// the reader is acting on (a stale move fails instead of overwriting) and the
// raiser is checked here: whoever raised a case may not resolve or close it
// (separation of duties; exception-escalation-svc does not check it itself).
// Duty-conflict exceptions are decided in Authorization, with its step-up and
// reason codes, not here.
//
// No action refreshes the page itself: the button that started it often
// exists only in the old status, and a refresh would take its dialog (and the
// result) away. The dialog refreshes the page when the reader closes the
// result (ActionDialog refreshOnClose).

import { cookies } from "next/headers";
import { SESSION_COOKIE, decodeSession, toIdentity, type SessionIdentity } from "@/lib/auth";
import type { ApiError } from "@/lib/api/client";
import {
  createEscalationRecord,
  getExceptionCase,
  logExceptionCase,
  setExceptionCaseStatus,
  type ExceptionCaseStatus,
  type ExceptionSeverity,
} from "@/lib/api/compliance";
import { decidePayrollException } from "@/lib/api/payroll";
import { CASE_TYPES, LINKED_TYPES, shortRef } from "@/lib/my-work-exceptions";
import type { AuthzResult } from "@/app/admin/authorization/state";

const EXPIRED: AuthzResult = { status: "signin", message: "Your session has expired. Sign in again." };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SEVERITIES: ExceptionSeverity[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];

async function requireIdentity(): Promise<SessionIdentity | null> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.email || !session.principalId || !session.tenantId) return null;
  return toIdentity(session);
}

function text(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

function fail(service: string, error: ApiError, what: string): AuthzResult {
  if (error.status === 401) return { status: "signin", message: `${service} did not accept your sign-in.` };
  if (error.status === 403) return { status: "refused", message: `${service} refused: your role is not granted to ${what} on this entity. Nothing was changed.` };
  if (error.status === 404) return { status: "refused", message: `${service} no longer has this record. Reload the page.` };
  if (error.status === 409) return { status: "refused", message: `${service} refused: the record has already moved on (someone else may have acted on it). Reload the page.` };
  if (error.status === 400) return { status: "refused", message: `${service} refused the request: ${error.message}` };
  if (error.kind === "unreachable" || error.kind === "timeout") return { status: "error", message: `${service} could not be reached, so nothing was changed. Try again in a minute.` };
  return { status: "error", message: `${service} could not complete it: ${error.message}` };
}

const SVC = "exception-escalation-svc";

// ── log ──────────────────────────────────────────────────────────────────────

export async function logExceptionAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const entity = text(fd, "legal_entity_id");
  const type = text(fd, "exception_type");
  const severity = text(fd, "severity_level") as ExceptionSeverity;
  const linkedType = text(fd, "linked_object_type");
  const linkedId = text(fd, "linked_object_id");
  const role = text(fd, "assigned_to_role").toUpperCase().replace(/\s+/g, "_");
  const toMe = fd.get("assign_to_me") === "on";

  if (!UUID.test(entity)) return { status: "error", message: "Choose the legal entity the exception belongs to." };
  if (!CASE_TYPES.some(([k]) => k === type)) return { status: "error", message: "Choose what kind of exception this is." };
  if (!SEVERITIES.includes(severity)) return { status: "error", message: "Choose a severity." };
  if (!LINKED_TYPES.some(([k]) => k === linkedType)) return { status: "error", message: "Choose what kind of record it is about." };
  if (!linkedId) return { status: "error", message: "Enter the ID of the record it is about." };

  const res = await logExceptionCase({
    identity,
    legalEntityId: entity,
    exceptionType: type,
    severityLevel: severity,
    linkedObjectType: linkedType,
    linkedObjectId: linkedId,
    assignedToRole: role || undefined,
    assignedToUser: toMe ? identity.principalId : undefined,
  });
  if (!res.ok) return fail(SVC, res.error, "raise exceptions");

  const c = res.data;
  return {
    status: "done",
    message: `Exception ${shortRef("EXC", c.exception_case_id)} is logged and open. It now shows in the register; someone other than you resolves it.`,
    details: [
      { label: "Reference", value: shortRef("EXC", c.exception_case_id) },
      { label: "Status", value: "Open" },
      { label: "Owner", value: toMe ? "You" : role ? `${role} (role)` : "Unassigned" },
    ],
  };
}

// ── compliance case moves ────────────────────────────────────────────────────

/** Which moves this page offers, from which statuses. */
const MOVES: Record<string, { to: ExceptionCaseStatus; from: ExceptionCaseStatus[]; done: string; separate: boolean; what: string }> = {
  investigate: { to: "INVESTIGATING", from: ["OPEN", "ESCALATED"], done: "is now being investigated", separate: false, what: "update exceptions" },
  resolve: { to: "RESOLVED", from: ["OPEN", "INVESTIGATING", "ESCALATED"], done: "is resolved", separate: true, what: "update exceptions" },
  close: { to: "CLOSED", from: ["RESOLVED"], done: "is closed", separate: true, what: "update exceptions" },
};

const STATUS_WORD: Record<string, string> = {
  OPEN: "open",
  INVESTIGATING: "being investigated",
  ESCALATED: "escalated",
  RESOLVED: "resolved",
  CLOSED: "closed",
};

export async function moveCaseAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;
  const id = text(fd, "case_id");
  const move = MOVES[text(fd, "move")];
  if (!UUID.test(id) || !move) return { status: "error", message: "This button is not wired to a case. Reload the page." };

  const fresh = await getExceptionCase(id, identity);
  if (!fresh.ok) return fail(SVC, fresh.error, "read exceptions");
  const c = fresh.data;
  const ref = shortRef("EXC", id);
  if (!move.from.includes(c.case_status)) {
    return { status: "refused", message: `${ref} is ${STATUS_WORD[c.case_status] ?? c.case_status.toLowerCase()} now, so it cannot be moved this way. Reload the page.` };
  }
  if (move.separate && c.created_by_principal_id === identity.principalId) {
    return { status: "refused", message: `You raised ${ref}, so someone else must ${move.to === "CLOSED" ? "close" : "resolve"} it (separation of duties). Assign it to a colleague or their role.` };
  }

  const res = await setExceptionCaseStatus({ identity, exceptionCaseId: id, status: move.to, expectedVersion: c.version });
  if (!res.ok) return fail(SVC, res.error, move.what);
  return { status: "done", message: `${ref} ${move.done}.` };
}

export async function escalateCaseAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;
  const id = text(fd, "case_id");
  const role = text(fd, "escalated_to_role").toUpperCase().replace(/\s+/g, "_");
  const reason = text(fd, "escalation_reason");
  if (!UUID.test(id)) return { status: "error", message: "This button is not wired to a case. Reload the page." };
  if (!role) return { status: "error", message: "Say who it goes to: the role that should take it over." };
  if (!reason) return { status: "error", message: "Say why it needs escalating. The reason is kept with the case." };

  const fresh = await getExceptionCase(id, identity);
  if (!fresh.ok) return fail(SVC, fresh.error, "read exceptions");
  const c = fresh.data;
  const ref = shortRef("EXC", id);
  if (c.case_status !== "OPEN" && c.case_status !== "INVESTIGATING") {
    return { status: "refused", message: `${ref} is ${STATUS_WORD[c.case_status] ?? c.case_status.toLowerCase()} now, so it cannot be escalated. Reload the page.` };
  }

  const record = await createEscalationRecord({ identity, exceptionCaseId: id, escalatedToRole: role, reason });
  if (!record.ok) return fail(SVC, record.error, "escalate exceptions");
  const moved = await setExceptionCaseStatus({ identity, exceptionCaseId: id, status: "ESCALATED", expectedVersion: c.version });
  if (!moved.ok) {
    const f = fail(SVC, moved.error, "update exceptions");
    return { ...f, message: `The escalation to ${role} was recorded, but the case status could not be set to Escalated: ${f.message}` };
  }
  return {
    status: "done",
    message: `${ref} is escalated to ${role}. The reason is kept with the case.`,
    details: [
      { label: "Escalated to", value: role },
      { label: "Reason", value: reason },
    ],
  };
}

// ── payroll ──────────────────────────────────────────────────────────────────

export async function decidePayrollAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;
  const id = text(fd, "exception_id");
  const decision = text(fd, "decision");
  const notes = text(fd, "resolution_notes");
  if (!id || (decision !== "resolve" && decision !== "waive")) return { status: "error", message: "This button is not wired to an exception. Reload the page." };
  if (!notes) return { status: "error", message: decision === "waive" ? "Say why it is accepted as it is." : "Say what was corrected." };

  const res = await decidePayrollException(id, decision, notes, identity);
  if (!res.ok) return fail("payroll-exceptions-svc", res.error, decision === "waive" ? "waive payroll exceptions" : "resolve payroll exceptions");
  return { status: "done", message: `${shortRef("PAY", id)} is ${decision === "waive" ? "waived" : "resolved"}. Your note is kept with it.` };
}
