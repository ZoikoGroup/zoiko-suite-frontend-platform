// Settlement of payroll payments, as payment-status-svc records it. A Banking
// hand-off is not settlement: this is the only place the console treats a
// payment as paid, and only when that service says SETTLED for every payable
// instruction. Anything unread, unknown or in conflict stays visibly unresolved.

import type { PaymentInstruction } from "@/lib/api/payroll";

export type SettlementView =
  | {
      available: true;
      status: string;
      finalitySource: string | null;
      conflict: boolean;
      updatedAt: string | null;
    }
  | { available: false; reason: string };

/** Keyed by instruction_id. */
export type SettlementMap = Record<string, SettlementView>;

export type SettlementSummary = {
  /** Instructions that count (not cancelled or superseded). */
  payable: number;
  settled: number;
  /** REJECTED or RETURNED: money did not arrive. */
  failed: number;
  /** Known status that is not final yet. */
  inFlight: number;
  /** No payment id yet, or the status could not be read. */
  unknown: number;
  conflicts: number;
};

const NOT_PAYABLE = new Set(["CANCELLED", "SUPERSEDED"]);

export function summarizeSettlement(
  instructions: PaymentInstruction[],
  map: SettlementMap | null | undefined,
): SettlementSummary {
  const s: SettlementSummary = {
    payable: 0,
    settled: 0,
    failed: 0,
    inFlight: 0,
    unknown: 0,
    conflicts: 0,
  };
  for (const i of instructions) {
    if (NOT_PAYABLE.has(i.state)) continue;
    s.payable++;
    const v = map?.[i.instruction_id];
    if (!v || !v.available) {
      s.unknown++;
      continue;
    }
    if (v.conflict) s.conflicts++;
    if (v.status === "SETTLED") s.settled++;
    else if (v.status === "REJECTED" || v.status === "RETURNED") s.failed++;
    else if (v.status === "CANCELLED") s.payable--;
    else s.inFlight++;
  }
  return s;
}

/** Fully settled: every payable instruction SETTLED, none in conflict. */
export function allSettled(s: SettlementSummary): boolean {
  return s.payable > 0 && s.settled === s.payable && s.conflicts === 0;
}

/** Read one field of the service's response, whether it is Go-cased or snake_case. */
function pick(raw: Record<string, unknown>, ...keys: string[]): unknown {
  for (const k of keys) if (raw[k] !== undefined && raw[k] !== null) return raw[k];
  return undefined;
}

/** Turn payment-status-svc's body into a view; a body with no status is unavailable. */
export function settlementFromWire(raw: unknown): SettlementView {
  if (!raw || typeof raw !== "object")
    return { available: false, reason: "The status service sent no body." };
  const r = raw as Record<string, unknown>;
  const status = pick(r, "Status", "status");
  if (typeof status !== "string" || status === "")
    return { available: false, reason: "The status service sent no status." };
  const source = pick(r, "FinalitySource", "finality_source");
  const updated = pick(r, "UpdatedAt", "updated_at");
  return {
    available: true,
    status,
    finalitySource: typeof source === "string" && source ? source : null,
    conflict: pick(r, "HasOpenConflict", "has_open_conflict") === true,
    updatedAt: typeof updated === "string" ? updated : null,
  };
}

export function settlementLabel(v: SettlementView | undefined): string {
  if (!v) return "No payment id yet";
  if (!v.available) return "Not available";
  const base = v.status.replaceAll("_", " ").toLowerCase();
  return v.conflict ? `${base} (conflict open)` : base;
}
