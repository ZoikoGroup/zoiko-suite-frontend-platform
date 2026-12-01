// My Work → Assigned Actions (ZS-MW-AA-002): the pure parts of the page —
// turning obligations and exception cases into one list of actions, their
// plain-language state, deadlines on the business-day horizon Tasks &
// Approvals uses, the tab filters and the four KPI counts. No I/O here, so it
// is unit-tested on its own; the page loads the data
// (components/admin/my-work/actions/data.ts).
//
// Release 1 sources (spec §11.1 "which source domains truly emit assignable
// actions"): obligations-svc obligations whose owner_principal_id is the
// caller, and exception-escalation-svc cases whose assigned_to_user is the
// caller. No action is copied or stored here: every row is the source record
// itself, read live, with the source's own id (AC-02).

import type { Obligation } from "@/lib/api/obligations";
import type { EscalatedException } from "@/lib/api/compliance";
import type { Deadline } from "@/lib/my-work-tasks";

export const BASE = "/admin/my-work/assigned-actions";

export type Query = Record<string, string | undefined>;

export const TABS = [
  { key: "mine", label: "Assigned to me" },
  { key: "team", label: "Team actions" },
  { key: "done", label: "Completed" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

/** Rows per page: the mock shows six. */
export const PAGE_SIZE = 6;

// ── URL state ────────────────────────────────────────────────────────────────

export const FILTER_KEYS = ["q", "entity", "status"] as const;

export function href(base: Query, changes: Query = {}): string {
  const merged: Query = { ...base, ...changes };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "") params.set(k, v);
  const s = params.toString();
  return s ? `${BASE}?${s}` : BASE;
}

export function tabOf(q: Query): TabKey {
  return TABS.some((t) => t.key === q.tab) ? (q.tab as TabKey) : "mine";
}

export function pageOf(q: Query): number {
  return Math.max(1, Math.floor(Number(q.page) || 1));
}

export function isFiltered(q: Query): boolean {
  return FILTER_KEYS.some((k) => !!q[k]);
}

// ── state ────────────────────────────────────────────────────────────────────

/**
 * Where the work stands, in the words of the spec (§4): one value per row.
 * "open" is an obligation the service marked overdue without recording
 * whether work had started (the LEGACY machine keeps no start time).
 */
export type Lifecycle = "not_started" | "open" | "in_progress" | "blocked" | "in_review" | "done";

export const LIFECYCLE_LABEL: Record<Exclude<Lifecycle, "done">, string> = {
  not_started: "Not started",
  open: "Open",
  in_progress: "In progress",
  blocked: "Blocked",
  in_review: "In review",
};

export const STATUS_OPTIONS = [
  ["not_started", "Not started"],
  ["in_progress", "In progress"],
  ["blocked", "Blocked"],
  ["in_review", "In review"],
  ["soon", "Due soon (incl. today)"],
  ["overdue", "Overdue"],
] as const;

export type ActionKind = "obligation" | "exception";

export type ActionRow = {
  kind: ActionKind;
  /** The source record's own id (obligation_id / exception_case_id). */
  id: string;
  /** What a person reads: the obligation code, or EXC-XXXXXXXX for a case. */
  ref: string;
  title: string;
  /** "Obligation · Regulatory", "Exception case · High severity". */
  subtitle: string;
  entityId: string;
  entity: string;
  ownerId: string | null;
  owner: string;
  lifecycle: Lifecycle;
  /** The chip: the lifecycle label, or how a finished item ended. */
  stateLabel: string;
  /** The stored status, as the source holds it. */
  status: string;
  /** Obligations: LEGACY or EXTENDED. */
  model?: string;
  due?: string;
  deadline: Deadline;
  /** The first step (start work) can be taken from this page. */
  startable: boolean;
  blocker?: string;
  evidence: string[];
  /** A pending OBLIGATION_REVIEW approval on the item. */
  reviewId?: string;
  /** Where the work comes from, in words. */
  origin: string;
  version?: number;
  createdAt: number;
  updatedAt: number;
  closedAt?: string;
};

// ── time ─────────────────────────────────────────────────────────────────────

const DAY = 86_400_000;

export function startOfUtcDay(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/**
 * The deadline class of a due DATE (obligations are owed by a calendar day):
 * overdue once that day has passed, "today" on it, "soon" before the
 * business-day horizon (Tasks & Approvals' businessHorizon), else on track.
 */
export function deadlineOfDate(dueIso: string | undefined, now: number, horizon: number, forcedOverdue = false): Deadline {
  if (!dueIso) return forcedOverdue ? "overdue" : "none";
  const at = Date.parse(dueIso);
  if (Number.isNaN(at)) return forcedOverdue ? "overdue" : "none";
  const day = startOfUtcDay(at);
  const today = startOfUtcDay(now);
  if (forcedOverdue || day < today) return "overdue";
  if (day === today) return "today";
  if (day < horizon) return "soon";
  return "on_track";
}

/** "02 Dec 2026" — a due date is a calendar day in UTC, never a time. */
export function utcDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
}

/** "in 3 days", "today", "2 days late" — shown only after the absolute date (spec §9). */
export function relativeDue(iso: string | undefined, now: number): string {
  if (!iso) return "";
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "";
  const days = Math.round((startOfUtcDay(at) - startOfUtcDay(now)) / DAY);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days > 1) return `in ${days} days`;
  return days === -1 ? "1 day late" : `${-days} days late`;
}

