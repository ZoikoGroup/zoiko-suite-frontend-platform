import { describe, expect, it } from "vitest";
import type { SoDException, SoDRule } from "@/lib/api/authorization";
import type { PayrollException } from "@/lib/api/payroll";
import {
  ageing,
  byDomain,
  caseRow,
  delta,
  dueText,
  href,
  isOverdue,
  kpisOf,
  payrollRow,
  rowsFor,
  severitySplit,
  snapshotAt,
  sodRow,
  sodSeverity,
  tabCounts,
  toCsv,
  topTypes,
  trend,
  type CaseRecord,
  type Names,
} from "./my-work-exceptions";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 1, 12);
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
const ME = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";
const ENTITY = "33333333-3333-3333-3333-333333333333";

const names: Names = {
  person: (id) => (id === OTHER ? "Priya Patel" : id ? "Someone" : "—"),
  entity: (id) => (id === ENTITY ? "Zoiko UK" : "—"),
};

function aCase(over: Partial<CaseRecord> = {}): CaseRecord {
  return {
    exception_case_id: "aaaaaaaa-0000-0000-0000-000000000001",
    tenant_id: "t",
    legal_entity_id: ENTITY,
    exception_type: "MISSED_DEADLINE",
    severity_level: "HIGH",
    linked_object_type: "FILING",
    linked_object_id: "bbbbbbbb-0000-0000-0000-000000000001",
    case_status: "OPEN",
    created_by_principal_id: OTHER,
    created_at: iso(2),
    updated_at: iso(2),
    version: 3,
    ...over,
  };
}

function aSod(over: Partial<SoDException> = {}): SoDException {
  return {
    sod_exception_id: "cccccccc-0000-0000-0000-000000000001",
    tenant_id: "t",
    sod_rule_id: "rule-1",
    principal_id: OTHER,
    compensating_control: "Monthly CFO review",
    reason: "Small team",
    status: "REQUESTED",
    requested_by: ME,
    effective_from: iso(3),
    expires_at: new Date(NOW + 10 * DAY).toISOString(),
    created_at: iso(3),
    ...over,
  };
}

const RULE: SoDRule = {
  sod_rule_id: "rule-1",
  domain_code: "TREASURY",
  action_a: "payment.create",
  action_b: "payment.release",
  conflict_type: "STATIC_CRITICAL",
  jurisdiction_id: null,
  tenant_id: null,
  active_flag: true,
  created_at: iso(100),
};

function aPayroll(over: Partial<PayrollException> = {}): PayrollException {
  return {
    exception_id: "dddddddd-0000-0000-0000-000000000001",
    tenant_id: "t",
    payroll_run_id: "run-1",
    employee_id: "emp-1",
    exception_type: "NEGATIVE_NET_PAY",
    severity: "BLOCKER",
    status: "OPEN",
    description: "Net pay below zero",
    created_at: iso(5),
    ...over,
  };
}

