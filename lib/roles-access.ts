// Organization & Access → Roles & Access: the pure model behind the page.
//
// Everything on the page is computed here from live reads, so every figure can
// be tested and every figure is counted from the rows its link opens:
//
//   roles        access-control-svc role definitions (the governed catalogue),
//                plus authorization-svc roles that were never authored there
//                (platform roles, read-only on this page)
//   permissions  the bundles attached to each role, and the permission
//                taxonomy (risk tier, description, protected flag)
//   assignments  authorization-svc's live grants (who holds which role where)
//   duties       authorization-svc's SoD rules + exceptions, and its ABAC
//                conditions (deny-only)
//   reviews      access-control-svc's open access-review campaigns and items
//
// Plain-language rules, shown to the reader in the page's tooltips:
//
//   risk level        the highest risk tier among a role's permissions
//   privileged        a live grant of a High or Critical role
//   SoD alert         a duty pair (e.g. create payment + release payment) that
//                     somebody holds both halves of, with no approved exception
//   posture           excess privilege = holder no longer active, or holds a
//                     conflicting pair; review required = privileged with no
//                     end date, or waiting in an access review; else aligned
//   reviews due       undecided review items whose campaign is due within
//                     SOON_DAYS days (or already overdue)

export const BASE = "/admin/access-control";
export const PAGE_SIZE = 10;
export const SOON_DAYS = 14;
const DAY = 86_400_000;

// ── URL state ────────────────────────────────────────────────────────────────

export type Query = Partial<
  Record<"tab" | "q" | "entity" | "risk" | "state" | "type" | "posture" | "role" | "page" | "id" | "pane", string>
>;

