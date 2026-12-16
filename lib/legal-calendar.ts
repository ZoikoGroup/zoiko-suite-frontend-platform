// The legal deadlines calendar: the dated obligations of the matters, IP and permits registers in one list.
//
// obligations-svc owns the obligation clocks. Matter, IP and permit deadlines live in their own registers, each
// of which authorizes the caller and filters what they may see (a privileged matter's deadlines are returned only
// to its access list). This merges what each service returned for the caller; it does not widen anything. A
// source that could not be read is reported as such and its deadlines are absent, never silently treated as none.
//
// Pure functions with no server imports, so they can be checked without a service.

import type { ApiResult } from "@/lib/api/client";
import type { IPAsset, IPDeadline, IPFeeRow, MatterDeadline, OfficerAppointment, Permit, PermitConditionRow } from "@/lib/api/legal-registers";

export type DeadlineSource = "MATTER" | "IP" | "IP_FEE" | "IP_EXPIRY" | "PERMIT_CONDITION" | "PERMIT_EXPIRY" | "OFFICER_TERM";
export type DeadlineState = "OVERDUE" | "DUE_SOON" | "OPEN" | "PAUSED";
export type RecordTab = "matters" | "ip" | "permits" | "officers";

export type LegalDeadline = {
  key: string;
  source: DeadlineSource;
  title: string;
  /** The matter, asset or permit the deadline belongs to. */
  subject: string;
  dueDate: string;
  state: DeadlineState;
  /** What the date rests on, said plainly, when it is a calculation or a schedule rather than an official finding. */
  note?: string;
  tab: RecordTab;
  recordId: string;
};

export type SourceStatus = { source: DeadlineSource; label: string; ok: boolean; count: number; error?: string };

export const SOURCE_LABEL: Record<DeadlineSource, string> = {
  MATTER: "Legal matter",
  IP: "IP register",
  IP_FEE: "IP fee",
  IP_EXPIRY: "IP right expiry",
  PERMIT_CONDITION: "Permit condition",
  PERMIT_EXPIRY: "Permit expiry",
  OFFICER_TERM: "Officer term end",
};

const DATE_ONLY_NOTE = "calculated from the expiry date; not the issuing office's own finding";
const TERM_NOTE = "scheduled end of term; a resignation or removal is recorded separately";

/** A deadline within this many days is DUE_SOON. */
export const DUE_SOON_DAYS = 30;

const DAY = 86_400_000;

