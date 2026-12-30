// Executive Dashboard (/admin): the pure parts — period choices, changes
// against an earlier window, relative times, the order domains are listed in,
// and the outcome split. No I/O here, so it is unit-tested on its own; the
// page reads the services (./data.ts).
//
// Every figure is derived from what a service returned. A figure with no basis
// is null and shows as "—", never as zero.

import type { CategoryCounts, DecisionSummary } from "@/lib/api/governance";
import type { DomainReading, DomainState } from "@/lib/api/domain-health";

export const BASE = "/admin";

export const DAY = 86_400_000;

/** The window every KPI compares against: the mock reads "vs last 14 days". */
export const KPI_DAYS = 14;

/** Periods the two chart cards offer. */
export const ACTION_RANGES = [7, 14, 30] as const;
export const OUTCOME_RANGES = [7, 30, 90] as const;
export const DEFAULT_ACTION_RANGE = 14;
export const DEFAULT_OUTCOME_RANGE = 30;

export type Query = Record<string, string | undefined>;

/** A period from the URL, or the default when it is missing or not offered. */
export function rangeOf(raw: string | undefined, allowed: readonly number[], fallback: number): number {
  const n = Number(raw);
  return allowed.includes(n) ? n : fallback;
}

/** /admin with `changes` applied over `base` (an undefined value drops the key). */
export function href(base: Query, changes: Query = {}): string {
  const merged: Query = { ...base, ...changes };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "") params.set(k, v);
  const s = params.toString();
  return s ? `${BASE}?${s}` : BASE;
}

// ── changes ──────────────────────────────────────────────────────────────────

export type Direction = "up" | "down" | "flat";

/** A change as the KPI cards print it, and whether that direction is good news. */
export type Change = { text: string; direction: Direction; good: boolean | null };

function direction(diff: number): Direction {
  return diff > 0 ? "up" : diff < 0 ? "down" : "flat";
}

function signed(n: number): string {
  return `${n > 0 ? "+" : ""}${n}`;
}

/**
 * Relative change in percent. With nothing to compare against (an earlier
 * figure of zero) the change is the absolute difference instead, since
 * "+∞%" says nothing.
 */
export function percentChange(now: number, before: number, goodWhen: "up" | "down"): Change {
  const diff = now - before;
  const dir = direction(diff);
  const good = dir === "flat" ? null : (dir === "up") === (goodWhen === "up");
  if (before === 0) return { text: signed(diff), direction: dir, good };
  return { text: `${signed(Math.round((diff / before) * 100))}%`, direction: dir, good };
}

/** Absolute change in a count ("+3"). */
export function countChange(now: number, before: number, goodWhen: "up" | "down"): Change {
  const diff = now - before;
  const dir = direction(diff);
  return { text: signed(diff), direction: dir, good: dir === "flat" ? null : (dir === "up") === (goodWhen === "up") };
}

/** Change of a percentage, in percentage points ("+6 pts"). */
export function pointChange(now: number, before: number, goodWhen: "up" | "down"): Change {
  const diff = Math.round(now - before);
  const dir = direction(diff);
  return {
    text: `${signed(diff)} pt${Math.abs(diff) === 1 ? "" : "s"}`,
    direction: dir,
    good: dir === "flat" ? null : (dir === "up") === (goodWhen === "up"),
  };
}

// ── decision ledger ──────────────────────────────────────────────────────────

/** Escalated and denied decisions: the ones that did not simply go through. */
export function exceptionsOf(c: Pick<CategoryCounts, "escalated" | "denied">): number {
  return c.escalated + c.denied;
}

export type DecisionKpis = {
  total: number;
  totalChange: Change;
  totalSeries: number[];
  exceptions: number;
  exceptionsChange: Change;
  exceptionsSeries: number[];
};

export function decisionKpis(s: Pick<DecisionSummary, "totals" | "previous_totals" | "trend">): DecisionKpis {
  return {
    total: s.totals.total,
    totalChange: percentChange(s.totals.total, s.previous_totals.total, "up"),
    totalSeries: s.trend.map((p) => p.total),
    exceptions: exceptionsOf(s.totals),
    // More exceptions is the bad direction.
    exceptionsChange: countChange(exceptionsOf(s.totals), exceptionsOf(s.previous_totals), "down"),
    exceptionsSeries: s.trend.map((p) => exceptionsOf(p)),
  };
}

export type BarDay = { date: string; label: string; authorized: number; escalated: number };