describe("rows", () => {
  it("maps a compliance case to one vocabulary", () => {
    const r = caseRow(aCase(), names, ME);
    expect(r).toMatchObject({
      key: "case:aaaaaaaa-0000-0000-0000-000000000001",
      ref: "EXC-AAAAAAAA",
      title: "Missed deadline",
      domain: "Tax & Regulatory",
      entity: "Zoiko UK",
      severity: "high",
      statusLabel: "Open",
      stage: "open",
      owner: "Unassigned",
      raisedBy: "Priya Patel",
      version: 3,
    });
    expect(r.dueAt).toBe(NOW - 2 * DAY + 7 * DAY);
  });

  it("follows the linked record for the domain and the role for the owner", () => {
    expect(caseRow(aCase({ linked_object_type: "CONTRACT" }), names, ME).domain).toBe("Legal & Contracts");
    expect(caseRow(aCase({ linked_object_type: "POLICY" }), names, ME).domain).toBe("Governance & Compliance");
    expect(caseRow(aCase({ assigned_to_role: "COMPLIANCE_OFFICER" }), names, ME).owner).toBe("Compliance officer (role)");
    expect(caseRow(aCase({ assigned_to_user: ME }), names, ME).owner).toBe("You");
  });

  it("puts investigating and escalated cases in progress and resolved/closed ones finished", () => {
    expect(caseRow(aCase({ case_status: "INVESTIGATING" }), names, ME).stage).toBe("in_progress");
    expect(caseRow(aCase({ case_status: "ESCALATED" }), names, ME).stage).toBe("in_progress");
    const done = caseRow(aCase({ case_status: "CLOSED", updated_at: iso(1) }), names, ME);
    expect(done.stage).toBe("resolved");
    expect(done.resolvedAt).toBe(NOW - DAY);
  });

  it("rates a duty conflict by its rule and is due at its expiry", () => {
    const r = sodRow(aSod(), RULE, names, ME);
    expect(r).toMatchObject({ severity: "critical", stage: "open", statusLabel: "Awaiting approval", domain: "Organization & Access", owner: "You" });
    expect(r.title).toBe("Duty conflict · Treasury");
    expect(r.detail).toBe("payment.create + payment.release");
    expect(r.dueAt).toBe(NOW + 10 * DAY);
    expect(sodRow(aSod(), undefined, names, ME).severity).toBe("unrated");
    expect(sodSeverity({ conflict_type: "STATIC_HIGH" })).toBe("high");
    expect(sodSeverity({ conflict_type: "OWN_OBJECT_FORBIDDEN" })).toBe("high");
    expect(sodRow(aSod({ status: "APPROVED", decided_at: iso(1) }), RULE, names, ME).statusLabel).toBe("In force");
  });

  it("maps payroll severities onto ours and keeps the source word", () => {
    const r = payrollRow(aPayroll(), names, ME);
    expect(r).toMatchObject({ severity: "critical", sourceSeverity: "Blocker", domain: "People & Payroll", title: "Negative net pay", owner: "Unassigned" });
    expect(payrollRow(aPayroll({ severity: "WARNING" }), names, ME).severity).toBe("medium");
    const waived = payrollRow(aPayroll({ status: "WAIVED", resolved_at: iso(1), resolved_by: OTHER }), names, ME);
    expect(waived).toMatchObject({ stage: "resolved", statusLabel: "Waived", owner: "Priya Patel" });
  });
});

describe("overdue and wording", () => {
  it("is overdue past the severity target, never once resolved", () => {
    const critical = caseRow(aCase({ severity_level: "CRITICAL", created_at: iso(2) }), names, ME);
    expect(isOverdue(critical, NOW)).toBe(true);
    expect(dueText(critical, NOW)).toBe("1 day overdue");
    const low = caseRow(aCase({ severity_level: "LOW", created_at: iso(2) }), names, ME);
    expect(isOverdue(low, NOW)).toBe(false);
    expect(dueText(low, NOW)).toBe("28 days left");
    expect(isOverdue(caseRow(aCase({ severity_level: "CRITICAL", case_status: "RESOLVED" }), names, ME), NOW)).toBe(false);
  });

  it("calls a duty conflict overdue once it outlives its expiry", () => {
    expect(isOverdue(sodRow(aSod({ status: "APPROVED", expires_at: iso(1) }), RULE, names, ME), NOW)).toBe(true);
  });
});

function sample() {
  return [
    caseRow(aCase({ exception_case_id: "a1", created_at: iso(1.5), severity_level: "CRITICAL" }), names, ME), // open, overdue (1-day target, 36 hours old)
    caseRow(aCase({ exception_case_id: "a2", created_at: iso(3), case_status: "INVESTIGATING", updated_at: iso(2), assigned_to_user: ME }), names, ME),
    caseRow(aCase({ exception_case_id: "a3", created_at: iso(40), case_status: "RESOLVED", updated_at: iso(35), linked_object_type: "CONTRACT" }), names, ME),
    sodRow(aSod({ sod_exception_id: "s1" }), RULE, names, ME),
    payrollRow(aPayroll({ exception_id: "p1", created_at: iso(20), severity: "INFO" }), names, ME),
  ];
}

