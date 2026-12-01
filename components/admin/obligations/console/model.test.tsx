import { describe, expect, it } from "vitest";
import type { Clock, Obligation } from "@/lib/api/obligations";
import type { WorkflowInstance } from "@/lib/api/workflow";
import {
  buildModel,
  coverage,
  delta,
  filterRows,
  inTab,
  nextAction,
  snapshotAt,
  sourceGroup,
  tabCounts,
  upcoming,
} from "./model";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 30, 10, 0, 0); // 30 Nov 2026 10:00 UTC

function iso(daysFromNow: number): string {
  const d = new Date(NOW + daysFromNow * DAY);
  return `${d.toISOString().slice(0, 10)}T00:00:00Z`;
}

let n = 0;
function ob(over: Partial<Obligation>): Obligation {
  n += 1;
  return {
    obligation_id: `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`,
    legal_entity_id: "22222222-2222-2222-2222-222222222222",
    jurisdiction_id: "j-gb",
    obligation_source_type: "JURISDICTION_RULE",
    obligation_source_id: "R-1",
    obligation_code: `OBL-${n}`,
    obligation_type: "FILING",
    obligation_status: "OPEN",
    due_date: iso(20),
    severity_level: "HIGH",
    responsible_function: "Tax",
    source_reference: "Rule 1",
    created_at: new Date(NOW - 40 * DAY).toISOString(),
    created_by_principal_id: "33333333-3333-3333-3333-333333333333",
    updated_at: new Date(NOW - 40 * DAY).toISOString(),
    closed_at: null,
    title: `Title ${n}`,
    ...over,
  };
}

function model(obligations: Obligation[], clocks: Clock[] = [], reviews: WorkflowInstance[] = []) {
  return buildModel({ obligations, clocks, reviews, entities: new Map(), jurisdictions: new Map(), nameOf: (id) => id ?? "—", asOf: NOW });
}

