// The Obligations console's view of obligations-svc: one row per obligation,
// a status the reader can act on, and the KPI figures with their 30-day
// history. Everything here is derived from what the services returned; a
// figure with no basis is null (shown as "—"), never zero.

import type { LegalEntity } from "@/lib/api/tenants";
import type { Jurisdiction } from "@/lib/api/jurisdictions/registry";
import type { WorkflowInstance } from "@/lib/api/workflow";
import type { Clock, Obligation } from "@/lib/api/obligations";

const DAY = 86_400_000;

/** The chip a row shows. Order matters: the first that applies wins. */
export type State = "closed" | "overdue" | "review" | "due" | "track";

export const STATE_LABEL: Record<State, string> = {
  closed: "Closed",
  overdue: "Overdue",
  review: "Awaiting Review",
  due: "Due Soon",
  track: "On Track",
};

export const STATE_HINT: Record<State, string> = {
  closed: "Discharged, waived, not applicable or superseded",
  overdue: "Past its due date (or marked overdue / breached) and not discharged",
  review: "Waiting on a person: an AI-extracted candidate to validate, or a review approval in workflow-svc",
  due: "Due within 7 days",
  track: "Open, and more than 7 days from its due date",
};

export const STATE_TONE: Record<State, "success" | "warning" | "danger" | "neutral" | "info"> = {
  closed: "neutral",
  overdue: "danger",
  review: "info",
  due: "warning",
  track: "success",
};

export type SourceGroup = "regulatory" | "contractual" | "internal" | "licensing" | "other";

export const SOURCE_ORDER: SourceGroup[] = ["regulatory", "contractual", "internal", "licensing", "other"];

export const SOURCE_LABEL: Record<SourceGroup, string> = {
  regulatory: "Regulatory",
  contractual: "Contractual",
  internal: "Internal Policy",
  licensing: "Licensing",
  other: "Other",
};

/** Licence renewals are their own slice whatever raised them; the rest by source type. */
export function sourceGroup(o: Pick<Obligation, "obligation_type" | "obligation_source_type">): SourceGroup {
  if (o.obligation_type === "LICENCE_RENEWAL") return "licensing";
  switch (o.obligation_source_type) {
    case "JURISDICTION_RULE":
    case "FILING_RULE":
    case "REGULATION":
      return "regulatory";
    case "CONTRACT_CLAUSE":
      return "contractual";
    case "POLICY_MANDATE":
      return "internal";
    default:
      return "other";
  }
}

const ARCHIVED = new Set(["CLOSED", "FULFILLED", "WAIVED", "NOT_APPLICABLE", "SUPERSEDED"]);
const PENDING_REVIEW = new Set(["PENDING", "ESCALATED"]);

export type TabKey = "all" | "due" | "overdue" | "review" | "archived";

export const TABS: { key: TabKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "due", label: "Due Soon" },
  { key: "overdue", label: "Overdue" },
  { key: "review", label: "Awaiting Review" },
  { key: "archived", label: "Archived" },
];

export type Row = {
  id: string;
  code: string;
  title: string;
  /** True when the obligation has no title of its own (recorded before 000018). */
  untitled: boolean;
  description: string | null;
  entityId: string;
  entityName: string;
  jurisdictionId: string;
  jurisdictionCode: string;
  jurisdictionName: string;
  dueDate: string;
  /** Whole days from today (UTC) to the due date; negative when past. */
  dueDays: number;
  owner: string | null;
  ownerName: string;
  func: string;
  severity: string;
  type: string;
  sourceType: string;
  sourceId: string;
  sourceRef: string;
  group: SourceGroup;
  status: string;
  lifecycle: string;
  state: State;
  archived: boolean;
  candidate: boolean;
  reviews: WorkflowInstance[];
  clocks: Clock[];
  evidence: string[];
  createdAt: number;
  closedAt: number | null;
  obligation: Obligation;
};

export type Model = { rows: Row[]; reviews: WorkflowInstance[]; clocks: Clock[]; asOf: number };

export type ModelInput = {
  obligations: Obligation[];
  clocks: Clock[];
  reviews: WorkflowInstance[];
  entities: Map<string, LegalEntity>;
  jurisdictions: Map<string, Jurisdiction>;
  nameOf: (id: string | null | undefined) => string;
  asOf: number;
};

