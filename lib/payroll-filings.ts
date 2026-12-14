// What a payroll run's statutory filings mean for the console (spec ZS-PP-PAY-021-R
// F09, AT-18, AT-19). filing-tracker-svc owns the filings and the authority's
// answer; payroll-run-svc reads them per run and puts them on the close gate.
// Nothing here decides which returns are due: that is country configuration in
// filing-tracker-svc (spec decision D07).

import type { FilingRequirement } from "@/lib/api/compliance";
import type { RunFilings } from "@/lib/api/payroll";

export type FilingGateState = "passed" | "blocked" | "pending" | "unavailable";

/** The run's filing gate: only an authority acknowledgement passes it. */
export function filingGate(
  view: RunFilings | null | undefined,
  readError?: string,
): {
  state: FilingGateState;
  note: string;
} {
  if (!view) {
    return {
      state: "unavailable",
      note: readError
        ? `Statutory filings could not be read: ${readError}`
        : "Statutory filings could not be read, so nothing is assumed about them.",
    };
  }
  const s = view.summary;
  switch (s.state) {
    case "NONE_REGISTERED":
      return {
        state: "blocked",
        note: "No statutory filing is registered for this run. The close gate requires one.",
      };
    case "COMPLETE":
      return {
        state: "passed",
        note: `${s.confirmed} filing(s) acknowledged by the authority.`,
      };
    case "AWAITING_AUTHORITY":
      return {
        state: "pending",
        note: `${s.awaiting_authority} filing(s) sent and awaiting the authority's acknowledgement.`,
      };
    default: {
      const parts = [
        s.rejected ? `${s.rejected} rejected by the authority` : "",
        s.not_submitted ? `${s.not_submitted} not yet sent` : "",
        s.overdue ? `${s.overdue} overdue` : "",
      ].filter(Boolean);
      return {
        state: "blocked",
        note: `Filings need action: ${parts.join(", ")}.`,
      };
    }
  }
}

/** Words for a filing's status. A sent filing is never described as done (AT-18). */
export function filingStatusText(
  f: Pick<FilingRequirement, "status" | "overdue">,
): string {
  const base: Record<string, string> = {
    SCHEDULED: "Not sent",
    DRAFT_READY: "Draft ready, not sent",
    SUBMITTED: "Sent, awaiting authority acknowledgement",
    CONFIRMED: "Acknowledged by the authority",
    REJECTED: "Rejected by the authority",
    OVERDUE: "Not sent",
  };
  const text = base[f.status] ?? f.status;
  return f.overdue ? `${text} · overdue` : text;
}

export type FilingStep =
  { kind: "submit" } | { kind: "respond" } | { kind: "none"; reason: string };

/**
 * The next step this person may take on a filing. The service enforces who may do
 * what; this only avoids offering a step it would refuse for the person's own
 * submission.
 */
export function filingNextStep(
  f: Pick<FilingRequirement, "status" | "submitted_by">,
  principalId: string | null | undefined,
): FilingStep {
  switch (f.status) {
    case "CONFIRMED":
      return {
        kind: "none",
        reason: "The authority acknowledged this filing.",
      };
    case "SUBMITTED":
      if (principalId && f.submitted_by === principalId) {
        return {
          kind: "none",
          reason:
            "You sent this filing, so another person records the authority's answer.",
        };
      }
      return { kind: "respond" };
    default:
      return { kind: "submit" };
  }
}

/** A run's pay period as a filing period key: the pay date's month (YYYY-MM). */
export function defaultPeriodKey(payDate: string | null | undefined): string {
  return payDate && /^\d{4}-\d{2}/.test(payDate) ? payDate.slice(0, 7) : "";
}