describe("Obligations console model", () => {
  it("buckets sources: licence renewals first, then by source type", () => {
    expect(sourceGroup({ obligation_type: "LICENCE_RENEWAL", obligation_source_type: "CONTRACT_CLAUSE" })).toBe("licensing");
    expect(sourceGroup({ obligation_type: "FILING", obligation_source_type: "FILING_RULE" })).toBe("regulatory");
    expect(sourceGroup({ obligation_type: "FILING", obligation_source_type: "REGULATION" })).toBe("regulatory");
    expect(sourceGroup({ obligation_type: "FILING", obligation_source_type: "CONTRACT_CLAUSE" })).toBe("contractual");
    expect(sourceGroup({ obligation_type: "FILING", obligation_source_type: "POLICY_MANDATE" })).toBe("internal");
    expect(sourceGroup({ obligation_type: "FILING", obligation_source_type: "BOARD_RESOLUTION" })).toBe("other");
  });

  it("derives one state per row in priority order", () => {
    const m = model([
      ob({ obligation_status: "CLOSED", due_date: iso(-5), closed_at: new Date(NOW - DAY).toISOString() }),
      ob({ due_date: iso(-1) }), // past due, still OPEN: overdue without any sweep
      ob({ obligation_status: "OVERDUE", due_date: iso(10) }),
      ob({ obligation_status: "CANDIDATE", lifecycle_model: "EXTENDED", extracted_by_ai: true, due_date: iso(3) }),
      ob({ due_date: iso(5) }),
      ob({ due_date: iso(25) }),
    ]);
    // Rows come back soonest-due first: -5, -1, +3, +5, +10, +25 days.
    expect(m.rows.map((r) => r.state)).toEqual(["closed", "overdue", "review", "due", "overdue", "track"]);
  });

  it("an overdue clock makes the row overdue; a pending review on the obligation or its clock makes it Awaiting Review", () => {
    const a = ob({ due_date: iso(30) });
    const b = ob({ due_date: iso(30) });
    const c = ob({ due_date: iso(30) });
    const clock = (oid: string, state: Clock["clock_state"], id: string): Clock => ({
      clock_id: id, obligation_id: oid, legal_entity_id: a.legal_entity_id, clock_class: "HARD_LEGAL", stored_state: "ACTIVE", clock_state: state,
      due_at: iso(-1), created_at: iso(-10),
    });
    const wf = (subjectType: string, subjectId: string, status = "PENDING") =>
      ({ workflow_instance_id: `w-${subjectId}`, workflow_type: "OBLIGATION_REVIEW", workflow_status: status, subject_type: subjectType, subject_id: subjectId, started_at: iso(-2) }) as WorkflowInstance;
    const m = model([a, b, c], [clock(a.obligation_id, "OVERDUE", "c-a"), clock(c.obligation_id, "ACTIVE", "c-c")], [
      wf("obligation", b.obligation_id),
      wf("OBLIGATION_CLOCK", "c-c"),
      wf("obligation", a.obligation_id, "APPROVED"), // decided: not pending
    ]);
    const s = Object.fromEntries(m.rows.map((r) => [r.id, r.state]));
    expect(s[a.obligation_id]).toBe("overdue");
    expect(s[b.obligation_id]).toBe("review");
    expect(s[c.obligation_id]).toBe("review");
  });

  it("tabs: All excludes archived; Due Soon is the next 30 days, not overdue; counts follow filters", () => {
    const rows = model([
      ob({ due_date: iso(2), obligation_source_type: "CONTRACT_CLAUSE" }),
      ob({ due_date: iso(29) }),
      ob({ due_date: iso(31) }),
      ob({ due_date: iso(-3) }),
      ob({ obligation_status: "FULFILLED", lifecycle_model: "EXTENDED", fulfilled_at: iso(-1) }),
    ]).rows;
    expect(tabCounts(rows)).toEqual({ all: 4, due: 2, overdue: 1, review: 0, archived: 1 });
    expect(rows.filter((r) => inTab(r, "due")).every((r) => r.dueDays >= 0 && r.dueDays < 30)).toBe(true);
    expect(tabCounts(filterRows(rows, { source: "contractual" })).all).toBe(1);
    expect(filterRows(rows, { q: rows[0].code.toLowerCase() })).toHaveLength(1);
  });

  it("history: a row counts only from its creation and until it closed; coverage needs evidence", () => {
    const old = ob({ due_date: iso(10) });
    const fresh = ob({ due_date: iso(10), created_at: new Date(NOW - 2 * DAY).toISOString() });
    const withEvidence = ob({ obligation_status: "FULFILLED", lifecycle_model: "EXTENDED", fulfilled_at: new Date(NOW - 5 * DAY).toISOString(), fulfillment_evidence_ref: "evidence://a" });
    const without = ob({ obligation_status: "CLOSED", closed_at: new Date(NOW - 5 * DAY).toISOString() });
    const m = model([old, fresh, withEvidence, without]);
    const now = snapshotAt(m, NOW);
    const before = snapshotAt(m, NOW - 30 * DAY);
    expect(now.applicable).toBe(2);
    expect(before.applicable).toBe(3); // old + the two that were still owed then
    expect(now.discharged).toBe(2);
    expect(coverage(now)).toBe(50);
    expect(coverage(before)).toBeNull(); // nothing discharged 30 days ago
    expect(delta(2, 3)).toBe(-33);
    expect(delta(5, 0)).toBeNull(); // no base: "New this period", never an invented %
  });

  it("upcoming deadlines skip overdue and closed rows; next action names the reviewer when known", () => {
    const m = model([ob({ due_date: iso(-1) }), ob({ due_date: iso(3) }), ob({ due_date: iso(1) }), ob({ obligation_status: "CLOSED", due_date: iso(2), closed_at: iso(0) })]);
    expect(upcoming(m.rows, 4).map((r) => r.dueDays)).toEqual([1, 3]);
    const cand = model([ob({ obligation_status: "CANDIDATE", extracted_by_ai: true, lifecycle_model: "EXTENDED" })]).rows[0];
    expect(nextAction(cand, null, (s) => s.slice(0, 10))).toMatch(/Validate the AI-extracted obligation/);
    const late = model([ob({ due_date: iso(-4) })]).rows[0];
    expect(nextAction(late, null, (s) => s.slice(0, 10))).toMatch(/fell due/);
  });
});
