// Secret Vault console: everything the page shows, computed from the rows
// secret-vault-integration-svc returns, with no I/O, so it can be tested.
//
// What the service can tell us, and what this page derives from it:
//
//   - The register lists every secret that has an ACTIVE access rule in the
//     reader's scope (the service has no "list every path" route; it answers
//     "what applies here" per secret class, so the loader asks once per class).
//   - "Last rotated" is the newest ROTATED entry in the access audit log for
//     the path. The service keeps a rotation schedule of its own but has no
//     route that returns it, so "next due" is the last rotation (or, if none is
//     recorded, the day the current rule took effect) plus a console rotation
//     target per secret type, ROTATION_DAYS below. The page says so wherever
//     the date is shown.
//   - A secret whose allow list is empty is "Locked": the vault refuses every
//     request for it. Locked secrets are left out of rotation compliance.
//   - The environment (production, staging…) is read from the path's words.
//
// Values are never part of any of this: the service does not return them.

import type { ApplicableSecretPolicyVersion, SecretAuditEntry, SecretLease, SecretPolicyVersion, SharedSecretException } from "@/lib/api/secret-vault";

export const BASE = "/admin/secrets";
export const DAY = 86_400_000;
/** "Due soon" starts this many days before the rotation target. */
export const DUE_SOON_DAYS = 14;
/** The audit window the page reads: KPIs, the requests tab and the sparklines. */
export const WINDOW_DAYS = 30;
/** The bar chart's window. */
export const CHART_DAYS = 14;

/** Console rotation target per secret type, in days. */
export const ROTATION_DAYS: Record<string, number> = {
  DATABASE_CREDENTIAL: 90,
  INTEGRATION_TOKEN: 90,
  BANK_CREDENTIAL: 90,
  ESIGNATURE_CREDENTIAL: 90,
  API_SIGNING_SECRET: 180,
  SERVICE_TO_SERVICE_TRUST_MATERIAL: 180,
  PRIVATE_KEY: 365,
  ENCRYPTION_MATERIAL_REFERENCE: 365,
};
export const DEFAULT_ROTATION_DAYS = 90;
export const rotationDays = (cls: string) => ROTATION_DAYS[cls] ?? DEFAULT_ROTATION_DAYS;

export const TYPE_LABEL: Record<string, string> = {
  DATABASE_CREDENTIAL: "Database credential",
  INTEGRATION_TOKEN: "Integration token",
  BANK_CREDENTIAL: "Bank credential",
  ESIGNATURE_CREDENTIAL: "E-signature credential",
  PRIVATE_KEY: "Private key",
  ENCRYPTION_MATERIAL_REFERENCE: "Encryption key",
  API_SIGNING_SECRET: "Signing secret",
  SERVICE_TO_SERVICE_TRUST_MATERIAL: "Service trust material",
  WEBHOOK_SIGNING: "Webhook signing key",
  PROVIDER_CREDENTIAL: "Provider credential",
  CALLBACK_SECRET: "Callback secret",
};
export const typeLabel = (cls: string) =>
  TYPE_LABEL[cls] ?? cls.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

// ── URL state ────────────────────────────────────────────────────────────────

export type Query = Partial<Record<"tab" | "q" | "env" | "type" | "scope" | "outcome" | "ev" | "days" | "page" | "rows" | "id" | "pane", string>>;