// ── rows ─────────────────────────────────────────────────────────────────────

export type Names = {
  person: (principalId: string | null | undefined) => string;
  entity: (legalEntityId: string | null | undefined) => string;
};

function words(code: string | null | undefined): string {
  const s = String(code ?? "")
    .toLowerCase()
    .replace(/_/g, " ")
    .trim();
  return s ? s[0]!.toUpperCase() + s.slice(1) : "";
}

function ms(s: string | null | undefined): number {
  const t = Date.parse(s ?? "");
  return Number.isNaN(t) ? 0 : t;
}

const OBLIGATION_DONE: Record<string, string> = {
  CLOSED: "Completed",
  FULFILLED: "Completed",
  WAIVED: "Waived",
  NOT_APPLICABLE: "Not applicable",
  SUPERSEDED: "Superseded",
};

/** EXTENDED states from which IN_PROGRESS is a legal move (obligations-svc
 *  extendedTransitions). BREACHED is not one: it moves only to DISPUTED,
 *  FULFILLED or WAIVED, on the record. */
const EXTENDED_STARTABLE = new Set(["ACTIVE", "DUE_SOON", "DUE", "OVERDUE"]);

const SOURCE_WORD: Record<string, string> = {
  JURISDICTION_RULE: "Regulatory",
  FILING_RULE: "Regulatory",
  REGULATION: "Regulatory",
  CONTRACT_CLAUSE: "Contractual",
  POLICY_MANDATE: "Internal policy",
};

/** Obligation fields this page reads beyond the shared wire type (EXTENDED lifecycle). */
export type ObligationRecord = Obligation & {
  in_progress_at?: string | null;
  disputed_at?: string | null;
  dispute_reason?: string | null;
  breached_at?: string | null;
};