/** One bar per day: approved decisions under everything that was not approved. */
export function barDays(trend: DecisionSummary["trend"]): BarDay[] {
  return trend.map((p) => ({
    date: p.date,
    label: new Date(`${p.date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
    authorized: p.approved,
    escalated: Math.max(0, p.total - p.approved),
  }));
}

/** A round ceiling for a bar axis, and its four steps (0 is the fifth). */
export function axisOf(max: number): { top: number; ticks: number[] } {
  if (max <= 0) return { top: 4, ticks: [0, 1, 2, 3, 4] };
  const rough = max / 4;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= rough && Number.isInteger(s)) ?? Math.ceil(rough);
  const top = step * 4;
  return { top, ticks: [0, step, step * 2, step * 3, top] };
}

export type OutcomeKey = "approved" | "review" | "rejected" | "other";

export type OutcomeSlice = { key: OutcomeKey; label: string; value: number; status?: string };

/**
 * The donut's slices. The ledger has no "approved with conditions" category:
 * its categories are approved, pending, escalated and denied. Pending and
 * escalated are the decisions that went to a person, so they share a slice.
 */
export function outcomeSlices(t: CategoryCounts): OutcomeSlice[] {
  const slices: OutcomeSlice[] = [
    { key: "approved", label: "Approved", value: t.approved, status: "APPROVED" },
    { key: "review", label: "Escalated / pending", value: t.escalated + t.pending, status: "ESCALATED" },
    { key: "rejected", label: "Rejected", value: t.denied, status: "DENIED" },
  ];
  if (t.other > 0) slices.push({ key: "other", label: "Other outcome", value: t.other });
  return slices;
}

/** Each slice's arc length and where it starts, around a circle of `circumference`. */
export function arcsOf(values: number[], circumference: number): { len: number; offset: number }[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total === 0) return values.map(() => ({ len: 0, offset: 0 }));
  const lens = values.map((v) => (v / total) * circumference);
  return lens.map((len, i) => ({ len, offset: lens.slice(0, i).reduce((a, b) => a + b, 0) }));
}

/** Whole percentages that add up to 100 (largest remainder), so the legend sums. */
export function shares(values: number[]): number[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total === 0) return values.map(() => 0);
  const raw = values.map((v) => (v / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  return out;
}

// ── obligations ──────────────────────────────────────────────────────────────

/** Share of open obligations not past their due date; null when none are open. */
export function onTrackPct(open: number, overdue: number): number | null {
  return open > 0 ? Math.round(((open - overdue) / open) * 100) : null;
}

/** A series with gaps (null) filled by the last known value; leading gaps are `start`. */
export function carryForward(values: (number | null)[], start = 0): number[] {
  return values.map((v, i) => {
    if (v !== null) return v;
    for (let j = i - 1; j >= 0; j--) if (values[j] !== null) return values[j] as number;
    return start;
  });
}

/** Fifteen daily instants across the last 14 days, ending now. */
export function dailyPoints(now: number, days = KPI_DAYS): number[] {
  return Array.from({ length: days + 1 }, (_, i) => now - (days - i) * DAY);
}

// ── domains ──────────────────────────────────────────────────────────────────

export const DOMAIN_CHIP: Record<DomainState, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  operational: { label: "Healthy", tone: "success" },
  degraded: { label: "Attention", tone: "warning" },
  "config-required": { label: "Config required", tone: "warning" },
  unavailable: { label: "Down", tone: "danger" },
  "not-deployed": { label: "Not deployed", tone: "neutral" },
  unmonitored: { label: "No probe", tone: "neutral" },
};

const SEVERITY: Record<DomainState, number> = {
  unavailable: 0,
  degraded: 1,
  "config-required": 2,
  operational: 3,
  "not-deployed": 4,
  unmonitored: 5,
};

/** Domains needing attention first, then the healthy ones, each in the brief's order. */
export function rankDomains<T extends Pick<DomainReading, "state">>(domains: T[]): T[] {
  return domains
    .map((d, i) => [d, i] as const)
    .sort((a, b) => SEVERITY[a[0].state] - SEVERITY[b[0].state] || a[1] - b[1])
    .map(([d]) => d);
}

// ── recent activity ──────────────────────────────────────────────────────────

/** The fields of a stored audit event this panel reads (see AuditEvent). */
export type ActivityEvent = {
  id: string;
  timestamp: string;
  correlation_id?: string;
  action?: string;
  event_type?: string;
  source_service?: string;
  status?: string;
  metadata?: Record<string, unknown>;
};

export type ActivityTone = "green" | "navy" | "amber" | "red";
export type ActivityKind = "access" | "identity" | "obligation" | "workflow" | "decision" | "jurisdiction" | "other";

export type ActivityRow = { id: string; at: string; title: string; subtitle: string; tone: ActivityTone; kind: ActivityKind; type: string };

/** Fired on every sign-in and envelope renewal: session plumbing, not activity. */
const PLUMBING = new Set(["identity.context.resolved", "identity.risk_signal.unavailable"]);

/**
 * Whether an event is noise for "Recent activity". authorization-svc emits
 * `authorization.granted` for every permission check — every console read,
 * every seed verification probe — which was 86% of the local store, so the
 * panel showed the dashboard loading itself. A granted check says someone
 * was ALLOWED to act; when they do act, that change is its own event
 * (obligation.updated, workflow.completed, …). So granted checks and session
 * plumbing are dropped; refusals (`authorization.denied`) and every domain
 * change are kept.
 */
export function isActivityNoise(e: Pick<ActivityEvent, "event_type" | "action">): boolean {
  const type = e.event_type || e.action || "";
  return PLUMBING.has(type) || type === "authorization.granted";
}

const GOOD = /(granted|approved|fulfilled|succeeded|completed|published|resolved|closed|released|certified)$/;
const BAD = /(denied|rejected|revoked|failed|overdue|invalidated|breached|expired|blocked)$/;
const WATCH = /(escalated|requested|started|reopened|unavailable|raised|flagged)$/;

function kindOf(type: string): ActivityKind {
  const head = type.split(".")[0];
  if (head === "authorization" || head === "iam" || head === "security" || head === "access") return "access";
  if (head === "identity" || head === "session") return "identity";
  if (head === "obligation") return "obligation";
  if (head === "workflow" || head === "approval") return "workflow";
  if (head === "governance") return "decision";
  if (head === "jurisdiction") return "jurisdiction";
  return "other";
}

/** One stored event as a row: what happened, about what, from which service. */
export function activityRow(e: ActivityEvent): ActivityRow {
  // "com.zoikosuite.governance.decision.recorded" → "governance.decision.recorded"
  const type = (e.event_type || e.action || "event").replace(/^com\.zoikosuite\./, "");
  // "governance.decision.recorded" reads "Decision recorded": the icon already
  // names the area, and the full type is in the row's title attribute.
  const parts = type.split(".");
  const words = (parts.length >= 3 ? parts.slice(1) : parts).join(" ").replace(/_+/g, " ").trim();
  const title = words ? words[0].toUpperCase() + words.slice(1) : "Event";
  const named = ["name", "title", "subject"].map((k) => e.metadata?.[k]).find((v) => typeof v === "string" && v.trim());
  const checked = e.metadata?.action_type;
  const about =
    typeof named === "string"
      ? named
      : typeof checked === "string"
        ? checked.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())
        : "";
  const subtitle = [about, e.source_service].filter(Boolean).join(" · ");
  const status = (e.status ?? "").toUpperCase();
  const tone: ActivityTone =
    status === "DENIED" || BAD.test(type)
      ? "red"
      : status === "ESCALATED" || WATCH.test(type)
        ? "amber"
        : status === "AUTHORIZED" || GOOD.test(type)
          ? "green"
          : "navy";
  return { id: e.id, at: e.timestamp, title, subtitle, tone, kind: kindOf(type), type };
}

/**
 * The newest `n` events that are activity, as rows. One happening is listed
 * once: the decision log publishes each decision twice (`governance.decision.
 * recorded` and the canonical `com.zoikosuite.…` copy, same correlation id).
 */
export function activityRows(events: ActivityEvent[], n: number): ActivityRow[] {
  const seen = new Set<string>();
  const rows: ActivityRow[] = [];
  const newest = [...events].sort((a, b) => (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0));
  for (const e of newest) {
    if (rows.length >= n) break;
    if (isActivityNoise(e)) continue;
    const row = activityRow(e);
    const key = `${row.type}|${e.correlation_id || e.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(row);
  }
  return rows;
}

// ── time ─────────────────────────────────────────────────────────────────────

/** "2h ago", "1d ago": the mock's compact form. Exact times sit in a title. */
export function shortAgo(iso: string | null | undefined, now: number): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return "—";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return `${mo}mo ago`;
  return `${Math.floor(d / 365)}y ago`;
}

/** An exact UTC timestamp for a hover title. */
export function utcStamp(iso: string | null | undefined): string | undefined {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return undefined;
  return `${new Date(t).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}
