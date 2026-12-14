// Delegated Authority console: the pure part. Everything a reader can change
// (tab, search, filters, page, selected grant, drawer pane) lives in the URL,
// so the page renders on the server and these functions turn the live
// register into what each part of the page shows. No invented figures: every
// count is counted from the grants delegated-authority-svc returned.

import type { DelegationGrant, DelegationStatus } from "@/lib/api/delegations";
import type { SoDException } from "@/lib/api/authorization";

export const BASE = "/admin/delegations";
const DAY = 86_400_000;
/** "Expiring soon" means the authority ends within this many days. */
export const EXPIRY_WINDOW_DAYS = 7;

// ── URL state ────────────────────────────────────────────────────────────────

export type Query = Partial<
  Record<"tab" | "q" | "entity" | "status" | "action" | "party" | "page" | "rows" | "id" | "pane", string>
>;

export const TABS = [
  { key: "register", label: "Delegation register" },
  { key: "queue", label: "Approval queue" },
  { key: "expiring", label: "Expiring soon" },
  { key: "matrix", label: "Authority matrix" },
  { key: "exceptions", label: "Control exceptions" },
  { key: "audit", label: "Audit events" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

export function tabOf(q: Query): TabKey {
  return TABS.some((t) => t.key === q.tab) ? (q.tab as TabKey) : "register";
}

export const PANES = [
  { key: "authority", label: "Authority" },
  { key: "conditions", label: "Conditions" },
  { key: "approvals", label: "Approvals" },
  { key: "history", label: "Audit history" },
] as const;
export type PaneKey = (typeof PANES)[number]["key"];

export function paneOf(q: Query): PaneKey {
  return PANES.some((p) => p.key === q.pane) ? (q.pane as PaneKey) : "authority";
}

export const PAGE_SIZES = [10, 25, 50] as const;

export function sizeOf(q: Query): number {
  const n = Number(q.rows);
  return (PAGE_SIZES as readonly number[]).includes(n) ? n : 10;
}

export function pageOf(q: Query): number {
  const n = Math.floor(Number(q.page));
  return Number.isFinite(n) && n > 1 ? n : 1;
}

/** A link to this page with `patch` applied; empty values drop out of the URL. */
export function href(q: Query, patch: Query = {}): string {
  const merged: Record<string, string | undefined> = { ...q, ...patch };
  if (merged.tab === "register") merged.tab = undefined;
  if (merged.pane === "authority") merged.pane = undefined;
  if (merged.rows === "10") merged.rows = undefined;
  if (merged.page === "1") merged.page = undefined;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `${BASE}?${s}` : BASE;
}

// ── names ────────────────────────────────────────────────────────────────────

export type Names = {
  person: (id: string | null | undefined) => string;
  entity: (id: string | null | undefined) => string;
};

/** A short, readable reference for a grant id (the full id is one click away). */
export function grantRef(id: string): string {
  return `DA-${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

/** Initials for an avatar: "Jordan Miles" → "JM"; an id → its first two characters. */
export function initialsOf(name: string): string {
  const words = name.replace(/\(.*?\)|…/g, "").split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] ?? "?").slice(0, 2).toUpperCase();
}

const ACTION_LABELS: Record<string, string> = {
  PAYMENT_APPROVE: "Payment approval",
  INVOICE_APPROVE: "Invoice approval",
  PO_ISSUE: "Purchase order issue",
  PO_APPROVE: "Purchase order approval",
  CONTRACT_SIGN: "Contract signing",
  RESOLUTION_PASS: "Board resolution",
  OBLIGATION_STATUS_UPDATE: "Obligation update",
  EXPENSE_APPROVE: "Expense approval",
  JOURNAL_POST: "Journal posting",
};

/**
 * The action type in words: a known label, else "VENDOR_ONBOARD" → "Vendor
 * onboard". Short or numbered prefixes stay codes ("AR02_QUOTE_APPROVE" →
 * "AR02 quote approval"), and a trailing APPROVE reads as "approval".
 */
export function actionLabel(action: string): string {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  const tokens = action.split(/[._\-\s]+/).filter(Boolean);
  if (!tokens.length) return action;
  const words = tokens.map((t, i) => {
    if (t.length <= 2 || /\d/.test(t)) return t.toUpperCase();
    if (i === tokens.length - 1 && t.toUpperCase() === "APPROVE" && tokens.length > 1) return "approval";
    return t.toLowerCase();
  });
  const first = words.findIndex((w) => w !== w.toUpperCase());
  if (first === 0) words[0] = words[0][0].toUpperCase() + words[0].slice(1);
  return words.join(" ");
}

/** Suggestions for the request form: actions the platform already authorizes. Not a closed set. */
export const COMMON_ACTIONS = Object.keys(ACTION_LABELS);

/** ISO 4217 minor units for the currencies that differ from two (as the service). */
const MINOR_UNITS: Record<string, number> = {
  JPY: 0, KRW: 0, VND: 0, CLP: 0, ISK: 0, UGX: 0, XAF: 0, XOF: 0,
  BHD: 3, KWD: 3, OMR: 3, JOD: 3, TND: 3, LYD: 3, IQD: 3,
};

export function minorUnits(currency: string): number {
  return MINOR_UNITS[currency.toUpperCase()] ?? 2;
}

/** "25000.50" in USD → 2500050 minor units; null when it is not a positive amount. */
export function toMinorUnits(amount: string, currency: string): number | null {
  const clean = amount.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  const exp = minorUnits(currency);
  const [whole, frac = ""] = clean.split(".");
  if (frac.length > exp) return null;
  const n = Number(whole) * 10 ** exp + Number((frac + "0".repeat(exp)).slice(0, exp) || "0");
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function formatAmount(minor: number, currency: string): string {
  const exp = minorUnits(currency);
  const major = minor / 10 ** exp;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: Number.isInteger(major) ? 0 : exp,
      minimumFractionDigits: Number.isInteger(major) ? 0 : exp,
    }).format(major);
  } catch {
    return `${major.toLocaleString("en-US")} ${currency}`;
  }
}

/** The grant's ceiling in a few words. */
export function limitText(g: DelegationGrant): string {
  const parts: string[] = [];
  if (g.authority_limit_cents && g.authority_limit_currency) parts.push(`≤ ${formatAmount(g.authority_limit_cents, g.authority_limit_currency)}`);
  if (g.authority_limit_quantity) parts.push(`max ${g.authority_limit_quantity} use${g.authority_limit_quantity === 1 ? "" : "s"}`);
  return parts.length ? parts.join(" · ") : "Within delegator's limit";
}

// ── state ────────────────────────────────────────────────────────────────────

/** What the register shows. A due grant reads as expired at once, even in the
 *  seconds before the service's sweep flips its stored status. */
export type State = "pending" | "scheduled" | "active" | "expiring" | "suspended" | "revoked" | "expired";

export const STATE_LABEL: Record<State, string> = {
  pending: "Pending",
  scheduled: "Scheduled",
  active: "Active",
  expiring: "Expiring",
  suspended: "Suspended",
  revoked: "Revoked",
  expired: "Expired",
};

export const STATE_HINT: Record<State, string> = {
  pending: "Proposed. Confers nothing until the delegator or an independent administrator approves it.",
  scheduled: "Approved; the authority starts at its effective date.",
  active: "In force. The delegate may act within this scope until the end date.",
  expiring: `In force, and ends within ${EXPIRY_WINDOW_DAYS} days. Extend it or let it lapse.`,
  suspended: "On hold. Confers nothing until resumed.",
  revoked: "Withdrawn. Terminal — a revoked grant cannot be reinstated, only replaced.",
  expired: "Its period ended. Terminal.",
};

const ms = (v: string | null | undefined) => (v ? new Date(v).getTime() : NaN);

export function stateOf(g: DelegationGrant, now: number): State {
  if (g.status === "REVOKED") return "revoked";
  if (g.status === "EXPIRED" || ms(g.effective_to) <= now) return "expired";
  if (g.status === "PROPOSED") return "pending";
  if (g.status === "SUSPENDED") return "suspended";
  if (ms(g.effective_from) > now) return "scheduled";
  if (ms(g.effective_to) - now <= EXPIRY_WINDOW_DAYS * DAY) return "expiring";
  return "active";
}

/** In force or about to be: the grants a person may still act on or decide. */
export function isLive(g: DelegationGrant, now: number): boolean {
  const s = stateOf(g, now);
  return s !== "revoked" && s !== "expired";
}

/** Approved and conferring (or about to confer) authority. */
export function isInForce(g: DelegationGrant, now: number): boolean {
  const s = stateOf(g, now);
  return s === "active" || s === "expiring" || s === "scheduled";
}

/** Whole days until the authority ends (0 = ends today). */
export function daysLeft(g: DelegationGrant, now: number): number {
  return Math.max(0, Math.ceil((ms(g.effective_to) - now) / DAY));
}

export function daysText(n: number): string {
  return n === 0 ? "Today" : n === 1 ? "1 day" : `${n} days`;
}

/** How the grant was approved, as the "Policy decision" column says it. */
export function decisionOf(g: DelegationGrant): { label: string; tone: "blue" | "green" | "amber" | "slate"; hint: string } {
  switch (g.approval_method) {
    case "DELEGATOR_SELF":
      return { label: "Own authority", tone: "blue", hint: "The delegator granted their own authority; that grant is its approval." };
    case "DELEGATOR_APPROVAL":
      return { label: "Delegator approved", tone: "green", hint: "Proposed by an administrator, approved by the delegator." };
    case "ADMINISTRATOR_APPROVAL":
      return { label: "Admin approved", tone: "green", hint: "Approved by a second administrator who is neither the maker nor the delegate." };
    case "LEGACY_UNRECORDED":
      return { label: "Legacy", tone: "slate", hint: "Granted before approvals were recorded." };
    default:
      return g.status === "PROPOSED"
        ? { label: "Awaiting approval", tone: "amber", hint: "No one has approved it yet." }
        : { label: "Not recorded", tone: "slate", hint: "The service holds no approval record for this grant." };
  }
}

// ── filtering ────────────────────────────────────────────────────────────────

export const STATUS_FILTERS: [string, string][] = [
  ["", "All statuses"],
  ["active", "Active"],
  ["expiring", "Expiring"],
  ["scheduled", "Scheduled"],
  ["pending", "Pending"],
  ["suspended", "Suspended"],
  ["revoked", "Revoked"],
  ["expired", "Expired"],
];

export const PARTY_FILTERS: [string, string][] = [
  ["", "Anyone"],
  ["given", "Delegated by me"],
  ["received", "Delegated to me"],
];

export function isFiltered(q: Query): boolean {
  return !!(q.q || q.entity || q.status || q.action || q.party);
}

export function filterCount(q: Query): number {
  return [q.entity, q.status, q.action, q.party].filter(Boolean).length;
}

/** The grants a register tab lists, newest first (soonest end first when expiring, soonest start first in the queue). */
export function rowsFor(all: DelegationGrant[], q: Query, tab: TabKey, now: number, me: string, names: Names): DelegationGrant[] {
  let out = all;
  if (tab === "queue") out = out.filter((g) => stateOf(g, now) === "pending");
  if (tab === "expiring") out = out.filter((g) => stateOf(g, now) === "expiring");
  if (q.entity) out = out.filter((g) => g.legal_entity_id === q.entity);
  if (q.status) out = out.filter((g) => stateOf(g, now) === q.status);
  if (q.action) out = out.filter((g) => g.action_type === q.action);
  if (q.party === "given") out = out.filter((g) => g.delegator_principal_id === me);
  if (q.party === "received") out = out.filter((g) => g.delegate_principal_id === me);
  const term = q.q?.trim().toLowerCase();
  if (term) {
    out = out.filter((g) =>
      [
        g.delegation_id,
        grantRef(g.delegation_id),
        g.delegator_principal_id,
        g.delegate_principal_id,
        names.person(g.delegator_principal_id),
        names.person(g.delegate_principal_id),
        g.action_type,
        actionLabel(g.action_type),
        names.entity(g.legal_entity_id),
        g.reason ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }
  const sorted = [...out];
  if (tab === "expiring") sorted.sort((a, b) => ms(a.effective_to) - ms(b.effective_to));
  else if (tab === "queue") sorted.sort((a, b) => ms(a.effective_from) - ms(b.effective_from));
  else sorted.sort((a, b) => ms(b.created_at) - ms(a.created_at));
  return sorted;
}

// ── KPIs, tab counts ─────────────────────────────────────────────────────────

export type Kpis = {
  active: number;
  pending: number;
  /** Proposals this reader may approve: they are the delegator and neither the maker nor the delegate. */
  pendingForMe: number;
  expiring: number;
  /** Open duty-conflict exceptions (authorization-svc); null when they could not be read. */
  sod: number | null;
  sodRequested: number | null;
  /** Active break-glass and JIT sessions (authorization-svc); null when they could not be read. */
  elevated: number | null;
};

/**
 * Whether this reader approves the proposal as its delegator — the service's
 * rule (ActivateDelegation): the delegator may always approve, even a proposal
 * they made of their own authority; anyone else must be neither the maker nor
 * the delegate and hold DELEGATION_ADMINISTER, which the console cannot see.
 */
export function canApprove(g: DelegationGrant, me: string): boolean {
  return g.status === "PROPOSED" && g.delegator_principal_id === me && g.delegate_principal_id !== me;
}

/** A duty-conflict exception that is waiting for a decision, or approved and still running. */
export function isOpenSoD(e: SoDException, now: number): boolean {
  if (e.status === "REQUESTED") return true;
  return e.status === "APPROVED" && ms(e.expires_at) > now;
}

export function kpisOf(
  grants: DelegationGrant[],
  now: number,
  me: string,
  sod: SoDException[] | null,
  elevated: number | null,
): Kpis {
  const pending = grants.filter((g) => stateOf(g, now) === "pending");
  return {
    active: grants.filter((g) => isInForce(g, now)).length,
    pending: pending.length,
    pendingForMe: pending.filter((g) => canApprove(g, me)).length,
    expiring: grants.filter((g) => stateOf(g, now) === "expiring").length,
    sod: sod ? sod.filter((e) => isOpenSoD(e, now)).length : null,
    sodRequested: sod ? sod.filter((e) => e.status === "REQUESTED").length : null,
    elevated,
  };
}

export function tabCounts(grants: DelegationGrant[], now: number, sod: SoDException[] | null): Partial<Record<TabKey, number>> {
  return {
    register: grants.length,
    queue: grants.filter((g) => stateOf(g, now) === "pending").length,
    expiring: grants.filter((g) => stateOf(g, now) === "expiring").length,
    ...(sod ? { exceptions: sod.filter((e) => isOpenSoD(e, now)).length } : {}),
  };
}

// ── panels ───────────────────────────────────────────────────────────────────

/** The grant the chain panel explains: the selected one, else the newest in force. */
export function chainGrant(grants: DelegationGrant[], selected: DelegationGrant | undefined, now: number): DelegationGrant | undefined {
  if (selected) return selected;
  return [...grants].filter((g) => isInForce(g, now)).sort((a, b) => ms(b.created_at) - ms(a.created_at))[0];
}

/** Live grants whose authority ends soonest. */
export function watchlist(grants: DelegationGrant[], now: number, n = 3): DelegationGrant[] {
  return grants
    .filter((g) => isLive(g, now))
    .sort((a, b) => ms(a.effective_to) - ms(b.effective_to))
    .slice(0, n);
}

/** Grants waiting for a decision or on hold — the guardrail panel's review queue. */
export function toReview(grants: DelegationGrant[], now: number): number {
  return grants.filter((g) => {
    const s = stateOf(g, now);
    return s === "pending" || s === "suspended";
  }).length;
}

// ── authority matrix ─────────────────────────────────────────────────────────

export type MatrixRow = {
  action: string;
  label: string;
  inForce: number;
  pending: number;
  suspended: number;
  delegates: number;
  entities: number;
  /** The highest monetary ceiling among grants in force, per currency. */
  ceilings: string[];
  nextEnd: string | null;
};

/** One row per action type: who holds it by delegation now, and how far. */
export function matrixOf(grants: DelegationGrant[], now: number): MatrixRow[] {
  const by = new Map<string, DelegationGrant[]>();
  for (const g of grants) {
    if (!isLive(g, now)) continue;
    by.set(g.action_type, [...(by.get(g.action_type) ?? []), g]);
  }
  return [...by.entries()]
    .map(([action, list]) => {
      const force = list.filter((g) => isInForce(g, now));
      const top = new Map<string, number>();
      for (const g of force) {
        if (!g.authority_limit_cents || !g.authority_limit_currency) continue;
        top.set(g.authority_limit_currency, Math.max(top.get(g.authority_limit_currency) ?? 0, g.authority_limit_cents));
      }
      const ends = force.map((g) => g.effective_to).sort((a, b) => ms(a) - ms(b));
      return {
        action,
        label: actionLabel(action),
        inForce: force.length,
        pending: list.filter((g) => stateOf(g, now) === "pending").length,
        suspended: list.filter((g) => stateOf(g, now) === "suspended").length,
        delegates: new Set(force.map((g) => g.delegate_principal_id)).size,
        entities: new Set(force.map((g) => g.legal_entity_id)).size,
        ceilings: [...top.entries()].map(([c, v]) => `≤ ${formatAmount(v, c)}`),
        nextEnd: ends[0] ?? null,
      };
    })
    .sort((a, b) => b.inForce - a.inForce || a.label.localeCompare(b.label));
}

// ── audit events ─────────────────────────────────────────────────────────────

export type AuditEvent = {
  key: string;
  at: string;
  kind: "granted" | "proposed" | "approved" | "suspended" | "revoked" | "expired";
  label: string;
  actor: string | null;
  detail: string;
  grant: DelegationGrant;
};

const EVENT_LABEL: Record<AuditEvent["kind"], string> = {
  granted: "Delegation granted",
  proposed: "Delegation proposed",
  approved: "Approved",
  suspended: "Suspended",
  revoked: "Revoked",
  expired: "Expired",
};

/**
 * The lifecycle facts recorded on one grant, oldest first. Each grant keeps the
 * latest time of each step (approved, suspended, revoked, expired); resumes and
 * extensions are kept in the service's own history table, which has no read
 * route, so they do not appear here.
 */
export function eventsOf(g: DelegationGrant): AuditEvent[] {
  const ev = (kind: AuditEvent["kind"], at: string | null | undefined, actor: string | null | undefined, detail: string): AuditEvent[] =>
    at ? [{ key: `${g.delegation_id}:${kind}`, at, kind, label: EVENT_LABEL[kind], actor: actor ?? null, detail, grant: g }] : [];
  const own = g.approval_method === "DELEGATOR_SELF";
  return [
    ...ev(own ? "granted" : "proposed", g.created_at, g.created_by_principal_id, g.reason || ""),
    ...(own ? [] : ev("approved", g.approved_at, g.approved_by_principal_id, decisionOf(g).label)),
    ...ev("suspended", g.suspended_at, g.suspended_by_principal_id, g.suspension_reason || ""),
    ...ev("revoked", g.revoked_at, g.revoked_by_principal_id, g.revocation_reason || ""),
    ...ev("expired", g.status === "EXPIRED" ? g.expired_at ?? g.effective_to : null, null, "Its period ended"),
  ].sort((a, b) => ms(a.at) - ms(b.at));
}

/** Every recorded lifecycle fact across the register, newest first. */
export function auditEvents(grants: DelegationGrant[]): AuditEvent[] {
  return grants.flatMap(eventsOf).sort((a, b) => ms(b.at) - ms(a.at));
}

// ── export ───────────────────────────────────────────────────────────────────

function csvCell(v: string): string {
  // Neutralise spreadsheet formula injection (=, +, -, @ at the start of a cell).
  const safe = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(grants: DelegationGrant[], now: number, names: Names): string {
  const head = [
    "Grant ID", "Reference", "Delegate", "Delegator", "Legal entity", "Action", "Limit",
    "Effective from", "Valid until", "Policy decision", "Status", "Service status", "Reason", "Version",
  ];
  const lines = grants.map((g) =>
    [
      g.delegation_id,
      grantRef(g.delegation_id),
      names.person(g.delegate_principal_id),
      names.person(g.delegator_principal_id),
      names.entity(g.legal_entity_id),
      g.action_type,
      limitText(g),
      g.effective_from,
      g.effective_to,
      decisionOf(g).label,
      STATE_LABEL[stateOf(g, now)],
      g.status,
      g.reason ?? "",
      String(g.version ?? ""),
    ]
      .map(csvCell)
      .join(","),
  );
  return [head.join(","), ...lines].join("\r\n") + "\r\n";
}

export type { DelegationStatus };
