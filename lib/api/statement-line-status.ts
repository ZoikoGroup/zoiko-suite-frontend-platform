// The statement-line statuses bank-reconciliation-svc can return, and what the console is allowed to claim about each.
// Pure (no imports) so it is tested directly.
//
// CTO directive ZS-BNK05-CTO-001 D6.3: show PENDING_CONFIRMATION; render a status this build does not know READ-ONLY
// and fail closed (never as "done", never with actions); an exception is not a resolved match; distinguish what is
// proposed, matched and pending approval; never claim completion from transport success.

export const STATEMENT_LINE_STATUSES = ["UNMATCHED", "PENDING_CONFIRMATION", "EXCEPTION", "MATCHED"] as const;

export type StatementLineStatus = (typeof STATEMENT_LINE_STATUSES)[number];

export function isStatementLineStatus(value: unknown): value is StatementLineStatus {
  return typeof value === "string" && (STATEMENT_LINE_STATUSES as readonly string[]).includes(value);
}

export type StatusTone = "warning" | "danger" | "success" | "info" | "neutral";

export type StatusPresentation = {
  /** False for a status this build does not know: shown as received, read-only, never as progress. */
  known: boolean;
  label: string;
  tone: StatusTone;
  /** What the status does and does not mean, in words. */
  meaning: string;
  /** Only MATCHED is a resolved match: a FINALIZED journal proved the line. */
  resolvedMatch: boolean;
  /** No decision has been made on this line yet (nobody matched it, flagged it, or confirmed a proposal). */
  undecided: boolean;
  /** Which of the console's actions the status allows. Empty means read-only. */
  actions: readonly ("match" | "flag")[];
};

export function presentStatus(raw: string | null | undefined): StatusPresentation {
  switch (raw) {
    case "UNMATCHED":
      return { known: true, label: "UNMATCHED", tone: "warning", resolvedMatch: false, undecided: true, actions: ["match", "flag"],
        meaning: "Nothing accounts for this line yet." };
    case "PENDING_CONFIRMATION":
      return { known: true, label: "PENDING CONFIRMATION", tone: "info", resolvedMatch: false, undecided: true, actions: [],
        meaning: "A match was proposed and is waiting for a different person to confirm it. It is not matched yet." };
    case "EXCEPTION":
      return { known: true, label: "EXCEPTION", tone: "danger", resolvedMatch: false, undecided: false, actions: ["match"],
        meaning: "Recorded as unexplained. It is an open item, not a match." };
    case "MATCHED":
      return { known: true, label: "MATCHED", tone: "success", resolvedMatch: true, undecided: false, actions: [],
        meaning: "Proven by a FINALIZED journal. Terminal." };
    default:
      return { known: false, label: String(raw ?? "UNKNOWN").slice(0, 40) || "UNKNOWN", tone: "neutral", resolvedMatch: false, undecided: true, actions: [],
        meaning: "This console does not recognise this status, so it is shown read-only and counted as undecided." };
  }
}

export type StatusCounts = {
  unmatched: number;
  pendingConfirmation: number;
  exception: number;
  matched: number;
  /** A status this build does not know. Never counted as matched. */
  unknown: number;
  /** unmatched + pendingConfirmation + unknown: lines no one has decided. */
  undecided: number;
};

export function countStatuses(statuses: readonly (string | null | undefined)[]): StatusCounts {
  const c: StatusCounts = { unmatched: 0, pendingConfirmation: 0, exception: 0, matched: 0, unknown: 0, undecided: 0 };
  for (const s of statuses) {
    switch (s) {
      case "UNMATCHED": c.unmatched += 1; break;
      case "PENDING_CONFIRMATION": c.pendingConfirmation += 1; break;
      case "EXCEPTION": c.exception += 1; break;
      case "MATCHED": c.matched += 1; break;
      default: c.unknown += 1;
    }
  }
  c.undecided = c.unmatched + c.pendingConfirmation + c.unknown;
  return c;
}

/** Whether a statement (a group of line statuses) has nothing left undecided. This is not "reconciled": exceptions may remain. */
export function allDecided(statuses: readonly (string | null | undefined)[]): boolean {
  return statuses.length > 0 && countStatuses(statuses).undecided === 0;
}
