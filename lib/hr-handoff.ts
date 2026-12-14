// Presentation rules for the HR to Payroll handoff (spec J06, AT-14).
//
// The one rule that matters: HR completion and Payroll's acknowledgement are
// DIFFERENT facts and are never merged into one status. An action can be
// COMPLETED in HR while its handoff is still pending, or was rejected.
import type {
  WorkforceActionType,
  WorkforceHandoff,
  WorkforceHandoffState,
} from "@/lib/api/workforce";
import type { ChecklistItem, RegisterRow } from "@/lib/hr-console";

export type HandoffTone = "neutral" | "warning" | "success" | "danger";

export type HandoffView = {
  label: string;
  tone: HandoffTone;
  /** One sentence that says what is and is not true yet. */
  detail: string;
};

/** The action types whose completion a consumer needs (the service's own list). */
const HANDED_OFF: WorkforceActionType[] = ["ONBOARDING", "LEAVE", "LIFECYCLE"];

const TYPE_OF_CATEGORY: Partial<
  Record<RegisterRow["category"], WorkforceActionType>
> = { onboarding: "ONBOARDING", leave: "LEAVE" };

/**
 * Whether the console should offer "Hand off to Payroll" for a row. The service
 * is the authority and re-checks everything; this only avoids offering a button
 * that cannot work: the action must be registered, COMPLETED, of a handed-off
 * type, and it must name an employee, and that link must not be withheld from
 * this caller.
 */
export function canOfferHandoff(row: RegisterRow): boolean {
  const type = TYPE_OF_CATEGORY[row.category];
  return (
    !!row.registered &&
    !row.registered.redacted &&
    !!row.employeeId &&
    row.state === "COMPLETED" &&
    !!type &&
    HANDED_OFF.includes(type)
  );
}

const REASON_TEXT: Record<string, string> = {
  WORKER_CONTEXT_INVALID:
    "Payroll cannot pay this worker for this entity and date",
  WORKER_NOT_FOUND: "Payroll does not know this worker",
};

/** A rejection code in words; an unknown code is shown as the code itself. */
export function reasonText(code: string | undefined): string {
  if (!code) return "no reason given";
  return REASON_TEXT[code] ?? code.toLowerCase().replace(/_/g, " ");
}

export function describeHandoff(h: WorkforceHandoff | null): HandoffView {
  if (!h) {
    return {
      label: "Not handed off",
      tone: "neutral",
      detail:
        "HR has completed this action. Payroll has not been told yet, and nothing in Payroll has changed.",
    };
  }
  switch (h.handoff_state as WorkforceHandoffState) {
    case "PENDING":
      return {
        label: "Waiting for Payroll",
        tone: "warning",
        detail:
          h.attempts > 1
            ? `Sent again (attempt ${h.attempts}). Not complete until Payroll answers.`
            : "Sent to Payroll. This is not complete until Payroll answers.",
      };
    case "ACKNOWLEDGED":
      return {
        label: "Acknowledged by Payroll",
        tone: "success",
        detail: "Payroll received this and can pay the worker.",
      };
    case "REJECTED":
      return {
        label: "Rejected by Payroll",
        tone: "danger",
        detail: `${reasonText(h.reason_code)}. The HR action is still completed; fix the cause, then send it again.`,
      };
  }
}

export type HandoffStep = "request" | "retry" | "none";

/** The next step the console may offer for a handoff. */
export function nextHandoffStep(h: WorkforceHandoff | null): HandoffStep {
  if (!h) return "request";
  return h.handoff_state === "REJECTED" ? "retry" : "none";
}

/**
 * The "Payroll handoff" line of the readiness checklist, from the handoff the
 * service actually holds. `handoff` is undefined until it has been read; the
 * line then stays "not read" rather than guessing. Only a Payroll answer counts
 * as clear: a pending or missing handoff is never shown as done.
 */
export function handoffChecklistItem(
  row: RegisterRow,
  handoff: WorkforceHandoff | null | undefined,
): ChecklistItem {
  const label = "Payroll handoff";
  if (!row.registered)
    return { label, status: "not_read", text: "Not read here" };
  if (row.state !== "COMPLETED")
    return { label, status: "not_read", text: "After HR completes it" };
  if (handoff === undefined)
    return { label, status: "not_read", text: "Not read here" };
  const view = describeHandoff(handoff);
  return {
    label,
    status: handoff?.handoff_state === "ACKNOWLEDGED" ? "clear" : "attention",
    text: view.label,
  };
}
