import { describe, expect, it } from "vitest";
import type {
  ComplianceAlert,
  Department,
  Employee,
  HrCase,
  LeaveRequest,
  Termination,
} from "@/lib/api/hr";
import type { WorkforceAction } from "@/lib/api/workforce";
import {
  buildRegister,
  caseActionState,
  composition,
  countByCategory,
  filterRegister,
  isPastDue,
  lifecycleOf,
  mergeWithRegister,
  registrationBody,
  summarise,
  todayIn,
  UNCLASSIFIED,
} from "@/lib/hr-console";

const emp = (id: string, over: Partial<Employee> = {}): Employee => ({
  employee_id: id,
  first_name: "Ada",
  last_name: id,
  email: `${id}@x.test`,
  status: "ACTIVE",
  hire_date: "2024-01-01",
  employment_type: "FULL_TIME",
  department_id: "d1",
  ...over,
});
const term = (employee_id: string, status: string): Termination => ({
  termination_id: `t-${employee_id}`,
  employee_id,
  termination_type: "RESIGNATION",
  reason_code: "X",
  last_working_day: "2026-12-31",
  status,
});
const depts: Department[] = [
  { department_id: "d1", name: "Technology", code: "TECH" } as Department,
];
const NOW = new Date("2026-12-05T12:00:00Z");

describe("lifecycleOf (AT-05)", () => {
  const employees = [
    emp("a"),
    emp("b"),
    emp("c", { status: "ONBOARDING" }),
    emp("d", { status: "ON_LEAVE" }),
    emp("e", { status: "TERMINATED" }),
  ];
  it("statuses are exclusive and sum to the population", () => {
    const l = lifecycleOf(employees, [term("b", "APPROVED")]);
    expect(l).toEqual({
      active: 1,
      onboarding: 1,
      exiting: 1,
      other: 2,
      population: 5,
    });
    expect(l.active + l.onboarding + l.exiting + l.other).toBe(l.population);
  });
  it("a finished termination does not make someone exiting", () => {
    expect(lifecycleOf(employees, [term("b", "TERMINATED")]).exiting).toBe(0);
  });
  it("an onboarding employee with a termination counts once", () => {
    const l = lifecycleOf(
      [emp("c", { status: "ONBOARDING" })],
      [term("c", "INITIATED")],
    );
    expect(l.onboarding + l.exiting).toBe(1);
  });
});

describe("composition (AT-04)", () => {
  it("sums to the active population and shows unclassified last", () => {
    const employees = [
      emp("a"),
      emp("b"),
      emp("c", { department_id: undefined }),
      emp("d", { department_id: "gone" }),
      emp("e", { status: "ONBOARDING" }),
    ];
    const r = composition(employees, depts, "department");
    expect(r.total).toBe(4);
    expect(r.rows.reduce((s, x) => s + x.count, 0)).toBe(r.total);
    expect(r.rows[0]).toEqual({ label: "Technology", count: 2 });
    expect(r.rows.at(-1)).toEqual({ label: UNCLASSIFIED, count: 2 });
  });
  it("excludes exiting workers so it matches the lifecycle Active count", () => {
    const employees = [emp("a"), emp("b")];
    const t = [term("b", "INITIATED")];
    expect(composition(employees, depts, "department", t).total).toBe(
      lifecycleOf(employees, t).active,
    );
  });
  it("groups by employment type", () => {
    const r = composition(
      [
        emp("a"),
        emp("b", { employment_type: "CONTRACTOR" }),
        emp("c", { employment_type: undefined }),
      ],
      depts,
      "employmentType",
    );
    expect(r.rows.map((x) => x.label).sort()).toEqual(
      ["Contractor", "Full time", UNCLASSIFIED].sort(),
    );
  });
});

describe("time (AT-15)", () => {
  it("judges the calendar date in the configured zone", () => {
    // 2026-12-05 23:30 UTC is already 6 Dec in Sydney, still 5 Dec in London.
    const t = new Date("2026-12-05T23:30:00Z");
    expect(todayIn("Australia/Sydney", t)).toBe("2026-12-06");
    expect(todayIn("Europe/London", t)).toBe("2026-12-05");
    expect(isPastDue("2026-12-05", "Australia/Sydney", t)).toBe(true);
    expect(isPastDue("2026-12-05", "Europe/London", t)).toBe(false);
  });
  it("copes across a DST change", () => {
    // UK clocks go back on 25 Oct 2026; 00:30 UTC on the 26th is still the 26th.
    expect(todayIn("Europe/London", new Date("2026-10-26T00:30:00Z"))).toBe(
      "2026-10-26",
    );
    expect(todayIn("Europe/London", new Date("2026-10-25T23:30:00Z"))).toBe(
      "2026-10-25",
    );
  });
  it("falls back for an unknown zone and treats no due date as not overdue", () => {
    expect(todayIn("Not/AZone", NOW)).toBe("2026-12-05");
    expect(isPastDue("", "UTC", NOW)).toBe(false);
  });
});