export const TABS = [
  { key: "all", label: "All secrets" },
  { key: "overdue", label: "Overdue" },
  { key: "due", label: "Due soon" },
  { key: "locked", label: "Locked" },
  { key: "healthy", label: "Healthy" },
  { key: "requests", label: "Access requests" },
  { key: "audit", label: "Audit log" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

export function tabOf(q: Query): TabKey {
  return TABS.some((t) => t.key === q.tab) ? (q.tab as TabKey) : "all";
}

export const PANES = [
  { key: "details", label: "Details" },
  { key: "access", label: "Access" },
  { key: "rotation", label: "Rotation" },
  { key: "audit", label: "Audit" },
  { key: "emergency", label: "Emergency" },
] as const;
export type PaneKey = (typeof PANES)[number]["key"];

export function paneOf(q: Query): PaneKey {
  return PANES.some((p) => p.key === q.pane) ? (q.pane as PaneKey) : "details";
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

/** A link to this page with `patch` applied; empty and default values drop out of the URL. */
export function href(q: Query, patch: Query = {}): string {
  const merged: Record<string, string | undefined> = { ...q, ...patch };
  if (merged.tab === "all") merged.tab = undefined;
  if (merged.pane === "details") merged.pane = undefined;
  if (merged.rows === "10") merged.rows = undefined;
  if (merged.page === "1") merged.page = undefined;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `${BASE}?${s}` : BASE;
}

/** Filters beyond the tab (search, environment, type, scope, outcome, event, period). */
export function isFiltered(q: Query): boolean {
  return !!(q.q || q.env || q.type || q.scope || q.outcome || q.ev || (q.days && periodOf(q) !== WINDOW_DAYS));
}

/** Filters set inside the "Filters" popover, for its badge. */
export function filterCount(q: Query): number {
  return [q.scope, q.outcome, q.ev].filter(Boolean).length;
}

// ── the audit log tab ────────────────────────────────────────────────────────

/** The periods the audit log tab offers, in days. 30 is the page's own window. */
export const AUDIT_PERIODS = [7, 30, 90] as const;
export type AuditPeriod = (typeof AUDIT_PERIODS)[number];

export function periodOf(q: Query): AuditPeriod {
  const n = Number(q.days);
  return (AUDIT_PERIODS as readonly number[]).includes(n) ? (n as AuditPeriod) : 30;
}

/** Every event the vault writes to its access audit log, in plain words. */
export const AUDIT_EVENTS: { key: string; label: string; tone: "blue" | "green" | "amber" | "red" | "slate" }[] = [
  { key: "REQUESTED", label: "Requested", tone: "slate" },
  { key: "GRANTED", label: "Granted", tone: "green" },
  { key: "DENIED", label: "Refused", tone: "red" },
  { key: "REVOKED", label: "Lease ended", tone: "amber" },
  { key: "ROTATED", label: "Rotated", tone: "blue" },
  { key: "EMERGENCY_RETRIEVAL", label: "Emergency retrieval", tone: "red" },
  { key: "USED", label: "Used", tone: "slate" },
  { key: "SIGNED", label: "Signed", tone: "slate" },
];

export function eventLabel(type: string): string {
  return AUDIT_EVENTS.find((e) => e.key === type)?.label ?? type.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

// ── environment, read from the path ──────────────────────────────────────────

export const ENVIRONMENTS = [
  { key: "production", label: "Production", words: ["prod", "production", "prd", "live"] },
  { key: "staging", label: "Staging", words: ["stage", "staging", "stg", "preprod"] },
  { key: "development", label: "Development", words: ["dev", "development"] },
  { key: "test", label: "Test", words: ["test", "qa", "uat"] },
  { key: "sandbox", label: "Sandbox", words: ["sandbox", "sbx", "demo"] },
] as const;
export type EnvKey = (typeof ENVIRONMENTS)[number]["key"];

export function envOf(path: string): EnvKey | null {
  const words = path.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (const env of ENVIRONMENTS) if (words.some((w) => (env.words as readonly string[]).includes(w))) return env.key;
  return null;
}

export const envLabel = (env: EnvKey | null) => ENVIRONMENTS.find((e) => e.key === env)?.label ?? "Not named in path";

// ── model ────────────────────────────────────────────────────────────────────

export type Probe = { state: "ready" | "not-ready" | "unreachable"; latencyMs?: number; httpStatus?: number };

export type Input = {
  now: number;
  /** ACTIVE access rules, most specific first per class. null: could not be read. */
  versions: ApplicableSecretPolicyVersion[] | null;
  leases: SecretLease[] | null;
  /** Audit entries of the last WINDOW_DAYS, newest first. */
  audit: SecretAuditEntry[] | null;
  /** Every ROTATED entry that could be read, any age. */
  rotations: SecretAuditEntry[] | null;
  /** Break-glass windows. null: not visible to this reader (or unreadable). */
  exceptions: SharedSecretException[] | null;
  health: Probe;
};

export type Status = "overdue" | "due" | "locked" | "healthy";
export type Scope = "global" | "tenant" | "entity";

export type Secret = {
  /** secret_policy_id */
  id: string;
  /** Short display reference, stable: SEC-<first 6 of the policy id>. */
  ref: string;
  versionId: string;
  path: string;
  cls: string;
  type: string;
  scope: Scope;
  env: EnvKey | null;
  owner: string;
  workloads: string[];
  maxLeaseSeconds: number;
  activeSince: string;
  lastRotated: string | null;
  /** When the rotation clock started: the last rotation, else activeSince. */
  rotationBase: string;
  targetDays: number;
  nextDue: string;
  /** true: nextDue and targetDays are the vault's own automated schedule; false: this console's target per type. */
  scheduled: boolean;
  /** Break-glass windows on this path visible to the reader (any status), newest first; null when the register is not visible. */
  exceptions: SharedSecretException[] | null;
  status: Status;
  /** Days from now to nextDue (negative when overdue). */
  daysToDue: number;
  liveLeases: SecretLease[];
  /** The newest leases on this path that have ended (expired or ended early), at most RECENT_LEASES. */
  recentLeases: SecretLease[];
  /** The current rule's scope, so a changed rule lands in the same one. */
  tenantId: string | null;
  legalEntityId: string | null;
  /** The vault's automatic rotation interval on the current rule, in seconds; null when none. */
  rotationSeconds: number | null;
};

/** How many ended leases the details card lists. */
export const RECENT_LEASES = 5;

/** One audit log entry as the "Audit log" tab lists it. */
export type AuditRow = {
  key: string;
  at: string;
  type: string;
  label: string;
  tone: "blue" | "green" | "amber" | "red" | "slate";
  path: string;
  cls: string;
  /** Whose access the entry is about. */
  who: string;
  /** Who did it, when that is someone else (an operator ending a lease); null on old rows. */
  actor: string | null;
  leaseId: string | null;
  detail: string;
  /** The secret the entry is about, when it is in the register. */
  secretId: string | null;
};

export type Request = {
  key: string;
  at: string;
  outcome: "granted" | "refused";
  path: string;
  cls: string;
  who: string;
  detail: string;
  lease: SecretLease | null;
  /** The secret the request was for, when it is in the register. */
  secretId: string | null;
};

export type Model = {
  secrets: Secret[];
  requests: Request[];
  /** Every audit entry of the page's window (WINDOW_DAYS), newest first. */
  events: AuditRow[];
  byId: Map<string, Secret>;
  byPath: Map<string, Secret>;
};

export function refOf(policyId: string): string {
  return `SEC-${policyId.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

/** The newest rotation of `path` at or before `at`. */
function lastRotationAt(rotations: SecretAuditEntry[], path: string, at: number): string | null {
  let best: string | null = null;
  let bestT = -Infinity;
  for (const r of rotations) {
    if (r.secret_path !== path) continue;
    const t = Date.parse(r.recorded_at);
    if (t <= at && t > bestT) {
      best = r.recorded_at;
      bestT = t;
    }
  }
  return best;
}

/** Rotation status of a secret at time `at` (locked is decided by the caller). */
export function rotationStatusAt(base: string, targetDays: number, at: number): { due: number; status: "overdue" | "due" | "healthy" } {
  const due = Date.parse(base) + targetDays * DAY;
  if (at > due) return { due, status: "overdue" };
  if (due - at <= DUE_SOON_DAYS * DAY) return { due, status: "due" };
  return { due, status: "healthy" };
}

/** Rotation status against the vault's own next rotation time. */
export function scheduleStatusAt(nextRotationAt: string, at: number): { due: number; status: "overdue" | "due" | "healthy" } {
  const due = Date.parse(nextRotationAt);
  if (at > due) return { due, status: "overdue" };
  if (due - at <= DUE_SOON_DAYS * DAY) return { due, status: "due" };
  return { due, status: "healthy" };
}

/** The break-glass windows on one path, newest first. */
export function exceptionsFor(all: SharedSecretException[], path: string): SharedSecretException[] {
  return all.filter((e) => e.secret_path === path).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

/** An exception that opens break-glass now: ACTIVE and not yet expired. */
export function openException(exceptions: SharedSecretException[] | null, now: number): SharedSecretException | null {
  return exceptions?.find((e) => e.status === "ACTIVE" && Date.parse(e.expires_at) > now) ?? null;
}

export function isLive(lease: SecretLease, now: number): boolean {
  return lease.status === "GRANTED" && Date.parse(lease.expires_at) > now;
}

function workloadsOf(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((w): w is string => typeof w === "string" && w.trim() !== "") : [];
}

export function buildModel(input: Input): Model {
  const { now } = input;
  const rotations = input.rotations ?? [];
  const leases = input.leases ?? [];

  const seen = new Set<string>();
  const secrets: Secret[] = [];
  for (const v of input.versions ?? []) {
    if (seen.has(v.secret_path)) continue; // a more specific rule already governs this path
    seen.add(v.secret_path);
    const workloads = workloadsOf(v.allowed_workload_ids);
    const lastRotated = lastRotationAt(rotations, v.secret_path, now);
    const rotationBase = lastRotated ?? v.effective_from;
    // The vault's own schedule when the rule has one; else this console's target per type.
    const scheduled = !!v.next_rotation_at && !!v.rotation_interval_seconds;
    const targetDays = scheduled ? Math.max(1, Math.round((v.rotation_interval_seconds as number) / 86_400)) : rotationDays(v.secret_class);
    const rot = scheduled ? scheduleStatusAt(v.next_rotation_at as string, now) : rotationStatusAt(rotationBase, targetDays, now);
    secrets.push({
      id: v.secret_policy_id,
      ref: refOf(v.secret_policy_id),
      versionId: v.secret_policy_version_id,
      path: v.secret_path,
      cls: v.secret_class,
      type: typeLabel(v.secret_class),
      scope: v.legal_entity_id ? "entity" : v.tenant_id ? "tenant" : "global",
      env: envOf(v.secret_path),
      owner: v.created_by_principal_id,
      workloads,
      maxLeaseSeconds: v.max_lease_duration_seconds,
      activeSince: v.effective_from,
      lastRotated,
      rotationBase,
      targetDays,
      nextDue: new Date(rot.due).toISOString(),
      scheduled,
      exceptions: input.exceptions === null ? null : exceptionsFor(input.exceptions, v.secret_path),
      status: workloads.length === 0 ? "locked" : rot.status,
      daysToDue: Math.floor((rot.due - now) / DAY),
      liveLeases: leases.filter((l) => l.secret_path === v.secret_path && isLive(l, now)),
      recentLeases: leases
        .filter((l) => l.secret_path === v.secret_path && !isLive(l, now))
        .sort((a, b) => Date.parse(b.granted_at) - Date.parse(a.granted_at))
        .slice(0, RECENT_LEASES),
      tenantId: v.tenant_id,
      legalEntityId: v.legal_entity_id,
      rotationSeconds: scheduled ? (v.rotation_interval_seconds as number) : null,
    });
  }
  // Most urgent first: overdue (oldest first), due soon, then the rest by path.
  const rank: Record<Status, number> = { overdue: 0, due: 1, healthy: 2, locked: 3 };
  secrets.sort((a, b) => rank[a.status] - rank[b.status] || (a.status === "overdue" || a.status === "due" ? a.daysToDue - b.daysToDue : 0) || a.path.localeCompare(b.path));

  const byPath = new Map(secrets.map((s) => [s.path, s]));
  const leaseById = new Map(leases.map((l) => [l.lease_id, l]));
  const requests: Request[] = (input.audit ?? [])
    .filter((e) => e.event_type === "GRANTED" || e.event_type === "DENIED")
    .map((e) => ({
      key: e.audit_log_id,
      at: e.recorded_at,
      outcome: e.event_type === "GRANTED" ? ("granted" as const) : ("refused" as const),
      path: e.secret_path,
      cls: e.secret_class,
      who: e.requested_by_principal_id,
      detail: e.outcome_detail,
      lease: e.lease_id ? (leaseById.get(e.lease_id) ?? null) : null,
      secretId: byPath.get(e.secret_path)?.id ?? null,
    }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return { secrets, requests, events: toAuditRows(input.audit ?? [], byPath), byId: new Map(secrets.map((s) => [s.id, s])), byPath };
}

/** Audit entries as audit log rows, newest first. */
export function toAuditRows(entries: SecretAuditEntry[], byPath: Map<string, Secret>): AuditRow[] {
  return entries
    .map((e) => {
      const ev = AUDIT_EVENTS.find((x) => x.key === e.event_type);
      return {
        key: e.audit_log_id,
        at: e.recorded_at,
        type: e.event_type,
        label: eventLabel(e.event_type),
        tone: ev?.tone ?? ("slate" as const),
        path: e.secret_path,
        cls: e.secret_class,
        who: e.requested_by_principal_id,
        actor: e.acted_by_principal_id && e.acted_by_principal_id !== e.requested_by_principal_id ? e.acted_by_principal_id : null,
        leaseId: e.lease_id,
        detail: e.outcome_detail,
        secretId: byPath.get(e.secret_path)?.id ?? null,
      };
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// ── register views ───────────────────────────────────────────────────────────

export function tabCounts(m: Model): Record<TabKey, number> {
  const c = (s: Status) => m.secrets.filter((x) => x.status === s).length;
  return { all: m.secrets.length, overdue: c("overdue"), due: c("due"), locked: c("locked"), healthy: c("healthy"), requests: m.requests.length, audit: m.events.length };
}

const has = (hay: (string | null | undefined)[], needle: string) => hay.some((h) => h?.toLowerCase().includes(needle));

/** Secrets of the current tab, filtered. `names` resolves principal ids for the search. */
export function secretRows(m: Model, q: Query, names: (id: string) => string = (id) => id): Secret[] {
  const tab = tabOf(q);
  const needle = q.q?.trim().toLowerCase() ?? "";
  return m.secrets.filter(
    (s) =>
      (tab === "all" || tab === "requests" || tab === "audit" || s.status === tab) &&
      (!q.env || (q.env === "none" ? s.env === null : s.env === q.env)) &&
      (!q.type || s.cls === q.type) &&
      (!q.scope || s.scope === q.scope) &&
      (!needle || has([s.path, s.ref, s.type, s.owner, names(s.owner), ...s.workloads, ...s.workloads.map(names)], needle)),
  );
}

export function requestRows(m: Model, q: Query, names: (id: string) => string = (id) => id): Request[] {
  const needle = q.q?.trim().toLowerCase() ?? "";
  return m.requests.filter((r) => {
    const env = envOf(r.path);
    return (
      (!q.outcome || r.outcome === q.outcome) &&
      (!q.env || (q.env === "none" ? env === null : env === q.env)) &&
      (!q.type || r.cls === q.type) &&
      (!needle || has([r.path, r.who, names(r.who), r.detail, typeLabel(r.cls), r.lease?.lease_id], needle))
    );
  });
}

/** Audit log rows of the chosen event and period, filtered. `now` bounds the period. */
export function auditRows(rows: AuditRow[], q: Query, now: number, names: (id: string) => string = (id) => id): AuditRow[] {
  const needle = q.q?.trim().toLowerCase() ?? "";
  const since = now - periodOf(q) * DAY;
  return rows.filter((r) => {
    const env = envOf(r.path);
    return (
      Date.parse(r.at) >= since &&
      (!q.ev || r.type === q.ev) &&
      (!q.env || (q.env === "none" ? env === null : env === q.env)) &&
      (!q.type || r.cls === q.type) &&
      (!needle || has([r.path, r.who, names(r.who), r.actor, r.actor ? names(r.actor) : null, r.leaseId, r.detail, r.label, typeLabel(r.cls)], needle))
    );
  });
}

// ── rule history ─────────────────────────────────────────────────────────────

export type VersionRow = {
  id: string;
  status: "Active" | "Replaced" | "Draft" | "Retired";
  tone: Tone;
  /** When it took effect (created_at for a draft). */
  at: string;
  by: string;
  workloads: string[];
  leaseSeconds: number;
  scope: Scope;
};

const VERSION_STATUS: Record<string, [VersionRow["status"], Tone]> = {
  ACTIVE: ["Active", "green"],
  SUPERSEDED: ["Replaced", "slate"],
  DRAFT: ["Draft", "amber"],
  RETIRED: ["Retired", "slate"],
};

/** Every version of one secret's access rule, newest first, in plain words. */
export function versionRows(versions: SecretPolicyVersion[]): VersionRow[] {
  return [...versions]
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .map((v) => {
      const [status, tone] = VERSION_STATUS[v.version_status] ?? (["Retired", "slate"] as [VersionRow["status"], Tone]);
      return {
        id: v.secret_policy_version_id,
        status,
        tone,
        at: v.version_status === "DRAFT" ? v.created_at : v.effective_from,
        by: v.created_by_principal_id,
        workloads: workloadsOf(v.allowed_workload_ids),
        leaseSeconds: v.max_lease_duration_seconds,
        scope: v.legal_entity_id ? "entity" : v.tenant_id ? "tenant" : "global",
      };
    });
}

// ── KPIs and charts ──────────────────────────────────────────────────────────

/** Ends of the last `n` UTC days, oldest first (the last one is `now`). */
export function dayEnds(now: number, n: number): number[] {
  const today = Math.floor(now / DAY) * DAY;
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? now : today - (n - 1 - i) * DAY + DAY - 1));
}

export type Kpis = {
  managed: number | null;
  types: number;
  envs: { production: number; other: number };
  /** % of unlocked secrets within their rotation target; null when none or unreadable. */
  compliance: number | null;
  tracked: number;
  overdue: number | null;
  overdueProd: number;
  requests: number | null;
  refused: number;
  liveLeases: number | null;
  health: Probe;
  spark: { managed: number[]; compliance: number[]; overdue: number[]; requests: number[] };
};

export function kpisOf(input: Input, m: Model): Kpis {
  const now = input.now;
  const readable = input.versions !== null;
  const tracked = m.secrets.filter((s) => s.status !== "locked");
  const overdue = tracked.filter((s) => s.status === "overdue");
  const days = dayEnds(now, WINDOW_DAYS);
  const rotations = input.rotations ?? [];

  const historyAt = (t: number) => {
    const alive = tracked.filter((s) => Date.parse(s.activeSince) <= t);
    let late = 0;
    for (const s of alive) {
      const base = lastRotationAt(rotations, s.path, t) ?? s.activeSince;
      if (rotationStatusAt(base, s.targetDays, t).status === "overdue") late += 1;
    }
    return { alive: alive.length, late };
  };
  const history = days.map(historyAt);
  const decided = m.requests;
  const perDay = days.map((end) => decided.filter((r) => {
    const t = Date.parse(r.at);
    return t <= end && t > end - DAY;
  }).length);

  return {
    managed: readable ? m.secrets.length : null,
    types: new Set(m.secrets.map((s) => s.cls)).size,
    envs: { production: m.secrets.filter((s) => s.env === "production").length, other: m.secrets.filter((s) => s.env !== "production").length },
    compliance: readable && tracked.length ? Math.round(((tracked.length - overdue.length) / tracked.length) * 1000) / 10 : null,
    tracked: tracked.length,
    overdue: readable ? overdue.length : null,
    overdueProd: overdue.filter((s) => s.env === "production").length,
    requests: input.audit ? decided.length : null,
    refused: decided.filter((r) => r.outcome === "refused").length,
    liveLeases: input.leases ? input.leases.filter((l) => isLive(l, now)).length : null,
    health: input.health,
    spark: {
      managed: days.map((t) => m.secrets.filter((s) => Date.parse(s.activeSince) <= t).length),
      compliance: history.map((h) => (h.alive ? ((h.alive - h.late) / h.alive) * 100 : 100)),
      overdue: history.map((h) => h.late),
      requests: perDay,
    },
  };
}

export type ChartDay = { day: string; rotations: number; refused: number };

/** Rotations completed and requests refused per UTC day, oldest first. */
export function chartOf(input: Input): ChartDay[] | null {
  if (!input.audit) return null;
  const ends = dayEnds(input.now, CHART_DAYS);
  return ends.map((end) => {
    const start = Math.floor(end / DAY) * DAY;
    const inDay = (e: SecretAuditEntry) => {
      const t = Date.parse(e.recorded_at);
      return t >= start && t <= end;
    };
    return {
      day: new Date(start).toISOString().slice(0, 10),
      rotations: input.audit!.filter((e) => e.event_type === "ROTATED" && inDay(e)).length,
      refused: input.audit!.filter((e) => e.event_type === "DENIED" && inDay(e)).length,
    };
  });
}

// ── panels ───────────────────────────────────────────────────────────────────

export type Tone = "blue" | "green" | "amber" | "red" | "slate";
export type PostureRow = { key: string; title: string; body: string; chip: string; tone: Tone; ok: boolean; link: string | null };

export function postureOf(input: Input, m: Model): PostureRow[] {
  const overdue = m.secrets.filter((s) => s.status === "overdue").length;
  const now = input.now;
  const open = input.exceptions?.filter((e) => e.status === "ACTIVE" && Date.parse(e.expires_at) > now) ?? null;
  return [
    {
      key: "values",
      title: "Secret values never shown",
      body: "This page and its exports hold names, dates and lease records only",
      chip: "Enforced",
      tone: "green",
      ok: true,
      link: null,
    },
    {
      key: "tenant",
      title: "Tenant boundary",
      body: "Every rule, lease and audit entry is limited to your tenant",
      chip: "Enforced",
      tone: "green",
      ok: true,
      link: href({}, { scope: "tenant" }),
    },
    {
      key: "rotation",
      title: "Rotation on schedule",
      body:
        input.versions === null
          ? "Secrets could not be read"
          : overdue
            ? `${overdue} ${overdue === 1 ? "secret is" : "secrets are"} past the rotation target and need rotating`
            : "Every usable secret is within its rotation target",
      chip: input.versions === null ? "—" : overdue ? `${overdue} overdue` : "On track",
      tone: input.versions === null ? "slate" : overdue ? "amber" : "green",
      ok: input.versions !== null && overdue === 0,
      link: href({}, { tab: "overdue" }),
    },
    {
      key: "breakglass",
      title: "Emergency (break-glass) access",
      body:
        open === null
          ? "The emergency-access register is not visible to your role"
          : open.length
            ? `${open.length} emergency ${open.length === 1 ? "window is" : "windows are"} open — raw values can be retrieved by a second person`
            : "No emergency window is open, so no raw value can leave the vault",
      chip: open === null ? "Not visible" : open.length ? `${open.length} open` : "None open",
      tone: open === null ? "slate" : open.length ? "red" : "green",
      ok: open !== null && open.length === 0,
      link: null,
    },
  ];
}

export type Step = { key: string; label: string; state: "ok" | "warn" | "bad" | "idle"; hint: string };

/** The checks one secret passes before a workload can use it, and its callout. */
export function pathwayOf(s: Secret): { steps: Step[]; callout: { tone: "amber" | "red" | "green"; lead: string; text: string } } {
  const fmt = (v: string) => new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(v));
  const live = s.liveLeases.length;
  const steps: Step[] = [
    { key: "registered", label: "Registered", state: "ok", hint: `Path registered as a ${s.type.toLowerCase()}.` },
    {
      key: "allow",
      label: "Allow list",
      state: s.workloads.length ? "ok" : "warn",
      hint: s.workloads.length ? `${s.workloads.length} ${s.workloads.length === 1 ? "workload may" : "workloads may"} ask for it.` : "Nobody may use it: every request is refused.",
    },
    {
      key: "lease",
      label: "Lease",
      state: live ? "ok" : "idle",
      hint: live ? `${live} short-lived ${live === 1 ? "lease is" : "leases are"} live now.` : "No live lease right now.",
    },
    {
      key: "rotation",
      label: "Rotation",
      state: s.status === "overdue" ? "bad" : s.status === "due" ? "warn" : "ok",
      hint: s.status === "overdue" ? `Overdue since ${fmt(s.nextDue)}.` : `Next due ${fmt(s.nextDue)}.`,
    },
    { key: "audit", label: "Audit", state: "ok", hint: "Every request, grant, refusal and rotation is recorded." },
  ];
  let callout: { tone: "amber" | "red" | "green"; lead: string; text: string };
  if (s.status === "overdue")
    callout = {
      tone: "amber",
      lead: "Rotation overdue:",
      text: `${s.path} passed its ${s.targetDays}-day rotation target on ${fmt(s.nextDue)}. Rotating replaces the value and ends ${live === 1 ? "its 1 live lease" : `its ${live} live leases`}.`,
    };
  else if (s.status === "locked")
    callout = { tone: "amber", lead: "Locked:", text: "no workload is on this secret's allow list, so the vault refuses every request for it. Add a workload with “Change who can use it” on the Access tab to unlock it." };
  else if (s.status === "due")
    callout = { tone: "amber", lead: "Rotation due soon:", text: `${s.path} reaches its ${s.targetDays}-day rotation target on ${fmt(s.nextDue)}.` };
  else callout = { tone: "green", lead: "All checks pass:", text: `only listed workloads get short leases, and the next rotation is due ${fmt(s.nextDue)}.` };
  return { steps, callout };
}

// ── formatting ───────────────────────────────────────────────────────────────

export function duration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  if (seconds < 86_400) {
    const h = seconds / 3600;
    return `${Number.isInteger(h) ? h : h.toFixed(1)} h`;
  }
  const d = seconds / 86_400;
  return `${Number.isInteger(d) ? d : d.toFixed(1)} days`;
}

export const STATUS_LABEL: Record<Status, string> = { overdue: "Overdue", due: "Due soon", locked: "Locked", healthy: "Healthy" };
export const STATUS_TONE: Record<Status, Tone> = { overdue: "red", due: "amber", locked: "slate", healthy: "green" };
export const SCOPE_LABEL: Record<Scope, string> = { global: "All tenants", tenant: "Your tenant", entity: "One legal entity" };

/** The audit log as CSV. Audit rows hold no secret values. */
export function auditCsv(rows: SecretAuditEntry[]): string {
  const cols = ["recorded_at", "event_type", "secret_path", "secret_class", "requested_by_principal_id", "acted_by_principal_id", "lease_id", "outcome_detail", "correlation_id"] as const;
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    // Neutralise spreadsheet formulas, then quote.
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n") + "\n";
}
