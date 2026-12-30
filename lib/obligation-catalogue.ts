// Pure helpers of the Obligation Catalogue page (/admin/obligations/catalogue):
// filtering the two registers, reading an escalation schedule in words, and
// turning the schedule editor's rows into the milestones obligations-svc
// takes. The milestone checks repeat domain.ValidMilestone so a person hears
// what is wrong before anything is sent; the service checks again.

import type { EscalationPolicy, MilestoneSpec, ObligationDefinition } from "@/lib/api/obligations";

const DAY = 86_400;
const HOUR = 3_600;

/** "3 days before due", "1 day after due", "at the due time", "6 hours before due". */
export function offsetLabel(seconds: number): string {
  if (seconds === 0) return "at the due time";
  const abs = Math.abs(seconds);
  const side = seconds < 0 ? "before due" : "after due";
  if (abs % DAY === 0) {
    const d = abs / DAY;
    return `${d} day${d === 1 ? "" : "s"} ${side}`;
  }
  if (abs % HOUR === 0) {
    const h = abs / HOUR;
    return `${h} hour${h === 1 ? "" : "s"} ${side}`;
  }
  const m = Math.round(abs / 60);
  return `${m} minute${m === 1 ? "" : "s"} ${side}`;
}

/** What one milestone does, in words. */
export function milestoneAction(m: MilestoneSpec, nameOf: (id: string) => string = (id) => id): string {
  const params = m.params ?? {};
  switch (m.action) {
    case "MARK_DUE_SOON":
      return "Mark the clock due soon";
    case "RAISE_PRIORITY":
      return `Raise the priority to ${String(params.priority ?? "?")}`;
    case "ADD_OWNER":
      return `Add ${params.owner ? nameOf(String(params.owner)) : "an owner"} as an owner`;
    case "OPEN_CASE":
      return "Open an exception case";
    case "NOTIFY":
      return "Notify the owners";
    case "REQUIRE_APPROVAL":
      return "Require an approval to continue";
    default:
      return m.action.replace(/_/g, " ").toLowerCase();
  }
}

/** The schedule in time order (earliest first). */
export function sortedMilestones(ms: MilestoneSpec[] | null | undefined): MilestoneSpec[] {
  return [...(ms ?? [])].sort((a, b) => a.offset_seconds - b.offset_seconds);
}

/** One line for the register: "3 steps · first 3 days before due". */
export function scheduleSummary(ms: MilestoneSpec[] | null | undefined): string {
  const s = sortedMilestones(ms);
  if (s.length === 0) return "No steps";
  return `${s.length} step${s.length === 1 ? "" : "s"} · first ${offsetLabel(s[0].offset_seconds)}`;
}

/** The milestone check obligations-svc runs (domain.ValidMilestone), in words; "" when valid. */
export function milestoneProblem(m: MilestoneSpec): string {
  const params = m.params ?? {};
  if (m.kind !== "WARNING" && m.kind !== "ESCALATION") return "Each step is a warning or an escalation.";
  if (!["MARK_DUE_SOON", "RAISE_PRIORITY", "ADD_OWNER", "OPEN_CASE", "NOTIFY", "REQUIRE_APPROVAL"].includes(m.action)) return "Pick what each step does.";
  if (m.action === "MARK_DUE_SOON" && m.kind !== "WARNING") return "“Mark due soon” is a warning step, not an escalation.";
  if (m.action === "MARK_DUE_SOON" && m.offset_seconds >= 0) return "“Mark due soon” must happen before the due time.";
  if (Math.abs(m.offset_seconds) > 366 * DAY) return "A step must fall within a year of the due time.";
  if (m.action === "ADD_OWNER" && !params.owner) return "“Add an owner” needs the person to add.";
  if (m.action === "RAISE_PRIORITY" && params.priority !== "HIGH" && params.priority !== "CRITICAL") return "“Raise the priority” needs HIGH or CRITICAL.";
  return "";
}

/** One row of the schedule editor, as the form posts it. */
export type MilestoneRow = { kind: string; amount: string; unit: string; side: string; action: string; param: string };

/**
 * The editor's rows → milestones. Amount + unit (days/hours) + side
 * (before/after) give offset_seconds; the one param box is the owner for
 * ADD_OWNER and the priority for RAISE_PRIORITY. Blank rows are skipped.
 */
