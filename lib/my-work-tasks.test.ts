import { describe, expect, it } from "vitest";
import type { MyWorkItem, WorkflowStage } from "@/lib/api/workflow";
import {
  businessHorizon,
  buildRow,
  deadlineOf,
  dueSoonBusinessDays,
  kpisOf,
  myDecisionOf,
  outcomeOf,
  rowsFor,
  utcDateTime,
  waitingOn,
  type Names,
} from "./my-work-tasks";

// Monday 30 Nov 2026, 10:00 UTC.
const NOW = Date.parse("2026-11-30T10:00:00Z");

const names: Names = {
  title: (i) => i.workflow_type,
  person: (id) => ({ "p-legal": "Legal Counsel", "p-cfo": "CFO", "p-admin": "Admin" })[id ?? ""] ?? `${(id ?? "").slice(0, 8)}…`,
  entity: (id) => ({ "e-uk": "Zoiko UK", "e-us": "Zoiko US" })[id ?? ""] ?? "—",
};

function stage(order: number, extra: Partial<WorkflowStage> = {}): WorkflowStage {
  return { workflow_stage_id: `s${order}`, workflow_instance_id: "x", stage_order: order, stage_type: "SINGLE", stage_status: "PENDING", ...extra };
}

let seq = 0;
function item(extra: Partial<MyWorkItem> = {}): MyWorkItem {
  seq++;
  return {
    workflow_instance_id: `0000000${seq}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`,
    tenant_id: "t",
    legal_entity_id: "e-uk",
    workflow_type: "PURCHASE_APPROVAL",
    workflow_status: "PENDING",
    current_stage: 1,
    initiated_by: "p-cfo",
    started_at: "2026-11-20T09:00:00Z",
    stages: [stage(1, { approver_principal_id: "p-legal" }), stage(2, { approver_principal_id: "p-admin" })],
    ...extra,
  };
}

const horizon = businessHorizon(NOW, 5);

describe("business-day horizon", () => {
  it("counts five weekdays after today and ends at the close of the fifth", () => {
    // Mon 30 Nov → Mon 7 Dec is the 5th business day; exclusive end = 8 Dec 00:00.
    expect(new Date(horizon).toISOString()).toBe("2026-12-08T00:00:00.000Z");
  });
  it("skips the weekend from a Friday", () => {
    const fri = Date.parse("2026-12-04T12:00:00Z");
    expect(new Date(businessHorizon(fri, 1)).toISOString()).toBe("2026-12-08T00:00:00.000Z");
  });
  it("reads the configured horizon and falls back to five", () => {
    expect(dueSoonBusinessDays("3")).toBe(3);
    expect(dueSoonBusinessDays("abc")).toBe(5);
    expect(dueSoonBusinessDays("0")).toBe(5);
    expect(dueSoonBusinessDays(undefined)).toBe(5);
  });
});

describe("deadlines", () => {
  const at = (due: string | null, status = "PENDING") => deadlineOf(item({ due_at: due, workflow_status: status }), NOW, horizon).deadline;
  it("classes overdue, today, soon, on track, none and closed", () => {
    expect(at("2026-11-29T17:00:00Z")).toBe("overdue");
    expect(at("2026-11-30T09:59:00Z")).toBe("overdue");
    expect(at("2026-11-30T17:00:00Z")).toBe("today");
    expect(at("2026-12-07T23:00:00Z")).toBe("soon");
    expect(at("2026-12-08T00:00:00Z")).toBe("on_track");
    expect(at(null)).toBe("none");
    expect(at("2026-11-29T17:00:00Z", "APPROVED")).toBe("closed");
  });
  it("uses the earlier of the stage's and the workflow's deadline", () => {
    const it2 = item({ due_at: "2026-12-20T00:00:00Z", stages: [stage(1, { approver_principal_id: "p-legal", due_at: "2026-12-01T12:00:00Z" })] });
    expect(deadlineOf(it2, NOW, horizon)).toEqual({ due: "2026-12-01T12:00:00Z", deadline: "soon" });
  });
  it("labels absolute times in UTC", () => {
    expect(utcDateTime("2026-12-02T17:00:00Z")).toBe("02 Dec 2026, 17:00 UTC");
  });
});