export function obligationRow(
  o: ObligationRecord,
  ctx: { names: Names; now: number; horizon: number; reviewOf: (obligationId: string) => string | undefined },
): ActionRow {
  const status = o.obligation_status;
  const model = o.lifecycle_model ?? "LEGACY";
  const doneLabel = OBLIGATION_DONE[status];
  const reviewId = doneLabel ? undefined : ctx.reviewOf(o.obligation_id);
  let lifecycle: Lifecycle;
  let blocker: string | undefined;
  if (doneLabel) lifecycle = "done";
  else if (status === "DISPUTED") {
    lifecycle = "blocked";
    blocker = o.dispute_reason?.trim() ? `Disputed: ${o.dispute_reason.trim()}` : "Disputed";
  } else if (reviewId) lifecycle = "in_review";
  else if (status === "IN_PROGRESS" || o.in_progress_at) lifecycle = "in_progress";
  else if (model === "LEGACY" && status === "OVERDUE") lifecycle = "open";
  else lifecycle = "not_started";

  const startable = lifecycle === "not_started" && (model === "EXTENDED" ? EXTENDED_STARTABLE.has(status) : status === "OPEN");
  const forcedOverdue = status === "OVERDUE" || status === "BREACHED";
  const title = o.title?.trim() || `${words(o.obligation_type)} — ${o.source_reference}`;
  const evidence = o.fulfillment_evidence_ref ? [o.fulfillment_evidence_ref] : [];
  return {
    kind: "obligation",
    id: o.obligation_id,
    ref: o.obligation_code || `OBL-${o.obligation_id.replace(/-/g, "").slice(0, 8).toUpperCase()}`,
    title,
    subtitle: `Obligation · ${SOURCE_WORD[o.obligation_source_type] ?? words(o.obligation_type)}`,
    entityId: o.legal_entity_id,
    entity: ctx.names.entity(o.legal_entity_id),
    ownerId: o.owner_principal_id ?? null,
    owner: o.owner_principal_id ? ctx.names.person(o.owner_principal_id) : "Unassigned",
    lifecycle,
    stateLabel: doneLabel ?? LIFECYCLE_LABEL[lifecycle as Exclude<Lifecycle, "done">],
    status,
    model,
    due: o.due_date,
    deadline: doneLabel ? "closed" : deadlineOfDate(o.due_date, ctx.now, ctx.horizon, forcedOverdue),
    startable,
    blocker,
    evidence,
    reviewId,
    origin: o.source_reference || `${words(o.obligation_source_type)} ${o.obligation_source_id}`,
    version: o.version,
    createdAt: ms(o.created_at),
    updatedAt: ms(o.updated_at),
    closedAt: o.closed_at ?? o.fulfilled_at ?? o.waived_at ?? o.not_applicable_at ?? undefined,
  };
}

/** Exception-escalation cases carry a version the shared wire type omits. */
export type CaseRecord = EscalatedException & { version?: number };

export function exceptionRow(c: CaseRecord, ctx: { names: Names }): ActionRow {
  const status = c.case_status;
  const done = status === "RESOLVED" || status === "CLOSED";
  const lifecycle: Lifecycle = done ? "done" : status === "INVESTIGATING" ? "in_progress" : status === "ESCALATED" ? "blocked" : "not_started";
  const type = words(c.exception_type) || "Exception";
  return {
    kind: "exception",
    id: c.exception_case_id,
    ref: `EXC-${c.exception_case_id.replace(/-/g, "").slice(0, 8).toUpperCase()}`,
    title: `Resolve ${type.toLowerCase()} exception`,
    subtitle: `Exception case · ${words(c.severity_level) || "Unrated"} severity`,
    entityId: c.legal_entity_id,
    entity: ctx.names.entity(c.legal_entity_id),
    ownerId: c.assigned_to_user ?? null,
    owner: c.assigned_to_user ? ctx.names.person(c.assigned_to_user) : c.assigned_to_role ? words(c.assigned_to_role) : "Unassigned",
    lifecycle,
    stateLabel: done ? (status === "RESOLVED" ? "Resolved" : "Closed") : LIFECYCLE_LABEL[lifecycle as Exclude<Lifecycle, "done">],
    status,
    deadline: done ? "closed" : "none",
    startable: status === "OPEN",
    blocker: status === "ESCALATED" ? "Escalated: waiting on the escalation owner" : undefined,
    evidence: [],
    origin: `${words(c.linked_object_type) || "Record"} ${c.linked_object_id.length > 14 ? `${c.linked_object_id.slice(0, 8)}…` : c.linked_object_id}`,
    version: c.version,
    createdAt: ms(c.created_at),
    updatedAt: ms(c.updated_at),
    closedAt: c.closed_at ?? undefined,
  };
}

// ── tabs, filters, sort ──────────────────────────────────────────────────────

/** The rows of each tab. Team actions are open obligations on the entities
 *  the caller may read that someone else (or no one) owns; exception cases
 *  stay out of it because their list is not authorised per entity. */
export function splitTabs(rows: ActionRow[], me: string): Record<TabKey, ActionRow[]> {
  const mine = (r: ActionRow) => r.ownerId === me;
  return {
    mine: rows.filter((r) => mine(r) && r.lifecycle !== "done"),
    team: rows.filter((r) => r.kind === "obligation" && !mine(r) && r.lifecycle !== "done"),
    done: rows.filter((r) => mine(r) && r.lifecycle === "done"),
  };
}

export const SORTS = [
  ["due", "Due: Earliest"],
  ["due_desc", "Due: Latest"],
  ["newest", "Newest first"],
] as const;
export type SortKey = (typeof SORTS)[number][0];

