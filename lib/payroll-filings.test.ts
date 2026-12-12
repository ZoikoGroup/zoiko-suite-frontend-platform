import { describe, expect, it } from "vitest";
import type { RunFilings, RunFilingSummary } from "@/lib/api/payroll";
import {
  defaultPeriodKey,
  filingGate,
  filingNextStep,
  filingStatusText,
} from "@/lib/payroll-filings";

function view(summary: Partial<RunFilingSummary>): RunFilings {
  return {
    payroll_run_id: "run-1",
    filings: [],
    note: "",
    summary: {
      total: 0,
      confirmed: 0,
      awaiting_authority: 0,
      rejected: 0,
      not_submitted: 0,
      overdue: 0,
      state: "NONE_REGISTERED",
      ...summary,
    },
  };
}

describe("filingGate", () => {
  it("fails closed when filings cannot be read", () => {
    expect(filingGate(null).state).toBe("unavailable");
    expect(filingGate(undefined, "403").note).toContain("403");
  });
  it("blocks with no registered filing, as the close gate does", () => {
    expect(filingGate(view({})).state).toBe("blocked");
  });
  it("never passes a sent but unacknowledged filing (AT-18)", () => {
    const g = filingGate(
      view({ total: 1, awaiting_authority: 1, state: "AWAITING_AUTHORITY" }),
    );
    expect(g.state).toBe("pending");
    expect(g.note).toContain("awaiting");
  });
  it("passes only on acknowledgement", () => {
    expect(
      filingGate(view({ total: 1, confirmed: 1, state: "COMPLETE" })).state,
    ).toBe("passed");
  });
  it("names what needs action", () => {
    const g = filingGate(
      view({
        total: 2,
        rejected: 1,
        not_submitted: 1,
        overdue: 1,
        state: "ACTION_REQUIRED",
      }),
    );
    expect(g.state).toBe("blocked");
    expect(g.note).toContain("1 rejected");
    expect(g.note).toContain("1 not yet sent");
    expect(g.note).toContain("1 overdue");
  });
});

describe("filingStatusText", () => {
  it("describes a sent filing as awaiting, not done", () => {
    expect(filingStatusText({ status: "SUBMITTED" })).toBe(
      "Sent, awaiting authority acknowledgement",
    );
  });
  it("adds the derived overdue flag", () => {
    expect(filingStatusText({ status: "SCHEDULED", overdue: true })).toBe(
      "Not sent · overdue",
    );
  });
});

describe("filingNextStep", () => {
  it("offers submit before sending and after a rejection", () => {
    expect(filingNextStep({ status: "SCHEDULED" }, "a").kind).toBe("submit");
    expect(
      filingNextStep({ status: "REJECTED", submitted_by: "a" }, "a").kind,
    ).toBe("submit");
  });
  it("lets someone other than the sender record the answer", () => {
    expect(
      filingNextStep({ status: "SUBMITTED", submitted_by: "a" }, "b").kind,
    ).toBe("respond");
    const own = filingNextStep({ status: "SUBMITTED", submitted_by: "a" }, "a");
    expect(own.kind).toBe("none");
  });
  it("offers nothing once acknowledged", () => {
    expect(filingNextStep({ status: "CONFIRMED" }, "a").kind).toBe("none");
  });
});

describe("defaultPeriodKey", () => {
  it("uses the pay date month", () => {
    expect(defaultPeriodKey("2026-12-28")).toBe("2026-12");
    expect(defaultPeriodKey(null)).toBe("");
  });
});
