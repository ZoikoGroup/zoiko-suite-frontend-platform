import { describe, expect, it } from "vitest";
import type { CategoryCounts } from "@/lib/api/governance";
import {
  activityRow,
  activityRows,
  arcsOf,
  axisOf,
  barDays,
  carryForward,
  countChange,
  decisionKpis,
  href,
  isActivityNoise,
  onTrackPct,
  outcomeSlices,
  percentChange,
  pointChange,
  rangeOf,
  rankDomains,
  shares,
  shortAgo,
} from "./model";

const NOW = Date.UTC(2026, 10, 30, 10, 0, 0);

function counts(c: Partial<CategoryCounts>): CategoryCounts {
  return { total: 0, approved: 0, pending: 0, escalated: 0, denied: 0, other: 0, ...c };
}

describe("executive dashboard model", () => {
  it("changes: percent against a base, absolute without one, and which direction is good", () => {
    expect(percentChange(152, 136, "up")).toEqual({ text: "+12%", direction: "up", good: true });
    expect(percentChange(47, 57, "down")).toEqual({ text: "-18%", direction: "down", good: true });
    expect(percentChange(5, 0, "up")).toEqual({ text: "+5", direction: "up", good: true });
    expect(percentChange(3, 3, "up")).toEqual({ text: "0%", direction: "flat", good: null });
    expect(countChange(8, 5, "down")).toEqual({ text: "+3", direction: "up", good: false });
    expect(pointChange(89, 83, "up")).toEqual({ text: "+6 pts", direction: "up", good: true });
    expect(pointChange(82, 83, "up").text).toBe("-1 pt");
  });

  it("decision KPIs: exceptions are escalated + denied, compared with the previous window", () => {
    const k = decisionKpis({
      totals: counts({ total: 20, approved: 12, pending: 2, escalated: 4, denied: 2 }),
      previous_totals: counts({ total: 10, approved: 7, escalated: 2, denied: 1 }),
      trend: [
        { date: "2026-11-29", ...counts({ total: 3, approved: 2, escalated: 1 }) },
        { date: "2026-11-30", ...counts({ total: 4, approved: 1, denied: 2, pending: 1 }) },
      ],
    });
    expect(k.total).toBe(20);
    expect(k.totalChange.text).toBe("+100%");
    expect(k.exceptions).toBe(6);
    expect(k.exceptionsChange).toEqual({ text: "+3", direction: "up", good: false });
    expect(k.totalSeries).toEqual([3, 4]);
    expect(k.exceptionsSeries).toEqual([1, 2]);
  });

  it("bars stack approved under everything not approved, labelled by UTC day", () => {
    const bars = barDays([{ date: "2026-10-08", ...counts({ total: 46, approved: 36, escalated: 10 }) }]);
    expect(bars).toEqual([{ date: "2026-10-08", label: "8 Oct", authorized: 36, escalated: 10 }]);
  });

  it("axis tops are round and the steps are whole numbers", () => {
    expect(axisOf(65)).toEqual({ top: 80, ticks: [0, 20, 40, 60, 80] });
    expect(axisOf(3)).toEqual({ top: 4, ticks: [0, 1, 2, 3, 4] });
    expect(axisOf(5).ticks.every(Number.isInteger)).toBe(true);
    expect(axisOf(0).top).toBe(4);
  });

  it("outcome slices: pending joins escalated; other only when present; shares sum to 100", () => {
    const s = outcomeSlices(counts({ total: 328, approved: 256, pending: 10, escalated: 38, denied: 24 }));
    expect(s.map((x) => [x.key, x.value])).toEqual([
      ["approved", 256],
      ["review", 48],
      ["rejected", 24],
    ]);
    expect(shares(s.map((x) => x.value))).toEqual([78, 15, 7]);
    expect(outcomeSlices(counts({ other: 1 })).at(-1)?.key).toBe("other");
    expect(shares([1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(100);
    expect(shares([0, 0])).toEqual([0, 0]);
  });

  it("arcs follow each other around the circle", () => {
    expect(arcsOf([1, 3], 100)).toEqual([
      { len: 25, offset: 0 },
      { len: 75, offset: 25 },
    ]);
    expect(arcsOf([0, 0], 100)).toEqual([
      { len: 0, offset: 0 },
      { len: 0, offset: 0 },
    ]);
  });

  it("on-track share has no value when nothing is open; gaps carry the last value", () => {
    expect(onTrackPct(47, 5)).toBe(89);
    expect(onTrackPct(0, 0)).toBeNull();
    expect(carryForward([null, 80, null, 90])).toEqual([0, 80, 80, 90]);
  });

  it("domains needing attention come first, otherwise in the brief's order", () => {
    const ranked = rankDomains([
      { key: "a", state: "operational" as const },
      { key: "b", state: "unmonitored" as const },
      { key: "c", state: "degraded" as const },
      { key: "d", state: "unavailable" as const },
      { key: "e", state: "operational" as const },
    ]);
    expect(ranked.map((d) => d.key)).toEqual(["d", "c", "a", "e", "b"]);
  });

  it("periods come only from the offered list; links keep only set keys", () => {
    expect(rangeOf("7", [7, 14, 30], 14)).toBe(7);
    expect(rangeOf("15", [7, 14, 30], 14)).toBe(14);
    expect(rangeOf(undefined, [7, 14, 30], 14)).toBe(14);
    expect(href({ actions: "7", work: undefined }, { outcomes: "90" })).toBe("/admin?actions=7&outcomes=90");
    expect(href({ work: "exceptions" }, { work: undefined })).toBe("/admin");
  });

  it("relative times in the mock's short form", () => {
    expect(shortAgo(new Date(NOW - 2 * 3600_000).toISOString(), NOW)).toBe("2h ago");
    expect(shortAgo(new Date(NOW - 26 * 3600_000).toISOString(), NOW)).toBe("1d ago");
    expect(shortAgo(new Date(NOW - 30_000).toISOString(), NOW)).toBe("just now");
    expect(shortAgo(null, NOW)).toBe("—");
  });
});

describe("recent activity", () => {
  const at = (m: number) => new Date(NOW - m * 60_000).toISOString();

  it("drops granted permission checks and session plumbing; keeps refusals and domain changes", () => {
    expect(isActivityNoise({ event_type: "authorization.granted" })).toBe(true);
    expect(isActivityNoise({ event_type: "identity.context.resolved" })).toBe(true);
    expect(isActivityNoise({ event_type: "identity.risk_signal.unavailable" })).toBe(true);
    expect(isActivityNoise({ event_type: "authorization.denied" })).toBe(false);
    expect(isActivityNoise({ event_type: "obligation.created" })).toBe(false);
    expect(isActivityNoise({ event_type: "identity.authentication.succeeded" })).toBe(false);
  });

  it("rows read from the fields real events carry", () => {
    expect(
      activityRow({
        id: "1",
        timestamp: at(5),
        event_type: "authorization.denied",
        source_service: "authorization-svc",
        metadata: { action_type: "AUDIT_EVENT_READ" },
      }),
    ).toMatchObject({ title: "Authorization denied", subtitle: "Audit event read · authorization-svc", tone: "red", kind: "access" });
    expect(activityRow({ id: "2", timestamp: at(5), event_type: "com.zoikosuite.governance.decision.recorded" })).toMatchObject({
      title: "Decision recorded",
      tone: "navy",
      kind: "decision",
    });
    expect(activityRow({ id: "3", timestamp: at(5), event_type: "workflow.completed", metadata: { name: "Vendor onboarding" } })).toMatchObject({
      subtitle: "Vendor onboarding",
      tone: "green",
    });
    expect(activityRow({ id: "4", timestamp: at(5), event_type: "security.break_glass.requested" }).tone).toBe("amber");
  });

  it("newest first, noise skipped, at most n", () => {
    const rows = activityRows(
      [
        { id: "old", timestamp: at(60), event_type: "obligation.created" },
        { id: "noise", timestamp: at(1), event_type: "authorization.granted", metadata: { action_type: "WORKFLOW_READ" } },
        { id: "new", timestamp: at(2), event_type: "obligation.updated" },
        { id: "mid", timestamp: at(30), event_type: "workflow.started" },
      ],
      2,
    );
    expect(rows.map((r) => r.id)).toEqual(["new", "mid"]);
  });

  it("a decision published in both formats is one row", () => {
    const rows = activityRows(
      [
        { id: "a", timestamp: at(1), correlation_id: "c1", event_type: "com.zoikosuite.governance.decision.recorded", metadata: { title: "Access denied: X" } },
        { id: "b", timestamp: at(1), correlation_id: "c1", event_type: "governance.decision.recorded", metadata: { title: "Access denied: X" } },
        { id: "c", timestamp: at(2), correlation_id: "c2", event_type: "governance.decision.recorded" },
      ],
      5,
    );
    expect(rows.map((r) => r.id)).toEqual(["a", "c"]);
    expect(rows[0].subtitle).toBe("Access denied: X");
  });
});