export function sortOf(q: Query, tab: TabKey): SortKey {
  if (SORTS.some(([k]) => k === q.sort)) return q.sort as SortKey;
  return tab === "done" ? "newest" : "due";
}

/** The Status select: lifecycle values, or a deadline ("soon" includes today). */
export function matchesStatus(r: Pick<ActionRow, "lifecycle" | "deadline">, status: string): boolean {
  switch (status) {
    case "soon":
      return r.deadline === "soon" || r.deadline === "today";
    case "overdue":
      return r.deadline === "overdue";
    case "not_started":
      return r.lifecycle === "not_started" || r.lifecycle === "open";
    default:
      return r.lifecycle === status;
  }
}

export function rowsFor(rows: ActionRow[], q: Query, tab: TabKey): ActionRow[] {
  let out = rows;
  const needle = (q.q ?? "").trim().toLowerCase();
  if (needle) {
    out = out.filter((r) => [r.ref, r.id, r.title, r.subtitle, r.entity, r.owner, r.origin].some((v) => v.toLowerCase().includes(needle)));
  }
  if (q.entity) out = out.filter((r) => r.entityId === q.entity);
  if (q.status && tab !== "done") out = out.filter((r) => matchesStatus(r, q.status!));
  const sort = sortOf(q, tab);
  const dueAt = (r: ActionRow) => (r.due ? Date.parse(r.due) : NaN);
  const recent = (r: ActionRow) => (tab === "done" ? ms(r.closedAt) || r.updatedAt : r.createdAt);
  return [...out].sort((a, b) => {
    if (sort === "newest") return recent(b) - recent(a) || a.ref.localeCompare(b.ref);
    const da = dueAt(a);
    const db = dueAt(b);
    // Rows with no deadline go last either way.
    if (Number.isNaN(da) !== Number.isNaN(db)) return Number.isNaN(da) ? 1 : -1;
    if (!Number.isNaN(da) && da !== db) return sort === "due" ? da - db : db - da;
    return recent(b) - recent(a) || a.ref.localeCompare(b.ref);
  });
}

// ── KPIs ─────────────────────────────────────────────────────────────────────

export type Kpis = { open: number; dueSoon: number; blocked: number; overdue: number };

/**
 * The four cards (spec §3.2), over the caller's own open actions — the rows of
 * "Assigned to me" — so each card equals the rows its link opens (AC-05). They
 * overlap by design (a blocked action can be overdue) and are never added up.
 */
export function kpisOf(mine: ActionRow[]): Kpis {
  return {
    open: mine.length,
    dueSoon: mine.filter((r) => matchesStatus(r, "soon")).length,
    blocked: mine.filter((r) => r.lifecycle === "blocked").length,
    overdue: mine.filter((r) => r.deadline === "overdue").length,
  };
}

// ── wording ──────────────────────────────────────────────────────────────────

/** One plain sentence: what happens next, and who does it. */
export function nextStepText(r: ActionRow, ownedByMe: boolean): string {
  if (r.lifecycle === "done") return "Nothing left to do. The record keeps its full history.";
  if (!ownedByMe) return `${r.owner === "Unassigned" ? "Nobody owns this yet" : `${r.owner} owns this`}. You can read it; only the owner works on it.`;
  if (r.kind === "exception") {
    switch (r.lifecycle) {
      case "blocked":
        return "The case was escalated. It waits on the escalation owner.";
      default:
        return "Work on the case and resolve it in Exceptions once the issue is fixed.";
    }
  }
  switch (r.lifecycle) {
    case "not_started":
      return r.startable
        ? "Open the record and set it to In progress when you start, so others can see it is being handled."
        : r.status === "CANDIDATE" || r.status === "PLANNED"
          ? "Open the record: it must be validated or scheduled before work starts."
          : "It is past due and marked breached. Open the record to fulfil it or dispute it.";
    case "open":
      return "It is past its due date. Open the record to close it or update it.";
    case "in_progress":
      return "Record progress on the record, ask a colleague to review it there, then close it.";
    case "blocked":
      return "Settle the dispute on the record, then move it back to In progress.";
    case "in_review":
      return "Waiting for the reviewer's decision in Workflows & Approvals.";
  }
}
