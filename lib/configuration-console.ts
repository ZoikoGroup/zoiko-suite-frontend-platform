// Pure helpers behind the Feature Flags & Configuration console
// (app/admin/settings). No I/O: everything here is computed from the rows the
// page read, so each figure is counted from rows its link opens (vitest:
// lib/configuration-console.test.ts).

import type { Change, ChangePart, Definition, EmergencyChange, FlagRetirement, KillSwitch, ReleasePlan, Summary } from "@/lib/api/configuration-console";
import type { FeatureFlag } from "@/lib/api/configuration";

export const TABS = [
  { key: "definitions", label: "Definitions" },
  { key: "flags", label: "Feature flags" },
  { key: "settings", label: "Settings" },
  { key: "changes", label: "Change sets" },
  { key: "emergency", label: "Emergency changes" },
  { key: "overrides", label: "Overrides" },
  { key: "drift", label: "Drift" },
] as const;

export type TabKey = (typeof TABS)[number]["key"];
export type Query = Record<string, string>;

export const PAGE_SIZE = 10;
export const BASE = "/admin/settings";

export function tabOf(q: Query): TabKey {
  return (TABS.find((t) => t.key === q.tab)?.key ?? "definitions") as TabKey;
}

/** A console URL: the current query with `patch` applied; empty values drop out. */
export function href(q: Query, patch: Query = {}): string {
  const merged = { ...q, ...patch };
  const qs = new URLSearchParams(Object.entries(merged).filter(([, v]) => v !== undefined && v !== "")).toString();
  return qs ? `${BASE}?${qs}` : BASE;
}

export type Tone = "success" | "warning" | "danger" | "neutral" | "info";

export function changeTone(status: string): Tone {
  switch (status) {
    case "VERIFIED":
      return "success";
    case "APPROVED":
    case "APPLYING":
      return "info";
    case "PROPOSED":
    case "VALIDATED":
    case "SCHEDULED":
      return "warning";
    case "FAILED":
      return "danger";
    default:
      return "neutral";
  }
}

export function emergencyTone(status: string): Tone {
  switch (status) {
    case "ACTIVE":
      return "danger";
    case "OPEN":
    case "EXPIRED":
    case "RETROSPECTIVE_PENDING":
      return "warning";
    case "CLOSED":
    case "REVERTED":
      return "success";
    default:
      return "neutral";
  }
}

export function lifecycleTone(lifecycle: string): Tone {
  switch (lifecycle) {
    case "PUBLISHED":
      return "success";
    case "DRAFT":
    case "REVIEW":
      return "warning";
    case "DEPRECATED":
      return "info";
    default:
      return "neutral";
  }
}

/** S2/S3 keys carry money, rights or authority: no direct write, approval to publish. */
export function isMaterial(safety: string | undefined): boolean {
  return safety === "S2" || safety === "S3";
}

export const SAFETY_LABEL: Record<string, string> = {
  S0: "S0 · cosmetic",
  S1: "S1 · operational",
  S2: "S2 · material",
  S3: "S3 · critical",
};

/** Who may decide a change, in words the drawer can show. */
export function approvalGate(c: Change, me: string): { canApprove: boolean; why: string } {
  if (c.status !== "PROPOSED" && c.status !== "VALIDATED") return { canApprove: false, why: "This change is no longer waiting for a decision." };
  const segregated = c.change_class === "C2" || c.change_class === "C3";
  if (segregated && c.created_by_principal_id === me)
    return { canApprove: false, why: `You proposed this ${c.change_class} change, so someone else must approve it.` };
  return { canApprove: true, why: segregated ? "A second person's approval is required before it can be activated." : "Approval is required before activation." };
}

/** The next command a change offers, by status. */
export function changeNext(c: Change): "approve" | "activate" | "rollback" | "none" {
  if (c.status === "PROPOSED" || c.status === "VALIDATED") return "approve";
  if (c.status === "APPROVED") return "activate";
  if (c.status === "VERIFIED" || c.status === "APPLYING") return c.rollback_change_id ? "none" : "rollback";
  return "none";
}

