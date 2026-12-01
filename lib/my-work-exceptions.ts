// My Work → Exceptions: the pure parts of the console — one register of the
// governance exceptions the platform holds, whatever service owns them, in
// one vocabulary (severity, stage, domain), plus every figure the page draws:
// the five KPI cards, the insights donut, the domain bars, the trend, the
// ageing buckets and the recurring types. No I/O here, so it is unit-tested on
// its own; the page loads the data (components/admin/my-work/exceptions/data.ts).
//
// Sources, each read live with the caller's own session:
// - exception-escalation-svc: compliance exception cases (OPEN → INVESTIGATING
//   / ESCALATED → RESOLVED → CLOSED);
// - authorization-svc: duty-conflict (SoD) exceptions (REQUESTED → APPROVED →
//   REVOKED / EXPIRED, or REJECTED);
// - payroll-exceptions-svc: payroll exceptions (OPEN / IN_REVIEW → RESOLVED
//   or WAIVED).
// No exception is copied or stored here: every row is the source record.

import type { EscalatedException } from "@/lib/api/compliance";
import type { SoDException, SoDRule } from "@/lib/api/authorization";
import type { PayrollException } from "@/lib/api/payroll";

export const BASE = "/admin/my-work/exceptions";

export type Query = Record<string, string | undefined>;

// ── vocabulary ───────────────────────────────────────────────────────────────

export type Source = "case" | "sod" | "payroll";
export type Severity = "critical" | "high" | "medium" | "low" | "unrated";
/** Where an exception stands, whatever its source calls it. */
export type Stage = "open" | "in_progress" | "resolved";

export const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low", "unrated"];
export const SEVERITY_LABEL: Record<Severity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  unrated: "Unrated",
};

/**
 * How long an exception may stay unresolved before this console calls it
 * overdue, by severity. None of the three services stores a due date on an
 * exception, so the target is the console's own, stated on the page beside
 * the figure; a duty-conflict exception is due at its own expiry instead.
 */
export const RESOLUTION_TARGET_DAYS: Record<Severity, number> = {
  critical: 1,
  high: 7,
  medium: 14,
  low: 30,
  unrated: 30,
};

export const DOMAINS = [
  "Governance & Compliance",
  "Tax & Regulatory",
  "Legal & Contracts",
  "Organization & Access",
  "People & Payroll",
] as const;
export type Domain = (typeof DOMAINS)[number];

/** The domain of a compliance case follows the record it is about. */
const CASE_DOMAIN: Record<string, Domain> = {
  OBLIGATION: "Governance & Compliance",
  POLICY: "Governance & Compliance",
  FILING: "Tax & Regulatory",
  CONTRACT: "Legal & Contracts",
};

export const SOURCE_SERVICE: Record<Source, string> = {
  case: "exception-escalation-svc",
  sod: "authorization-svc",
  payroll: "payroll-exceptions-svc",
};

export const SOURCE_NOUN: Record<Source, string> = {
  case: "Compliance exception case",
  sod: "Duty-conflict exception",
  payroll: "Payroll exception",
};

/** Where each kind is worked on outside this page. */
export const SOURCE_CONSOLE: Record<Source, { label: string; href: string }> = {
  case: { label: "Compliance", href: "/admin/compliance" },
  sod: { label: "Authorization", href: "/admin/authorization?tab=sod" },
  payroll: { label: "Payroll", href: "/admin/payroll" },
};

// ── rows ─────────────────────────────────────────────────────────────────────

export type ExceptionRow = {
  source: Source;
  /** The source record's own id. */
  id: string;
  /** Unique across sources: "case:<id>", the drawer's ?id=. */
  key: string;
  /** What a person reads: EXC-/SOD-/PAY- and the first 8 hex of the id. */
  ref: string;
  title: string;
  /** The second line: what it is about, in words. */
  detail: string;
  /** The recurring-type key ("Missed deadline", "Duty conflict", a payroll code). */
  type: string;
  domain: Domain;
  entityId: string | null;
  entity: string;
  severity: Severity;
  /** The source's own severity word when it is not ours ("Blocker"). */
  sourceSeverity?: string;
  /** The stored status, as the source holds it. */
  status: string;
  statusLabel: string;
  stage: Stage;
  ownerId: string | null;
  owner: string;
  raisedById: string | null;
  raisedBy: string;
  createdAt: number;
  updatedAt: number;
  /** When it left the open stages (null while open, or when the source keeps no time). */
  resolvedAt: number | null;
  /** When it entered "in progress", as far as the source records it. */
  progressAt: number | null;
  /** Resolution target: created + target days, or a duty-conflict exception's expiry. */
  dueAt: number | null;
  linked?: { type: string; id: string };
  version?: number;
  /** Extra source facts for the details card. */
  facts: { label: string; value: string }[];
};