function toMillis(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

/** The state of an open item due on `due`, judged at `today` (both YYYY-MM-DD). */
export function stateOf(due: string, today: string): DeadlineState {
  if (due < today) return "OVERDUE";
  return toMillis(due) - toMillis(today) <= DUE_SOON_DAYS * DAY ? "DUE_SOON" : "OPEN";
}

export type CalendarInput = {
  matters: ApiResult<{ deadlines: MatterDeadline[] }>;
  ip: ApiResult<{ deadlines: IPDeadline[] }>;
  fees: ApiResult<{ fees: IPFeeRow[] }>;
  conditions: ApiResult<{ conditions: PermitConditionRow[] }>;
  permits: ApiResult<{ permits: Permit[] }>;
  /** The IP register and the officer register, for the dates that belong to the right or the term itself. Optional: a
   *  caller that has not read them gets no such sources, not sources that look empty. */
  ipAssets?: ApiResult<{ assets: IPAsset[] }>;
  officers?: ApiResult<{ officers: OfficerAppointment[] }>;
  today: string;
};

export type LegalCalendar = { items: LegalDeadline[]; sources: SourceStatus[] };

function status<T>(source: DeadlineSource, r: ApiResult<T>, count: number): SourceStatus {
  return r.ok
    ? { source, label: SOURCE_LABEL[source], ok: true, count }
    : { source, label: SOURCE_LABEL[source], ok: false, count: 0, error: r.error.message };
}

export function buildLegalCalendar(input: CalendarInput): LegalCalendar {
  const { today } = input;
  const items: LegalDeadline[] = [];

  if (input.matters.ok) {
    for (const d of input.matters.data.deadlines ?? []) {
      items.push({ key: `m-${d.deadline_id}`, source: "MATTER", title: d.title, subject: d.matter_title ?? d.matter_id, dueDate: d.due_date, state: d.effective_status === "ON_HOLD" ? "PAUSED" : stateOf(d.due_date, today), tab: "matters", recordId: d.matter_id });
    }
  }
  if (input.ip.ok) {
    for (const d of input.ip.data.deadlines ?? []) {
      items.push({ key: `i-${d.deadline_id}`, source: "IP", title: d.title, subject: d.asset_title ?? d.asset_id, dueDate: d.due_date, state: stateOf(d.due_date, today), tab: "ip", recordId: d.asset_id });
    }
  }
  if (input.fees.ok) {
    for (const f of input.fees.data.fees ?? []) {
      // Only a fee still owed is a deadline; a paid or waived one is history.
      if (f.status !== "DUE") continue;
      items.push({ key: `f-${f.fee_id}`, source: "IP_FEE", title: `${f.description} — ${f.amount} ${f.currency}`, subject: f.asset_title ?? f.asset_id, dueDate: f.due_date, state: stateOf(f.due_date, today), tab: "ip", recordId: f.asset_id });
    }
  }
  if (input.conditions.ok) {
    for (const c of input.conditions.data.conditions ?? []) {
      // A standing condition has no date and an open one is the only kind that is still owed.
      if (!c.due_date || c.effective_status === "MET") continue;
      items.push({ key: `c-${c.condition_id}`, source: "PERMIT_CONDITION", title: c.description, subject: c.permit_title ?? c.permit_id, dueDate: c.due_date, state: stateOf(c.due_date, today), tab: "permits", recordId: c.permit_id });
    }
  }
  if (input.permits.ok) {
    for (const p of input.permits.data.permits ?? []) {
      // Only a permit still in force has an expiry to watch. A revoked, surrendered or suspended one does not.
      if (!p.expires_on || p.status !== "ACTIVE") continue;
      items.push({ key: `p-${p.permit_id}`, source: "PERMIT_EXPIRY", title: `${p.title} expires`, subject: p.permit_no ? `${p.title} (${p.permit_no})` : p.title, dueDate: p.expires_on, state: stateOf(p.expires_on, today), note: p.expiry_basis === "DATE_ONLY" ? DATE_ONLY_NOTE : undefined, tab: "permits", recordId: p.permit_id });
    }
  }
  if (input.ipAssets?.ok) {
    for (const a of input.ipAssets.data.assets ?? []) {
      // Only a registered right still in force has an expiry to watch; one the office recorded as expired is history.
      if (!a.expires_on || a.status !== "REGISTERED") continue;
      items.push({ key: `x-${a.asset_id}`, source: "IP_EXPIRY", title: `${a.title} expires`, subject: a.registration_no ? `${a.title} (${a.registration_no})` : a.title, dueDate: a.expires_on, state: stateOf(a.expires_on, today), note: a.expiry_basis === "DATE_ONLY" ? DATE_ONLY_NOTE : undefined, tab: "ip", recordId: a.asset_id });
    }
  }
  if (input.officers?.ok) {
    for (const o of input.officers.data.officers ?? []) {
      // A term only ends on its date while the person is still appointed; a resigned or removed one has already ended.
      if (!o.term_end || o.status !== "APPOINTED") continue;
      items.push({ key: `o-${o.appointment_id}`, source: "OFFICER_TERM", title: `${o.office_title} term ends`, subject: o.person_id, dueDate: o.term_end, state: stateOf(o.term_end, today), note: TERM_NOTE, tab: "officers", recordId: o.appointment_id });
    }
  }

  const rank: Record<DeadlineState, number> = { OVERDUE: 0, DUE_SOON: 1, OPEN: 2, PAUSED: 3 };
  items.sort((a, b) => rank[a.state] - rank[b.state] || a.dueDate.localeCompare(b.dueDate) || a.key.localeCompare(b.key));

  const n = (s: DeadlineSource) => items.filter((i) => i.source === s).length;
  const sources = [
    status("MATTER", input.matters, n("MATTER")),
    status("IP", input.ip, n("IP")),
    status("IP_FEE", input.fees, n("IP_FEE")),
    status("PERMIT_CONDITION", input.conditions, n("PERMIT_CONDITION")),
    status("PERMIT_EXPIRY", input.permits, n("PERMIT_EXPIRY")),
  ];
  if (input.ipAssets) sources.push(status("IP_EXPIRY", input.ipAssets, n("IP_EXPIRY")));
  if (input.officers) sources.push(status("OFFICER_TERM", input.officers, n("OFFICER_TERM")));
  return { items, sources };
}
