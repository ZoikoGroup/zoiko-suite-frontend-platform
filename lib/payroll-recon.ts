// Reading reconciliation state for the console. The service decides everything
// (what matched, what breaks, who may certify); this only summarises its answer.

import type { ReconException, ReconRun } from "@/lib/api/payroll";

/** The most recently executed run, or null when none has been executed. */
export function latestReconRun(runs: ReconRun[]): ReconRun | null {
  if (runs.length === 0) return null;
  return [...runs].sort(
    (a, b) => Date.parse(b.executed_at) - Date.parse(a.executed_at),
  )[0];
}

export const isOpenReconException = (e: ReconException) =>
  e.state === "OPEN" || e.state === "ASSIGNED";

export type ReconState =
  | { kind: "not_run" }
  | { kind: "break"; open: number }
  | { kind: "awaiting_certification" }
  | { kind: "certified"; by: string };

/** Where reconciliation stands for a run, from its latest run and open exceptions. */
export function reconState(
  runs: ReconRun[],
  exceptions: ReconException[],
): ReconState {
  const run = latestReconRun(runs);
  if (!run) return { kind: "not_run" };
  const open = exceptions.filter(isOpenReconException).length;
  if (run.outcome !== "MATCHED" || open > 0) return { kind: "break", open };
  if (run.certified_at) {
    return { kind: "certified", by: run.certified_by ?? "" };
  }
  return { kind: "awaiting_certification" };
}

/** Only a MATCHED, uncertified latest run can be certified (the service re-checks). */
export function certifiableRun(runs: ReconRun[]): ReconRun | null {
  const run = latestReconRun(runs);
  return run && run.outcome === "MATCHED" && !run.certified_at ? run : null;
}