function dayStart(t: number): number {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function ms(s: string | null | undefined): number | null {
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
}

/** When the obligation stopped being owed, if it has. */
function closedAtOf(o: Obligation): number | null {
  if (!ARCHIVED.has(o.obligation_status)) return null;
  return ms(o.closed_at) ?? ms(o.fulfilled_at) ?? ms(o.waived_at) ?? ms(o.not_applicable_at) ?? ms(o.updated_at);
}

function humanize(s: string): string {
  return s.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

export function buildModel(input: ModelInput): Model {
  const { obligations, clocks, reviews, entities, jurisdictions, nameOf, asOf } = input;
  const today = dayStart(asOf);

  const clocksBy = new Map<string, Clock[]>();
  for (const c of clocks) {
    const list = clocksBy.get(c.obligation_id) ?? [];
    list.push(c);
    clocksBy.set(c.obligation_id, list);
  }
  const clockOwner = new Map(clocks.map((c) => [c.clock_id, c.obligation_id]));
  const reviewsBy = new Map<string, WorkflowInstance[]>();
  for (const w of reviews) {
    if (!PENDING_REVIEW.has(String(w.workflow_status))) continue;
    const st = (w.subject_type ?? "").toLowerCase();
    const target = st === "obligation" ? w.subject_id : st === "obligation_clock" && w.subject_id ? clockOwner.get(w.subject_id) : undefined;
    if (!target) continue;
    const list = reviewsBy.get(target) ?? [];
    list.push(w);
    reviewsBy.set(target, list);
  }

  const rows: Row[] = obligations.map((o) => {
    const due = ms(o.due_date) ?? asOf;
    const dueDays = Math.round((dayStart(due) - today) / DAY);
    const archived = ARCHIVED.has(o.obligation_status);
    const own = clocksBy.get(o.obligation_id) ?? [];
    const pending = reviewsBy.get(o.obligation_id) ?? [];
    const candidate = o.obligation_status === "CANDIDATE";
    const clockOverdue = own.some((c) => c.clock_state === "OVERDUE");
    const overdue = !archived && (o.obligation_status === "OVERDUE" || o.obligation_status === "BREACHED" || dueDays < 0 || clockOverdue);
    const state: State = archived ? "closed" : overdue ? "overdue" : candidate || pending.length > 0 ? "review" : dueDays <= 7 ? "due" : "track";
    const j = jurisdictions.get(o.jurisdiction_id);
    const e = entities.get(o.legal_entity_id);
    const evidence = [
      ...(o.fulfillment_evidence_ref ? [o.fulfillment_evidence_ref] : []),
      ...own.flatMap((c) => c.evidence_refs ?? []),
    ];
    const title = o.title?.trim();
    return {
      id: o.obligation_id,
      code: o.obligation_code,
      title: title || `${humanize(o.obligation_type)} — ${o.source_reference}`,
      untitled: !title,
      description: o.description?.trim() || null,
      entityId: o.legal_entity_id,
      entityName: e ? e.trading_name || e.legal_name : `${o.legal_entity_id.slice(0, 8)}…`,
      jurisdictionId: o.jurisdiction_id,
      jurisdictionCode: j?.jurisdiction_code ?? "—",
      jurisdictionName: j?.jurisdiction_name ?? "Not in the jurisdiction registry",
      dueDate: o.due_date,
      dueDays,
      owner: o.owner_principal_id ?? null,
      ownerName: o.owner_principal_id ? nameOf(o.owner_principal_id) : o.responsible_function || "—",
      func: o.responsible_function,
      severity: o.severity_level,
      type: o.obligation_type,
      sourceType: o.obligation_source_type,
      sourceId: o.obligation_source_id,
      sourceRef: o.source_reference,
      group: sourceGroup(o),
      status: o.obligation_status,
      lifecycle: o.lifecycle_model ?? "LEGACY",
      state,
      archived,
      candidate,
      reviews: pending,
      clocks: own,
      evidence,
      createdAt: ms(o.created_at) ?? asOf,
      closedAt: closedAtOf(o),
      obligation: o,
    };
  });
  rows.sort((a, b) => Date.parse(a.dueDate) - Date.parse(b.dueDate) || a.code.localeCompare(b.code));
  return { rows, reviews, clocks, asOf };
}

// ── tabs and filters ────────────────────────────────────────────────────────

export function inTab(r: Row, tab: TabKey): boolean {
  switch (tab) {
    case "all":
      return !r.archived;
    case "due":
      return !r.archived && r.state !== "overdue" && r.dueDays >= 0 && r.dueDays < 30;
    case "overdue":
      return r.state === "overdue";
    case "review":
      return !r.archived && (r.candidate || r.reviews.length > 0);
    case "archived":
      return r.archived;
  }
}

export function tabOf(v: string | undefined): TabKey {
  return (TABS.find((t) => t.key === v)?.key ?? "all") as TabKey;
}

export type RowFilter = { tab?: string; q?: string; entity?: string; jurisdiction?: string; source?: string; status?: string };

/** Search and the four selects, without the tab (tab counts are taken over this). */
export function filterRows(rows: Row[], f: RowFilter): Row[] {
  const q = f.q?.trim().toLowerCase();
  return rows.filter((r) => {
    if (f.entity && r.entityId !== f.entity) return false;
    if (f.jurisdiction && r.jurisdictionId !== f.jurisdiction) return false;
    if (f.source && r.group !== f.source) return false;
    if (f.status && r.state !== f.status) return false;
    if (q) {
      const hay = [r.code, r.title, r.description, r.sourceRef, r.ownerName, r.entityName, r.jurisdictionCode, r.func, r.id].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function tabCounts(rows: Row[]): Record<TabKey, number> {
  const out = { all: 0, due: 0, overdue: 0, review: 0, archived: 0 } as Record<TabKey, number>;
  for (const r of rows) for (const t of TABS) if (inTab(r, t.key)) out[t.key]++;
  return out;
}

// ── KPI figures and their history ───────────────────────────────────────────

function openAt(r: Row, t: number): boolean {
  return r.createdAt <= t && (r.closedAt === null || r.closedAt > t);
}

function reviewAt(r: Row, t: number): boolean {
  if (!openAt(r, t)) return false;
  const o = r.obligation;
  if (o.extracted_by_ai) {
    // A candidate waits for validation from creation until validated_at.
    const validated = ms(o.validated_at);
    if (validated === null ? o.obligation_status === "CANDIDATE" : validated > t) return true;
  }
  return r.reviews.some((w) => (ms(w.started_at) ?? ms(w.created_at) ?? Infinity) <= t && ((ms(w.completed_at) ?? Infinity) > t));
}

export type Snapshot = { applicable: number; due30: number; overdue: number; review: number; discharged: number; withEvidence: number };

/** The register as it stood at instant t, reconstructed from each row's dates. */
export function snapshotAt(model: Model, t: number): Snapshot {
  const start = dayStart(t);
  const s: Snapshot = { applicable: 0, due30: 0, overdue: 0, review: 0, discharged: 0, withEvidence: 0 };
  for (const r of model.rows) {
    const due = Date.parse(r.dueDate);
    if (openAt(r, t)) {
      s.applicable++;
      if (due >= start && due < start + 30 * DAY) s.due30++;
      if (due < start) s.overdue++;
      if (reviewAt(r, t)) s.review++;
    } else if (r.closedAt !== null && r.closedAt <= t && (r.status === "FULFILLED" || r.status === "CLOSED")) {
      s.discharged++;
      const clockEvidence = r.clocks.some((c) => (c.evidence_refs?.length ?? 0) > 0 && (ms(c.satisfied_at) ?? Infinity) <= t);
      if (r.obligation.fulfillment_evidence_ref || clockEvidence) s.withEvidence++;
    }
  }
  return s;
}

/** Signed % against a base; null when the base is 0 (nothing to compare with). */
export function delta(now: number, then: number): number | null {
  if (then === 0) return null;
  return Math.round(((now - then) / then) * 100);
}

export function pct(part: number, whole: number): number {
  return whole ? Math.round((part / whole) * 100) : 0;
}

export function coverage(s: Snapshot): number | null {
  return s.discharged ? pct(s.withEvidence, s.discharged) : null;
}

/** Sixteen points across the last 30 days, ending now. */
export function trendPoints(asOf: number): number[] {
  return Array.from({ length: 16 }, (_, i) => asOf - (15 - i) * 2 * DAY);
}

// ── panels ───────────────────────────────────────────────────────────────────

/** The next open obligations by due date that are not already overdue. */
export function upcoming(rows: Row[], n: number): Row[] {
  return rows.filter((r) => !r.archived && r.state !== "overdue" && r.dueDays >= 0).slice(0, n);
}

/** What the owner has to do next, in words, from the obligation's own state. */
export function nextAction(r: Row, reviewer: string | null, fmt: (iso: string) => string): string {
  if (r.archived) {
    if (r.status === "FULFILLED" || r.status === "CLOSED") return r.closedAt ? `Discharged on ${fmt(new Date(r.closedAt).toISOString())}` : "Discharged";
    return `Nothing owed: ${humanize(r.status)}`;
  }
  if (r.candidate) return "Validate the AI-extracted obligation before it can be scheduled";
  if (r.reviews.length > 0) {
    const w = r.reviews[0];
    const when = w.started_at ?? w.created_at;
    return `Awaiting review${reviewer ? ` by ${reviewer}` : ""}${when ? ` (requested ${fmt(when)})` : ""}`;
  }
  const live = r.clocks.find((c) => !["FULFILLED", "WAIVED", "NOT_APPLICABLE", "SUPERSEDED"].includes(c.clock_state));
  if (r.state === "overdue") return `Discharge it or request a waiver — it fell due ${fmt(r.dueDate)}`;
  if (live) return `Fulfil the ${humanize(live.clock_class)} deadline with evidence by ${fmt(live.due_at)}`;
  if (r.status === "IN_PROGRESS") return `Complete and record the evidence by ${fmt(r.dueDate)}`;
  return `Start the work and record evidence by ${fmt(r.dueDate)}`;
}

/** Where the source document lives in the console, when it does. */
export function sourceHref(r: Row): string | null {
  if (r.sourceType === "POLICY_MANDATE") return `/admin/policies?q=${encodeURIComponent(r.sourceId)}`;
  return null;
}

export function sourceTypeLabel(t: string): string {
  return humanize(t);
}