export const TABS = [
  { key: "roles", label: "Role catalog" },
  { key: "matrix", label: "Permission matrix" },
  { key: "assignments", label: "User assignments" },
  { key: "privileged", label: "Privileged access" },
  { key: "reviews", label: "Access reviews" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

export const PANES = [
  { key: "overview", label: "Overview" },
  { key: "permissions", label: "Permissions" },
  { key: "assignments", label: "Assignments" },
  { key: "audit", label: "Audit" },
] as const;
export type PaneKey = (typeof PANES)[number]["key"];

/**
 * Why a figure could not be shown. Only a 403 is the reader's role; a timeout,
 * an outage or any other failure is "unavailable", so a slow service is never
 * reported as a missing grant.
 */
export type Unread = "denied" | "unavailable";

type ReadOutcome = { ok: true } | { ok: false; error: { status?: number } };

/** The cause per KPI figure; null where the figure was read. */
export type Causes = { roles: Unread | null; assignments: Unread | null; sod: Unread | null; reviews: Unread | null };

/** The status word and helper a KPI card shows in place of a figure it could not read. */
export function unreadWords(cause: Unread | null): { word: string; helper: string } {
  return cause === "denied"
    ? { word: "Not visible", helper: "your role cannot read this" }
    : { word: "Could not be read", helper: "see “Partial data” above" };
}

export function unreadOf(r: ReadOutcome): Unread | null {
  if (r.ok) return null;
  return r.error.status === 403 ? "denied" : "unavailable";
}

/** The figure needs every read; one that did not answer wins over a refusal. */
export function unreadOfAll(...reads: ReadOutcome[]): Unread | null {
  const causes = reads.map(unreadOf).filter((c): c is Unread => c !== null);
  if (causes.length === 0) return null;
  return causes.includes("unavailable") ? "unavailable" : "denied";
}

export function tabOf(q: Query): TabKey {
  return (TABS.find((t) => t.key === q.tab)?.key ?? "roles") as TabKey;
}

export function paneOf(q: Query): PaneKey {
  return (PANES.find((p) => p.key === q.pane)?.key ?? "overview") as PaneKey;
}

export function pageOf(q: Query): number {
  const n = Math.floor(Number(q.page));
  return Number.isFinite(n) && n > 1 ? n : 1;
}

/** A link to this page with `patch` applied; defaults and empty values drop out of the URL. */
export function href(q: Query, patch: Query = {}): string {
  const merged: Record<string, string | undefined> = { ...q, ...patch };
  if (merged.tab === "roles") merged.tab = undefined;
  if (merged.pane === "overview") merged.pane = undefined;
  if (merged.page === "1") merged.page = undefined;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `${BASE}?${s}` : BASE;
}

/** The filters (not the tab, page or selection) — what "Clear" removes. */
export const FILTER_KEYS = ["q", "entity", "risk", "state", "type", "posture", "role"] as const;

export function isFiltered(q: Query): boolean {
  return FILTER_KEYS.some((k) => !!q[k]);
}

/** Filters set inside the "Filters" popover (the three selects show their own value). */
export function extraFilterCount(q: Query): number {
  return (["type", "posture", "role"] as const).filter((k) => !!q[k]).length;
}

// ── inputs ───────────────────────────────────────────────────────────────────

export type Tier = "STANDARD" | "HIGH" | "CRITICAL";

export type Perm = { action: string; risk: Tier; description: string; protected: boolean };

export type Bundle = {
  id: string;
  code: string;
  actions: string[];
  active: boolean;
  /** Managed by a ZoikoSuite role template: changes only by a template upgrade. */
  template: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  updatedBy: string | null;
};

export type Role = {
  id: string;
  code: string;
  name: string;
  /** TENANT or LEGAL_ENTITY. */
  scope: string;
  active: boolean;
  /** catalog = authored here (access-control-svc); platform = only in authorization-svc. */
  source: "catalog" | "platform";
  templateCode: string | null;
  templateVersion: number | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
  /** record_version: sent back as If-Match on a change. */
  version: number;
  bundles: Bundle[];
  /**
   * False when the permission sets were not read: a platform role nobody holds
   * and nobody has opened. Its risk shows "—" rather than a false "grants
   * nothing" (each read is an authorization decision, so they are read only
   * when needed). Absent means read.
   */
  bundlesRead?: boolean;
};

export type Assignment = {
  id: string;
  principal: string;
  roleId: string;
  entity: string | null;
  from: string;
  to: string | null;
  /** APPROVED, PENDING_APPROVAL, REJECTED, EXPIRED. */
  approval: string;
  suspended: boolean;
  /** The holder's standing in identity (ACTIVE, SUSPENDED, DISABLED…), when known. */
  principalStatus: string | null;
  lastUsed: string | null;
  assignedBy: string | null;
  approvedBy: string | null;
  createdAt: string;
};

export type SodRule = { id: string; domain: string; a: string; b: string; type: string; active: boolean };

export type SodException = { rule: string; principal: string; status: string; from: string; expires: string };

/** An ABAC rule: a condition that can take an action away (never add one). */
export type Condition = { code: string; action: string; effect: string; attribute: string; operator: string; value: string | null };

export type Campaign = {
  id: string;
  name: string;
  type: string;
  entity: string;
  reviewer: string;
  dueAt: string;
  status: string;
  createdAt: string;
  items: ReviewItem[];
};

export type ReviewItem = {
  id: string;
  campaignId: string;
  assignmentId: string;
  principal: string;
  roleId: string;
  roleCode: string;
  entity: string | null;
  risk: string;
  flags: string[];
  reviewer: string;
  /** OPEN, ESCALATED, DECIDED, EXPIRED. */
  status: string;
  decision: string | null;
  reason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
};

export type Input = {
  roles: Role[];
  perms: Perm[];
  assignments: Assignment[];
  sodRules: SodRule[];
  sodExceptions: SodException[];
  conditions: Condition[];
  campaigns: Campaign[];
};

export type Names = {
  person: (id: string | null | undefined) => string;
  entity: (id: string | null | undefined) => string;
};

// ── words ────────────────────────────────────────────────────────────────────

const VERBS = new Set([
  "APPROVE", "ISSUE", "CREATE", "MANAGE", "VIEW", "READ", "LIST", "CLOSE", "SIGN", "POST", "RELEASE", "EXECUTE",
  "ADMINISTER", "EDIT", "SUBMIT", "REVIEW", "REJECT", "RETURN", "FILE", "REOPEN", "REVERSE", "EXPORT", "GRANT",
  "REVOKE", "PREPARE", "MATCH", "PASS", "RUN", "START", "REQUEST", "DECIDE", "UPDATE", "DELETE", "RESOLVE", "PUBLISH",
]);
const UPPER_WORDS = new Set(["iam", "sod", "abac", "po", "gl", "ap", "ar", "hr", "jit", "kyc", "vat", "gst", "api"]);

function word(w: string): string {
  return UPPER_WORDS.has(w.toLowerCase()) ? w.toUpperCase() : w.toLowerCase();
}
function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/**
 * A permission code in words: "payment.release" → "Release payment",
 * "supplier.bank_details.edit" → "Edit supplier bank details",
 * "INVOICE_APPROVE" → "Approve invoice".
 */
export function actionLabel(action: string): string {
  if (action.includes(".")) {
    const parts = action.split(".");
    const verb = parts.pop() ?? "";
    const noun = parts.join(" ").split(/[_\s]+/).map(word).join(" ");
    return cap(`${verb.replace(/_/g, " ")} ${noun}`.trim());
  }
  const words = action.split("_").filter(Boolean);
  const last = words[words.length - 1] ?? "";
  if (words.length > 1 && VERBS.has(last.toUpperCase())) {
    return cap([last.toLowerCase(), ...words.slice(0, -1).map(word)].join(" "));
  }
  return cap(words.map(word).join(" "));
}

/** The pair in a duty rule, as one phrase: "Create payment + release payment". */
export function pairLabel(a: string, b: string): string {
  const second = actionLabel(b);
  return `${actionLabel(a)} + ${second[0]?.toLowerCase() ?? ""}${second.slice(1)}`;
}

const CATEGORY_BY_PREFIX: [RegExp, string][] = [
  [/^(payment|supplier|supplier_invoice|customer_invoice|invoice|journal|period|ledger|ap|ar|bank|treasury|finance|expense|budget|fx|reconciliation|accounting)\b|^(PAYMENT|INVOICE|JOURNAL|PERIOD|LEDGER|BANK|TREASURY|EXPENSE|BUDGET|RECONCILIATION|ACCOUNTING|FX)_/, "Finance"],
  [/^(tax_return|tax|vat|gst)\b|^(TAX|VAT|GST)_/, "Tax"],
  [/^(payroll|pay_run)\b|^PAYROLL_/, "Payroll"],
  [/^(employee|hr|leave|benefit|compensation|workforce)\b|^(EMPLOYEE|HR|LEAVE|BENEFIT|COMPENSATION)_/, "Workforce"],
  [/^(po|purchase|purchase_order|requisition|procurement|vendor)\b|^(PO|PURCHASE|REQUISITION|PROCUREMENT|VENDOR)_/, "Procurement"],
  [/^(contract|legal_matter|legal|clause|resolution|board)\b|^(CONTRACT|LEGAL|CLAUSE|RESOLUTION|BOARD)_/, "Legal"],
  [/^(workpaper|audit_evidence|audit|evidence)\b|^(WORKPAPER|AUDIT|EVIDENCE)_/, "Assurance"],
  [/^(policy|control|obligation|governance|risk|compliance|sod|delegation)\b|^(POLICY|CONTROL|OBLIGATION|GOVERNANCE|RISK|COMPLIANCE|SOD|DELEGATION)_/, "Governance"],
  [/^(iam|privileged_session|support|platform|tenant|secret|key|kill_switch|role|abac)\b|^(IAM|ROLE|PLATFORM|TENANT|SECRET|KEY|ABAC|BREAK)_/, "Platform"],
];

/** A role's business area, from what most of its permissions are about. */
export function categoryOf(actions: string[]): string {
  if (actions.length === 0) return "No permissions";
  const tally = new Map<string, number>();
  for (const a of actions) {
    const hit = CATEGORY_BY_PREFIX.find(([re]) => re.test(a))?.[1] ?? "General";
    tally.set(hit, (tally.get(hit) ?? 0) + 1);
  }
  return [...tally.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0][0];
}

/** A domain code in words: "TREASURY" → "Treasury", "GL" stays "GL". */
export function domainLabel(code: string): string {
  if (!code) return "General";
  if (code.length <= 3) return code.toUpperCase();
  return code
    .split(/[_\s]+/)
    .map((w) => cap(w.toLowerCase()))
    .join(" ");
}

// ── risk ─────────────────────────────────────────────────────────────────────

export type Risk = "critical" | "high" | "standard" | "none";

export const RISK_LABEL: Record<Risk, string> = { critical: "Critical", high: "High", standard: "Standard", none: "—" };
export const RISK_HINT: Record<Risk, string> = {
  critical: "At least one permission is Critical (e.g. release payment). Granting it needs a security approver.",
  high: "At least one permission is High risk. Granting it needs an independent approver.",
  standard: "Every permission is Standard risk.",
  none: "The role has no active permissions, so it grants nothing.",
};
const RANK: Record<Risk, number> = { none: 0, standard: 1, high: 2, critical: 3 };

function tierRisk(t: string | undefined): Risk {
  return t === "CRITICAL" ? "critical" : t === "HIGH" ? "high" : "standard";
}

export function riskOf(actions: string[], perms: Map<string, Perm>): Risk {
  if (actions.length === 0) return "none";
  let best: Risk = "standard";
  for (const a of actions) {
    const r = tierRisk(perms.get(a)?.risk);
    if (RANK[r] > RANK[best]) best = r;
  }
  return best;
}

export function isPrivileged(risk: Risk): boolean {
  return risk === "high" || risk === "critical";
}

/** Who must approve when someone asks for this role (access-control-svc's approval policy). */
export function approvalModel(risk: Risk): string {
  if (risk === "critical") return "Security approver";
  if (risk === "high") return "Independent approver";
  return "Granted on request";
}

// ── duty (SoD) severity ──────────────────────────────────────────────────────

export type Severity = "critical" | "high" | "medium";
export const SEVERITY_LABEL: Record<Severity, string> = { critical: "Critical", high: "High", medium: "Medium" };

export function severityOf(type: string): Severity {
  const t = type.toUpperCase();
  if (t.includes("CRITICAL")) return "critical";
  if (t.includes("HIGH") || t === "OWN_OBJECT_FORBIDDEN") return "high";
  return "medium";
}

// ── model ────────────────────────────────────────────────────────────────────

export type RoleState = "active" | "review" | "sod" | "empty" | "retired";
export const ROLE_STATE_LABEL: Record<RoleState, string> = {
  active: "Active",
  review: "Review due",
  sod: "SoD warning",
  empty: "No permissions",
  retired: "Retired",
};
export const ROLE_STATE_HINT: Record<RoleState, string> = {
  active: "In use and clean: no open review, no duty conflict.",
  review: "Somebody holding this role is waiting in an access review.",
  sod: "This role supplies one half of a duty pair that somebody holds both halves of (or holds both itself).",
  empty: "Active, but no permission set is attached, so it grants nothing yet.",
  retired: "Retired: it grants nothing. Holders keep their assignment, so reactivating restores their access.",
};

export type RoleType = "System" | "Protected" | "Platform" | "Custom";
export const ROLE_TYPE_HINT: Record<RoleType, string> = {
  System: "Created from a ZoikoSuite role template. Its permissions change only by a template upgrade.",
  Protected: "Includes a protected platform action. Treat every grant as privileged.",
  Platform: "Defined directly in the authorization service, not authored on this page. Read-only here.",
  Custom: "Defined by your organisation on this page.",
};

export type RoleView = Role & {
  actions: string[];
  risk: Risk;
  type: RoleType;
  category: string;
  /** Distinct people holding it now. */
  holders: number;
  /** Live grants. */
  live: Assignment[];
  /** Legal entities of the live grants. */
  entities: string[];
  state: RoleState;
  lastUpdated: string;
  /** Undecided review items on this role. */
  openReviews: number;
  /** Duty rules this role is involved in a breach of. */
  sodRules: string[];
};

export type AssignmentState = "active" | "scheduled" | "ending" | "pending" | "refused" | "suspended" | "inactive";
export const ASSIGNMENT_STATE_LABEL: Record<AssignmentState, string> = {
  active: "Active",
  scheduled: "Starts later",
  ending: "Ending soon",
  pending: "Awaiting approval",
  refused: "Not approved",
  suspended: "Suspended",
  inactive: "Holder inactive",
};
export const ASSIGNMENT_STATE_HINT: Record<AssignmentState, string> = {
  active: "In force now.",
  scheduled: "Approved, but its start date has not come yet.",
  ending: `In force, and ends within ${SOON_DAYS} days.`,
  pending: "Privileged: grants nothing until an independent approver accepts it.",
  refused: "The approval request was rejected or ran out of time, so it grants nothing.",
  suspended: "On hold: grants nothing until someone other than the holder resumes it.",
  inactive: "The person is suspended or disabled in identity but still holds this grant.",
};

export type Posture = "aligned" | "review" | "excess";
export const POSTURE_LABEL: Record<Posture, string> = { aligned: "Policy-aligned", review: "Review required", excess: "Excess privilege" };
export const POSTURE_HINT: Record<Posture, string> = {
  aligned: "Live grants with nothing to look at.",
  review: "Privileged (High or Critical) with no end date, or waiting in an access review.",
  excess: "The holder is no longer active, or the grant completes a conflicting duty pair with no approved exception.",
};

export type AssignmentView = Assignment & {
  role: RoleView | undefined;
  state: AssignmentState;
  live: boolean;
  privileged: boolean;
  posture: Posture | null;
  /** Why the posture is what it is, in words. */
  why: string;
};

export type Conflict = {
  rule: SodRule;
  label: string;
  domain: string;
  severity: Severity;
  /** People holding both halves with no approved exception. */
  people: string[];
  /** People holding both halves under an approved exception. */
  covered: number;
};

export type ReviewView = ReviewItem & { campaign: Campaign; overdue: boolean; dueSoon: boolean; role: RoleView | undefined };

export type Certification = {
  /** Decided share of all items in open campaigns; null when no campaign is running. */
  certifiedPct: number | null;
  decided: number;
  total: number;
  awaiting: number;
  pastDue: number;
  /** The earliest due date of an open campaign that still has undecided items. */
  nextDue: string | null;
  nextOverdue: boolean;
  campaigns: number;
};

export type Model = {
  now: number;
  perms: Map<string, Perm>;
  roles: RoleView[];
  byRole: Map<string, RoleView>;
  assignments: AssignmentView[];
  conflicts: Conflict[];
  /** Duty rules watched (active). */
  rulesWatched: number;
  conditionsByAction: Map<string, Condition[]>;
  partnersByAction: Map<string, { partner: string; rule: SodRule }[]>;
  reviews: ReviewView[];
  certification: Certification;
  posture: Record<Posture, number> & { total: number };
};

const INACTIVE = new Set(["SUSPENDED", "DISABLED", "TERMINATED", "DEACTIVATED", "LOCKED", "OFFBOARDED", "DELETED", "INACTIVE"]);

function ms(v: string | null | undefined): number | null {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
}

function liveNow(a: Assignment, now: number): boolean {
  if ((a.approval || "APPROVED") !== "APPROVED" || a.suspended) return false;
  const from = ms(a.from) ?? 0;
  const to = ms(a.to);
  return from <= now && (to === null || to > now);
}

export function buildModel(input: Input, now: number): Model {
  const perms = new Map(input.perms.map((p) => [p.action, p] as const));
  const conditionsByAction = new Map<string, Condition[]>();
  for (const c of input.conditions) conditionsByAction.set(c.action, [...(conditionsByAction.get(c.action) ?? []), c]);

  // Roles: actions, risk, type, category.
  const base = input.roles.map((r) => {
    const actions = [...new Set(r.bundles.filter((b) => b.active).flatMap((b) => b.actions))].sort();
    const risk = riskOf(actions, perms);
    const type: RoleType = actions.some((a) => perms.get(a)?.protected)
      ? "Protected"
      : r.templateCode
        ? "System"
        : r.source === "platform"
          ? "Platform"
          : "Custom";
    return { r, actions, risk, type };
  });
  const roleActions = new Map(base.map((b) => [b.r.id, b.actions] as const));
  const roleActive = new Map(base.map((b) => [b.r.id, b.r.active] as const));

  // Live grants per person, and the actions those give them.
  const live = input.assignments.filter((a) => liveNow(a, now) && roleActive.get(a.roleId) !== false);
  const actionsOf = new Map<string, Set<string>>();
  for (const a of live) {
    const set = actionsOf.get(a.principal) ?? new Set<string>();
    for (const x of roleActions.get(a.roleId) ?? []) set.add(x);
    actionsOf.set(a.principal, set);
  }

  // Duty conflicts: a person holding both halves of an active pair.
  const rules = input.sodRules.filter((r) => r.active);
  const partnersByAction = new Map<string, { partner: string; rule: SodRule }[]>();
  for (const r of rules) {
    if (r.a === r.b) continue;
    partnersByAction.set(r.a, [...(partnersByAction.get(r.a) ?? []), { partner: r.b, rule: r }]);
    partnersByAction.set(r.b, [...(partnersByAction.get(r.b) ?? []), { partner: r.a, rule: r }]);
  }
  const excepted = new Set(
    input.sodExceptions
      .filter((e) => e.status === "APPROVED" && (ms(e.expires) ?? 0) > now && (ms(e.from) ?? 0) <= now)
      .map((e) => `${e.rule}|${e.principal}`),
  );
  const conflicts: Conflict[] = [];
  /** "principal|rule" for every uncovered breach. */
  const breached = new Set<string>();
  for (const r of rules) {
    if (r.a === r.b) continue;
    const people: string[] = [];
    let covered = 0;
    for (const [p, set] of actionsOf) {
      if (!set.has(r.a) || !set.has(r.b)) continue;
      if (excepted.has(`${r.id}|${p}`)) covered++;
      else {
        people.push(p);
        breached.add(`${p}|${r.id}`);
      }
    }
    if (people.length > 0 || covered > 0) {
      conflicts.push({ rule: r, label: pairLabel(r.a, r.b), domain: domainLabel(r.domain), severity: severityOf(r.type), people, covered });
    }
  }
  const SEV: Record<Severity, number> = { critical: 0, high: 1, medium: 2 };
  conflicts.sort((x, y) => (y.people.length > 0 ? 1 : 0) - (x.people.length > 0 ? 1 : 0) || SEV[x.severity] - SEV[y.severity] || y.people.length - x.people.length || x.label.localeCompare(y.label));

  // Reviews.
  const openItemsByAssignment = new Set<string>();
  const openReviewsByRole = new Map<string, number>();
  const reviewItems: (ReviewItem & { campaign: Campaign })[] = [];
  for (const c of input.campaigns) {
    if (c.status !== "OPEN") continue;
    for (const it of c.items) {
      reviewItems.push({ ...it, campaign: c });
      if (it.status === "OPEN" || it.status === "ESCALATED") {
        openItemsByAssignment.add(it.assignmentId);
        openReviewsByRole.set(it.roleId, (openReviewsByRole.get(it.roleId) ?? 0) + 1);
      }
    }
  }

  // Role views.
  const roles: RoleView[] = base.map(({ r, actions, risk, type }) => {
    const mine = live.filter((a) => a.roleId === r.id);
    const sodRules = rules
      .filter((rule) => rule.a !== rule.b && (actions.includes(rule.a) || actions.includes(rule.b)))
      .filter(
        (rule) =>
          (actions.includes(rule.a) && actions.includes(rule.b)) ||
          mine.some((a) => breached.has(`${a.principal}|${rule.id}`)),
      )
      .map((rule) => rule.id);
    const openReviews = openReviewsByRole.get(r.id) ?? 0;
    const state: RoleState = !r.active
      ? "retired"
      : sodRules.length > 0
        ? "sod"
        : openReviews > 0
          ? "review"
          : actions.length === 0 && r.bundlesRead !== false
            ? "empty"
            : "active";
    const stamps = [r.updatedAt, ...r.bundles.map((b) => b.updatedAt)].filter(Boolean).sort();
    return {
      ...r,
      actions,
      risk,
      type,
      category: r.bundlesRead === false ? "Platform" : categoryOf(actions),
      holders: new Set(mine.map((a) => a.principal)).size,
      live: mine,
      entities: [...new Set(mine.map((a) => a.entity).filter((e): e is string => !!e))],
      state,
      lastUpdated: stamps[stamps.length - 1] ?? r.updatedAt,
      openReviews,
      sodRules,
    };
  });
  const byRole = new Map(roles.map((r) => [r.id, r] as const));

  // Assignment views.
  const assignments: AssignmentView[] = input.assignments.map((a) => {
    const role = byRole.get(a.roleId);
    const isLive = liveNow(a, now) && role?.active !== false;
    const inactiveHolder = !!a.principalStatus && INACTIVE.has(a.principalStatus.toUpperCase());
    const to = ms(a.to);
    const state: AssignmentState =
      (a.approval || "APPROVED") === "PENDING_APPROVAL"
        ? "pending"
        : (a.approval || "APPROVED") !== "APPROVED"
          ? "refused"
          : a.suspended
            ? "suspended"
            : (ms(a.from) ?? 0) > now
              ? "scheduled"
              : inactiveHolder
                ? "inactive"
                : to !== null && to - now <= SOON_DAYS * DAY
                  ? "ending"
                  : "active";
    const privileged = !!role && isPrivileged(role.risk);
    let posture: Posture | null = null;
    let why = "";
    if (isLive) {
      const roleActs = new Set(role?.actions ?? []);
      const breach = rules.find((r) => (roleActs.has(r.a) || roleActs.has(r.b)) && breached.has(`${a.principal}|${r.id}`));
      if (inactiveHolder) {
        posture = "excess";
        why = `The holder is ${a.principalStatus!.toLowerCase()} in identity but still holds this grant.`;
      } else if (breach) {
        posture = "excess";
        why = `Completes a duty conflict: ${pairLabel(breach.a, breach.b)}, with no approved exception.`;
      } else if (openItemsByAssignment.has(a.id)) {
        posture = "review";
        why = "Waiting for a decision in an open access review.";
      } else if (privileged && !a.to) {
        posture = "review";
        why = `${RISK_LABEL[role!.risk]}-risk access with no end date.`;
      } else {
        posture = "aligned";
        why = "Nothing to look at.";
      }
    }
    return { ...a, role, state, live: isLive, privileged, posture, why };
  });

  const posture = { aligned: 0, review: 0, excess: 0, total: 0 };
  for (const a of assignments) if (a.posture) {
    posture[a.posture]++;
    posture.total++;
  }

  // Review views + certification.
  const reviews: ReviewView[] = reviewItems.map((it) => {
    const due = ms(it.campaign.dueAt) ?? Infinity;
    const undecided = it.status === "OPEN" || it.status === "ESCALATED";
    return {
      ...it,
      overdue: undecided && due < now,
      dueSoon: undecided && due - now <= SOON_DAYS * DAY,
      role: byRole.get(it.roleId),
    };
  });
  const awaitingItems = reviews.filter((r) => r.status === "OPEN" || r.status === "ESCALATED");
  const decided = reviews.filter((r) => r.status === "DECIDED").length;
  const openCampaigns = input.campaigns.filter((c) => c.status === "OPEN");
  const dueDates = openCampaigns
    .filter((c) => c.items.some((i) => i.status === "OPEN" || i.status === "ESCALATED"))
    .map((c) => c.dueAt)
    .filter((d) => ms(d) !== null)
    .sort();
  const future = dueDates.filter((d) => (ms(d) ?? 0) >= now);
  const certification: Certification = {
    certifiedPct: reviews.length ? Math.round((decided / reviews.length) * 100) : null,
    decided,
    total: reviews.length,
    awaiting: awaitingItems.length,
    pastDue: awaitingItems.filter((r) => r.overdue).length,
    nextDue: future[0] ?? dueDates[0] ?? null,
    nextOverdue: future.length === 0 && dueDates.length > 0,
    campaigns: openCampaigns.length,
  };

  return {
    now,
    perms,
    roles,
    byRole,
    assignments,
    conflicts,
    rulesWatched: rules.length,
    conditionsByAction,
    partnersByAction,
    reviews,
    certification,
    posture,
  };
}

// ── KPIs ─────────────────────────────────────────────────────────────────────

export type Kpis = {
  activeRoles: number;
  retiredRoles: number;
  privileged: number;
  pendingPrivileged: number;
  sodAlerts: number;
  sodPeople: number;
  reviewsDue: number;
  reviewsOverdue: number;
  liveAssignments: number;
  people: number;
};

export function kpisOf(m: Model): Kpis {
  const live = m.assignments.filter((a) => a.live);
  const due = m.reviews.filter((r) => r.dueSoon);
  return {
    activeRoles: m.roles.filter((r) => r.active).length,
    retiredRoles: m.roles.filter((r) => !r.active).length,
    privileged: live.filter((a) => a.privileged).length,
    pendingPrivileged: m.assignments.filter((a) => a.state === "pending").length,
    sodAlerts: m.conflicts.filter((c) => c.people.length > 0).length,
    sodPeople: new Set(m.conflicts.flatMap((c) => c.people)).size,
    reviewsDue: due.length,
    reviewsOverdue: due.filter((r) => r.overdue).length,
    liveAssignments: live.length,
    people: new Set(live.map((a) => a.principal)).size,
  };
}

// ── capability boundary (drawer) ─────────────────────────────────────────────

export type Boundary = {
  action: string;
  label: string;
  /** allow = the role grants it; conditional = granted, but a condition can take it away; denied = cannot be combined with this role. */
  effect: "allow" | "conditional" | "denied";
  risk: Risk;
  note: string;
};

function conditionText(c: Condition): string {
  const verb = c.effect === "FORBID" ? "unless not" : "only when";
  return `${verb} ${c.attribute.replace(/_/g, " ")} ${c.operator.toLowerCase().replace(/_/g, " ")}${c.value ? ` ${c.value}` : ""}`;
}

/** What a role lets its holders do, what a condition can take away, and what it cannot be combined with. */
export function boundaryOf(role: RoleView, m: Model): Boundary[] {
  const out: Boundary[] = [];
  const mine = new Set(role.actions);
  for (const a of role.actions) {
    const conds = m.conditionsByAction.get(a) ?? [];
    const risk = tierRisk(m.perms.get(a)?.risk);
    out.push({
      action: a,
      label: actionLabel(a),
      effect: conds.length ? "conditional" : "allow",
      risk,
      note: conds.length ? `Allowed ${conds.map(conditionText).join("; ")}.` : m.perms.get(a)?.description || "Granted by this role.",
    });
  }
  const denied = new Map<string, string>();
  for (const a of role.actions) {
    for (const { partner } of m.partnersByAction.get(a) ?? []) {
      if (!mine.has(partner) && !denied.has(partner)) denied.set(partner, a);
    }
  }
  for (const [partner, because] of denied) {
    out.push({
      action: partner,
      label: actionLabel(partner),
      effect: "denied",
      risk: tierRisk(m.perms.get(partner)?.risk),
      note: `Separation of duties: holding this together with “${actionLabel(because)}” is refused.`,
    });
  }
  const ORDER = { allow: 0, conditional: 1, denied: 2 };
  return out.sort((x, y) => ORDER[x.effect] - ORDER[y.effect] || RANK[y.risk] - RANK[x.risk] || x.label.localeCompare(y.label));
}

/** Up to `n` boundary rows for the overview: some of each kind present, allowed first. */
export function boundaryPreview(all: Boundary[], n = 4): Boundary[] {
  const kinds = (["allow", "conditional", "denied"] as const).map((k) => all.filter((b) => b.effect === k));
  const picked: Boundary[] = [];
  let i = 0;
  while (picked.length < n && kinds.some((k) => k.length > i)) {
    for (const k of kinds) if (k[i] && picked.length < n) picked.push(k[i]);
    i++;
  }
  const ORDER = { allow: 0, conditional: 1, denied: 2 };
  return picked.sort((x, y) => ORDER[x.effect] - ORDER[y.effect]);
}

// ── register rows ────────────────────────────────────────────────────────────

function has(hay: (string | null | undefined)[], needle: string): boolean {
  return hay.some((h) => !!h && h.toLowerCase().includes(needle));
}

export function roleScopeLabel(r: RoleView, names: Names): string {
  if (r.scope === "TENANT") return "Tenant-wide";
  if (r.entities.length === 1) return names.entity(r.entities[0]);
  if (r.entities.length > 1) return `${r.entities.length} entities`;
  return "Per entity";
}

export function roleRows(m: Model, q: Query, names: Names): RoleView[] {
  const needle = (q.q ?? "").trim().toLowerCase();
  return m.roles
    .filter((r) => !needle || has([r.name, r.code, r.category, ...r.actions, ...r.actions.map(actionLabel), names.person(r.createdBy)], needle))
    .filter((r) => !q.entity || r.entities.includes(q.entity))
    .filter((r) => !q.risk || r.risk === q.risk)
    .filter((r) => !q.state || r.state === q.state)
    .filter((r) => !q.type || r.type === q.type)
    .sort((a, b) => Number(b.active) - Number(a.active) || RANK[b.risk] - RANK[a.risk] || b.holders - a.holders || a.name.localeCompare(b.name));
}

export function assignmentRows(m: Model, q: Query, names: Names, privilegedOnly: boolean): AssignmentView[] {
  const needle = (q.q ?? "").trim().toLowerCase();
  const ORDER: Record<AssignmentState, number> = { pending: 0, inactive: 1, suspended: 2, ending: 3, active: 4, scheduled: 5, refused: 6 };
  return m.assignments
    .filter((a) => !privilegedOnly || a.privileged)
    .filter((a) => !needle || has([names.person(a.principal), a.role?.name, a.role?.code, names.entity(a.entity)], needle))
    .filter((a) => !q.entity || a.entity === q.entity)
    .filter((a) => !q.risk || a.role?.risk === q.risk)
    .filter((a) => !q.state || a.state === q.state)
    .filter((a) => !q.posture || a.posture === q.posture)
    .filter((a) => !q.role || a.roleId === q.role)
    .sort((x, y) => ORDER[x.state] - ORDER[y.state] || RANK[y.role?.risk ?? "none"] - RANK[x.role?.risk ?? "none"] || names.person(x.principal).localeCompare(names.person(y.principal)));
}

export type MatrixRow = {
  action: string;
  label: string;
  risk: Risk;
  description: string;
  protected: boolean;
  roles: RoleView[];
  people: number;
  conditions: number;
  partners: string[];
  state: "conflict" | "conditional" | "unused" | "ok";
};

export function matrixRows(m: Model, q: Query, _names?: Names): MatrixRow[] {
  const needle = (q.q ?? "").trim().toLowerCase();
  const scoped = q.role ? m.roles.filter((r) => r.id === q.role) : m.roles.filter((r) => r.active);
  const actions = [...new Set(scoped.flatMap((r) => r.actions))];
  const rows = actions.map((action): MatrixRow => {
    // The role the matrix is narrowed to (View matrix) comes first among the chips.
    const roles = m.roles
      .filter((r) => (r.active || r.id === q.role) && r.actions.includes(action))
      .sort((a, b) => Number(b.id === q.role) - Number(a.id === q.role));
    const holders = new Set(
      m.assignments.filter((a) => a.live && roles.some((r) => r.id === a.roleId) && (!q.entity || a.entity === q.entity)).map((a) => a.principal),
    );
    const partners = (m.partnersByAction.get(action) ?? []).map((p) => p.partner);
    const conditions = (m.conditionsByAction.get(action) ?? []).length;
    const inConflict = m.conflicts.some((c) => c.people.length > 0 && (c.rule.a === action || c.rule.b === action));
    return {
      action,
      label: actionLabel(action),
      risk: tierRisk(m.perms.get(action)?.risk),
      description: m.perms.get(action)?.description ?? "",
      protected: !!m.perms.get(action)?.protected,
      roles,
      people: holders.size,
      conditions,
      partners,
      state: inConflict ? "conflict" : conditions ? "conditional" : holders.size === 0 ? "unused" : "ok",
    };
  });
  return rows
    .filter((r) => !needle || has([r.action, r.label, r.description, ...r.roles.map((x) => x.name)], needle))
    .filter((r) => !q.risk || r.risk === q.risk)
    .filter((r) => !q.state || r.state === q.state)
    .filter((r) => !q.entity || r.people > 0)
    .sort((a, b) => RANK[b.risk] - RANK[a.risk] || b.people - a.people || a.label.localeCompare(b.label));
}

export type ReviewState = "open" | "escalated" | "overdue" | "due" | "decided";

export function reviewRows(m: Model, q: Query, names: Names): ReviewView[] {
  const needle = (q.q ?? "").trim().toLowerCase();
  const state = q.state as ReviewState | undefined;
  return m.reviews
    .filter((r) => (state === "decided" ? r.status === "DECIDED" : r.status === "OPEN" || r.status === "ESCALATED"))
    .filter((r) => !state || state === "decided" || (state === "open" && r.status === "OPEN") || (state === "escalated" && r.status === "ESCALATED") || (state === "overdue" && r.overdue) || (state === "due" && r.dueSoon))
    .filter((r) => !needle || has([names.person(r.principal), r.roleCode, r.role?.name, r.campaign.name, names.person(r.reviewer)], needle))
    .filter((r) => !q.entity || r.entity === q.entity || r.campaign.entity === q.entity)
    .filter((r) => !q.risk || tierRisk(r.risk) === q.risk)
    .filter((r) => !q.role || r.roleId === q.role)
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.campaign.dueAt.localeCompare(b.campaign.dueAt) || RANK[tierRisk(b.risk)] - RANK[tierRisk(a.risk)]);
}

export function tabCounts(m: Model): Partial<Record<TabKey, number>> {
  return {
    roles: m.roles.length,
    privileged: m.assignments.filter((a) => a.live && a.privileged).length,
    reviews: m.reviews.filter((r) => r.status === "OPEN" || r.status === "ESCALATED").length,
  };
}

// ── filters per tab ──────────────────────────────────────────────────────────

export const RISK_FILTERS: [string, string][] = [
  ["", "All risk levels"],
  ["critical", "Critical"],
  ["high", "High"],
  ["standard", "Standard"],
];

export function stateFilters(tab: TabKey): [string, string][] {
  if (tab === "roles") return [["", "All states"], ...(Object.keys(ROLE_STATE_LABEL) as RoleState[]).map((k) => [k, ROLE_STATE_LABEL[k]] as [string, string])];
  if (tab === "assignments" || tab === "privileged")
    return [["", "All states"], ...(Object.keys(ASSIGNMENT_STATE_LABEL) as AssignmentState[]).map((k) => [k, ASSIGNMENT_STATE_LABEL[k]] as [string, string])];
  if (tab === "matrix")
    return [
      ["", "All states"],
      ["conflict", "In a duty conflict"],
      ["conditional", "Has a condition"],
      ["unused", "Nobody holds it"],
      ["ok", "No issues"],
    ];
  return [
    ["", "To decide"],
    ["due", `Due in ${SOON_DAYS} days`],
    ["overdue", "Overdue"],
    ["open", "Open"],
    ["escalated", "Escalated"],
    ["decided", "Decided"],
  ];
}

// ── references ───────────────────────────────────────────────────────────────

/** Initials for an avatar: "Jordan Miles" → "JM". */
export function initialsOf(name: string): string {
  const words = name.replace(/\(.*?\)|…/g, "").split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] ?? "?").slice(0, 2).toUpperCase();
}

