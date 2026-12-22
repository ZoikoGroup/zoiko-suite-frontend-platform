import { describe, expect, it } from "vitest";
import type { EscalationPolicy, ObligationDefinition } from "@/lib/api/obligations";
import {
  activePolicies,
  catalogueCounts,
  filterDefinitions,
  filterPolicies,
  milestoneAction,
  milestoneProblem,
  milestonesFromRows,
  offsetLabel,
  rowFromMilestone,
  scheduleSummary,
  statusFilterOf,
} from "./obligation-catalogue";

const def = (code: string, status = "ACTIVE", type = "FILING", jur = "j1"): ObligationDefinition => ({
  obligation_definition_id: code,
  definition_code: code,
  current_version: 1,
  definition_status: status,
  created_at: "",
  created_by_principal_id: "",
  updated_at: "",
  current: {
    obligation_definition_id: code,
    version: 1,
    jurisdiction_id: jur,
    obligation_type: type,
    obligation_source_type: "FILING_RULE",
    obligation_source_id: "HMRC",
    source_reference: "VAT notice",
    severity_level: "HIGH",
    responsible_function: "Tax",
    description: "Quarterly VAT",
    change_reason: "",
    created_at: "",
    created_by_principal_id: "",
  },
});

const pol = (code: string, version: number, status = "ACTIVE"): EscalationPolicy => ({
  escalation_policy_id: `${code}-${version}`,
  policy_code: code,
  version,
  status,
  milestones: [{ kind: "ESCALATION", offset_seconds: 86400, action: "OPEN_CASE" }, { kind: "WARNING", offset_seconds: -259200, action: "MARK_DUE_SOON" }],
  effective_from: "",
  created_by: "",
  created_at: "",
  row_version: 1,
});

const row = (over: Partial<Parameters<typeof milestonesFromRows>[0][number]> = {}) => ({
  kind: "WARNING",
  amount: "3",
  unit: "days",
  side: "before",
  action: "MARK_DUE_SOON",
  param: "",
  ...over,
});

describe("offsetLabel", () => {
  it("reads days, hours and the due time", () => {
    expect(offsetLabel(-259200)).toBe("3 days before due");
    expect(offsetLabel(86400)).toBe("1 day after due");
    expect(offsetLabel(-7200)).toBe("2 hours before due");
    expect(offsetLabel(0)).toBe("at the due time");
  });
});

describe("milestone words", () => {
  it("names the action with its parameter", () => {
    expect(milestoneAction({ kind: "ESCALATION", offset_seconds: 0, action: "RAISE_PRIORITY", params: { priority: "HIGH" } })).toBe("Raise the priority to HIGH");
    expect(milestoneAction({ kind: "ESCALATION", offset_seconds: 0, action: "ADD_OWNER", params: { owner: "p1" } }, () => "Ana")).toBe("Add Ana as an owner");
  });
  it("summarises a schedule from its earliest step", () => {
    expect(scheduleSummary(pol("A", 1).milestones)).toBe("2 steps · first 3 days before due");
    expect(scheduleSummary([])).toBe("No steps");
  });
});

describe("milestoneProblem (mirrors domain.ValidMilestone)", () => {
  it("refuses MARK_DUE_SOON as an escalation or after due", () => {
    expect(milestoneProblem({ kind: "ESCALATION", offset_seconds: -1, action: "MARK_DUE_SOON" })).toMatch(/warning/);
    expect(milestoneProblem({ kind: "WARNING", offset_seconds: 0, action: "MARK_DUE_SOON" })).toMatch(/before/);
  });
  it("needs the owner and the priority", () => {
    expect(milestoneProblem({ kind: "ESCALATION", offset_seconds: 1, action: "ADD_OWNER", params: { owner: "" } })).toMatch(/person/);
    expect(milestoneProblem({ kind: "ESCALATION", offset_seconds: 1, action: "RAISE_PRIORITY", params: { priority: "LOW" } })).toMatch(/HIGH or CRITICAL/);
    expect(milestoneProblem({ kind: "ESCALATION", offset_seconds: 1, action: "OPEN_CASE" })).toBe("");
  });
  it("keeps steps within a year", () => {
    expect(milestoneProblem({ kind: "ESCALATION", offset_seconds: 367 * 86400, action: "NOTIFY" })).toMatch(/year/);
  });
});

