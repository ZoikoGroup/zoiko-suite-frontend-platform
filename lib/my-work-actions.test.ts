import { describe, expect, it } from "vitest";
import { businessHorizon } from "./my-work-tasks";
import {
  deadlineOfDate,
  exceptionRow,
  href,
  kpisOf,
  nextStepText,
  obligationRow,
  relativeDue,
  rowsFor,
  splitTabs,
  utcDate,
  type CaseRecord,
  type Names,
  type ObligationRecord,
} from "./my-work-actions";

// Monday 30 Nov 2026, 10:00 UTC; five business days run to the end of Mon 7 Dec.
const NOW = Date.parse("2026-11-30T10:00:00Z");
const HORIZON = businessHorizon(NOW, 5);
const ME = "p-me";

const names: Names = {
  person: (id) => (id === ME ? "You" : ({ "p-cfo": "CFO" } as Record<string, string>)[id ?? ""] ?? "—"),
  entity: (id) => ({ "e-uk": "Zoiko UK", "e-us": "Zoiko US" } as Record<string, string>)[id ?? ""] ?? "—",
};

let seq = 0;
function obligation(extra: Partial<ObligationRecord> = {}): ObligationRecord {
  seq++;
  return {
    obligation_id: `0000000${seq}-bbbb-4bbb-8bbb-bbbbbbbbbbbb`,
    legal_entity_id: "e-uk",
    jurisdiction_id: "j",
    obligation_source_type: "JURISDICTION_RULE",
    obligation_source_id: "rule-1",
    obligation_code: `OBL-${seq}`,
    obligation_type: "FILING",
    obligation_status: "OPEN",
    due_date: "2026-12-02T00:00:00Z",
    severity_level: "HIGH",
    responsible_function: "Tax",
    source_reference: "VAT rule 7",
    created_at: `2026-11-${String(10 + seq).padStart(2, "0")}T00:00:00Z`,
    created_by_principal_id: "p-cfo",
    updated_at: "2026-11-20T00:00:00Z",
    closed_at: null,
    version: 3,
    lifecycle_model: "LEGACY",
    title: `Obligation ${seq}`,
    owner_principal_id: ME,
    ...extra,
  };
}

function kase(extra: Partial<CaseRecord> = {}): CaseRecord {
  seq++;
  return {
    exception_case_id: `0000000${seq}-cccc-4ccc-8ccc-cccccccccccc`,
    tenant_id: "t",
    legal_entity_id: "e-us",
    exception_type: "FILING_LATE",
    severity_level: "HIGH",
    linked_object_type: "FILING",
    linked_object_id: "f-1",
    case_status: "OPEN",
    assigned_to_user: ME,
    created_by_principal_id: "p-cfo",
    created_at: "2026-11-25T00:00:00Z",
    updated_at: "2026-11-25T00:00:00Z",
    version: 2,
    ...extra,
  };
}

const ctx = { names, now: NOW, horizon: HORIZON, reviewOf: () => undefined };

describe("deadlines on due dates", () => {
  it("classes a calendar day against today and the business-day horizon", () => {
    expect(deadlineOfDate("2026-11-29T00:00:00Z", NOW, HORIZON)).toBe("overdue");
    expect(deadlineOfDate("2026-11-30T00:00:00Z", NOW, HORIZON)).toBe("today");
    expect(deadlineOfDate("2026-12-07T00:00:00Z", NOW, HORIZON)).toBe("soon");
    expect(deadlineOfDate("2026-12-08T00:00:00Z", NOW, HORIZON)).toBe("on_track");
    expect(deadlineOfDate(undefined, NOW, HORIZON)).toBe("none");
  });

  it("treats a status the service marked overdue as overdue whatever the date", () => {
    expect(deadlineOfDate("2026-12-20T00:00:00Z", NOW, HORIZON, true)).toBe("overdue");
  });

  it("shows the absolute date first and the relative words second", () => {
    expect(utcDate("2026-12-02T00:00:00Z")).toBe("02 Dec 2026");
    expect(relativeDue("2026-12-02T00:00:00Z", NOW)).toBe("in 2 days");
    expect(relativeDue("2026-11-30T00:00:00Z", NOW)).toBe("today");
    expect(relativeDue("2026-11-28T00:00:00Z", NOW)).toBe("2 days late");
  });
});

