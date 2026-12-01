// My Work → Tasks & Approvals (ZS-MW-TA-001): the pure parts of the inbox —
// deadlines on a business-day horizon, the row model, the tab filters and the
// KPI counts. No I/O here, so it is unit-tested on its own; the page loads
// the data (components/admin/my-work/tasks/data.ts).
//
// Every date is read and shown in UTC, and labelled so: a legal or finance
// deadline is never shown as relative time alone (spec §9).

import type { MyWorkItem, MyWorkView, WorkflowStage, WorkflowTransition } from "@/lib/api/workflow";

export const BASE = "/admin/my-work/tasks";

export type Query = Record<string, string | undefined>;

export const TABS = [
  { key: "decide", label: "Needs my decision" },
  { key: "requested", label: "Requested by me" },
  { key: "history", label: "Decision history" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

/** The API view behind each tab. */
export const VIEW_OF: Record<TabKey, MyWorkView> = { decide: "decide", requested: "requested", history: "decided" };

/** Rows per page: the mock shows six. */
export const PAGE_SIZE = 6;

/** The spec's default "due soon" horizon, in business days (Mon–Fri). */
export const DEFAULT_DUE_SOON_BUSINESS_DAYS = 5;

export function dueSoonBusinessDays(raw: string | undefined = process.env.ZOIKO_DUE_SOON_BUSINESS_DAYS): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 30 ? n : DEFAULT_DUE_SOON_BUSINESS_DAYS;
}

export const OPEN = new Set(["PENDING", "ESCALATED"]);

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
  return TABS.some((t) => t.key === q.tab) ? (q.tab as TabKey) : "decide";
}

export function pageOf(q: Query): number {
  return Math.max(1, Math.floor(Number(q.page) || 1));
}

export function isFiltered(q: Query): boolean {
  return FILTER_KEYS.some((k) => !!q[k]);
}

// ── time ─────────────────────────────────────────────────────────────────────

const DAY = 86_400_000;

function startOfUtcDay(ms: number): number {
  const d = new Date(ms);
  d.setUTCHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * The end of the `days`-th business day after today (UTC), exclusive: from a
 * Friday, 5 business days run to the end of the next Friday. Weekends are
 * skipped; public holidays are not known here (no business calendar exists
 * yet), which the page says.
 */
export function businessHorizon(now: number, days: number): number {
  let at = startOfUtcDay(now);
  let counted = 0;
  while (counted < days) {
    at += DAY;
    const wd = new Date(at).getUTCDay();
    if (wd !== 0 && wd !== 6) counted++;
  }
  return at + DAY;
}

export type Deadline = "overdue" | "today" | "soon" | "on_track" | "none" | "closed";

export const DEADLINE_OPTIONS: readonly (readonly [Deadline, string])[] = [
  ["overdue", "Overdue"],
  ["today", "Due today"],
  ["soon", "Due soon (incl. today)"],
  ["on_track", "On track"],
  ["none", "No deadline"],
];

/** The stage waiting for a decision, when the workflow is open. */
export function currentStageOf(item: Pick<MyWorkItem, "workflow_status" | "current_stage" | "stages">): WorkflowStage | undefined {
  if (!OPEN.has(String(item.workflow_status))) return undefined;
  const stages = item.stages ?? [];
  return stages.find((s) => s.stage_order === item.current_stage) ?? stages.find((s) => s.stage_status === "PENDING");
}

/** The deadline that applies now — the earlier of the current stage's and the
 *  workflow's — and its class against `now` and the business-day horizon. */
export function deadlineOf(
  item: Pick<MyWorkItem, "workflow_status" | "current_stage" | "stages" | "due_at">,
  now: number,
  horizon: number,
): { due?: string; deadline: Deadline } {
  if (!OPEN.has(String(item.workflow_status))) return { due: item.due_at ?? undefined, deadline: "closed" };
  const current = currentStageOf(item);
  const candidates = [current?.due_at, item.due_at].filter((d): d is string => !!d && !Number.isNaN(Date.parse(d)));
  if (candidates.length === 0) return { deadline: "none" };
  const due = candidates.sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  const at = Date.parse(due);
  if (at < now) return { due, deadline: "overdue" };
  if (startOfUtcDay(at) === startOfUtcDay(now)) return { due, deadline: "today" };
  if (at < horizon) return { due, deadline: "soon" };
  return { due, deadline: "on_track" };
}

/** "02 Dec 2026, 17:00 UTC". */
export function utcDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }).format(d)} UTC`;
}

/** "02 Dec" in the table; the year when it is not this year. */
export function utcShortDate(iso: string | null | undefined, now: number): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const sameYear = d.getUTCFullYear() === new Date(now).getUTCFullYear();
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", ...(sameYear ? {} : { year: "numeric" }), timeZone: "UTC" }).format(d);
}

export function utcTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }).format(d)} UTC`;
}