export type Names = {
  person: (principalId: string | null | undefined) => string;
  entity: (legalEntityId: string | null | undefined) => string;
};

const DAY = 86_400_000;

export function words(code: string | null | undefined): string {
  const s = String(code ?? "")
    .toLowerCase()
    .replace(/[_.]+/g, " ")
    .trim();
  return s ? s[0]!.toUpperCase() + s.slice(1) : "";
}

function ms(s: string | null | undefined): number | null {
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
}

export function shortRef(prefix: string, id: string): string {
  return `${prefix}-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

function shortId(id: string): string {
  return id.length > 14 ? `${id.slice(0, 8)}…` : id;
}

function targetFrom(createdAt: number, severity: Severity): number {
  return createdAt + RESOLUTION_TARGET_DAYS[severity] * DAY;
}

const CASE_TYPE_TITLE: Record<string, string> = {
  MISSED_DEADLINE: "Missed deadline",
  INSUFFICIENT_EVIDENCE: "Insufficient evidence",
  RULE_CONFLICT: "Rule conflict",
  JURISDICTION_CHANGE: "Jurisdiction change",
  DATA_QUALITY: "Data quality issue",
};

export const CASE_TYPES = Object.entries(CASE_TYPE_TITLE) as [string, string][];
export const LINKED_TYPES = [
  ["OBLIGATION", "Obligation"],
  ["FILING", "Filing"],
  ["POLICY", "Policy"],
  ["CONTRACT", "Contract"],
] as const;

const CASE_STATUS: Record<string, { label: string; stage: Stage }> = {
  OPEN: { label: "Open", stage: "open" },
  INVESTIGATING: { label: "Investigating", stage: "in_progress" },
  ESCALATED: { label: "Escalated", stage: "in_progress" },
  RESOLVED: { label: "Resolved", stage: "resolved" },
  CLOSED: { label: "Closed", stage: "resolved" },
};

/** exception-escalation-svc cases carry a version the shared wire type omits. */
export type CaseRecord = EscalatedException & { version?: number };

export function caseRow(c: CaseRecord, names: Names, me: string): ExceptionRow {
  const st = CASE_STATUS[c.case_status] ?? { label: words(c.case_status), stage: "open" as Stage };
  const sev = (String(c.severity_level ?? "").toLowerCase() as Severity) || "unrated";
  const severity: Severity = SEVERITY_ORDER.includes(sev) ? sev : "unrated";
  const createdAt = ms(c.created_at) ?? 0;
  const updatedAt = ms(c.updated_at) ?? createdAt;
  const type = CASE_TYPE_TITLE[c.exception_type] ?? (words(c.exception_type) || "Compliance exception");
  const linkedWord = words(c.linked_object_type) || "Record";
  const owner = c.assigned_to_user
    ? c.assigned_to_user === me
      ? "You"
      : names.person(c.assigned_to_user)
    : c.assigned_to_role
      ? `${words(c.assigned_to_role)} (role)`
      : "Unassigned";
  return {
    source: "case",
    id: c.exception_case_id,
    key: `case:${c.exception_case_id}`,
    ref: shortRef("EXC", c.exception_case_id),
    title: type,
    detail: `${linkedWord} ${shortId(c.linked_object_id ?? "")}`.trim(),
    type,
    domain: CASE_DOMAIN[c.linked_object_type] ?? "Governance & Compliance",
    entityId: c.legal_entity_id || null,
    entity: names.entity(c.legal_entity_id),
    severity,
    status: c.case_status,
    statusLabel: st.label,
    stage: st.stage,
    ownerId: c.assigned_to_user ?? null,
    owner,
    raisedById: c.created_by_principal_id || null,
    raisedBy: c.created_by_principal_id === me ? "You" : names.person(c.created_by_principal_id),
    createdAt,
    updatedAt,
    resolvedAt: st.stage === "resolved" ? (ms(c.closed_at) ?? updatedAt) : null,
    // The case keeps no transition log; its last update is when it last moved.
    progressAt: st.stage === "in_progress" ? updatedAt : null,
    dueAt: targetFrom(createdAt, severity),
    linked: c.linked_object_id ? { type: linkedWord, id: c.linked_object_id } : undefined,
    version: c.version,
    facts: [
      ...(c.assigned_to_role ? [{ label: "Assigned role", value: words(c.assigned_to_role) }] : []),
      ...(c.escalated_at ? [{ label: "Escalated", value: c.escalated_at }] : []),
    ],
  };
}

const SOD_STATUS: Record<string, { label: string; stage: Stage }> = {
  REQUESTED: { label: "Awaiting approval", stage: "open" },
  APPROVED: { label: "In force", stage: "in_progress" },
  REJECTED: { label: "Rejected", stage: "resolved" },
  REVOKED: { label: "Revoked", stage: "resolved" },
  EXPIRED: { label: "Expired", stage: "resolved" },
};

/** A duty conflict's severity is its rule's: STATIC_CRITICAL, STATIC_HIGH… */
export function sodSeverity(rule: Pick<SoDRule, "conflict_type"> | undefined): Severity {
  if (!rule) return "unrated";
  const t = rule.conflict_type.toUpperCase();
  if (t.includes("CRITICAL")) return "critical";
  if (t.includes("HIGH") || t === "OWN_OBJECT_FORBIDDEN") return "high";
  if (t.includes("MEDIUM")) return "medium";
  if (t.includes("LOW")) return "low";
  return "medium";
}

export function sodRow(e: SoDException, rule: SoDRule | undefined, names: Names, me: string): ExceptionRow {
  const st = SOD_STATUS[e.status] ?? { label: words(e.status), stage: "open" as Stage };
  const createdAt = ms(e.created_at) ?? ms(e.effective_from) ?? 0;
  const decidedAt = ms(e.decided_at);
  const resolvedAt =
    st.stage !== "resolved"
      ? null
      : e.status === "REVOKED"
        ? (ms(e.revoked_at) ?? decidedAt)
        : e.status === "EXPIRED"
          ? ms(e.expires_at)
          : decidedAt;
  const pair = rule ? `${rule.action_a} + ${rule.action_b}` : null;
  return {
    source: "sod",
    id: e.sod_exception_id,
    key: `sod:${e.sod_exception_id}`,
    ref: shortRef("SOD", e.sod_exception_id),
    title: rule ? `Duty conflict · ${words(rule.domain_code)}` : "Duty-conflict exception",
    detail: pair ?? e.reason,
    type: "Duty conflict",
    domain: "Organization & Access",
    entityId: null,
    entity: "All entities",
    severity: sodSeverity(rule),
    sourceSeverity: rule ? words(rule.conflict_type) : undefined,
    status: e.status,
    statusLabel: st.label,
    stage: st.stage,
    ownerId: e.requested_by || null,
    owner: e.requested_by === me ? "You" : names.person(e.requested_by),
    raisedById: e.requested_by || null,
    raisedBy: e.requested_by === me ? "You" : names.person(e.requested_by),
    createdAt,
    updatedAt: Math.max(createdAt, decidedAt ?? 0, ms(e.revoked_at) ?? 0),
    resolvedAt,
    progressAt: st.stage === "in_progress" ? (decidedAt ?? createdAt) : null,
    // An exception still requested or in force after its expiry is overdue.
    dueAt: ms(e.expires_at),
    version: undefined,
    facts: [
      { label: "Covers", value: e.principal_id === me ? "You" : names.person(e.principal_id) },
      { label: "Compensating control", value: e.compensating_control || "—" },
      { label: "Reason", value: e.reason || "—" },
      ...(e.approved_by ? [{ label: "Approved by", value: names.person(e.approved_by) }] : []),
    ],
  };
}

const PAYROLL_STATUS: Record<string, { label: string; stage: Stage }> = {
  OPEN: { label: "Open", stage: "open" },
  IN_REVIEW: { label: "In review", stage: "in_progress" },
  RESOLVED: { label: "Resolved", stage: "resolved" },
  WAIVED: { label: "Waived", stage: "resolved" },
};

/** payroll-exceptions-svc's scale: BLOCKER, CRITICAL, WARNING, INFO. */
const PAYROLL_SEVERITY: Record<string, Severity> = {
  BLOCKER: "critical",
  CRITICAL: "high",
  WARNING: "medium",
  INFO: "low",
};

export function payrollRow(p: PayrollException, names: Names, me: string): ExceptionRow {
  const st = PAYROLL_STATUS[p.status] ?? { label: words(p.status), stage: "open" as Stage };
  const severity = PAYROLL_SEVERITY[p.severity] ?? "unrated";
  const createdAt = ms(p.created_at) ?? 0;
  const resolvedAt = st.stage === "resolved" ? (ms(p.resolved_at) ?? null) : null;
  const type = words(p.exception_type) || "Payroll exception";
  return {
    source: "payroll",
    id: p.exception_id,
    key: `payroll:${p.exception_id}`,
    ref: shortRef("PAY", p.exception_id),
    title: type,
    detail: p.description || `Payroll run ${shortId(p.payroll_run_id)}`,
    type,
    domain: "People & Payroll",
    entityId: null,
    entity: "—",
    severity,
    sourceSeverity: words(p.severity),
    status: p.status,
    statusLabel: st.label,
    stage: st.stage,
    ownerId: p.resolved_by ?? null,
    owner: p.resolved_by ? (p.resolved_by === me ? "You" : names.person(p.resolved_by)) : "Unassigned",
    raisedById: null,
    raisedBy: "Payroll checks",
    createdAt,
    updatedAt: resolvedAt ?? createdAt,
    resolvedAt,
    progressAt: st.stage === "in_progress" ? createdAt : null,
    dueAt: targetFrom(createdAt, severity),
    linked: { type: "Payroll run", id: p.payroll_run_id },
    facts: [
      ...(p.employee_id ? [{ label: "Employee", value: shortId(p.employee_id) }] : []),
      ...(p.resolution_notes ? [{ label: "Resolution notes", value: p.resolution_notes }] : []),
    ],
  };
}

// ── time ─────────────────────────────────────────────────────────────────────

export function isOverdue(r: Pick<ExceptionRow, "stage" | "dueAt">, now: number): boolean {
  return r.stage !== "resolved" && r.dueAt !== null && r.dueAt < now;
}

/** Whole days since it was raised (0 on the day). */
export function ageDays(r: Pick<ExceptionRow, "createdAt">, now: number): number {
  return Math.max(0, Math.floor((now - r.createdAt) / DAY));
}

export function ageText(days: number): string {
  if (days < 1) return "< 1 day";
  return days === 1 ? "1 day" : `${days} days`;
}

/** "3 days left", "due today", "2 days overdue". */
export function dueText(r: Pick<ExceptionRow, "stage" | "dueAt">, now: number): string {
  if (r.dueAt === null) return "No target";
  if (r.stage === "resolved") return "Finished";
  const days = Math.floor((r.dueAt - now) / DAY);
  if (r.dueAt < now) {
    const late = Math.max(1, Math.ceil((now - r.dueAt) / DAY));
    return late === 1 ? "1 day overdue" : `${late} days overdue`;
  }
  if (days < 1) return "Due today";
  return days === 1 ? "1 day left" : `${days} days left`;
}

/** "02 Dec 2026". */
export function dayText(at: number | null): string {
  if (at === null) return "—";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(at));
}

// ── URL state ────────────────────────────────────────────────────────────────

export const TABS = [
  { key: "all", label: "All Exceptions" },
  { key: "open", label: "Open" },
  { key: "progress", label: "In Progress" },
  { key: "overdue", label: "Overdue" },
  { key: "resolved", label: "Resolved" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

export const PAGE_SIZES = [8, 16, 24, 50] as const;
export const DEFAULT_PAGE_SIZE = 8;

export const FILTER_KEYS = ["q", "domain", "severity", "entity", "owner", "source"] as const;

export const SORTS = [
  ["newest", "Newest first"],
  ["oldest", "Oldest first"],
  ["severity", "Severity: highest first"],
  ["due", "Resolution target: soonest"],
] as const;
export type SortKey = (typeof SORTS)[number][0];

export const PERIODS = [
  ["7", "Last 7 days"],
  ["30", "Last 30 days"],
  ["90", "Last 90 days"],
] as const;
export const DEFAULT_PERIOD = 30;

export function periodOf(v: string | undefined): number {
  return PERIODS.some(([k]) => k === v) ? Number(v) : DEFAULT_PERIOD;
}

export function href(base: Query, changes: Query = {}): string {
  const merged: Query = { ...base, ...changes };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "") params.set(k, v);
  const s = params.toString();
  return s ? `${BASE}?${s}` : BASE;
}

export function tabOf(q: Query): TabKey {
  return TABS.some((t) => t.key === q.tab) ? (q.tab as TabKey) : "all";
}

export function pageOf(q: Query): number {
  return Math.max(1, Math.floor(Number(q.page) || 1));
}

export function sizeOf(q: Query): number {
  const n = Number(q.rows);
  return (PAGE_SIZES as readonly number[]).includes(n) ? n : DEFAULT_PAGE_SIZE;
}

export function sortOf(q: Query): SortKey {
  return SORTS.some(([k]) => k === q.sort) ? (q.sort as SortKey) : "newest";
}

export function isFiltered(q: Query): boolean {
  return FILTER_KEYS.some((k) => !!q[k]);
}

/** Filters set in the Filters panel (search is separate). */
export function filterCount(q: Query): number {
  return (["domain", "severity", "entity", "owner", "source"] as const).filter((k) => !!q[k]).length + (q.sort && q.sort !== "newest" ? 1 : 0);
}

// ── tabs, filters, sort ──────────────────────────────────────────────────────

export function inTab(r: ExceptionRow, tab: TabKey, now: number): boolean {
  switch (tab) {
    case "all":
      return true;
    case "open":
      return r.stage === "open";
    case "progress":
      return r.stage === "in_progress";
    case "overdue":
      return isOverdue(r, now);
    case "resolved":
      return r.stage === "resolved";
  }
}

export function tabCounts(rows: ExceptionRow[], now: number): Record<TabKey, number> {
  const out = { all: 0, open: 0, progress: 0, overdue: 0, resolved: 0 } as Record<TabKey, number>;
  for (const r of rows) for (const t of TABS) if (inTab(r, t.key, now)) out[t.key]++;
  return out;
}

export function rowsFor(rows: ExceptionRow[], q: Query, tab: TabKey, now: number, me: string): ExceptionRow[] {
  let out = rows.filter((r) => inTab(r, tab, now));
  const needle = (q.q ?? "").trim().toLowerCase();
  if (needle) {
    out = out.filter((r) =>
      [r.ref, r.id, r.title, r.detail, r.domain, r.entity, r.owner, r.statusLabel, SEVERITY_LABEL[r.severity]].some((v) => v.toLowerCase().includes(needle)),
    );
  }
  if (q.domain) out = out.filter((r) => r.domain === q.domain);
  if (q.severity) out = out.filter((r) => r.severity === q.severity);
  if (q.source) out = out.filter((r) => r.source === q.source);
  if (q.entity) out = out.filter((r) => (q.entity === "none" ? r.entityId === null : r.entityId === q.entity));
  if (q.owner === "me") out = out.filter((r) => r.ownerId === me);
  else if (q.owner === "unassigned") out = out.filter((r) => r.owner === "Unassigned" || r.owner.endsWith("(role)"));
  const sort = sortOf(q);
  const rank = (r: ExceptionRow) => SEVERITY_ORDER.indexOf(r.severity);
  return [...out].sort((a, b) => {
    switch (sort) {
      case "oldest":
        return a.createdAt - b.createdAt || a.ref.localeCompare(b.ref);
      case "severity":
        return rank(a) - rank(b) || b.createdAt - a.createdAt;
      case "due": {
        // Finished and target-less rows go last.
        const da = a.stage === "resolved" || a.dueAt === null ? Infinity : a.dueAt;
        const db = b.stage === "resolved" || b.dueAt === null ? Infinity : b.dueAt;
        return da - db || b.createdAt - a.createdAt;
      }
      default:
        return b.createdAt - a.createdAt || a.ref.localeCompare(b.ref);
    }
  });
}

// ── history (KPI deltas, sparklines, trend) ──────────────────────────────────

export type Snapshot = { total: number; open: number; progress: number; resolved: number; overdue: number };

/**
 * The register as it stood at `at`, reconstructed from each row's dates. The
 * sources keep no transition log, so "in progress" starts at the row's last
 * recorded move (progressAt) and a row resolved without a recorded time is
 * left out of the past it cannot be placed in.
 */
export function snapshotAt(rows: ExceptionRow[], at: number): Snapshot {
  const s: Snapshot = { total: 0, open: 0, progress: 0, resolved: 0, overdue: 0 };
  for (const r of rows) {
    if (r.createdAt > at) continue;
    if (r.stage === "resolved" && r.resolvedAt === null) continue;
    s.total++;
    if (r.resolvedAt !== null && r.resolvedAt <= at) {
      s.resolved++;
      continue;
    }
    if (r.progressAt !== null && r.progressAt <= at) s.progress++;
    else s.open++;
    if (r.dueAt !== null && r.dueAt < at) s.overdue++;
  }
  return s;
}

/** Signed % change; null when there was nothing to compare with. */
export function delta(now: number, before: number): number | null {
  if (before === 0) return now === 0 ? 0 : null;
  return Math.round(((now - before) / before) * 100);
}

/** Evenly spaced instants across the last `days`, ending now. */
export function trendPoints(now: number, days = 30, points = 15): number[] {
  return Array.from({ length: points }, (_, i) => now - ((points - 1 - i) * days * DAY) / (points - 1));
}

export type Kpis = {
  current: Snapshot;
  /** % change against 30 days ago, per card. */
  change: Record<keyof Snapshot, number | null>;
  spark: Record<keyof Snapshot, number[]>;
};

/**
 * The five cards. Current figures are the rows' own stages (exactly the tab
 * counts, so a card equals the rows its link opens); the change and the
 * sparkline come from the reconstructed history.
 */
export function kpisOf(rows: ExceptionRow[], now: number): Kpis {
  const counts = tabCounts(rows, now);
  const current: Snapshot = { total: counts.all, open: counts.open, progress: counts.progress, resolved: counts.resolved, overdue: counts.overdue };
  const before = snapshotAt(rows, now - 30 * DAY);
  const series = trendPoints(now).map((p) => snapshotAt(rows, p));
  const keys = Object.keys(current) as (keyof Snapshot)[];
  const change = Object.fromEntries(keys.map((k) => [k, delta(current[k], before[k])])) as Kpis["change"];
  // The last point is today's real figure, so the line ends where the number is.
  const spark = Object.fromEntries(keys.map((k) => [k, [...series.slice(0, -1).map((s) => s[k]), current[k]]])) as Kpis["spark"];
  return { current, change, spark };
}

// ── insights ─────────────────────────────────────────────────────────────────

export function raisedWithin(rows: ExceptionRow[], now: number, days: number): ExceptionRow[] {
  const from = now - days * DAY;
  return rows.filter((r) => r.createdAt >= from && r.createdAt <= now);
}

export type Slice = { key: Severity; label: string; count: number; pct: number };

/** Severity split; percentages are whole numbers of the total. Unrated only when present. */
export function severitySplit(rows: ExceptionRow[]): Slice[] {
  const total = rows.length;
  return SEVERITY_ORDER.map((key) => {
    const count = rows.filter((r) => r.severity === key).length;
    return { key, label: SEVERITY_LABEL[key], count, pct: total ? Math.round((count / total) * 100) : 0 };
  }).filter((s) => s.key !== "unrated" || s.count > 0);
}

export type Bar = { label: string; count: number; pct: number };

function ranked(counts: Map<string, number>, limit: number, total: number): Bar[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([label, count]) => ({ label, count, pct: total ? Math.round((count / total) * 100) : 0 }));
}

export function byDomain(rows: ExceptionRow[], limit = 6): Bar[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.domain, (m.get(r.domain) ?? 0) + 1);
  return ranked(m, limit, rows.length);
}

export function topTypes(rows: ExceptionRow[], limit = 5): Bar[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.type, (m.get(r.type) ?? 0) + 1);
  return ranked(m, limit, rows.length);
}

export const AGE_BUCKETS = [
  { key: "30+", label: "> 30 days", min: 31, max: Infinity },
  { key: "15-30", label: "15–30 days", min: 15, max: 30 },
  { key: "7-14", label: "7–14 days", min: 7, max: 14 },
  { key: "1-6", label: "1–6 days", min: 1, max: 6 },
  { key: "0", label: "< 1 day", min: 0, max: 0 },
] as const;

/** How long the unresolved exceptions have been waiting. */
export function ageing(rows: ExceptionRow[], now: number): (Bar & { key: string })[] {
  const open = rows.filter((r) => r.stage !== "resolved");
  return AGE_BUCKETS.map((b) => {
    const count = open.filter((r) => {
      const d = ageDays(r, now);
      return d >= b.min && d <= b.max;
    }).length;
    return { key: b.key, label: b.label, count, pct: open.length ? Math.round((count / open.length) * 100) : 0 };
  });
}

export type TrendDay = { at: number; opened: number; resolved: number; overdue: number };

/** Per UTC day over the period: raised that day, resolved that day, and overdue at its end. */
export function trend(rows: ExceptionRow[], now: number, days: number): TrendDay[] {
  const today = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  const out: TrendDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const start = today - i * DAY;
    const end = Math.min(start + DAY, now);
    const opened = rows.filter((r) => r.createdAt >= start && r.createdAt < start + DAY).length;
    const resolved = rows.filter((r) => r.resolvedAt !== null && r.resolvedAt >= start && r.resolvedAt < start + DAY).length;
    const overdue = rows.filter((r) => r.createdAt <= end && r.dueAt !== null && r.dueAt < end && (r.resolvedAt === null ? r.stage !== "resolved" : r.resolvedAt > end)).length;
    out.push({ at: start, opened, resolved, overdue });
  }
  return out;
}

// ── wording ──────────────────────────────────────────────────────────────────

/** One plain sentence: what happens next, and who does it. */
export function nextStep(r: ExceptionRow, now: number): string {
  if (r.stage === "resolved") return "Nothing left to do. The record keeps its full history in its service.";
  const late = isOverdue(r, now) ? " It is past its resolution target, so it needs attention first." : "";
  switch (r.source) {
    case "case":
      if (r.status === "OPEN") return `Start investigating to show it is being handled, then resolve it once the cause is fixed.${late}`;
      if (r.status === "ESCALATED") return `It was escalated. Once the escalation owner has acted, resolve it here.${late}`;
      return `Fix the cause, then mark it resolved. Someone other than the person who raised it must resolve it.${late}`;
    case "sod":
      return r.status === "REQUESTED"
        ? `Waiting for an approver in Authorization: someone other than the requester and the person it covers.${late}`
        : `The conflict is permitted under its compensating control until ${dayText(r.dueAt)}. Revoke it in Authorization when it is no longer needed.${late}`;
    case "payroll":
      return `Correct the payroll data, then resolve it with a note, or waive it if it is accepted as it is. Until then it can block the payroll run.${late}`;
  }
}

/** The three steps every exception moves through, for the details card. */
export function stepIndex(r: Pick<ExceptionRow, "stage">): 0 | 1 | 2 {
  return r.stage === "open" ? 0 : r.stage === "in_progress" ? 1 : 2;
}

/** CSV of the given rows (the selection export). */
export function toCsv(
  rows: (Pick<ExceptionRow, "ref" | "id" | "title" | "entity" | "severity" | "statusLabel" | "owner" | "createdAt"> & { domain: string })[],
): string {
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const head = ["Reference", "Source ID", "Title", "Domain", "Entity", "Severity", "Status", "Owner", "Raised (UTC)"];
  const lines = rows.map((r) =>
    [r.ref, r.id, r.title, r.domain, r.entity, SEVERITY_LABEL[r.severity], r.statusLabel, r.owner, new Date(r.createdAt).toISOString()].map(cell).join(","),
  );
  return [head.join(","), ...lines].join("\n");
}
