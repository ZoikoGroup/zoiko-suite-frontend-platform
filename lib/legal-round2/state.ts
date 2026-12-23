// What a Round 2 command form shows after a send. Nothing here is optimistic: `confirmed` exists only when the
// service answered 2xx, and its facts are read from the service's own response, never from what the reader typed.

import type { Refusal } from "./errors";

export type Round2State = {
  status: "idle" | "confirmed" | "accepted" | "refused";
  message: string;
  httpStatus?: number;
  /** Facts read back from the service's response. */
  facts?: [string, string][];
  refusal?: Refusal;
  /** True when the answer was definitive, so the next attempt must use a fresh idempotency key. */
  rotateKey?: boolean;
};

export const IDLE_ROUND2: Round2State = { status: "idle", message: "" };

const FACT_KEYS: [string, string][] = [
  ["status", "Status"],
  ["case_state", "Case state"],
  ["outcome_code", "Outcome"],
  ["target_state", "Target state"],
  ["reconciliation_status", "Reconciliation"],
  ["mode", "Mode"],
  ["verification_status", "Verification"],
  ["successor_version", "Decision version"],
  ["policy_version", "Rule version"],
  ["decision_date", "Decision date"],
  ["effective_date", "Effective date"],
  ["revoked_at", "Revoked at"],
  ["requested_count", "Events named"],
  ["requeued_count", "Events requeued"],
  ["skipped_count", "Events skipped"],
  ["expires_at", "Expires"],
  ["row_version", "Version now"],
  ["case_row_version", "Case version now"],
];

const show = (v: unknown): string | null =>
  v === null || v === undefined || v === "" ? null : typeof v === "object" ? null : String(v);

/** The facts a response carries, in a fixed order, so the reader sees what the service recorded. */
export function factsOf(record: unknown): [string, string][] {
  if (!record || typeof record !== "object") return [];
  const r = record as Record<string, unknown>;
  const out: [string, string][] = [];
  for (const [k, label] of FACT_KEYS) {
    const v = show(r[k]);
    if (v !== null) out.push([label, v]);
  }
  return out;
}