describe("caseActionState", () => {
  it("maps service states onto the spec's six", () => {
    expect(caseActionState("TRIAGED")).toBe("OPEN");
    expect(caseActionState("WAITING_INTERNAL")).toBe("WAITING_REVIEW");
    expect(caseActionState("WAITING_EXTERNAL")).toBe("BLOCKED");
    expect(caseActionState("CLOSED")).toBe("COMPLETED");
  });
});

const lv = (id: string, start: string, status = "PENDING"): LeaveRequest => ({
  request_id: id,
  employee_id: "a",
  leave_type_id: "ANNUAL",
  start_date: start,
  end_date: start,
  status,
});
const al = (
  id: string,
  over: Partial<ComplianceAlert> = {},
): ComplianceAlert => ({
  alert_id: id,
  employee_id: "a",
  category: "VISA_EXPIRATION",
  severity: "WARNING",
  message: "m",
  is_resolved: false,
  created_at: "2026-12-01T00:00:00Z",
  ...over,
});
const cs = (id: string, over: Partial<HrCase> = {}): HrCase => ({
  case_id: id,
  legal_entity_id: "L",
  case_family: "PAYROLL_HR",
  case_type: "CONTRACT_CHANGE",
  case_state: "OPEN",
  severity: "LOW",
  confidentiality: "INTERNAL",
  title: "Contract change",
  description: "",
  opened_at: "2026-12-01T00:00:00Z",
  row_version: 1,
  ...over,
});

describe("buildRegister", () => {
  const input = {
    employees: [
      emp("a"),
      emp("n", { status: "ONBOARDING", hire_date: "2026-12-01" }),
    ],
    leave: [
      lv("11111111-x", "2026-12-04"),
      lv("22222222-x", "2026-12-20"),
      lv("33333333-x", "2026-12-01", "APPROVED"),
    ],
    alerts: [
      al("aaaa-1"),
      al("aaaa-2", { category: "HOUR_LIMIT_BREACH" }),
      al("aaaa-3", { severity: "CRITICAL" }),
    ],
    cases: [
      cs("cccc-1"),
      cs("cccc-2", { case_state: "CLOSED" }),
      cs("cccc-3", { severity: "CRITICAL", case_state: "WAITING_EXTERNAL" }),
    ],
    entityId: "L",
    timeZone: "UTC",
    now: NOW,
  };
  const rows = buildRegister(input);

  it("includes only open work, one category each", () => {
    expect(countByCategory(rows)).toEqual({
      all: 7,
      onboarding: 1,
      leave: 2,
      eligibility: 2,
      case: 2,
    });
  });
  it("flags overdue without changing the business state", () => {
    const late = rows.find((r) => r.id === "11111111-x")!;
    expect(late.overdue).toBe(true);
    expect(late.state).toBe("WAITING_REVIEW");
    expect(rows.find((r) => r.id === "22222222-x")!.overdue).toBe(false);
    expect(rows.find((r) => r.category === "onboarding")!.overdue).toBe(true);
  });
  it("a critical case past its one-day target is overdue and blocked", () => {
    const c = rows.find((r) => r.id === "cccc-3")!;
    expect(c.overdue).toBe(true);
    expect(c.state).toBe("BLOCKED");
    expect(c.dueBasis).toMatch(/not a service SLA/);
  });
  it("an alert has no invented due date", () => {
    const a = rows.find((r) => r.id === "aaaa-1")!;
    expect(a.dueAt).toBe("");
    expect(a.overdue).toBe(false);
  });
  it("never reports eligibility as verified (AT-08)", () => {
    for (const r of rows.filter((x) => x.checklist.length)) {
      const id = r.checklist[0];
      expect(id.text).not.toMatch(/verified/i);
    }
    const withAlert = rows.find((r) => r.id === "11111111-x")!;
    expect(withAlert.checklist[0].status).toBe("attention");
  });
  it("says an open eligibility alert blocks completion on onboarding rows only (AT-10, D04)", () => {
    const r = buildRegister({
      ...input,
      alerts: [
        al("n-1", { employee_id: "n" }),
        al("a-1", { employee_id: "a" }),
      ],
    });
    const onboarding = r.find((x) => x.category === "onboarding")!;
    expect(onboarding.checklist[0].text).toMatch(/blocks completion/);
    const leave = r.find((x) => x.category === "leave")!;
    expect(leave.checklist[0].status).toBe("attention");
    expect(leave.checklist[0].text).not.toMatch(/blocks completion/);
  });
  it("sorts overdue first and gives a stable derived reference", () => {
    expect(rows[0].overdue).toBe(true);
    expect(rows.find((r) => r.id === "11111111-x")!.ref).toBe("HR-LVE-1111");
  });
});