describe("obligation rows", () => {
  it("maps the stored status to one plain state", () => {
    expect(obligationRow(obligation(), ctx)).toMatchObject({ lifecycle: "not_started", stateLabel: "Not started", startable: true });
    expect(obligationRow(obligation({ obligation_status: "IN_PROGRESS" }), ctx)).toMatchObject({ lifecycle: "in_progress", startable: false });
    expect(obligationRow(obligation({ obligation_status: "OVERDUE" }), ctx)).toMatchObject({ lifecycle: "open", stateLabel: "Open", deadline: "overdue", startable: false });
    expect(obligationRow(obligation({ obligation_status: "CLOSED", closed_at: "2026-11-28T09:00:00Z" }), ctx)).toMatchObject({
      lifecycle: "done",
      stateLabel: "Completed",
      deadline: "closed",
    });
  });

  it("reads the EXTENDED machine: start from ACTIVE, blocked when disputed, waived is not completed", () => {
    const ext = (s: string, x: Partial<ObligationRecord> = {}) => obligationRow(obligation({ lifecycle_model: "EXTENDED", obligation_status: s, ...x }), ctx);
    expect(ext("ACTIVE")).toMatchObject({ lifecycle: "not_started", startable: true });
    expect(ext("PLANNED")).toMatchObject({ lifecycle: "not_started", startable: false });
    expect(ext("DISPUTED", { dispute_reason: "Wrong period" })).toMatchObject({ lifecycle: "blocked", blocker: "Disputed: Wrong period" });
    expect(ext("OVERDUE", { in_progress_at: "2026-11-20T00:00:00Z" })).toMatchObject({ lifecycle: "in_progress", deadline: "overdue" });
    expect(ext("WAIVED")).toMatchObject({ lifecycle: "done", stateLabel: "Waived" });
    // BREACHED → IN_PROGRESS is not a legal move, so no Start button.
    expect(ext("BREACHED")).toMatchObject({ lifecycle: "not_started", startable: false, deadline: "overdue" });
    expect(nextStepText(ext("BREACHED"), true)).toContain("breached");
  });

  it("is In review while an OBLIGATION_REVIEW approval waits on it", () => {
    const o = obligation({ obligation_status: "IN_PROGRESS" });
    const row = obligationRow(o, { ...ctx, reviewOf: (id) => (id === o.obligation_id ? "wf-1" : undefined) });
    expect(row).toMatchObject({ lifecycle: "in_review", reviewId: "wf-1" });
  });

  it("names an unowned obligation and falls back to type and source for a title", () => {
    const row = obligationRow(obligation({ owner_principal_id: null, title: null }), ctx);
    expect(row.owner).toBe("Unassigned");
    expect(row.title).toBe("Filing — VAT rule 7");
    expect(row.subtitle).toBe("Obligation · Regulatory");
  });
});

describe("exception rows", () => {
  it("maps case statuses and never invents a due date", () => {
    expect(exceptionRow(kase(), { names })).toMatchObject({ lifecycle: "not_started", startable: true, deadline: "none", title: "Resolve filing late exception" });
    expect(exceptionRow(kase({ case_status: "INVESTIGATING" }), { names })).toMatchObject({ lifecycle: "in_progress", startable: false });
    expect(exceptionRow(kase({ case_status: "ESCALATED" }), { names }).lifecycle).toBe("blocked");
    expect(exceptionRow(kase({ case_status: "RESOLVED" }), { names })).toMatchObject({ lifecycle: "done", stateLabel: "Resolved", deadline: "closed" });
    expect(exceptionRow(kase(), { names }).ref).toMatch(/^EXC-[0-9A-F]{8}$/);
  });
});

