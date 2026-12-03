import { describe, expect, it } from "vitest";
import type {
  PaymentReadiness,
  PayrollException,
  PayrollRun,
  ReconRun,
} from "@/lib/api/payroll";
import {
  closeStage,
  cycleStages,
  gateChecks,
  openBlockersFor,
  payStage,
  releaseDecision,
  releasePill,
  specKpis,
  totalsDelta,
  totalsReconcile,
  validationPill,
} from "@/lib/payroll-spec";

function run(over: Partial<PayrollRun> = {}): PayrollRun {
  return {
    payroll_run_id: "r1",
    tenant_id: "t",
    legal_entity_id: "le1",
    pay_period_code: "2026-11",
    period_start_date: "2026-11-01",
    period_end_date: "2026-11-30",
    payment_date: "2026-12-05",
    status: "CALCULATED",
    is_shadow_run: false,
    total_gross_pay: 1000,
    total_net_pay: 700,
    total_tax_deductions: 200,
    total_other_deductions: 100,
    total_employee_count: 10,
    finalized_at: null,
    jurisdiction_code: null,
    payment_currency: null,
    country_pack_version: null,
    country_pack_effective_date: null,
    payer_account_ref: null,
    created_by: "",
    created_at: "",
    updated_at: "",
    ...over,
  };
}
const blocker = (
  runId = "r1",
  status: PayrollException["status"] = "OPEN",
): PayrollException => ({
  exception_id: "e" + runId + status,
  tenant_id: "t",
  payroll_run_id: runId,
  employee_id: "",
  exception_type: "X",
  severity: "BLOCKER",
  status,
  description: "",
  created_at: "",
});
const state = (r: PayrollRun, n = 0) =>
  Object.fromEntries(cycleStages(r, n).map((s) => [s.key, s.state]));

describe("cycle stages follow the real run status", () => {
  it("INITIATED: prepared, nothing validated", () => {
    expect(state(run({ status: "INITIATED" }))).toMatchObject({
      prepare: "passed",
      validate: "not_started",
      approve: "not_started",
    });
  });
  it("CALCULATED: validated, awaiting approval", () => {
    expect(state(run())).toMatchObject({
      validate: "passed",
      reconcile: "passed",
      approve: "pending",
    });
  });
  it("COMPLETED: approval passed", () => {
    expect(state(run({ status: "COMPLETED" })).approve).toBe("passed");
  });
  it("BLOCKED or an open blocker blocks validation", () => {
    expect(state(run({ status: "BLOCKED" })).validate).toBe("blocked");
    expect(state(run(), 2).validate).toBe("blocked");
  });
  it("Pay and Close are never green: the console cannot verify them", () => {
    const s = state(run({ status: "COMPLETED" }));
    expect(s.pay).toBe("unavailable");
    expect(s.close).toBe("unavailable");
  });
});

describe("totals control", () => {
  it("passes when gross - tax - other = net, flags a gap", () => {
    expect(totalsDelta(run())).toBe(0);
    expect(totalsReconcile(run())).toBe(true);
    expect(totalsReconcile(run({ total_net_pay: 650 }))).toBe(false);
    expect(totalsDelta(run({ total_net_pay: 650 }))).toBe(50);
  });
  it("a mismatch blocks the reconcile stage", () => {
    expect(state(run({ total_net_pay: 650 })).reconcile).toBe("blocked");
  });
});

describe("gate checks and release", () => {
  it("statutory pack and bank are unavailable, never passed", () => {
    const checks = gateChecks(run({ status: "COMPLETED" }), null, 0);
    expect(checks.find((c) => c.key === "pack")?.state).toBe("unavailable");
    expect(checks.find((c) => c.key === "bank")?.state).toBe("unavailable");
  });
  it("a recorded pack is pending (reference only), never passed", () => {
    const r = run({
      country_pack_version: "UK-2026.1",
      country_pack_effective_date: "2026-04-06",
    });
    const c = gateChecks(r, null, 0).find((x) => x.key === "pack");
    expect(c?.state).toBe("pending");
    expect(c?.note).toMatch(/UK-2026.1/);
  });
  it("release is never allowed and says why", () => {
    const r = run({ status: "COMPLETED" });
    const d = releaseDecision(r, gateChecks(r, null, 0));
    expect(d.allowed).toBe(false);
    expect(d.reason).toMatch(/cannot be verified/);
    const blocked = run({ status: "BLOCKED" });
    expect(
      releaseDecision(blocked, gateChecks(blocked, null, 0)).reason,
    ).toMatch(/blocked/);
  });
  it("prefers the service's own blocker count when it was read", () => {
    const checks = gateChecks(
      run(),
      {
        payroll_run_id: "r1",
        total_exceptions: 1,
        blocker_count: 1,
        warning_count: 0,
        can_release: false,
      },
      0,
    );
    expect(checks[0].state).toBe("blocked");
  });
});

describe("register pills", () => {
  it("maps validation and release columns", () => {
    expect(validationPill(run({ status: "INITIATED" }), 0).label).toBe(
      "Not calculated",
    );
    expect(validationPill(run({ status: "BLOCKED" }), 0).state).toBe("blocked");
    expect(validationPill(run(), 0).label).toBe("Validated");
    expect(releasePill(run(), 0).label).toBe("Review");
    expect(releasePill(run(), 1).label).toBe("Blocked");
    expect(releasePill(run({ status: "COMPLETED" }), 0).label).toBe(
      "Finalized",
    );
  });
});

