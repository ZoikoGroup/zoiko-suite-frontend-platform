import { describe, expect, it } from "vitest";
import {
  activeKills,
  approvalGate,
  changeNext,
  emergencyNext,
  flagState,
  href,
  kpisOf,
  latestPlans,
  parseTypedValue,
  partLine,
  pipelineOf,
  precedenceOf,
  tabOf,
} from "./configuration-console";
import type { Change, EmergencyChange, KillSwitch, ReleasePlan, Summary } from "@/lib/api/configuration-console";
import type { FeatureFlag } from "@/lib/api/configuration";

const change = (over: Partial<Change>): Change => ({
  change_id: "c1",
  change_class: "C1",
  environment: "staging",
  parts: [],
  status: "PROPOSED",
  approval_required: true,
  created_by_principal_id: "me",
  created_at: "",
  updated_at: "",
  record_version: 1,
  ...over,
});

const summary: Summary = {
  definitions_published: 9,
  definitions_draft: 2,
  definitions_retired: 1,
  changes_by_status: { PROPOSED: 3, VALIDATED: 1, APPROVED: 2, APPLYING: 1, VERIFIED: 5, ROLLED_BACK: 1 },
  emergency_by_status: { ACTIVE: 1, OPEN: 1, EXPIRED: 2, CLOSED: 4 },
  retrospectives_overdue: 1,
  kill_switches_active: 2,
  drift_open: 3,
  overrides_by_layer: { SERVICE: 1, ORG_UNIT: 2, USER_PREFERENCE: 4 },
  flags_current: 8,
  config_entries_current: 6,
  flags_retired: 1,
  snapshots_by_environment: { staging: 10 },
  environments: ["staging"],
  generated_at: "",
};

describe("configuration console helpers", () => {
  it("routes tabs and keeps the query in links", () => {
    expect(tabOf({ tab: "changes" })).toBe("changes");
    expect(tabOf({ tab: "nope" })).toBe("definitions");
    expect(href({ tab: "changes", q: "pay" }, { id: "x", q: "" })).toBe("/admin/settings?tab=changes&id=x");
    expect(href({})).toBe("/admin/settings");
  });

  it("never offers Approve to the proposer of a C2/C3 change", () => {
    expect(approvalGate(change({ change_class: "C2" }), "me").canApprove).toBe(false);
    expect(approvalGate(change({ change_class: "C3" }), "other").canApprove).toBe(true);
    expect(approvalGate(change({ change_class: "C1" }), "me").canApprove).toBe(true);
    expect(approvalGate(change({ status: "VERIFIED" }), "other").canApprove).toBe(false);
  });

  it("offers the next command by status", () => {
    expect(changeNext(change({ status: "PROPOSED" }))).toBe("approve");
    expect(changeNext(change({ status: "APPROVED" }))).toBe("activate");
    expect(changeNext(change({ status: "VERIFIED" }))).toBe("rollback");
    expect(changeNext(change({ status: "VERIFIED", rollback_change_id: "r" }))).toBe("none");
    expect(changeNext(change({ status: "ROLLED_BACK" }))).toBe("none");
  });

  it("asks for a retrospective once an emergency change has expired", () => {
    const base = { status: "OPEN", expires_at: new Date(2000).toISOString() } as EmergencyChange;
    expect(emergencyNext({ ...base, expires_at: new Date(5000).toISOString() }, 1000)).toBe("activate");
    expect(emergencyNext(base, 9000)).toBe("none");
    expect(emergencyNext({ ...base, status: "EXPIRED" }, 9000)).toBe("retrospective");
    expect(emergencyNext({ ...base, status: "EXPIRED", retrospective_closed_at: "x" }, 9000)).toBe("none");
  });

  it("parses typed values and refuses the wrong type in words", () => {
    expect(parseTypedValue("42", "INTEGER")).toBe(42);
    expect(parseTypedValue("true", "BOOLEAN")).toBe(true);
    expect(parseTypedValue('{"a":1}', "STRUCTURED")).toEqual({ a: 1 });
    expect(() => parseTypedValue("4.2", "INTEGER")).toThrow("whole number");
    expect(() => parseTypedValue("yes", "BOOLEAN")).toThrow("true or false");
  });

  it("describes a change part in one line", () => {
    expect(partLine({ kind: "config", key: "pay.limit", scope: { environment: "staging", tenant_id: "t" }, new_value: 5000 })).toBe(
      "pay.limit → 5000 (Your organisation)",
    );
    expect(partLine({ kind: "flag", key: "ui", scope: { environment: "staging" }, new_enabled: true, rollout_percentage: 20 })).toBe(
      "ui: on at 20% (Everyone (environment default))",
    );
    expect(partLine({ kind: "config", key: "k", scope: { environment: "s" }, remove: true })).toContain("remove");
  });

  it("shows what a flag is really doing", () => {
    const f = { enabled: true, rollout_percentage: 60 } as FeatureFlag;
    expect(flagState(f, undefined, undefined).label).toBe("On · 60%");
    const kill = { safe_behavior: "DISABLE", expires_at: "x", reason: "bad deploy" } as KillSwitch;
    expect(flagState(f, kill, undefined).label).toBe("Killed (off)");
    expect(flagState(f, undefined, { reusable: false, final_enabled: true, final_rollout: 100 } as never).label).toBe("Retired");
  });

  it("keeps the newest plan and only live kill switches", () => {
    const p = (v: number) => ({ flag_key: "f", environment: "s", tenant_id: null, version: v }) as ReleasePlan;
    expect(latestPlans([p(1), p(3), p(2)]).get("f|s|*")?.version).toBe(3);
    const k = (exp: number, expired?: string) => ({ flag_key: "f", environment: "s", tenant_id: "t", expires_at: new Date(exp).toISOString(), expired_at: expired }) as KillSwitch;
    expect(activeKills([k(5000)], 1000).size).toBe(1);
    expect(activeKills([k(500)], 1000).size).toBe(0);
    expect(activeKills([k(5000, "x")], 1000).size).toBe(0);
  });

  it("counts KPIs and the pipeline from the summary, and blanks them when it failed", () => {
    const k = kpisOf(summary);
    expect(k).toMatchObject({ published: 9, awaiting: 4, approved: 2, emergencyActive: 2, retrospectives: 2, overdue: 1, kills: 2, drift: 3 });
    expect(kpisOf(null).published).toBeNull();
    expect(pipelineOf(summary).map((s) => s.value)).toEqual([4, 2, 1, 5, 1]);
    expect(precedenceOf(summary, 5, 7).map((s) => s.count)).toEqual([4, 2, 5, 1, 7]);
    expect(precedenceOf(null, null, null)[0].count).toBeNull();
  });
});