describe("tabs, KPIs and filters", () => {
  it("counts each tab, and each KPI card equals its tab", () => {
    const rows = sample();
    const counts = tabCounts(rows, NOW);
    expect(counts).toEqual({ all: 5, open: 3, progress: 1, overdue: 1, resolved: 1 });
    const k = kpisOf(rows, NOW);
    expect(k.current).toEqual({ total: 5, open: 3, progress: 1, resolved: 1, overdue: 1 });
    // The sparkline ends at today's figure.
    expect(k.spark.total.at(-1)).toBe(5);
  });

  it("reconstructs the register 30 days ago from the rows' dates", () => {
    const rows = sample();
    const before = snapshotAt(rows, NOW - 30 * DAY);
    // Only a3 (raised 40 days ago, resolved 35 days ago) existed then.
    expect(before).toEqual({ total: 1, open: 0, progress: 0, resolved: 1, overdue: 0 });
    expect(delta(5, 1)).toBe(400);
    expect(delta(3, 0)).toBeNull();
    expect(delta(0, 0)).toBe(0);
  });

  it("searches, filters and sorts", () => {
    const rows = sample();
    expect(rowsFor(rows, { q: "treasury" }, "all", NOW, ME).map((r) => r.id)).toEqual(["s1"]);
    expect(rowsFor(rows, { domain: "Legal & Contracts" }, "all", NOW, ME).map((r) => r.id)).toEqual(["a3"]);
    // A duty-conflict exception is owned by whoever requested it.
    expect(rowsFor(rows, { owner: "me" }, "all", NOW, ME).map((r) => r.id)).toEqual(["a2", "s1"]);
    expect(rowsFor(rows, { severity: "critical" }, "all", NOW, ME).map((r) => r.id).sort()).toEqual(["a1", "s1"]);
    expect(rowsFor(rows, { source: "payroll" }, "all", NOW, ME).map((r) => r.id)).toEqual(["p1"]);
    expect(rowsFor(rows, { entity: "none" }, "all", NOW, ME).map((r) => r.id).sort()).toEqual(["p1", "s1"]);
    expect(rowsFor(rows, {}, "all", NOW, ME).map((r) => r.id)).toEqual(["a1", "a2", "s1", "p1", "a3"]);
    expect(rowsFor(rows, { sort: "oldest" }, "all", NOW, ME)[0].id).toBe("a3");
    expect(rowsFor(rows, { sort: "severity" }, "all", NOW, ME).slice(0, 2).map((r) => r.severity)).toEqual(["critical", "critical"]);
    expect(rowsFor(rows, {}, "overdue", NOW, ME).map((r) => r.id)).toEqual(["a1"]);
  });

  it("builds URLs that drop empty values", () => {
    expect(href({ tab: "open", q: "" }, { page: "2" })).toBe("/admin/my-work/exceptions?tab=open&page=2");
    expect(href({})).toBe("/admin/my-work/exceptions");
  });
});

describe("charts", () => {
  it("splits by severity with whole percentages", () => {
    const s = severitySplit(sample());
    expect(s.map((x) => [x.key, x.count, x.pct])).toEqual([
      ["critical", 2, 40],
      ["high", 2, 40],
      ["medium", 0, 0],
      ["low", 1, 20],
    ]);
  });

  it("ranks domains and recurring types", () => {
    expect(byDomain(sample())[0]).toEqual({ label: "Tax & Regulatory", count: 2, pct: 40 });
    expect(topTypes(sample())[0]).toEqual({ label: "Missed deadline", count: 3, pct: 60 });
  });

  it("buckets only unresolved exceptions by age", () => {
    const a = ageing(sample(), NOW);
    expect(a.map((b) => [b.key, b.count])).toEqual([
      ["30+", 0],
      ["15-30", 1],
      ["7-14", 0],
      ["1-6", 3],
      ["0", 0],
    ]);
    expect(a.reduce((n, b) => n + b.count, 0)).toBe(4);
  });

  it("counts opened and resolved per day and the overdue level", () => {
    const t = trend(sample(), NOW, 7);
    expect(t).toHaveLength(7);
    expect(t.at(-2)!.opened).toBe(1); // a1, raised yesterday
    expect(t.reduce((n, d) => n + d.resolved, 0)).toBe(0); // a3 was resolved 35 days ago
    expect(t.at(-1)!.overdue).toBe(1);
  });

  it("exports the selection as CSV with quoting", () => {
    const [r] = sample();
    const csv = toCsv([{ ...r, title: 'A "quoted", title' }]);
    expect(csv.split("\n")[1]).toContain('"A ""quoted"", title"');
  });
});
