import { describe, expect, it } from "vitest";
import type {
  PaymentInstruction,
  PayrollRun,
  ResultWorker,
} from "@/lib/api/payroll";
import {
  bulkMessage,
  instructionKey,
  instructionsFor,
  paymentDefaults,
  promotionInputs,
  workersToPay,
} from "@/lib/payroll-payments";

const run = (over: Partial<PayrollRun> = {}): PayrollRun => ({
  payroll_run_id: "r1",
  tenant_id: "t",
  legal_entity_id: "le",
  pay_period_code: "2026-11",
  period_start_date: "2026-11-01",
  period_end_date: "2026-11-30",
  payment_date: "2026-12-05",
  status: "COMPLETED",
  is_shadow_run: false,
  total_gross_pay: 0,
  total_net_pay: 0,
  total_tax_deductions: 0,
  total_other_deductions: 0,
  total_employee_count: 0,
  finalized_at: null,
  jurisdiction_code: "GB",
  payment_currency: "GBP",
  country_pack_version: null,
  country_pack_effective_date: null,
  payer_account_ref: "acct-1",
  created_by: "",
  created_at: "",
  updated_at: "",
  ...over,
});
const inst = (over: Partial<PaymentInstruction> = {}): PaymentInstruction => ({
  instruction_id: "i1",
  instruction_type: "NET_PAY",
  worker_id: "w1",
  amount: "10.0000",
  currency: "GBP",
  value_date: "2026-12-05",
  state: "DRAFT",
  fingerprint: "f",
  required_signatures: 1,
  signatures_collected: 0,
  version: 1,
  ...over,
});
const w = (id: string, net = "100.0000"): ResultWorker => ({
  worker_id: id,
  net_pay: net,
  currency: "GBP",
});

describe("promotionInputs", () => {
  it("needs a finalized, non-shadow run with a jurisdiction", () => {
    const ok = promotionInputs(run());
    expect(ok).toEqual({
      ok: true,
      value: { jurisdiction: "GB", asOf: "2026-12-05", periodId: "2026-12" },
    });
    expect(promotionInputs(run({ status: "CALCULATED" })).ok).toBe(false);
    expect(promotionInputs(run({ is_shadow_run: true })).ok).toBe(false);
    const noJur = promotionInputs(run({ jurisdiction_code: null }));
    expect(noJur.ok).toBe(false);
    if (!noJur.ok) expect(noJur.message).toMatch(/Nothing is guessed/);
  });
});

describe("paymentDefaults", () => {
  it("takes the payer account and pay date from the run", () => {
    expect(paymentDefaults(run())).toEqual({
      ok: true,
      value: { payer: "acct-1", valueDate: "2026-12-05" },
    });
  });
  it("refuses to guess a missing payer account", () => {
    const r = paymentDefaults(run({ payer_account_ref: null }));
    expect(r.ok).toBe(false);
  });
});

describe("workersToPay", () => {
  it("skips workers with a live instruction or nothing to pay", () => {
    const out = workersToPay(
      [w("a"), w("b"), w("c", "0.0000"), w("d")],
      [inst({ worker_id: "a" }), inst({ worker_id: "d", state: "CANCELLED" })],
    );
    expect(out.map((x) => x.worker_id)).toEqual(["b", "d"]);
  });
});

describe("bulk commands", () => {
  it("each step applies only to its own state", () => {
    const all = [
      inst({ state: "DRAFT" }),
      inst({ state: "VALIDATED", instruction_id: "i2" }),
      inst({ state: "APPROVED", instruction_id: "i3" }),
      inst({ state: "HANDED_OFF", instruction_id: "i4" }),
    ];
    expect(
      instructionsFor("validate", all).map((i) => i.instruction_id),
    ).toEqual(["i1"]);
    expect(
      instructionsFor("approve", all).map((i) => i.instruction_id),
    ).toEqual(["i2"]);
    expect(instructionsFor("submit", all).map((i) => i.instruction_id)).toEqual(
      ["i3"],
    );
  });
  it("idempotency key is stable per run and worker and bounded", () => {
    expect(instructionKey("rr", "w")).toBe(instructionKey("rr", "w"));
    expect(instructionKey("rr", "w")).not.toBe(instructionKey("rr", "x"));
    expect(instructionKey("a".repeat(200), "w").length).toBe(128);
  });
  it("message gives counts then distinct reasons", () => {
    expect(bulkMessage("Approve", { done: 2, failed: [] })).toBe(
      "Approve: 2 done, 0 failed.",
    );
    expect(
      bulkMessage("Approve", { done: 1, failed: ["SoD", "SoD", "stale"] }),
    ).toBe("Approve: 1 done, 3 failed. SoD · stale");
  });
});