export function emergencyNext(e: EmergencyChange, now: number): "activate" | "retrospective" | "none" {
  if (e.status === "OPEN" && Date.parse(e.expires_at) > now) return "activate";
  if (!e.retrospective_closed_at && (e.status === "EXPIRED" || e.status === "RETROSPECTIVE_PENDING" || e.status === "REVERTED")) return "retrospective";
  return "none";
}

export function scopeLabel(tenantId: string | null | undefined): string {
  return tenantId ? "Your organisation" : "Everyone (environment default)";
}

/** One line for any stored JSON value. */
export function valueLine(v: unknown): string {
  if (v === undefined || v === null) return "—";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  const s = JSON.stringify(v);
  return s.length > 80 ? `${s.slice(0, 77)}…` : s;
}

export function partLine(p: ChangePart): string {
  const where = p.scope.layer ? `${p.scope.layer.toLowerCase()} ${p.scope.scope_id ?? ""}`.trim() : scopeLabel(p.scope.tenant_id);
  if (p.remove) return `${p.key}: remove the value (${where})`;
  if (p.kind === "flag") {
    const on = p.new_enabled === undefined || p.new_enabled === null ? "unchanged" : p.new_enabled ? "on" : "off";
    const pct = p.rollout_percentage === undefined || p.rollout_percentage === null ? "" : ` at ${p.rollout_percentage}%`;
    return `${p.key}: ${on}${pct} (${where})`;
  }
  return `${p.key} → ${valueLine(p.new_value)} (${where})`;
}

/** Parse a typed form value for a key of `valueType`. Throws a plain-words error. */
export function parseTypedValue(raw: string, valueType: string): unknown {
  const t = raw.trim();
  switch (valueType) {
    case "BOOLEAN":
      if (t === "true" || t === "false") return t === "true";
      throw new Error("Enter true or false.");
    case "INTEGER":
      if (/^-?\d+$/.test(t)) return Number(t);
      throw new Error("Enter a whole number.");
    case "DECIMAL":
      if (t !== "" && Number.isFinite(Number(t))) return Number(t);
      throw new Error("Enter a number.");
    case "STRUCTURED":
    case "STRING_SET":
    case "CIDR_SET":
      try {
        return JSON.parse(t);
      } catch {
        throw new Error("Enter valid JSON.");
      }
    default:
      if (t === "") throw new Error("Enter a value.");
      return t;
  }
}

/** The plan in force per flag scope: newest version wins. */
export function latestPlans(plans: ReleasePlan[]): Map<string, ReleasePlan> {
  const out = new Map<string, ReleasePlan>();
  for (const p of plans) {
    const k = scopeKey(p.flag_key, p.environment, p.tenant_id);
    const cur = out.get(k);
    if (!cur || p.version > cur.version) out.set(k, p);
  }
  return out;
}

export function scopeKey(key: string, environment: string, tenant: string | null | undefined): string {
  return `${key}|${environment}|${tenant ?? "*"}`;
}

/** Active kill switches per flag scope. */
export function activeKills(kills: KillSwitch[], now: number): Map<string, KillSwitch> {
  const out = new Map<string, KillSwitch>();
  for (const k of kills) {
    if (k.expired_at || Date.parse(k.expires_at) <= now) continue;
    out.set(scopeKey(k.flag_key, k.environment, k.tenant_id), k);
  }
  return out;
}

export type FlagState = { label: string; tone: Tone; detail: string };

/** What a flag is actually doing, a kill switch and retirement included. */
export function flagState(f: FeatureFlag, kill: KillSwitch | undefined, retired: FlagRetirement | undefined): FlagState {
  if (retired && !retired.reusable)
    return { label: "Retired", tone: "neutral", detail: `Pinned ${retired.final_enabled ? "on" : "off"} at ${retired.final_rollout}% until its removal is verified.` };
  if (kill)
    return {
      label: kill.safe_behavior === "DISABLE" ? "Killed (off)" : "Killed (0%)",
      tone: "danger",
      detail: `Kill switch until ${kill.expires_at}: ${kill.reason}`,
    };
  if (!f.enabled) return { label: "Off", tone: "neutral", detail: "Switched off at this scope." };
  if (f.rollout_percentage >= 100) return { label: "On", tone: "success", detail: "On for everyone at this scope." };
  return { label: `On · ${f.rollout_percentage}%`, tone: "info", detail: `On for ${f.rollout_percentage}% of subjects at this scope.` };
}

