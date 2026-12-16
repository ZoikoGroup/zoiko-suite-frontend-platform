// The General Ledger page keeps its state in the URL, so a reload or a shared
// link shows the same view. Every value is checked here before it reaches a
// service: a malformed filter is dropped and reported, never sent, because the
// service compares most of them as exact strings and a half-typed value would
// match nothing and read as "no data".

import { isAccountType, type AccountType } from "@/lib/api/general-ledger-books";
import type { JournalStatus } from "@/lib/api/general-ledger";

export const BASE = "/admin/finance/general-ledger";

export const TABS = [
  ["journals", "Journals"],
  ["accounts", "Chart of Accounts"],
  ["ledger", "Ledger"],
  ["trial-balance", "Trial Balance"],
] as const;

export type Tab = (typeof TABS)[number][0];

export type GlQuery = {
  tab: Tab;
  // Journals
  stage?: JournalStatus;
  // Shared by journals, ledger and trial balance
  period?: string;
  entity?: string;
  // Chart of accounts
  q?: string;
  type?: AccountType;
  inactive?: boolean;
  // Ledger
  account?: string;
  from?: string;
  to?: string;
  live?: "FINALIZED" | "REVERSED";
  after?: number;
  journal?: string;
  // Trial balance
  tb?: string;
  /** Values that were supplied but malformed, by parameter name. */
  rejected: string[];
};

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const STAGES: readonly JournalStatus[] = ["PENDING", "VALIDATED", "FINALIZED", "REVERSED"];

function validDate(v: string): boolean {
  if (!DATE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function queryOf(sp: Record<string, string | string[] | undefined>): GlQuery {
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  };
  const rejected: string[] = [];
  const keep = <T>(k: string, ok: (v: string) => boolean, map: (v: string) => T = (v) => v as T): T | undefined => {
    const v = one(k);
    if (v === undefined) return undefined;
    if (ok(v)) return map(v);
    rejected.push(k);
    return undefined;
  };

  const tab = one("tab");
  const from = keep<string>("from", validDate);
  let to = keep<string>("to", validDate);
  if (from && to && from > to) {
    rejected.push("to");
    to = undefined;
  }
  return {
    tab: TABS.some(([t]) => t === tab) ? (tab as Tab) : "journals",
    stage: keep("stage", (v) => (STAGES as readonly string[]).includes(v), (v) => v as JournalStatus),
    period: keep<string>("period", (v) => PERIOD.test(v)),
    entity: keep<string>("entity", (v) => UUID.test(v)),
    q: one("q")?.slice(0, 100),
    type: keep("type", isAccountType, (v) => v as AccountType),
    inactive: one("inactive") === "1" || undefined,
    // Account codes are free strings in the chart; only the length and
    // character set are bounded, so a pasted paragraph is not sent as a filter.
    account: keep<string>("account", (v) => /^[\w.\-/ ]{1,64}$/.test(v)),
    from,
    to,
    live: keep("live", (v) => v === "FINALIZED" || v === "REVERSED", (v) => v as "FINALIZED" | "REVERSED"),
    after: keep("after", (v) => /^\d{1,18}$/.test(v), Number),
    journal: keep<string>("journal", (v) => UUID.test(v)),
    tb: keep<string>("tb", (v) => UUID.test(v)),
    rejected,
  };
}

const KEYS = ["stage", "period", "entity", "q", "type", "inactive", "account", "from", "to", "live", "after", "journal", "tb"] as const;
type Key = (typeof KEYS)[number];

function serialise(k: Key, v: GlQuery[Key]): string | undefined {
  if (v === undefined || v === false) return undefined;
  if (k === "inactive") return "1";
  return String(v);
}

/** A link to this page with some values changed. `undefined` clears a value. */
export function href(q: Partial<GlQuery>, overrides: Partial<Record<Key | "tab", string | number | undefined>> = {}): string {
  const p = new URLSearchParams();
  const tab = (overrides.tab as Tab | undefined) ?? q.tab ?? "journals";
  if (tab !== "journals") p.set("tab", tab);
  for (const k of KEYS) {
    const v = k in overrides ? (overrides[k] === undefined ? undefined : String(overrides[k])) : serialise(k, q[k]);
    if (v) p.set(k, v);
  }
  const s = p.toString();
  return s ? `${BASE}?${s}` : BASE;
}

/** Hidden inputs for a GET form, so submitting one filter keeps the others. */
export function carried(q: GlQuery, except: readonly Key[]): [string, string][] {
  const out: [string, string][] = q.tab === "journals" ? [] : [["tab", q.tab]];
  for (const k of KEYS) {
    if (except.includes(k)) continue;
    const v = serialise(k, q[k]);
    if (v) out.push([k, v]);
  }
  return out;
}

export const REJECTED_LABEL: Record<string, string> = {
  stage: "Stage must be Pending, Validated, Finalized or Reversed.",
  period: "Fiscal period must be YYYY-MM.",
  entity: "Legal entity must be a UUID.",
  type: "Account type must be Asset, Liability, Equity, Revenue or Expense.",
  account: "Account code may hold letters, digits, dots, dashes, slashes and spaces, up to 64 characters.",
  from: "From must be a real date, YYYY-MM-DD.",
  to: "To must be a real date, YYYY-MM-DD, on or after From.",
  live: "Journal state must be Finalized or Reversed.",
  after: "The page cursor was not a ledger position.",
  journal: "Journal must be a UUID.",
  tb: "Trial balance id must be a UUID.",
};
