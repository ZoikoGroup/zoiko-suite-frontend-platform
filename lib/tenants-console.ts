// Tenants & Entities console: the pure part.
//
// Everything a reader can change (tab, search, filters, page, the open record
// and its drawer pane) lives in the URL, so the page renders on the server and
// these functions turn the live registry reads into what each part of the page
// shows. No invented figures: every count is counted from rows the registry
// returned, and a source that could not be read shows "—", never zero.
//
// The registry is tenant-scoped by row-level security: a session sees its own
// tenant and nothing else (there is deliberately no "list tenants" route). So
// the "Tenants" register lists this tenant and the workspaces under it — the
// isolated registrations a reader can actually govern.

import type { EntityHierarchy, EntityJurisdictionAssignment, LegalEntity, Tenant, Workspace } from "@/lib/api/tenants";
import type { ApprovalRequest, EntityRegistryConflict, TenantHostBinding, TenantLifecycleEvent } from "@/lib/api/tenants-org";

export const BASE = "/admin/tenants";
const DAY = 86_400_000;

// ── URL state ────────────────────────────────────────────────────────────────

export type Query = Partial<Record<"tab" | "q" | "status" | "region" | "kind" | "page" | "rows" | "id" | "pane", string>>;

export const TABS = [
  { key: "tenants", label: "Tenants" },
  { key: "entities", label: "Legal entities" },
  { key: "boundaries", label: "Access boundaries" },
  { key: "history", label: "Change history" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

export function tabOf(q: Query): TabKey {
  return TABS.some((t) => t.key === q.tab) ? (q.tab as TabKey) : "tenants";
}

export const PAGE_SIZES = [7, 14, 28] as const;

export function sizeOf(q: Query): number {
  const n = Number(q.rows);
  return (PAGE_SIZES as readonly number[]).includes(n) ? n : 7;
}

export function pageOf(q: Query): number {
  const n = Math.floor(Number(q.page));
  return Number.isFinite(n) && n > 1 ? n : 1;
}

/** A link to this page with `patch` applied; empty and default values drop out of the URL. */
export function href(q: Query, patch: Query = {}): string {
  const merged: Record<string, string | undefined> = { ...q, ...patch };
  if (merged.tab === "tenants") merged.tab = undefined;
  if (merged.pane === "overview") merged.pane = undefined;
  if (merged.rows === "7") merged.rows = undefined;
  if (merged.page === "1") merged.page = undefined;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `${BASE}?${s}` : BASE;
}

export function isFiltered(q: Query): boolean {
  return !!(q.q || q.status || q.region || q.kind);
}

/** Filters set inside the "Filters" popover (not the two visible selects). */
export function filterCount(q: Query): number {
  return q.kind ? 1 : 0;
}

// ── Selection keys ───────────────────────────────────────────────────────────
// The open record is ?id=<kind>:<uuid> so one parameter can name any of them.

export type Kind = "tenant" | "workspace" | "entity" | "policy";
const PREFIX: Record<Kind, string> = { tenant: "t", workspace: "w", entity: "e", policy: "p" };

export function keyOf(kind: Kind, id: string): string {
  return `${PREFIX[kind]}:${id}`;
}

export function parseKey(key: string | undefined): { kind: Kind; id: string } | null {
  const m = /^([twep]):(.+)$/.exec(key ?? "");
  if (!m) return null;
  const kind = (Object.entries(PREFIX).find(([, p]) => p === m[1])?.[0] ?? "tenant") as Kind;
  return { kind, id: m[2] };
}

export const PANES: Record<Kind, { key: string; label: string }[]> = {
  tenant: [
    { key: "overview", label: "Overview" },
    { key: "entities", label: "Entities" },
    { key: "access", label: "Access" },
    { key: "history", label: "History" },
  ],
  workspace: [{ key: "overview", label: "Overview" }],
  entity: [
    { key: "overview", label: "Overview" },
    { key: "jurisdictions", label: "Jurisdictions" },
    { key: "hierarchy", label: "Hierarchy" },
  ],
  policy: [
    { key: "overview", label: "Overview" },
    { key: "entities", label: "Entities" },
  ],
};

export function paneOf(q: Query, kind: Kind): string {
  return PANES[kind].some((p) => p.key === q.pane) ? (q.pane as string) : "overview";
}

// ── Labels ───────────────────────────────────────────────────────────────────

export type Tone = "blue" | "green" | "amber" | "red" | "slate";
export type StatusView = { key: string; label: string; tone: Tone; hint: string };

const TENANT_STATUS: Record<string, Omit<StatusView, "key">> = {
  ONBOARDING: { label: "Provisioning", tone: "blue", hint: "Provisioned but not activated yet. It cannot transact until it is activated." },
  ACTIVE: { label: "Active", tone: "green", hint: "In service." },
  SUSPENDED: { label: "Suspended", tone: "red", hint: "Every write for this tenant is refused; reads still work. Resume lifts it." },
  OFFBOARDING: { label: "Offboarding", tone: "amber", hint: "Termination has begun. Writes have stopped and will not resume." },
  TERMINATED: { label: "Terminated", tone: "slate", hint: "Final. Records are retained, nothing can change." },
};

export function tenantStatus(lifecycle: string): StatusView {
  const s = TENANT_STATUS[lifecycle] ?? { label: titleCase(lifecycle || "Unknown"), tone: "slate" as Tone, hint: "" };
  return { key: lifecycle.toLowerCase() === "onboarding" ? "provisioning" : lifecycle.toLowerCase(), ...s };
}

const ENTITY_STATUS: Record<string, Omit<StatusView, "key">> = {
  ACTIVE: { label: "Active", tone: "green", hint: "Trading and able to post." },
  DORMANT: { label: "Dormant", tone: "amber", hint: "Kept on the register but not trading." },
  SUSPENDED: { label: "Suspended", tone: "red", hint: "Blocked from new activity until reactivated." },
  DISSOLVED: { label: "Dissolved", tone: "slate", hint: "Closed for good. Its history is kept." },
};

export function entityStatus(status: string): StatusView {
  const s = ENTITY_STATUS[status] ?? { label: titleCase(status || "Unknown"), tone: "slate" as Tone, hint: "" };
  return { key: status.toLowerCase(), ...s };
}

export function workspaceStatus(status: string): StatusView {
  return status === "ACTIVE"
    ? { key: "active", label: "Active", tone: "green", hint: "In use." }
    : { key: status.toLowerCase(), label: titleCase(status || "Unknown"), tone: "slate", hint: "Archived workspaces keep their records but take no new work." };
}

export const REVIEW_STATUS: StatusView = { key: "review", label: "Review due", tone: "amber", hint: "Something on this record needs a decision. See the details card." };

const ENV: Record<string, string> = {
  COMMERCIAL_STANDALONE: "Production",
  COMMERCIAL_ZOIKO_ONE: "Production · Zoiko One",
  LEGACY_MIGRATION: "Migration",
  PILOT_NON_BILLABLE: "Pilot",
  INTERNAL: "Internal",
  DEMO: "Demo environment",
  SANDBOX: "Sandbox",
  QA_AUTOMATION: "QA automation",
};

export function envLabel(classification: string): string {
  return ENV[classification] ?? titleCase(classification);
}

export const ENTITY_TYPE_LABEL: Record<string, string> = {
  SUBSIDIARY: "Subsidiary",
  BRANCH: "Branch",
  HOLDING: "Holding",
  OPERATIONAL: "Operating",
};

export function entityTypeLabel(t: string): string {
  return ENTITY_TYPE_LABEL[t] ?? titleCase(t);
}

const MODE: Record<string, string> = {
  STRICT_REGION: "Stay in region",
  STRICT: "Stay in region",
  PREFERRED_REGION: "Prefer region",
  PREFER: "Prefer region",
  FOLLOW_ENTITY: "Follow the entity",
  DENY: "No transfer",
};
const ON_CONFLICT: Record<string, string> = {
  FAIL_CLOSED: "Refuse the request",
  REJECT: "Refuse the request",
  LOG_AND_PROCEED: "Allow and log",
  LOG: "Allow and log",
  ESCALATE: "Escalate for review",
  QUEUE: "Escalate for review",
};

export function modeLabel(m: string): string {
  return MODE[m] ?? titleCase(m);
}
export function conflictLabel(m: string): string {
  return ON_CONFLICT[m] ?? titleCase(m);
}

const COMMAND_LABEL: Record<string, string> = {
  CreateTenant: "Tenant created",
  ActivateTenant: "Tenant activated",
  SuspendTenant: "Tenant suspended",
  ResumeTenant: "Tenant resumed",
  InitiateTermination: "Termination begun",
  CompleteTermination: "Termination completed",
  ChangeDefaultLocale: "Defaults changed",
  ChangeLegalName: "Legal name change",
  ChangeRegisteredOffice: "Registered office change",
  AmendLegalProfile: "Profile change",
  RegistryIdentityChange: "Registry identity change",
};

/** "SuspendTenant" → "Tenant suspended"; unknown wire names are split into words. */
export function commandLabel(name: string): string {
  return COMMAND_LABEL[name] ?? name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** A short reference for an id with no code of its own ("WS-3F9A1C"). */
export function shortRef(prefix: string, id: string): string {
  return `${prefix}-${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

export function daysText(n: number): string {
  if (n <= 0) return "Today";
  return n === 1 ? "1 day" : `${n} days`;
}

// ── Model ────────────────────────────────────────────────────────────────────

export type Region = { id: string; code: string; name: string };
export type Policy = { id: string; code: string; name: string; mode: string; conflict: string; regionId: string | null; active: boolean };
export type Juris = { id: string; code: string; name: string };

export type Input = {
  now: number;
  tenant: Tenant | null;
  /** The tenant's resolved hosting region (null when none is assigned yet or it could not be read). */
  tenantRegion: Region | null;
  entities: LegalEntity[];
  workspaces: Workspace[];
  policies: Map<string, Policy>;
  regions: Map<string, Region>;
  jurisdictions: Map<string, Juris>;
  /** Per entity; an entity missing from the map was not read. Null: none could be read. */
  assignments: Map<string, EntityJurisdictionAssignment[]> | null;
  hierarchies: EntityHierarchy[];
  approvals: ApprovalRequest[] | null;
  conflicts: EntityRegistryConflict[] | null;
  lifecycle: TenantLifecycleEvent[] | null;
  hosts: TenantHostBinding[] | null;
  /** Active people in the tenant (identity directory); null when not readable. */
  people: { count: number; more: boolean } | null;
};

export type TenantRow = {
  key: string;
  kind: "tenant" | "workspace";
  id: string;
  ref: string;
  name: string;
  sub: string;
  env: string;
  envKey: string;
  region: Region | null;
  entities: number;
  users: number | null;
  usersMore: boolean;
  status: StatusView;
};

export type EntityRow = {
  key: string;
  id: string;
  ref: string;
  name: string;
  sub: string;
  type: string;
  typeKey: string;
  jurisdiction: Juris | null;
  region: Region | null;
  parent: { key: string; name: string } | null;
  status: StatusView;
  /** Why the record needs a decision (empty when it does not). */
  review: string[];
  entity: LegalEntity;
};

export type BoundaryRow = {
  key: string;
  id: string;
  ref: string;
  name: string;
  mode: string;
  conflict: string;
  region: Region | null;
  entities: EntityRow[];
  isDefault: boolean;
  status: StatusView;
};

export type EventRow = {
  key: string;
  at: string;
  kind: "lifecycle" | "approval" | "conflict";
  label: string;
  subject: { key: string; name: string } | null;
  actor: string | null;
  detail: string;
  status: StatusView;
  open: boolean;
};

export type Model = {
  tenant: TenantRow | null;
  tenants: TenantRow[];
  entities: EntityRow[];
  byEntity: Map<string, EntityRow>;
  boundaries: BoundaryRow[];
  events: EventRow[];
  /** Live parent → child links between entities (hierarchy records first, else the parent field). */
  links: { parent: string; child: string; type: string }[];
  /** The tenant's own region, falling back to its default policy's region. */
  homeRegion: Region | null;
  pendingApprovals: ApprovalRequest[];
};

function regionOfPolicy(i: Input, policyId: string | null | undefined): Region | null {
  const p = policyId ? i.policies.get(policyId) : undefined;
  return p?.regionId ? (i.regions.get(p.regionId) ?? null) : null;
}

function isLive(from: string, to: string | null, now: number): boolean {
  return Date.parse(from) <= now && (!to || Date.parse(to) > now);
}

export function buildModel(i: Input): Model {
  const now = i.now;
  const homeRegion = i.tenantRegion ?? regionOfPolicy(i, i.tenant?.default_data_residency_policy_id);
  const nameOf = new Map(i.entities.map((e) => [e.legal_entity_id, e.legal_name]));

  // Links: live hierarchy records; an entity with none falls back to its parent field.
  const seen = new Set<string>();
  const links: Model["links"] = [];
  for (const h of i.hierarchies) {
    if (!isLive(h.effective_from, h.effective_to, now)) continue;
    if (!nameOf.has(h.parent_legal_entity_id) || !nameOf.has(h.child_legal_entity_id)) continue;
    const k = `${h.parent_legal_entity_id}>${h.child_legal_entity_id}`;
    if (seen.has(k)) continue;
    seen.add(k);
    links.push({ parent: h.parent_legal_entity_id, child: h.child_legal_entity_id, type: h.relationship_type });
  }
  const hasParent = new Set(links.map((l) => l.child));
  for (const e of i.entities) {
    if (e.parent_legal_entity_id && !hasParent.has(e.legal_entity_id) && nameOf.has(e.parent_legal_entity_id)) {
      links.push({ parent: e.parent_legal_entity_id, child: e.legal_entity_id, type: "OWNERSHIP" });
      hasParent.add(e.legal_entity_id);
    }
  }
  const parentOf = new Map<string, string>();
  for (const l of links) if (!parentOf.has(l.child)) parentOf.set(l.child, l.parent);

  const pendingApprovals = (i.approvals ?? []).filter((a) => a.status === "PENDING" && Date.parse(a.expires_at) > now);
  const openConflicts = (i.conflicts ?? []).filter((c) => c.status === "OPEN");

  // Entities.
  const entities: EntityRow[] = i.entities.map((e) => {
    const region = regionOfPolicy(i, e.data_residency_policy_id);
    const review: string[] = [];
    for (const c of openConflicts)
      if (c.existing_legal_entity_id === e.legal_entity_id) review.push(`Another record claims its registry number ${c.registration_number}.`);
    for (const a of pendingApprovals)
      if (a.subject_id === e.legal_entity_id) review.push(`${commandLabel(a.command_name)} is waiting for a second approver.`);
    if (!region && e.entity_status !== "DISSOLVED") review.push("Its data residency policy names no region, so where its data lives is not pinned.");
    const parentId = parentOf.get(e.legal_entity_id);
    const live = entityStatus(e.entity_status);
    return {
      key: keyOf("entity", e.legal_entity_id),
      id: e.legal_entity_id,
      ref: e.entity_code,
      name: e.legal_name,
      sub: e.trading_name && e.trading_name !== e.legal_name ? `Trading as ${e.trading_name}` : entityTypeLabel(e.entity_type),
      type: entityTypeLabel(e.entity_type),
      typeKey: e.entity_type,
      jurisdiction: i.jurisdictions.get(e.primary_jurisdiction_id) ?? null,
      region,
      parent: parentId ? { key: keyOf("entity", parentId), name: nameOf.get(parentId) ?? shortRef("LE", parentId) } : null,
      status: review.length && e.entity_status === "ACTIVE" ? REVIEW_STATUS : live,
      review,
      entity: e,
    };
  });
  const byEntity = new Map(entities.map((r) => [r.id, r]));

  // Tenant + workspaces.
  const tenants: TenantRow[] = [];
  let tenantRow: TenantRow | null = null;
  if (i.tenant) {
    const t = i.tenant;
    const tenantPending = pendingApprovals.some((a) => a.subject_id === t.tenant_id);
    tenantRow = {
      key: keyOf("tenant", t.tenant_id),
      kind: "tenant",
      id: t.tenant_id,
      ref: t.tenant_code,
      name: t.trading_name || t.legal_name,
      sub: "Your tenant",
      env: "Whole tenant",
      envKey: "TENANT",
      region: homeRegion,
      entities: i.entities.length,
      users: i.people?.count ?? null,
      usersMore: i.people?.more ?? false,
      status: tenantPending && t.lifecycle_state === "ACTIVE" ? REVIEW_STATUS : tenantStatus(t.lifecycle_state),
    };
    tenants.push(tenantRow);
  }
  // Workspaces have no code of their own: number them in the order they were created (stable, nothing is hard-deleted).
  const order = [...i.workspaces].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.workspace_id.localeCompare(b.workspace_id)).map((w) => w.workspace_id);
  for (const w of i.workspaces) {
    const scoped = w.legal_entity_id ? byEntity.get(w.legal_entity_id) : undefined;
    tenants.push({
      key: keyOf("workspace", w.workspace_id),
      kind: "workspace",
      id: w.workspace_id,
      ref: `WS-${String(order.indexOf(w.workspace_id) + 1).padStart(4, "0")}`,
      name: w.name,
      sub: scoped ? scoped.entity.trading_name || scoped.name : w.business_unit || "Tenant-wide workspace",
      env: envLabel(w.billing_classification),
      envKey: w.billing_classification,
      region: scoped ? scoped.region : homeRegion,
      entities: w.legal_entity_id ? 1 : i.entities.length,
      users: null,
      usersMore: false,
      status: workspaceStatus(w.status),
    });
  }

  // Boundaries: every residency policy the tenant or an entity points at.
  const boundaries: BoundaryRow[] = [...i.policies.values()].map((p) => {
    const using = entities.filter((e) => e.entity.data_residency_policy_id === p.id);
    const region = p.regionId ? (i.regions.get(p.regionId) ?? null) : null;
    return {
      key: keyOf("policy", p.id),
      id: p.id,
      ref: p.code,
      name: p.name,
      mode: modeLabel(p.mode),
      conflict: conflictLabel(p.conflict),
      region,
      entities: using,
      isDefault: p.id === i.tenant?.default_data_residency_policy_id,
      status: !p.active
        ? { key: "inactive", label: "Inactive", tone: "slate", hint: "Not enforced." }
        : !region
          ? { key: "review", label: "No region", tone: "amber", hint: "Active, but names no region, so nothing pins where the data lives." }
          : { key: "active", label: "Enforced", tone: "green", hint: "Active and pinned to a region." },
    };
  });
  boundaries.sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || b.entities.length - a.entities.length || a.name.localeCompare(b.name));

  // Change history: lifecycle events, approval requests, registry conflicts.
  const subjectOf = (type: string, id: string): EventRow["subject"] => {
    if (i.tenant && id === i.tenant.tenant_id) return { key: keyOf("tenant", id), name: tenantRow?.name ?? i.tenant.legal_name };
    const e = byEntity.get(id);
    if (e) return { key: e.key, name: e.name };
    return { key: "", name: `${titleCase(type || "record")} ${shortRef("ID", id)}` };
  };
  const events: EventRow[] = [];
  for (const ev of i.lifecycle ?? []) {
    events.push({
      key: `l:${ev.lifecycle_event_id}`,
      at: ev.occurred_at,
      kind: "lifecycle",
      label: commandLabel(ev.command_name),
      subject: tenantRow ? { key: tenantRow.key, name: tenantRow.name } : null,
      actor: ev.actor_principal_id,
      detail: ev.reason || (ev.from_state ? `${titleCase(ev.from_state)} → ${titleCase(ev.to_state)}` : titleCase(ev.to_state)),
      status: { key: "done", label: "Recorded", tone: "slate", hint: "Applied and kept in the lifecycle history." },
      open: false,
    });
  }
  for (const a of i.approvals ?? []) {
    const expired = a.status === "PENDING" && Date.parse(a.expires_at) <= now;
    const st: StatusView =
      a.status === "PENDING" && !expired
        ? { key: "open", label: "Awaiting approval", tone: "amber", hint: "Applies only after a second person approves it." }
        : a.status === "APPROVED"
          ? { key: "done", label: "Approved", tone: "green", hint: "Approved and applied." }
          : a.status === "REJECTED"
            ? { key: "done", label: "Rejected", tone: "red", hint: "Turned down; nothing was applied." }
            : { key: "done", label: expired || a.status === "EXPIRED" ? "Expired" : "Stale", tone: "slate", hint: "Not decided in time, or the record changed underneath it. Nothing was applied." };
    events.push({
      key: `a:${a.approval_request_id}`,
      at: a.decided_at ?? a.requested_at,
      kind: "approval",
      label: commandLabel(a.command_name),
      subject: subjectOf(a.subject_type, a.subject_id),
      actor: a.decided_by_principal_id ?? a.requested_by_principal_id,
      detail: a.decision_note || (st.key === "open" ? `Requested; expires ${new Date(a.expires_at).toISOString().slice(0, 10)}` : "Change request"),
      status: st,
      open: st.key === "open",
    });
  }
  for (const c of i.conflicts ?? []) {
    const open = c.status === "OPEN";
    events.push({
      key: `c:${c.conflict_id}`,
      at: c.resolved_at ?? c.detected_at,
      kind: "conflict",
      label: open ? "Duplicate registry number held" : "Duplicate registry number settled",
      subject: subjectOf("entity", c.existing_legal_entity_id),
      actor: c.resolved_by_principal_id ?? c.detected_by_principal_id,
      detail: c.resolution_note || `Registry number ${c.registration_number} was claimed by a second record, which was held back.`,
      status: open
        ? { key: "open", label: "Urgent", tone: "red", hint: "A second record was refused and held. Decide whether they are the same entity." }
        : { key: "done", label: "Resolved", tone: "green", hint: "Decided." },
      open,
    });
  }
  events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return { tenant: tenantRow, tenants, entities, byEntity, boundaries, events, links, homeRegion, pendingApprovals };
}

// ── KPIs ─────────────────────────────────────────────────────────────────────

export type Kpis = {
  tenants: number | null;
  workspaces: number;
  entities: number | null;
  activeEntities: number;
  jurisdictions: number | null;
  jurisdictionsPartial: boolean;
  pending: number | null;
  flags: number | null;
};

/** Distinct jurisdictions in use: each entity's primary one plus its live assignments. */
export function jurisdictionsInUse(i: Input): { ids: Set<string>; partial: boolean } {
  const ids = new Set<string>();
  for (const e of i.entities) if (e.primary_jurisdiction_id) ids.add(e.primary_jurisdiction_id);
  let partial = i.assignments === null;
  for (const e of i.entities) {
    const list = i.assignments?.get(e.legal_entity_id);
    if (!list) {
      if (i.assignments) partial = true;
      continue;
    }
    for (const a of list) if (isLive(a.effective_from, a.effective_to, i.now)) ids.add(a.jurisdiction_id);
  }
  return { ids, partial };
}

export function kpisOf(i: Input, m: Model, read: { tenant: boolean; entities: boolean }): Kpis {
  const j = jurisdictionsInUse(i);
  return {
    tenants: read.tenant ? m.tenants.length : null,
    workspaces: i.workspaces.length,
    entities: read.entities ? i.entities.length : null,
    activeEntities: i.entities.filter((e) => e.entity_status === "ACTIVE").length,
    jurisdictions: read.entities ? j.ids.size : null,
    jurisdictionsPartial: j.partial,
    pending: i.approvals ? m.pendingApprovals.length : null,
    flags: read.entities ? m.entities.filter((e) => e.review.length > 0).length : null,
  };
}

export function tabCounts(m: Model): Record<TabKey, number> {
  return { tenants: m.tenants.length, entities: m.entities.length, boundaries: m.boundaries.length, history: m.events.length };
}

// ── Rows for the current view ────────────────────────────────────────────────

const match = (q: string | undefined, ...fields: (string | null | undefined)[]) => {
  const needle = (q ?? "").trim().toLowerCase();
  return !needle || fields.some((f) => (f ?? "").toLowerCase().includes(needle));
};

export function tenantRows(m: Model, q: Query): TenantRow[] {
  return m.tenants.filter(
    (r) =>
      match(q.q, r.ref, r.name, r.sub, r.id, r.env) &&
      (!q.status || r.status.key === q.status) &&
      (!q.region || (q.region === "none" ? !r.region : r.region?.code === q.region)) &&
      (!q.kind || (q.kind === "TENANT" ? r.kind === "tenant" : r.envKey === q.kind)),
  );
}

export function entityRows(m: Model, q: Query): EntityRow[] {
  return m.entities.filter(
    (r) =>
      match(q.q, r.ref, r.name, r.sub, r.id, r.jurisdiction?.code, r.jurisdiction?.name, r.entity.registration_number) &&
      (!q.status || (q.status === "review" ? r.review.length > 0 : r.entity.entity_status.toLowerCase() === q.status)) &&
      (!q.region || (q.region === "none" ? !r.region : r.region?.code === q.region)) &&
      (!q.kind || r.typeKey === q.kind),
  );
}

export function boundaryRows(m: Model, q: Query): BoundaryRow[] {
  return m.boundaries.filter(
    (r) =>
      match(q.q, r.ref, r.name, r.mode, r.id, r.region?.name) &&
      (!q.status || r.status.key === q.status) &&
      (!q.region || (q.region === "none" ? !r.region : r.region?.code === q.region)),
  );
}

export function eventRows(m: Model, q: Query): EventRow[] {
  return m.events.filter(
    (r) =>
      match(q.q, r.label, r.subject?.name, r.detail) &&
      (!q.status || (q.status === "open" ? r.open : !r.open)) &&
      (!q.kind || r.kind === q.kind),
  );
}

export const STATUS_FILTERS: Record<TabKey, [string, string][]> = {
  tenants: [
    ["", "All statuses"],
    ["active", "Active"],
    ["review", "Review due"],
    ["provisioning", "Provisioning"],
    ["suspended", "Suspended"],
    ["archived", "Archived"],
  ],
  entities: [
    ["", "All statuses"],
    ["active", "Active"],
    ["review", "Needs review"],
    ["dormant", "Dormant"],
    ["suspended", "Suspended"],
    ["dissolved", "Dissolved"],
  ],
  boundaries: [
    ["", "All statuses"],
    ["active", "Enforced"],
    ["review", "No region"],
    ["inactive", "Inactive"],
  ],
  history: [
    ["", "All events"],
    ["open", "Open"],
    ["done", "Closed"],
  ],
};

export const KIND_FILTERS: Record<TabKey, { label: string; options: [string, string][] }> = {
  tenants: {
    label: "Type",
    options: [["", "Tenant and all workspaces"], ["TENANT", "The tenant only"], ...Object.entries(ENV).map(([k, v]) => [k, `Workspace · ${v}`] as [string, string])],
  },
  entities: { label: "Entity type", options: [["", "All types"], ...Object.entries(ENTITY_TYPE_LABEL).map(([k, v]) => [k, v] as [string, string])] },
  boundaries: { label: "Type", options: [["", "All"]] },
  history: {
    label: "Event type",
    options: [
      ["", "All events"],
      ["lifecycle", "Tenant lifecycle"],
      ["approval", "Change requests"],
      ["conflict", "Registry duplicates"],
    ],
  },
};

/** Regions present on the page, for the region filter. */
export function regionOptions(m: Model): [string, string][] {
  const seen = new Map<string, string>();
  const add = (r: Region | null) => r && seen.set(r.code, r.name);
  add(m.homeRegion);
  m.entities.forEach((e) => add(e.region));
  m.boundaries.forEach((b) => add(b.region));
  return [["", "All regions"], ...[...seen.entries()].sort((a, b) => a[1].localeCompare(b[1])), ["none", "No region set"]];
}

// ── Panels ───────────────────────────────────────────────────────────────────

export type RegionBox = { key: string; code: string | null; title: string; entities: number; workspaces: number; names: string[] };

/** Up to three isolation boxes: one per region in use, the home region first; unpinned entities get their own box. */
export function regionBoxes(m: Model, max = 3): { boxes: RegionBox[]; more: number } {
  const map = new Map<string, RegionBox>();
  const box = (r: Region | null) => {
    const k = r?.code ?? "none";
    let b = map.get(k);
    if (!b) {
      b = { key: k, code: r?.code ?? null, title: r?.name ?? "No region set", entities: 0, workspaces: 0, names: [] };
      map.set(k, b);
    }
    return b;
  };
  if (m.tenant) box(m.homeRegion);
  for (const e of m.entities) {
    if (e.entity.entity_status === "DISSOLVED") continue;
    const b = box(e.region);
    b.entities += 1;
    b.names.push(e.entity.trading_name || e.name);
  }
  for (const w of m.tenants) if (w.kind === "workspace" && w.status.key === "active") box(w.region).workspaces += 1;
  const home = m.homeRegion?.code ?? "none";
  const list = [...map.values()].sort(
    (a, b) => Number(b.key === home) - Number(a.key === home) || Number(a.key === "none") - Number(b.key === "none") || b.entities - a.entities,
  );
  // An unpinned box always shows (it is the one that needs action).
  const none = list.find((b) => b.key === "none" && b.entities > 0);
  let shown = list.slice(0, max);
  if (none && !shown.includes(none)) shown = [...shown.slice(0, max - 1), none];
  return { boxes: shown, more: Math.max(0, list.length - shown.length) };
}

export type TreeNode = { key: string; name: string; sub: string };
export type Tree = { root: TreeNode & { tenant: boolean }; children: TreeNode[]; more: number; linked: boolean };

/**
 * The hierarchy panel: the entity with the most descendants as the root and
 * its direct children; with no parent/subsidiary links recorded, the tenant as
 * the root and its entities under it (and the panel says so).
 */
export function treeOf(m: Model, max = 3): Tree | null {
  const kids = new Map<string, string[]>();
  for (const l of m.links) kids.set(l.parent, [...(kids.get(l.parent) ?? []), l.child]);
  const count = (id: string, seen = new Set<string>()): number => {
    if (seen.has(id)) return 0;
    seen.add(id);
    return (kids.get(id) ?? []).reduce((n, c) => n + 1 + count(c, seen), 0);
  };
  const childSub = (e: EntityRow) => `${e.type} · ${e.jurisdiction?.code ?? e.region?.code ?? "—"}`;
  const tops = [...kids.keys()].filter((p) => !m.links.some((l) => l.child === p));
  const candidates = (tops.length ? tops : [...kids.keys()]).map((id) => ({ id, n: count(id) })).sort((a, b) => b.n - a.n);
  const rootId = candidates[0]?.id;
  if (rootId && m.byEntity.has(rootId)) {
    const root = m.byEntity.get(rootId)!;
    const children = (kids.get(rootId) ?? []).map((id) => m.byEntity.get(id)).filter((e): e is EntityRow => !!e);
    return {
      root: { key: root.key, name: root.name, sub: `Parent of ${children.length} ${children.length === 1 ? "entity" : "entities"}`, tenant: false },
      children: children.slice(0, max).map((e) => ({ key: e.key, name: e.name, sub: childSub(e) })),
      more: Math.max(0, children.length - max),
      linked: true,
    };
  }
  if (!m.tenant) return null;
  const live = m.entities.filter((e) => e.entity.entity_status !== "DISSOLVED");
  return {
    root: { key: m.tenant.key, name: m.tenant.name, sub: `Tenant · ${live.length} legal ${live.length === 1 ? "entity" : "entities"}`, tenant: true },
    children: live.slice(0, max).map((e) => ({ key: e.key, name: e.name, sub: childSub(e) })),
    more: Math.max(0, live.length - max),
    linked: false,
  };
}

export type Attention = { key: string; title: string; sub: string; tag: string; tone: Tone; open: string; tab: TabKey; kind: "approval" | "conflict" | "region" | "activate" };

/** What needs a person, most urgent first: held duplicates, change requests by expiry, unpinned data, an unactivated tenant. */
export function attentionOf(i: Input, m: Model): Attention[] {
  const out: Attention[] = [];
  for (const c of i.conflicts ?? []) {
    if (c.status !== "OPEN") continue;
    const e = m.byEntity.get(c.existing_legal_entity_id);
    out.push({
      key: `c:${c.conflict_id}`,
      title: "Duplicate registry number",
      sub: `${e?.name ?? "An entity"} · ${c.registration_number}`,
      tag: "Urgent",
      tone: "red",
      open: e?.key ?? "",
      tab: "entities",
      kind: "conflict",
    });
  }
  const approvals = [...m.pendingApprovals].sort((a, b) => Date.parse(a.expires_at) - Date.parse(b.expires_at));
  for (const a of approvals) {
    const days = Math.max(0, Math.ceil((Date.parse(a.expires_at) - i.now) / DAY));
    const subject = i.tenant && a.subject_id === i.tenant.tenant_id ? m.tenant : m.byEntity.get(a.subject_id);
    out.push({
      key: `a:${a.approval_request_id}`,
      title: `${commandLabel(a.command_name)} approval`,
      sub: subject?.name ?? `${titleCase(a.subject_type)} ${shortRef("ID", a.subject_id)}`,
      tag: days <= 1 ? (days === 0 ? "Today" : "1 day") : daysText(days),
      tone: days <= 1 ? "red" : "amber",
      open: subject?.key ?? "",
      tab: subject && "kind" in subject ? "tenants" : "entities",
      kind: "approval",
    });
  }
  for (const e of m.entities) {
    if (e.region || e.entity.entity_status === "DISSOLVED") continue;
    out.push({ key: `r:${e.id}`, title: "Data boundary review", sub: `${e.name} · no region pinned`, tag: "Review", tone: "amber", open: e.key, tab: "entities", kind: "region" });
  }
  if (m.tenant && i.tenant?.lifecycle_state === "ONBOARDING") {
    out.push({ key: "t:activate", title: "Tenant provisioning", sub: `${m.tenant.name} · not activated yet`, tag: "Pending", tone: "amber", open: m.tenant.key, tab: "tenants", kind: "activate" });
  }
  return out;
}

// ── Isolation checks (panel footer) ──────────────────────────────────────────

export function regionPolicyGap(m: Model): number {
  return m.entities.filter((e) => !e.region && e.entity.entity_status !== "DISSOLVED").length;
}

// ── CSV ──────────────────────────────────────────────────────────────────────

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** Whether the record a key names is one this page can show. */
export function hasRecord(m: Model, k: { kind: Kind; id: string }): boolean {
  if (k.kind === "tenant") return m.tenant?.id === k.id;
  if (k.kind === "workspace") return m.tenants.some((r) => r.kind === "workspace" && r.id === k.id);
  if (k.kind === "entity") return m.byEntity.has(k.id);
  return m.boundaries.some((b) => b.id === k.id);
}