describe("filterRegister and summarise", () => {
  const rows = buildRegister({
    employees: [emp("a")],
    leave: [lv("l1", "2026-12-04")],
    alerts: [al("e1")],
    cases: [cs("c1")],
    entityId: "L",
    timeZone: "UTC",
    now: NOW,
  });
  const base = {
    category: "all",
    entityId: "all",
    state: "all",
    owner: "all",
    q: "",
  } as const;
  it("filters by category, state, owner and search", () => {
    expect(filterRegister(rows, { ...base, category: "leave" })).toHaveLength(
      1,
    );
    expect(filterRegister(rows, { ...base, state: "OPEN" }).length).toBe(2);
    expect(
      filterRegister(rows, { ...base, owner: "Line manager" }),
    ).toHaveLength(1);
    expect(filterRegister(rows, { ...base, q: "hr-lve" })).toHaveLength(1);
    expect(filterRegister(rows, { ...base, entityId: "other" })).toHaveLength(
      0,
    );
  });
  it("summary uses null for an unreadable service, never zero", () => {
    expect(summarise(null, null, null)).toEqual({
      activeEmployees: null,
      onboarding: null,
      leavePending: null,
      overdueActions: null,
      population: null,
    });
    const l = lifecycleOf([emp("a")], []);
    const s = summarise(l, [lv("x", "2026-12-04")], rows);
    expect(s.activeEmployees).toBe(1);
    expect(s.leavePending).toBe(1);
    expect(s.overdueActions).toBe(rows.filter((r) => r.overdue).length);
  });
});

describe("mergeWithRegister and registrationBody", () => {
  const derived = buildRegister({
    employees: [emp("a", { first_name: "Emma", last_name: "Wilson" })],
    leave: [lv("L1", "2026-12-04"), lv("L2", "2026-12-20")],
    alerts: [],
    cases: [
      cs("C1", {
        title: "Emma Wilson: contract dispute",
        confidentiality: "PRIVILEGED",
      }),
    ],
    entityId: "L",
    timeZone: "UTC",
    now: NOW,
  });
  const reg = (over: Partial<WorkforceAction>): WorkforceAction => ({
    action_id: "act-1",
    legal_entity_id: "L",
    action_type: "LEAVE",
    source_service: "leave-absence-svc",
    source_ref: "L1",
    title: "Leave approval",
    owner_role: "Line manager",
    timezone: "UTC",
    action_state: "IN_PROGRESS",
    privacy_class: "INTERNAL",
    evidence_refs: [],
    row_version: 4,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-02T00:00:00Z",
    overdue: false,
    ...over,
  });

  it("takes state, version and overdue from the register for a registered row", () => {
    const { rows, unregistered } = mergeWithRegister(
      derived,
      [
        reg({
          assigned_to: "ann-principal-id",
          due_at: "2026-12-30T00:00:00Z",
        }),
      ],
      [emp("a")],
    );
    const r = rows.find((x) => x.sourceRef === "L1")!;
    expect(r.state).toBe("IN_PROGRESS");
    expect(r.registered?.version).toBe(4);
    expect(r.overdue).toBe(false); // the register's flag wins over the derived one
    expect(r.owner).toContain("Line manager");
    expect(unregistered.map((x) => x.sourceRef).sort()).toEqual(["C1", "L2"]);
  });

  it("keeps a register entry whose source is no longer open", () => {
    const { rows } = mergeWithRegister(
      [],
      [reg({ source_ref: "gone", action_state: "OPEN" })],
      [],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].registered?.actionId).toBe("act-1");
    expect(rows[0].category).toBe("leave");
  });

  it("matches on type as well as reference", () => {
    const { unregistered } = mergeWithRegister(
      derived,
      [reg({ action_type: "ELIGIBILITY", source_ref: "L1" })],
      [],
    );
    expect(unregistered.map((x) => x.sourceRef)).toContain("L1");
  });

  it("shows privileged redaction as the service sent it", () => {
    const { rows } = mergeWithRegister(
      [],
      [
        reg({
          action_type: "HR_CASE",
          title: "Restricted action",
          source_ref: "",
          source_service: "workflow-svc",
          privacy_class: "PRIVILEGED",
          redacted: true,
        }),
      ],
      [],
    );
    expect(rows[0].title).toBe("Restricted action");
    expect(rows[0].registered?.redacted).toBe(true);
    expect(JSON.stringify(rows[0].detail)).not.toContain("workflow-svc");
  });

  it("registration copies references, never names or case titles", () => {
    for (const r of derived) {
      const body = registrationBody(r, "L", "Europe/London");
      expect(JSON.stringify(body)).not.toMatch(/Emma|Wilson|dispute/);
      expect(body.source_ref).toBe(r.sourceRef);
      expect(body.timezone).toBe("Europe/London");
    }
    const c = registrationBody(
      derived.find((x) => x.category === "case")!,
      "L",
      "UTC",
    );
    expect(c.title).toBe("HR case");
    expect(c.privacy_class).toBe("PRIVILEGED");
    expect(c.owner_role).toBe("HR specialist"); // an unassigned case gets a role, not "Unassigned"
    expect(c.action_type).toBe("HR_CASE");
  });

  it("sends the date part of a due date", () => {
    const leaveRow = derived.find((x) => x.sourceRef === "L1")!;
    expect(registrationBody(leaveRow, "L", "UTC").due_at).toBe("2026-12-04");
  });
});

