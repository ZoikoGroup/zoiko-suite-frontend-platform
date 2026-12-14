import { describe, expect, it } from "vitest";
import type { ComplianceAlert, Employee, LeaveRequest } from "@/lib/api/hr";
import {
  buildHrActions,
  compositionOf,
  isHighSeverity,
  isOpenAlert,
  isOpenLeave,
  isWorkEligibilityAlert,
  nameOf,
} from "@/lib/hr-workspace";

const emp = (id: string, over: Partial<Employee> = {}): Employee => ({
  employee_id: id,
  first_name: "Ada",
  last_name: id.toUpperCase(),
  email: `${id}@example.com`,
  status: "ACTIVE",
  hire_date: "2024-01-01",
  employment_type: "FULL_TIME",
  ...over,
});

const leave = (
  id: string,
  status: string,
  employee_id = "e1",
): LeaveRequest => ({
  request_id: id,
  employee_id,
  leave_type_id: "ANNUAL",
  start_date: "2026-10-22",
  end_date: "2026-10-24",
  status,
});

const alert = (
  id: string,
  over: Partial<ComplianceAlert> = {},
): ComplianceAlert => ({
  alert_id: id,
  employee_id: "e1",
  category: "VISA_EXPIRATION",
  severity: "CRITICAL",
  message: "Visa expires soon",
  is_resolved: false,
  created_at: "2026-10-20T10:00:00Z",
  ...over,
});

describe("leave and alert predicates", () => {
  it("treats only awaiting-decision leave as open", () => {
    expect(isOpenLeave("PENDING")).toBe(true);
    expect(isOpenLeave("pending")).toBe(true);
    expect(isOpenLeave("APPROVED")).toBe(false);
    expect(isOpenLeave("REJECTED")).toBe(false);
  });

  it("uses is_resolved, not a status string, for alerts", () => {
    expect(isOpenAlert(alert("a"))).toBe(true);
    expect(isOpenAlert(alert("a", { is_resolved: true }))).toBe(false);
  });

  it("recognises work-eligibility categories", () => {
    expect(
      isWorkEligibilityAlert(alert("a", { category: "VISA_EXPIRATION" })),
    ).toBe(true);
    expect(
      isWorkEligibilityAlert(
        alert("a", { category: "I9_VERIFICATION_REQUIRED" }),
      ),
    ).toBe(true);
    expect(
      isWorkEligibilityAlert(alert("a", { category: "HOUR_LIMIT_BREACH" })),
    ).toBe(false);
  });

  it("treats CRITICAL as high severity and WARNING as not", () => {
    expect(isHighSeverity("CRITICAL")).toBe(true);
    expect(isHighSeverity("WARNING")).toBe(false);
  });
});

describe("buildHrActions", () => {
  const employees = [emp("e1")];

  it("includes only open leave and unresolved alerts", () => {
    const actions = buildHrActions(
      employees,
      [leave("l1", "PENDING"), leave("l2", "APPROVED")],
      [alert("a1"), alert("a2", { is_resolved: true })],
    );
    expect(actions.map((a) => a.id).sort()).toEqual(["a1", "l1"]);
  });

  it("routes leave to the leave tab and alerts to the compliance tab", () => {
    const actions = buildHrActions(
      employees,
      [leave("l1", "PENDING")],
      [alert("a1")],
    );
    expect(actions.find((a) => a.id === "l1")?.caseTab).toBe("leave");
    expect(actions.find((a) => a.id === "a1")?.caseTab).toBe("compliance");
  });

  it("puts urgent items first", () => {
    const actions = buildHrActions(
      employees,
      [leave("l1", "PENDING")],
      [alert("a1", { severity: "CRITICAL" })],
    );
    expect(actions[0].id).toBe("a1");
    expect(actions[0].urgent).toBe(true);
    expect(actions[0].stage).toBe("Urgent review");
  });

  it("labels a visa alert as work eligibility", () => {
    const [a] = buildHrActions(employees, [], [alert("a1")]);
    expect(a.workflow).toBe("Work eligibility");
  });

  it("returns nothing when there is nothing to do", () => {
    expect(buildHrActions(employees, [], [])).toEqual([]);
  });
});

describe("nameOf and compositionOf", () => {
  it("falls back to a short id for an unknown worker", () => {
    expect(nameOf([emp("e1")], "0123456789abcdef")).toBe("01234567");
    expect(nameOf([emp("e1")], "e1")).toBe("Ada E1");
  });

  it("counts only active workers, grouped by type, largest first", () => {
    const comp = compositionOf([
      emp("a", { employment_type: "FULL_TIME" }),
      emp("b", { employment_type: "FULL_TIME" }),
      emp("c", { employment_type: "PART_TIME" }),
      emp("d", { employment_type: "PART_TIME", status: "TERMINATED" }),
    ]);
    expect(comp).toEqual([
      { label: "Full time", count: 2 },
      { label: "Part time", count: 1 },
    ]);
  });
});