export function matches(needle: string | undefined, ...hay: (string | null | undefined)[]): boolean {
  const n = (needle ?? "").trim().toLowerCase();
  if (!n) return true;
  return hay.some((h) => (h ?? "").toLowerCase().includes(n));
}

export function page<T>(rows: T[], q: Query): { rows: T[]; page: number; total: number } {
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const p = Math.min(Math.max(1, Number(q.page) || 1), pages);
  return { rows: rows.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE), page: p, total };
}

export type Kpis = {
  published: number | null;
  draft: number | null;
  awaiting: number | null;
  approved: number | null;
  emergencyActive: number | null;
  retrospectives: number | null;
  overdue: number | null;
  kills: number | null;
  drift: number | null;
};

export function kpisOf(s: Summary | null): Kpis {
  if (!s) return { published: null, draft: null, awaiting: null, approved: null, emergencyActive: null, retrospectives: null, overdue: null, kills: null, drift: null };
  const c = s.changes_by_status;
  const e = s.emergency_by_status;
  return {
    published: s.definitions_published,
    draft: s.definitions_draft,
    awaiting: (c.PROPOSED ?? 0) + (c.VALIDATED ?? 0),
    approved: c.APPROVED ?? 0,
    emergencyActive: (e.ACTIVE ?? 0) + (e.OPEN ?? 0),
    retrospectives: (e.EXPIRED ?? 0) + (e.RETROSPECTIVE_PENDING ?? 0) + (e.REVERTED ?? 0),
    overdue: s.retrospectives_overdue,
    kills: s.kill_switches_active,
    drift: s.drift_open,
  };
}

/** Pipeline stages of the change lifecycle, counted from the summary. */
export function pipelineOf(s: Summary | null): { label: string; value: number | null; status: string; caption: string }[] {
  const c = s?.changes_by_status;
  const n = (...k: string[]) => (c ? k.reduce((a, x) => a + (c[x] ?? 0), 0) : null);
  return [
    { label: "Proposed", value: n("PROPOSED", "VALIDATED"), status: "PROPOSED", caption: "awaiting a decision" },
    { label: "Approved", value: n("APPROVED", "SCHEDULED"), status: "APPROVED", caption: "ready to activate" },
    { label: "Applying", value: n("APPLYING"), status: "APPLYING", caption: "runtimes catching up" },
    { label: "Verified", value: n("VERIFIED"), status: "VERIFIED", caption: "in force" },
    { label: "Rolled back", value: n("ROLLED_BACK"), status: "ROLLED_BACK", caption: "restored" },
  ];
}

/** INV-07 precedence, most specific first, with what is set at each layer. */
export function precedenceOf(s: Summary | null, tenantValues: number | null, globalValues: number | null) {
  const o = s?.overrides_by_layer;
  return [
    { title: "User preference", caption: "one person's own choice (S0/S1 keys only)", count: o ? (o.USER_PREFERENCE ?? 0) : null },
    { title: "Org unit", caption: "a team or department", count: o ? (o.ORG_UNIT ?? 0) : null },
    { title: "Tenant", caption: "your organisation", count: tenantValues },
    { title: "Service", caption: "one workload, every tenant", count: o ? (o.SERVICE ?? 0) : null },
    { title: "Environment", caption: "the default everyone gets", count: globalValues },
  ];
}

export function definitionKind(d: Pick<Definition, "flag_class">): "flag" | "setting" {
  return d.flag_class ? "flag" : "setting";
}

/** ISO time `minutes` from `now`. */
export function inMinutes(now: number, minutes: number): string {
  return new Date(now + minutes * 60_000).toISOString();
}
