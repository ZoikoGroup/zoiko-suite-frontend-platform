import { describe, expect, it } from "vitest";
import type { PayrollException, PayrollRun } from "@/lib/api/payroll";
import {
  canCalculate,
  canFinalize,
  isOverdueException,
  exceptionsForRun,
  kpisFor,
  matchesRunSearch,
  periodKey,
  periodLabel,
  periodsOf,
  runsInPeriod,
  stageGroup,
  stageMix,
} from "@/lib/payroll-console";

function run(over: Partial<PayrollRun> = {}): PayrollRun {
  return {
    payroll_run_id: "r1",
    tenant_id: "t",
    legal_entity_id: "le",
    pay_period_code: "2026-10",
    period_start_date: "2026-10-01",
    period_end_date: "2026-10-31",
    payment_date: "2026-11-05",
    status: "INITIATED",
    is_shadow_run: false,
    total_gross_pay: 100,
    total_net_pay: 70,
    total_tax_deductions: 20,
    total_other_deductions: 10,
    total_employee_count: 5,
    finalized_at: null,
    jurisdiction_code: null,
    payment_currency: null,
    country_pack_version: null,
    country_pack_effective_date: null,
    payer_account_ref: null,
    created_by: "",
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-01T00:00:00Z",
    ...over,
  };
}

function exc(over: Partial<PayrollException> = {}): PayrollException {
  return {
    exception_id: "e1",
    tenant_id: "t",
    payroll_run_id: "r1",
    employee_id: "",
    exception_type: "X",
    severity: "WARNING",
    status: "OPEN",
    description: "",
    created_at: "2026-10-02T00:00:00Z",
    ...over,
  };
}

describe("status rules (payroll-run-svc)", () => {
  it("groups the six service statuses", () => {
    expect(stageGroup("COMPLETED")).toBe("paid");
    expect(stageGroup("INITIATED")).toBe("processing");
    expect(stageGroup("CALCULATED")).toBe("processing");
    expect(stageGroup("BLOCKED")).toBe("blocked");
    expect(stageGroup("ON_HOLD")).toBe("held");
    expect(stageGroup("REVERSED")).toBe("reversed");
  });

  it("offers calculate and finalize only where the service allows them", () => {
    expect(canCalculate(run({ status: "INITIATED" }))).toBe(true);
    expect(canCalculate(run({ status: "BLOCKED" }))).toBe(true);
    expect(canCalculate(run({ status: "COMPLETED" }))).toBe(false);
    expect(canFinalize(run({ status: "CALCULATED" }))).toBe(true);
    expect(canFinalize(run({ status: "INITIATED" }))).toBe(false);
  });
});

describe("periods", () => {
  it("keys a run by its pay date month and lists periods newest first", () => {
    const runs = [
      run(),
      run({ payroll_run_id: "r2", payment_date: "2026-12-05" }),
      run({ payroll_run_id: "r3" }),
    ];
    expect(periodKey(runs[0])).toBe("2026-11");
    expect(periodsOf(runs)).toEqual(["2026-12", "2026-11"]);
    expect(runsInPeriod(runs, "2026-11")).toHaveLength(2);
    expect(runsInPeriod(runs, "all")).toHaveLength(3);
    expect(periodLabel("2026-11")).toBe("Nov 2026");
  });
});

describe("kpisFor", () => {
  it("totals money over real runs only and counts open exceptions in the period", () => {
    const runs = [
      run(),
      run({
        payroll_run_id: "r2",
        total_gross_pay: 50,
        total_net_pay: 35,
        total_tax_deductions: 10,
        total_other_deductions: 5,
        total_employee_count: 9,
      }),
      run({
        payroll_run_id: "shadow",
        is_shadow_run: true,
        total_gross_pay: 999,
      }),
    ];
    const k = kpisFor(runs, [
      exc(),
      exc({ exception_id: "e2", severity: "BLOCKER", payroll_run_id: "r2" }),
      exc({ exception_id: "e3", status: "RESOLVED" }),
      exc({ exception_id: "e4", payroll_run_id: "other" }),
    ]);
    expect(k.gross).toBe(150);
    expect(k.net).toBe(105);
    expect(k.taxesAndDeductions).toBe(45);
    expect(k.employees).toBe(9);
    expect(k.openExceptions).toBe(2);
    expect(k.blockers).toBe(1);
  });
});

describe("lists", () => {
  it("counts the status mix without empty groups", () => {
    const mix = stageMix([
      run(),
      run({ status: "CALCULATED" }),
      run({ status: "COMPLETED" }),
    ]);
    expect(mix).toEqual([
      { group: "paid", label: "Completed", count: 1 },
      { group: "processing", label: "Processing", count: 2 },
    ]);
  });

  it("searches by run number and status label", () => {
    expect(matchesRunSearch(run(), "2026-10")).toBe(true);
    expect(matchesRunSearch(run({ status: "ON_HOLD" }), "on hold")).toBe(true);
    expect(matchesRunSearch(run(), "zzz")).toBe(false);
    expect(matchesRunSearch(run(), "  ")).toBe(true);
  });

  it("puts open blockers first for a run", () => {
    const list = exceptionsForRun(
      [
        exc({
          exception_id: "resolved",
          status: "RESOLVED",
          severity: "BLOCKER",
        }),
        exc({ exception_id: "warn" }),
        exc({ exception_id: "blocker", severity: "BLOCKER" }),
        exc({ exception_id: "elsewhere", payroll_run_id: "r9" }),
      ],
      "r1",
    );
    expect(list.map((e) => e.exception_id)).toEqual([
      "blocker",
      "warn",
      "resolved",
    ]);
  });
});

describe("isOverdueException", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  it("is overdue only when open with a passed deadline", () => {
    expect(
      isOverdueException(exc({ due_at: "2026-12-09T00:00:00Z" }), now),
    ).toBe(true);
    expect(
      isOverdueException(exc({ due_at: "2026-12-11T00:00:00Z" }), now),
    ).toBe(false);
    expect(
      isOverdueException(
        exc({ due_at: "2026-12-09T00:00:00Z", status: "RESOLVED" }),
        now,
      ),
    ).toBe(false);
    expect(
      isOverdueException(
        exc({ due_at: "2026-12-09T00:00:00Z", status: "IN_REVIEW" }),
        now,
      ),
    ).toBe(true);
  });
  it("no deadline recorded is never overdue", () => {
    expect(isOverdueException(exc(), now)).toBe(false);
    expect(isOverdueException(exc({ due_at: "garbage" }), now)).toBe(false);
  });
});