/** A suggested role code from a name: "Finance Approver" → "FINANCE_APPROVER". */
export function codeFromName(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
}

// ── role audit trail (drawer) ────────────────────────────────────────────────

export type RoleEvent = { key: string; at: string; label: string; actor: string | null; detail: string };

export function roleEvents(role: RoleView, m: Model): RoleEvent[] {
  const ev: RoleEvent[] = [
    {
      key: "created",
      at: role.createdAt,
      label: role.templateCode ? `Created from template ${role.templateCode}` : "Role defined",
      actor: role.createdBy,
      detail: `${role.code} · ${role.scope === "TENANT" ? "tenant-wide" : "per legal entity"}`,
    },
  ];
  if (role.updatedBy && role.updatedAt !== role.createdAt) {
    ev.push({ key: "updated", at: role.updatedAt, label: role.active ? "Role changed" : "Role retired", actor: role.updatedBy, detail: `Now v${role.version}` });
  }
  for (const b of role.bundles) {
    ev.push({ key: `b-${b.id}`, at: b.createdAt, label: `Permission set ${b.code} attached`, actor: null, detail: `${b.actions.length} permission${b.actions.length === 1 ? "" : "s"}` });
    if (b.updatedAt && b.updatedAt !== b.createdAt) {
      ev.push({
        key: `bu-${b.id}`,
        at: b.updatedAt,
        label: b.active ? `Permission set ${b.code} changed` : `Permission set ${b.code} removed`,
        actor: b.updatedBy,
        detail: b.active ? `${b.actions.length} permission${b.actions.length === 1 ? "" : "s"}` : "Grants nothing now",
      });
    }
  }
  for (const r of m.reviews) {
    if (r.roleId !== role.id || r.status !== "DECIDED" || !r.decidedAt) continue;
    ev.push({
      key: `r-${r.id}`,
      at: r.decidedAt,
      label: `Review: ${r.decision === "REVOKE" ? "access removed" : r.decision === "KEEP" ? "access kept" : (r.decision ?? "decided").toLowerCase()}`,
      actor: r.decidedBy,
      detail: r.reason ?? "",
    });
  }
  return ev.filter((e) => ms(e.at) !== null).sort((a, b) => b.at.localeCompare(a.at));
}