describe("milestonesFromRows", () => {
  it("turns rows into signed offsets and params", () => {
    const r = milestonesFromRows([
      row(),
      row({ kind: "ESCALATION", amount: "1", side: "after", action: "RAISE_PRIORITY", param: "CRITICAL" }),
      row({ kind: "ESCALATION", amount: "6", unit: "hours", side: "after", action: "ADD_OWNER", param: "p9" }),
    ]);
    expect(r.ok && r.milestones).toEqual([
      { kind: "WARNING", offset_seconds: -259200, action: "MARK_DUE_SOON" },
      { kind: "ESCALATION", offset_seconds: 86400, action: "RAISE_PRIORITY", params: { priority: "CRITICAL" } },
      { kind: "ESCALATION", offset_seconds: 21600, action: "ADD_OWNER", params: { owner: "p9" } },
    ]);
  });
  it("skips blank rows and needs one step", () => {
    expect(milestonesFromRows([row({ action: "", amount: "" })])).toEqual({ ok: false, error: "Add at least one step." });
  });
  it("names the step that is wrong", () => {
    const r = milestonesFromRows([row(), row({ side: "after" })]);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/^Step 2:/);
  });
  it("refuses a fractional or negative time", () => {
    expect(milestonesFromRows([row({ amount: "1.5" })]).ok).toBe(false);
    expect(milestonesFromRows([row({ amount: "-2" })]).ok).toBe(false);
  });
  it("round-trips a milestone through the editor row", () => {
    const m = { kind: "ESCALATION", offset_seconds: 21600, action: "ADD_OWNER", params: { owner: "p9" } };
    const back = milestonesFromRows([rowFromMilestone(m)]);
    expect(back.ok && back.milestones[0]).toEqual(m);
  });
});

describe("filters and counts", () => {
  const defs = [def("B_VAT"), def("A_PAYE", "RETIRED", "PAYROLL"), def("C_CT", "ACTIVE", "TAX", "j2")];
  it("filters definitions by status and search, in code order", () => {
    expect(filterDefinitions(defs, "", "active").map((d) => d.definition_code)).toEqual(["B_VAT", "C_CT"]);
    expect(filterDefinitions(defs, "payroll", "all").map((d) => d.definition_code)).toEqual(["A_PAYE"]);
    expect(filterDefinitions(defs, "", "retired").map((d) => d.definition_code)).toEqual(["A_PAYE"]);
  });
  it("orders policy versions newest first within a code", () => {
    const ps = [pol("X", 1, "RETIRED"), pol("X", 2), pol("A", 1)];
    expect(filterPolicies(ps, "", "all").map((p) => p.escalation_policy_id)).toEqual(["A-1", "X-2", "X-1"]);
    expect(filterPolicies(ps, "open_case", "active").length).toBe(2);
    expect(activePolicies(ps).map((p) => p.escalation_policy_id)).toEqual(["A-1", "X-2"]);
  });
  it("counts the KPI figures", () => {
    expect(catalogueCounts(defs, [pol("X", 1, "RETIRED"), pol("X", 2), pol("A", 1)])).toEqual({
      definitionsActive: 2,
      definitionsRetired: 1,
      jurisdictions: 2,
      policiesActive: 2,
      policyCodes: 2,
    });
  });
  it("defaults the status filter to active", () => {
    expect(statusFilterOf(undefined)).toBe("active");
    expect(statusFilterOf("all")).toBe("all");
    expect(statusFilterOf("nonsense")).toBe("active");
  });
});