// ── rows ─────────────────────────────────────────────────────────────────────

/** How names are found; the page passes its directory in. */
export type Names = {
  title: (item: MyWorkItem) => string;
  person: (principalId: string | null | undefined) => string;
  entity: (legalEntityId: string | null | undefined) => string;
};

export type TaskRow = {
  item: MyWorkItem;
  id: string;
  /** Same short reference as the Workflows console: "WF-3F2A9C1B". */
  ref: string;
  title: string;
  typeLabel: string;
  requester: string;
  entity: string;
  current?: WorkflowStage;
  due?: string;
  deadline: Deadline;
  open: boolean;
  /** When the caller decided (history), else when it started. */
  sortAt: number;
};

export function refOf(id: string): string {
  return `WF-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

function typeLabelOf(code: string): string {
  return code
    .toLowerCase()
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w, i) => (i === 0 ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(" ");
}

export function buildRow(item: MyWorkItem, names: Names, now: number, horizon: number): TaskRow {
  const { due, deadline } = deadlineOf(item, now, horizon);
  const decidedAt = item.my_last_action?.acted_at ? Date.parse(item.my_last_action.acted_at) : NaN;
  const startedAt = Date.parse(item.started_at ?? item.created_at ?? "");
  return {
    item,
    id: item.workflow_instance_id,
    ref: refOf(item.workflow_instance_id),
    title: names.title(item),
    typeLabel: typeLabelOf(item.workflow_type),
    requester: names.person(item.initiated_by),
    entity: names.entity(item.legal_entity_id),
    current: currentStageOf(item),
    due,
    deadline,
    open: OPEN.has(String(item.workflow_status)),
    sortAt: Number.isNaN(decidedAt) ? (Number.isNaN(startedAt) ? 0 : startedAt) : decidedAt,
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
  return tab === "decide" ? "due" : "newest";
}

/** The rows of a tab after the URL's search, filters and sort. */
export function rowsFor(rows: TaskRow[], q: Query, tab: TabKey): TaskRow[] {
  let out = rows;
  const needle = (q.q ?? "").trim().toLowerCase();
  if (needle) {
    out = out.filter((r) =>
      [r.ref, r.id, r.title, r.typeLabel, r.item.workflow_type, r.requester, r.entity, r.item.subject_id ?? "", r.item.subject_type ?? ""].some((v) =>
        v.toLowerCase().includes(needle),
      ),
    );
  }
  if (q.entity) out = out.filter((r) => r.item.legal_entity_id === q.entity);
  if (q.status) out = out.filter((r) => matchesStatus(r, q.status!));
  const sort = sortOf(q, tab);
  const dueAt = (r: TaskRow) => (r.due ? Date.parse(r.due) : NaN);
  return [...out].sort((a, b) => {
    if (sort === "newest") return b.sortAt - a.sortAt || a.ref.localeCompare(b.ref);
    const da = dueAt(a);
    const db = dueAt(b);
    // Rows with no deadline go last either way.
    if (Number.isNaN(da) !== Number.isNaN(db)) return Number.isNaN(da) ? 1 : -1;
    if (!Number.isNaN(da) && da !== db) return sort === "due" ? da - db : db - da;
    return b.sortAt - a.sortAt || a.ref.localeCompare(b.ref);
  });
}

// ── KPIs ─────────────────────────────────────────────────────────────────────

export type Kpis = { needs: number; dueSoon: number; overdue: number; awaiting: number };

/**
 * The four cards (spec §3.1). Due soon and Overdue count the items that need
 * my decision — the ones I can act on — so each card equals the rows its link
 * opens (AC-05); my own requests' deadlines show in the Requested tab. Due
 * soon includes today. The counts overlap by design (an item can need my
 * decision and be overdue), so they are never added up.
 */
export function kpisOf(decide: TaskRow[], requested: TaskRow[]): Kpis {
  const mine = decide.filter((r) => r.open);
  return {
    needs: mine.length,
    dueSoon: mine.filter((r) => matchesStatus(r, "soon")).length,
    overdue: mine.filter((r) => matchesStatus(r, "overdue")).length,
    awaiting: requested.filter((r) => r.open).length,
  };
}

/** The Status filter: "soon" covers everything inside the horizon, today included. */
export function matchesStatus(r: Pick<TaskRow, "deadline">, status: string): boolean {
  return status === "soon" ? r.deadline === "soon" || r.deadline === "today" : r.deadline === status;
}

// ── wording ──────────────────────────────────────────────────────────────────

export type Tone = "success" | "warning" | "danger" | "neutral" | "info";

/** A request for changes is recorded as PENDING → PENDING with no stage. */
export function isChangesRequest(t: Pick<WorkflowTransition, "from_state" | "to_state" | "stage_order"> | null | undefined): boolean {
  return !!t && t.from_state === "PENDING" && t.to_state === "PENDING" && !t.stage_order;
}

/** The workflow's state as a chip (decision state, spec §5). */
export function outcomeOf(item: Pick<MyWorkItem, "workflow_status" | "last_transition">, waitsOnMe: boolean): { label: string; tone: Tone } {
  switch (item.workflow_status) {
    case "PENDING":
      if (isChangesRequest(item.last_transition)) return { label: "Changes requested", tone: "warning" };
      return waitsOnMe ? { label: "Awaiting my decision", tone: "warning" } : { label: "In review", tone: "info" };
    case "ESCALATED":
      return waitsOnMe ? { label: "Escalated to me", tone: "danger" } : { label: "Escalated", tone: "danger" };
    case "APPROVED":
      return { label: "Approved", tone: "success" };
    case "REJECTED":
      return { label: "Rejected", tone: "danger" };
    case "CANCELLED":
      return { label: "Cancelled", tone: "neutral" };
    case "EXPIRED":
      return { label: "Expired", tone: "neutral" };
    case "INVALIDATED":
      return { label: "Invalidated", tone: "danger" };
    default:
      return { label: typeLabelOf(String(item.workflow_status)), tone: "neutral" };
  }
}

/** What the caller did, in words ("Approved stage 1"). */
export function myDecisionOf(t: WorkflowTransition | null | undefined): { label: string; tone: Tone } {
  if (!t) return { label: "—", tone: "neutral" };
  const stage = t.stage_order ? ` stage ${t.stage_order}` : "";
  if (t.to_state === "REJECTED") return { label: `Rejected${stage}`, tone: "danger" };
  if (t.to_state === "ESCALATED") return { label: "Escalated", tone: "danger" };
  if (isChangesRequest(t)) return { label: "Requested changes", tone: "warning" };
  if (t.stage_order && t.to_state === t.from_state && /reject/i.test(t.rationale ?? "")) return { label: `Voted to reject${stage}`, tone: "danger" };
  if (t.to_state === "APPROVED" || t.stage_order) return { label: `Approved${stage}`, tone: "success" };
  return { label: typeLabelOf(t.to_state), tone: "neutral" };
}

/** Who the current stage waits on, for the requester ("Waiting on"). */
export function waitingOn(row: Pick<TaskRow, "item" | "current" | "open">, person: Names["person"]): string {
  if (!row.open) return "—";
  const wf = row.item;
  if (wf.workflow_status === "ESCALATED" && wf.escalation_target) return `${person(wf.escalation_target)} (escalation owner)`;
  const s = row.current;
  if (!s) return "The next stage";
  if (s.quorum_approvers?.length) return `${s.required_approvals ?? "?"} of ${s.quorum_approvers.length}: ${s.quorum_approvers.map(person).join(", ")}`;
  if (s.approver_principal_id) return person(s.approver_principal_id);
  if (s.approver_role) return `Anyone holding ${typeLabelOf(s.approver_role)}`;
  return `Stage ${s.stage_order}`;
}

/** How the current stage involves the caller, for the checks box. */
export function myPart(row: Pick<TaskRow, "item" | "current" | "open">, me: string): string | null {
  if (!row.open) return null;
  const wf = row.item;
  if (wf.workflow_status === "ESCALATED" && wf.escalation_target) return wf.escalation_target === me ? "You are the escalation owner." : null;
  const s = row.current;
  if (!s) return null;
  if (s.approver_principal_id === me) return `You are the named approver of stage ${s.stage_order}.`;
  if (s.quorum_approvers?.includes(me)) return `You are in the stage ${s.stage_order} pool: ${s.required_approvals ?? "?"} of ${s.quorum_approvers.length} must approve.`;
  return null;
}