// ── CSV ──────────────────────────────────────────────────────────────────────

function csvCell(v: string): string {
  const safe = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(head: string[], rows: string[][]): string {
  return [head.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\r\n") + "\r\n";
}

export function csvFor(tab: TabKey, m: Model, q: Query, names: Names): { name: string; body: string } {
  if (tab === "matrix") {
    const rows = matrixRows(m, q, names);
    return {
      name: "permission-matrix",
      body: toCsv(
        ["Permission", "Code", "Risk", "Roles granting it", "People holding it", "Conditions", "Cannot be combined with", "Description"],
        rows.map((r) => [r.label, r.action, RISK_LABEL[r.risk], r.roles.map((x) => x.code).join(" "), String(r.people), String(r.conditions), r.partners.join(" "), r.description]),
      ),
    };
  }
  if (tab === "assignments" || tab === "privileged") {
    const rows = assignmentRows(m, q, names, tab === "privileged");
    return {
      name: tab === "privileged" ? "privileged-access" : "user-assignments",
      body: toCsv(
        ["Assignment ID", "Person", "Role", "Role code", "Legal entity", "From", "Until", "Risk", "State", "Posture", "Why"],
        rows.map((a) => [
          a.id,
          names.person(a.principal),
          a.role?.name ?? "",
          a.role?.code ?? a.roleId,
          a.entity ? names.entity(a.entity) : "Tenant-wide",
          a.from,
          a.to ?? "",
          a.role ? RISK_LABEL[a.role.risk] : "",
          ASSIGNMENT_STATE_LABEL[a.state],
          a.posture ? POSTURE_LABEL[a.posture] : "",
          a.why,
        ]),
      ),
    };
  }
  if (tab === "reviews") {
    const rows = reviewRows(m, q, names);
    return {
      name: "access-reviews",
      body: toCsv(
        ["Item ID", "Campaign", "Due", "Person", "Role code", "Risk", "Flags", "Reviewer", "Status", "Decision", "Reason"],
        rows.map((r) => [r.id, r.campaign.name, r.campaign.dueAt, names.person(r.principal), r.roleCode, r.risk, r.flags.join(" "), names.person(r.reviewer), r.status, r.decision ?? "", r.reason ?? ""]),
      ),
    };
  }
  const rows = roleRows(m, q, names);
  return {
    name: "role-catalog",
    body: toCsv(
      ["Role ID", "Role", "Code", "Category", "Scope", "Type", "People", "Risk", "State", "Permissions", "Last updated", "Version"],
      rows.map((r) => [
        r.id,
        r.name,
        r.code,
        r.category,
        roleScopeLabel(r, names),
        r.type,
        String(r.holders),
        RISK_LABEL[r.risk],
        ROLE_STATE_LABEL[r.state],
        r.actions.join(" "),
        r.lastUpdated,
        String(r.version),
      ]),
    ),
  };
}