describe("tabs, filters and KPIs", () => {
  const rows = [
    obligationRow(obligation({ due_date: "2026-11-27T00:00:00Z" }), ctx), // mine, overdue
    obligationRow(obligation({ obligation_status: "IN_PROGRESS", due_date: "2026-12-01T00:00:00Z" }), ctx), // mine, soon
    obligationRow(obligation({ lifecycle_model: "EXTENDED", obligation_status: "DISPUTED", due_date: "2026-11-30T00:00:00Z" }), ctx), // mine, blocked + today
    obligationRow(obligation({ due_date: "2027-01-15T00:00:00Z" }), ctx), // mine, on track
    obligationRow(obligation({ owner_principal_id: "p-cfo" }), ctx), // team
    obligationRow(obligation({ owner_principal_id: null }), ctx), // team (unowned)
    obligationRow(obligation({ obligation_status: "CLOSED" }), ctx), // done
    exceptionRow(kase(), { names }), // mine, no due date
    exceptionRow(kase({ assigned_to_user: "p-cfo" }), { names }), // someone else's case: in no tab
  ];
  const tabs = splitTabs(rows, ME);

  it("puts each row in one tab, keeps other people's cases out of Team", () => {
    expect(tabs.mine).toHaveLength(5);
    expect(tabs.team).toHaveLength(2);
    expect(tabs.team.every((r) => r.kind === "obligation")).toBe(true);
    expect(tabs.done).toHaveLength(1);
  });

  it("counts the four cards over my open actions; each equals the rows its link opens", () => {
    const k = kpisOf(tabs.mine);
    expect(k).toEqual({ open: 5, dueSoon: 2, blocked: 1, overdue: 1 });
    expect(rowsFor(tabs.mine, { status: "soon" }, "mine")).toHaveLength(k.dueSoon);
    expect(rowsFor(tabs.mine, { status: "blocked" }, "mine")).toHaveLength(k.blocked);
    expect(rowsFor(tabs.mine, { status: "overdue" }, "mine")).toHaveLength(k.overdue);
  });

  it("sorts soonest due first with undated rows last, and searches id, title and owner", () => {
    const sorted = rowsFor(tabs.mine, {}, "mine");
    expect(sorted[0].deadline).toBe("overdue");
    expect(sorted.at(-1)?.kind).toBe("exception");
    expect(rowsFor(tabs.team, { q: "cfo" }, "team")).toHaveLength(1);
    expect(rowsFor(tabs.mine, { entity: "e-us" }, "mine")).toHaveLength(1);
  });

  it("ignores the status filter on Completed", () => {
    expect(rowsFor(tabs.done, { status: "blocked" }, "done")).toHaveLength(1);
  });
});

describe("wording", () => {
  it("says what to do next, and where", () => {
    expect(nextStepText(obligationRow(obligation(), ctx), true)).toContain("set it to In progress");
    expect(nextStepText(obligationRow(obligation({ obligation_status: "IN_PROGRESS" }), ctx), true)).toContain("ask a colleague to review it");
    expect(nextStepText(obligationRow(obligation({ obligation_status: "OVERDUE" }), ctx), true)).toContain("past its due date");
    expect(nextStepText(exceptionRow(kase({ case_status: "ESCALATED" }), { names }), true)).toContain("escalation owner");
    expect(nextStepText(exceptionRow(kase(), { names }), true)).toContain("resolve it in Exceptions");
    expect(nextStepText(obligationRow(obligation({ obligation_status: "CLOSED" }), ctx), true)).toContain("Nothing left to do");
  });

  it("tells a reader who does not own the action that they can only read it", () => {
    const theirs = obligationRow(obligation({ owner_principal_id: "p-cfo" }), ctx);
    expect(nextStepText(theirs, false)).toBe("CFO owns this. You can read it; only the owner works on it.");
  });

  it("builds links that drop empty values", () => {
    expect(href({ tab: undefined, q: "" }, { status: "soon" })).toBe("/admin/my-work/assigned-actions?status=soon");
  });
});