describe("transition rules mirror the service", () => {
  it("matches the spec section 05 edge table", async () => {
    const { nextWorkStates } = await import("@/lib/hr-console");
    expect(nextWorkStates("OPEN")).toEqual(["IN_PROGRESS", "CANCELLED"]);
    expect(nextWorkStates("IN_PROGRESS")).toEqual([
      "WAITING_REVIEW",
      "BLOCKED",
      "CANCELLED",
    ]);
    expect(nextWorkStates("WAITING_REVIEW")).toEqual([
      "IN_PROGRESS",
      "COMPLETED",
    ]);
    expect(nextWorkStates("BLOCKED")).toEqual(["IN_PROGRESS"]);
    expect(nextWorkStates("COMPLETED")).toEqual([]);
    expect(nextWorkStates("CANCELLED")).toEqual([]);
  });
  it("asks for a reason everywhere except starting and submitting", async () => {
    const { transitionNeedsReason, transitionTakesEvidence } =
      await import("@/lib/hr-console");
    expect(transitionNeedsReason("OPEN", "IN_PROGRESS")).toBe(false);
    expect(transitionNeedsReason("IN_PROGRESS", "WAITING_REVIEW")).toBe(false);
    expect(transitionNeedsReason("IN_PROGRESS", "BLOCKED")).toBe(true);
    expect(transitionNeedsReason("WAITING_REVIEW", "COMPLETED")).toBe(true);
    expect(transitionNeedsReason("OPEN", "CANCELLED")).toBe(true);
    expect(transitionTakesEvidence("IN_PROGRESS", "WAITING_REVIEW")).toBe(true);
    expect(transitionTakesEvidence("OPEN", "IN_PROGRESS")).toBe(false);
  });
});

describe("register-only rows", () => {
  it("carry the payroll handoff line when they name an employee", () => {
    const a = {
      action_id: "a1",
      action_type: "ONBOARDING",
      source_ref: "gone",
      source_service: "employee-master-svc",
      title: "t",
      employee_id: "e1",
      legal_entity_id: "E1",
      action_state: "COMPLETED",
      overdue: false,
      created_at: "2026-12-01T00:00:00Z",
    } as unknown as WorkforceAction;
    const { rows } = mergeWithRegister([], [a], []);
    expect(rows[0].checklist.map((c) => c.label)).toEqual(["Payroll handoff"]);
    const none = mergeWithRegister([], [{ ...a, employee_id: undefined }], []);
    expect(none.rows[0].checklist).toEqual([]);
  });
});