describe("spec cards", () => {
  it("counts runs, employees once per entity, blockers and awaiting approval", () => {
    const runs = [
      run(),
      run({ payroll_run_id: "r2", total_employee_count: 12 }),
      run({
        payroll_run_id: "r3",
        legal_entity_id: "le2",
        total_employee_count: 5,
        status: "INITIATED",
      }),
      run({
        payroll_run_id: "sh",
        is_shadow_run: true,
        total_employee_count: 99,
      }),
    ];
    const k = specKpis(runs, [
      blocker("r1"),
      blocker("r3"),
      blocker("r2", "RESOLVED"),
      blocker("sh"),
    ]);
    expect(k.runs).toBe(3);
    expect(k.employees).toBe(17);
    expect(k.blockingExceptions).toBe(2);
    expect(k.awaitingApproval).toBe(2);
    expect(
      openBlockersFor("r1", [blocker("r1"), blocker("r1", "WAIVED")]),
    ).toBe(1);
  });
});

const ready = (over: Partial<PaymentReadiness> = {}): PaymentReadiness => ({
  payroll_run_id: "r1",
  run_status: "COMPLETED",
  promoted: true,
  note: "",
  ...over,
});

describe("pay and close from the readiness read", () => {
  it("unavailable when the readiness could not be read", () => {
    expect(payStage(null).state).toBe("unavailable");
    expect(closeStage(undefined).state).toBe("unavailable");
  });
  it("not started until the run is promoted and instructions exist", () => {
    expect(payStage(ready({ promoted: false })).state).toBe("not_started");
    expect(
      payStage(
        ready({
          instructions: {
            total: 0,
            truncated: false,
            by_state: {},
            banking_by_status: {},
            approvals_missing: 0,
            by_currency: [],
          },
        }),
      ).state,
    ).toBe("not_started");
  });
  it("handed to Banking is pending, never passed, and says settlement is not read", () => {
    const s = payStage(
      ready({
        instructions: {
          total: 3,
          truncated: false,
          by_state: { HANDED_OFF: 2, APPROVED: 1 },
          banking_by_status: { SUBMITTED: 2 },
          approvals_missing: 0,
          by_currency: [],
        },
      }),
    );
    expect(s.state).toBe("pending");
    expect(s.note).toMatch(/2 handed to Banking/);
    expect(s.note).toMatch(/Settlement is not read/);
  });
  it("close follows the service's close gate", () => {
    const g = { period_id: "p", accepted_results: 1, warnings: [] };
    expect(
      closeStage(ready({ close_gate: { ...g, open: true, blockers: [] } }))
        .state,
    ).toBe("passed");
    const blocked = closeStage(
      ready({
        close_gate: {
          ...g,
          open: false,
          blockers: [{ code: "RECONCILIATION_NOT_RUN", detail: "none run" }],
        },
      }),
    );
    expect(blocked.state).toBe("blocked");
    expect(blocked.note).toMatch(/RECONCILIATION_NOT_RUN/);
    expect(closeStage(ready({ close_gate_note: "not permitted" })).note).toBe(
      "not permitted",
    );
  });
  it("release stays disabled even when everything is evidenced", () => {
    const r = run({ status: "COMPLETED" });
    const rd = ready({
      close_gate: {
        period_id: "p",
        accepted_results: 1,
        warnings: [],
        open: true,
        blockers: [],
      },
    });
    expect(releaseDecision(r, gateChecks(r, null, 0, rd)).allowed).toBe(false);
  });
});

describe("reconcile stage from the payment reconciliation", () => {
  const rr = (o: Partial<ReconRun> = {}): ReconRun => ({
    recon_run_id: "a",
    run_ref_id: "rr",
    outcome: "MATCHED",
    population_hash: "h",
    assertions: [],
    exception_count: 0,
    executed_by: "p1",
    executed_at: "2026-12-01T10:00:00Z",
    ...o,
  });
  const stage = (recon: { runs: ReconRun[]; exceptions: [] }, r = run()) =>
    cycleStages(r, 0, null, recon).find((s) => s.key === "reconcile")!;

  it("not run, awaiting certification and certified", () => {
    expect(stage({ runs: [], exceptions: [] }).state).toBe("pending");
    expect(stage({ runs: [rr()], exceptions: [] }).state).toBe("pending");
    expect(
      stage({
        runs: [
          rr({ certified_at: "2026-12-02T00:00:00Z", certified_by: "p2" }),
        ],
        exceptions: [],
      }).state,
    ).toBe("passed");
  });
  it("a break blocks", () => {
    expect(
      stage({ runs: [rr({ outcome: "BREAK" })], exceptions: [] }).state,
    ).toBe("blocked");
  });
  it("a totals mismatch still blocks even when reconciliation is certified", () => {
    const certified = rr({ certified_at: "2026-12-02T00:00:00Z" });
    expect(
      stage({ runs: [certified], exceptions: [] }, run({ total_net_pay: 650 }))
        .state,
    ).toBe("blocked");
  });
  it("without a reconciliation read it falls back to the totals check", () => {
    expect(
      cycleStages(run(), 0).find((s) => s.key === "reconcile")?.state,
    ).toBe("passed");
  });
});