describe("rows, filters and KPIs", () => {
  const overdue = buildRow(item({ due_at: "2026-11-28T10:00:00Z" }), names, NOW, horizon);
  const today = buildRow(item({ due_at: "2026-11-30T18:00:00Z", legal_entity_id: "e-us" }), names, NOW, horizon);
  const soon = buildRow(item({ due_at: "2026-12-03T10:00:00Z", workflow_type: "PAYROLL_CORRECTION" }), names, NOW, horizon);
  const later = buildRow(item({ due_at: "2026-12-20T10:00:00Z" }), names, NOW, horizon);
  const none = buildRow(item({ due_at: null }), names, NOW, horizon);
  const decide = [later, none, soon, overdue, today];

  it("sorts the decide tab by earliest due, no deadline last", () => {
    expect(rowsFor(decide, {}, "decide").map((r) => r.deadline)).toEqual(["overdue", "today", "soon", "on_track", "none"]);
    expect(rowsFor(decide, { sort: "due_desc" }, "decide").map((r) => r.deadline)).toEqual(["on_track", "soon", "today", "overdue", "none"]);
  });
  it("filters by entity, status and search", () => {
    expect(rowsFor(decide, { entity: "e-us" }, "decide")).toEqual([today]);
    expect(rowsFor(decide, { status: "soon" }, "decide").map((r) => r.deadline)).toEqual(["today", "soon"]);
    expect(rowsFor(decide, { status: "overdue" }, "decide")).toEqual([overdue]);
    expect(rowsFor(decide, { q: "payroll" }, "decide")).toEqual([soon]);
    expect(rowsFor(decide, { q: soon.ref.toLowerCase() }, "decide")).toEqual([soon]);
  });
  it("counts each KPI as the rows its link opens", () => {
    const mine = buildRow(item({ initiated_by: "me", due_at: "2026-11-28T10:00:00Z" }), names, NOW, horizon);
    const done = buildRow(item({ initiated_by: "me", workflow_status: "APPROVED" }), names, NOW, horizon);
    const k = kpisOf(decide, [mine, done]);
    expect(k).toEqual({ needs: 5, dueSoon: 2, overdue: 1, awaiting: 1 });
    expect(k.dueSoon).toBe(rowsFor(decide, { status: "soon" }, "decide").length);
    expect(k.overdue).toBe(rowsFor(decide, { status: "overdue" }, "decide").length);
  });
});

describe("wording", () => {
  it("names the decision state, including a request for changes", () => {
    expect(outcomeOf(item(), true).label).toBe("Awaiting my decision");
    expect(outcomeOf(item(), false).label).toBe("In review");
    expect(outcomeOf(item({ last_transition: { from_state: "PENDING", to_state: "PENDING", acted_by: "p-legal", acted_at: "" } }), false).label).toBe(
      "Changes requested",
    );
    expect(outcomeOf(item({ workflow_status: "APPROVED" }), false)).toEqual({ label: "Approved", tone: "success" });
  });
  it("says what I decided", () => {
    expect(myDecisionOf({ from_state: "PENDING", to_state: "PENDING", stage_order: 1, acted_by: "me", acted_at: "" }).label).toBe("Approved stage 1");
    expect(myDecisionOf({ from_state: "PENDING", to_state: "REJECTED", stage_order: 2, acted_by: "me", acted_at: "" }).label).toBe("Rejected stage 2");
    expect(myDecisionOf({ from_state: "PENDING", to_state: "PENDING", acted_by: "me", acted_at: "" }).label).toBe("Requested changes");
    expect(myDecisionOf(null).label).toBe("—");
  });
  it("says who a request waits on", () => {
    const row = buildRow(item({ current_stage: 2 }), names, NOW, horizon);
    expect(waitingOn(row, names.person)).toBe("Admin");
    const quorum = buildRow(item({ stages: [stage(1, { stage_type: "QUORUM", required_approvals: 2, quorum_approvers: ["p-legal", "p-admin"] })] }), names, NOW, horizon);
    expect(waitingOn(quorum, names.person)).toBe("2 of 2: Legal Counsel, Admin");
    const owner = buildRow(item({ workflow_status: "ESCALATED", escalation_target: "p-admin" }), names, NOW, horizon);
    expect(waitingOn(owner, names.person)).toBe("Admin (escalation owner)");
  });
});