export function milestonesFromRows(rows: MilestoneRow[]): { ok: true; milestones: MilestoneSpec[] } | { ok: false; error: string } {
  const out: MilestoneSpec[] = [];
  for (const [i, r] of rows.entries()) {
    if (!r.action && !r.amount.trim()) continue;
    const n = Number(r.amount.trim() || "0");
    if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return { ok: false, error: `Step ${i + 1}: the time must be a whole number.` };
    const seconds = n * (r.unit === "hours" ? HOUR : DAY) * (r.side === "before" ? -1 : 1);
    const m: MilestoneSpec = { kind: r.kind, offset_seconds: seconds, action: r.action };
    if (r.action === "ADD_OWNER") m.params = { owner: r.param.trim() };
    if (r.action === "RAISE_PRIORITY") m.params = { priority: r.param.trim() };
    const why = milestoneProblem(m);
    if (why) return { ok: false, error: `Step ${i + 1}: ${why}` };
    out.push(m);
  }
  if (out.length === 0) return { ok: false, error: "Add at least one step." };
  if (out.length > 20) return { ok: false, error: "A policy holds at most 20 steps." };
  return { ok: true, milestones: out };
}

/** A milestone back into an editor row (for “New version” of a policy). */
export function rowFromMilestone(m: MilestoneSpec): MilestoneRow {
  const abs = Math.abs(m.offset_seconds);
  const days = abs % DAY === 0;
  const params = m.params ?? {};
  return {
    kind: m.kind,
    amount: String(days ? abs / DAY : Math.round(abs / HOUR)),
    unit: days ? "days" : "hours",
    side: m.offset_seconds < 0 ? "before" : "after",
    action: m.action,
    param: String(params.owner ?? params.priority ?? ""),
  };
}

export type StatusFilter = "active" | "retired" | "all";

export function statusFilterOf(v: string | undefined): StatusFilter {
  return v === "retired" || v === "all" ? v : "active";
}

function matches(q: string | undefined, ...fields: (string | null | undefined)[]): boolean {
  const needle = (q ?? "").trim().toLowerCase();
  if (!needle) return true;
  return fields.some((f) => (f ?? "").toLowerCase().includes(needle));
}

function inStatus(status: string, f: StatusFilter): boolean {
  return f === "all" || (f === "active" ? status === "ACTIVE" : status !== "ACTIVE");
}

/** Definitions matching the search (code, type, source, function, description) and status, code order. */
export function filterDefinitions(defs: ObligationDefinition[], q: string | undefined, status: StatusFilter): ObligationDefinition[] {
  return defs
    .filter((d) => inStatus(d.definition_status, status))
    .filter((d) =>
      matches(q, d.definition_code, d.current?.obligation_type, d.current?.source_reference, d.current?.obligation_source_id, d.current?.responsible_function, d.current?.description),
    )
    .sort((a, b) => a.definition_code.localeCompare(b.definition_code));
}

/** Policy versions matching the search (code, step actions) and status; code, then newest version first. */
export function filterPolicies(ps: EscalationPolicy[], q: string | undefined, status: StatusFilter): EscalationPolicy[] {
  return ps
    .filter((p) => inStatus(p.status, status))
    .filter((p) => matches(q, p.policy_code, ...(p.milestones ?? []).map((m) => m.action)))
    .sort((a, b) => a.policy_code.localeCompare(b.policy_code) || b.version - a.version);
}

/** The policy versions an obligation clock may use now: ACTIVE ones, code order. */
export function activePolicies(ps: EscalationPolicy[]): EscalationPolicy[] {
  return ps.filter((p) => p.status === "ACTIVE").sort((a, b) => a.policy_code.localeCompare(b.policy_code) || b.version - a.version);
}

/** Counts for the KPI row. */
export function catalogueCounts(defs: ObligationDefinition[], ps: EscalationPolicy[]) {
  const active = defs.filter((d) => d.definition_status === "ACTIVE");
  return {
    definitionsActive: active.length,
    definitionsRetired: defs.length - active.length,
    jurisdictions: new Set(active.map((d) => d.current?.jurisdiction_id).filter(Boolean)).size,
    policiesActive: ps.filter((p) => p.status === "ACTIVE").length,
    policyCodes: new Set(ps.filter((p) => p.status === "ACTIVE").map((p) => p.policy_code)).size,
  };
}
