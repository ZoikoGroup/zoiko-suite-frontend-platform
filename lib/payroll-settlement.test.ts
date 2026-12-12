import { describe, expect, it } from "vitest";
import type { PaymentInstruction, PaymentReadiness } from "@/lib/api/payroll";
import { payStage } from "@/lib/payroll-spec";
import {
  allSettled,
  settlementFromWire,
  settlementLabel,
  summarizeSettlement,
  type SettlementMap,
} from "@/lib/payroll-settlement";

function instr(id: string, state = "HANDED_OFF"): PaymentInstruction {
  return {
    instruction_id: id,
    instruction_type: "NET_PAY",
    amount: "100.00",
    currency: "GBP",
    value_date: "2026-12-28",
    state,
    fingerprint: "f",
    required_signatures: 1,
    signatures_collected: 1,
    version: 1,
    payment_id: `pay-${id}`,
  };
}

const ok = (status: string, conflict = false) =>
  ({
    available: true as const,
    status,
    finalitySource: null,
    conflict,
    updatedAt: null,
  });

describe("settlementFromWire", () => {
  it("reads the service's Go-cased keys", () => {
    const v = settlementFromWire({
      PaymentID: "p1",
      Status: "SETTLED",
      FinalitySource: "PROVIDER_CALLBACK",
      HasOpenConflict: false,
      UpdatedAt: "2026-12-28T10:00:00Z",
    });
    expect(v).toEqual({
      available: true,
      status: "SETTLED",
      finalitySource: "PROVIDER_CALLBACK",
      conflict: false,
      updatedAt: "2026-12-28T10:00:00Z",
    });
  });

  it("also accepts snake_case", () => {
    const v = settlementFromWire({ status: "PENDING", has_open_conflict: true });
    expect(v).toMatchObject({ available: true, status: "PENDING", conflict: true });
  });

  it("a body without a status is unavailable, never assumed", () => {
    expect(settlementFromWire({ PaymentID: "p1" }).available).toBe(false);
    expect(settlementFromWire(null).available).toBe(false);
    expect(settlementFromWire("x").available).toBe(false);
  });
});

describe("summarizeSettlement", () => {
  it("counts settled, failed, in flight and unknown separately", () => {
    const list = [instr("a"), instr("b"), instr("c"), instr("d")];
    const map: SettlementMap = {
      a: ok("SETTLED"),
      b: ok("RETURNED"),
      c: ok("PENDING"),
      d: { available: false, reason: "down" },
    };
    expect(summarizeSettlement(list, map)).toEqual({
      payable: 4,
      settled: 1,
      failed: 1,
      inFlight: 1,
      unknown: 1,
      conflicts: 0,
    });
  });

  it("leaves cancelled and superseded instructions out", () => {
    const list = [instr("a"), instr("b", "CANCELLED"), instr("c", "SUPERSEDED")];
    const s = summarizeSettlement(list, { a: ok("SETTLED") });
    expect(s.payable).toBe(1);
    expect(allSettled(s)).toBe(true);
  });

  it("an instruction with no payment id yet is unknown", () => {
    const s = summarizeSettlement([instr("a")], null);
    expect(s.unknown).toBe(1);
    expect(allSettled(s)).toBe(false);
  });

  it("an open conflict stops it counting as fully settled", () => {
    const s = summarizeSettlement([instr("a")], { a: ok("SETTLED", true) });
    expect(s.conflicts).toBe(1);
    expect(allSettled(s)).toBe(false);
  });

  it("nothing payable is not settled", () => {
    expect(allSettled(summarizeSettlement([], null))).toBe(false);
  });
});

describe("settlementLabel", () => {
  it("says so when there is no payment id or no read", () => {
    expect(settlementLabel(undefined)).toBe("No payment id yet");
    expect(settlementLabel({ available: false, reason: "x" })).toBe("Not available");
  });
  it("shows an open conflict next to the status", () => {
    expect(settlementLabel(ok("PENDING", true))).toBe("pending (conflict open)");
  });
});

describe("payStage with settlement", () => {
  const readiness = {
    promoted: true,
    instructions: {
      total: 2,
      truncated: false,
      by_state: { HANDED_OFF: 2 },
      banking_by_status: {},
      approvals_missing: 0,
      by_currency: [],
    },
  } as unknown as PaymentReadiness;
  const list = [instr("a"), instr("b")];

  it("is passed only when every payable instruction is SETTLED", () => {
    const s = summarizeSettlement(list, { a: ok("SETTLED"), b: ok("SETTLED") });
    expect(payStage(readiness, s).state).toBe("passed");
  });

  it("stays pending while any payment is still in flight or unknown", () => {
    const s = summarizeSettlement(list, { a: ok("SETTLED"), b: ok("PENDING") });
    expect(payStage(readiness, s).state).toBe("pending");
    const u = summarizeSettlement(list, { a: ok("SETTLED") });
    expect(payStage(readiness, u).state).toBe("pending");
  });

  it("is blocked when a payment was rejected or returned", () => {
    const s = summarizeSettlement(list, { a: ok("SETTLED"), b: ok("REJECTED") });
    expect(payStage(readiness, s).state).toBe("blocked");
  });

  it("without settlement it still never says passed", () => {
    expect(payStage(readiness, null).state).toBe("pending");
  });
});
