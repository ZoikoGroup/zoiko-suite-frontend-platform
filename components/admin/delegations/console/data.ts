// Delegated Authority console: the reads one render needs, live with the
// reader's own session.
//
// - delegated-authority-svc: the register, in the service's two scopes. The
//   session entity's whole register (needs DELEGATION_VIEW there), plus the
//   reader's own delegations on every entity (no entity, no grant needed), so a
//   person without DELEGATION_VIEW still sees everything they gave or received.
//   Another entity's whole register is read only when the reader picks it in
//   the entity filter. Reading every entity in the registry on each render was
//   tried first: each entity the reader may not view is a refused
//   authorization-svc decision, so a tenant with 14 entities wrote 13 denials
//   into the access decision log on every page view.
// - authorization-svc: duty-conflict (SoD) exceptions and active break-glass /
//   JIT sessions, for the two control KPIs. Both are administrator reads and
//   answer 403 to everyone else; such a figure shows as "—", never as zero.
// - identity + tenant registry: names for principals and entities.
// - the service's evidence reads (29 Dec 2026): the register in figures
//   (summary, for the refused-attempts guardrail and a completeness check), and
//   — only on the tab that shows them — the lifecycle event log and the refused
//   attempts, each in the same two scopes as the register.
// - the approval policy (30 Dec 2026): the action types whose delegation needs
//   a workflow-svc approval, for the request form and the guardrails.
// Register reads follow the keyset cursor (up to 5 × 500 rows per scope).

import { cache } from "react";
import type { SessionIdentity } from "@/lib/auth";
import type { ApiError } from "@/lib/api/client";
import {
  explainDelegationError,
  getApprovalPolicy,
  getDelegationSummary,
  listAllDelegations,
  listDelegationHistory,
  listDelegationRefusals,
  type DelegationGrant,
  type DelegationSummary,
  type HistoryEntry,
  type RefusedEscalation,
} from "@/lib/api/delegations";
import { listBreakGlassSessions, listPrivilegedSessions, listSoDExceptions, listSoDRules, type SoDException } from "@/lib/api/authorization";
import { listEntities, type LegalEntity } from "@/lib/api/tenants";
import { listPrincipals } from "@/lib/api/identity";
import { directory, person } from "@/lib/directory";
import type { Names } from "@/lib/delegated-authority";

const READ_LIMIT = 500;
const READ_PAGES = 5;

export type DelegationsData = {
  grants: DelegationGrant[];
  /** Entities whose whole register was readable (DELEGATION_VIEW). */
  viewableEntities: number;
  /** Their ids, for the evidence reads that follow the same scope. */
  viewableEntityIds: string[];
  /** The register in figures: the session entity's when viewable, else the reader's own. Null when unread. */
  summary: DelegationSummary | null;
  /** Action types whose delegation needs a workflow approval (the service's APPROVAL_BOUND_ACTIONS); empty when unread. */
  approvalBound: string[];
  /** The entity picked in the filter whose whole register the reader may not view (only their own grants there show). */
  hiddenEntity: string | null;
  /** No entity register was readable: the page shows only the reader's own delegations. */
  ownOnly: boolean;
  problems: string[];
  /** The register itself could not be read at all. */
  unread: boolean;
  truncated: boolean;
  sod: SoDException[] | null;
  /** SoD rule id → "ACTION_A ↔ ACTION_B", when the rules could be read. */
  sodRules: Record<string, string>;
  elevated: number | null;
  entities: LegalEntity[];
  people: [string, string][];
  names: Names;
  now: number;
};

function why(e: ApiError): string {
  if (e.status === 401) return "it did not accept your sign-in — sign out and sign in again";
  if (e.status === 403) return "your role is not granted this read";
  if (e.status === 503) return "it could not confirm your access just now (it fails closed) — reload in a minute";
  if (e.kind === "unreachable") return "the service is not reachable";
  if (e.kind === "timeout") return "the service did not answer in time";
  return explainDelegationError(e.message);
}

export const loadDelegations = cache(async (identity: SessionIdentity, pickedEntity?: string): Promise<DelegationsData> => {
  const now = Date.now();
  const [entitiesRead, principals, sodRead, rulesRead, bgRead, jitRead, ownRead] = await Promise.all([
    identity.tenantId ? listEntities(identity.tenantId, identity) : Promise.resolve(null),
    listPrincipals(identity, { pageSize: 200 }),
    listSoDExceptions(identity),
    listSoDRules(identity),
    listBreakGlassSessions(identity, { activeOnly: true }),
    listPrivilegedSessions(identity, { activeOnly: true }),
    listAllDelegations({ identity, limit: READ_LIMIT, maxPages: READ_PAGES }),
  ]);

  const entities = entitiesRead?.ok ? (entitiesRead.data ?? []) : [];
  const picked = pickedEntity && /^[0-9a-f-]{36}$/i.test(pickedEntity) ? pickedEntity : undefined;
  const entityIds = [...new Set([identity.legalEntityId, picked].filter((id): id is string => !!id))];
  const entityReads = await Promise.all(
    entityIds.map((id) => listAllDelegations({ identity: { ...identity, legalEntityId: id }, legalEntityId: id, limit: READ_LIMIT, maxPages: READ_PAGES })),
  );

  const problems: string[] = [];
  const byId = new Map<string, DelegationGrant>();
  let viewable = 0;
  let truncated = false;
  let hiddenEntity: string | null = null;
  const viewableIds: string[] = [];
  entityReads.forEach((r, i) => {
    if (!r.ok && r.error.status === 403 && entityIds[i] === picked) hiddenEntity = picked;
    if (r.ok) {
      viewable++;
      viewableIds.push(entityIds[i]);
      if (r.truncated) truncated = true;
      for (const g of r.data) byId.set(g.delegation_id, g);
    } else if (r.error.status !== 403) {
      problems.push(`Delegation register: ${why(r.error)}.`);
    }
  });
  if (ownRead.ok) {
    if (ownRead.truncated) truncated = true;
    for (const g of ownRead.data) byId.set(g.delegation_id, g);
  } else {
    problems.push(`Your own delegations: ${why(ownRead.error)}.`);
  }
  if (truncated) problems.push(`A register read stopped at ${READ_LIMIT * READ_PAGES} rows, so older grants may be missing.`);
  if (!entitiesRead?.ok && identity.tenantId) problems.push("The entity registry could not be read, so entities show by short id.");

  const people = new Map<string, string>();
  if (principals.ok) for (const p of principals.data.items ?? []) people.set(p.principal_id, p.display_name || p.email || p.principal_id);
  const entityMap = new Map(entities.map((e) => [e.legal_entity_id, e] as const));
  const names: Names = {
    person: (id) => (!id ? "—" : people.get(id) ?? person(id).name),
    entity: (id) => {
      if (!id) return "—";
      const e = entityMap.get(id);
      return e ? e.trading_name || e.legal_name : `${id.slice(0, 8)}…`;
    },
  };

  // The request form's people picker: the identity directory, else the people
  // this console knows by name; plus everyone already party to a grant, so a
  // directory outage never leaves the reader typing raw principal ids.
  const pickable = new Map(people);
  if (pickable.size === 0) for (const p of directory()) pickable.set(p.principalId, p.name);
  for (const g of byId.values()) {
    for (const id of [g.delegator_principal_id, g.delegate_principal_id]) if (!pickable.has(id)) pickable.set(id, names.person(id));
  }

  // The register in figures, counted by the service: the session entity's when
  // its register was readable, else the reader's own.
  const summaryEntity = identity.legalEntityId && viewableIds.includes(identity.legalEntityId) ? identity.legalEntityId : undefined;
  const [summaryRead, policyRead] = await Promise.all([
    getDelegationSummary({
      identity: summaryEntity ? { ...identity, legalEntityId: summaryEntity } : identity,
      legalEntityId: summaryEntity,
    }),
    getApprovalPolicy({ identity }),
  ]);
  if (!policyRead.ok) problems.push("The list of actions that need a workflow approval could not be read; the service still enforces it.");
  const summary = summaryRead.ok ? summaryRead.data : null;
  if (summary && summaryEntity) {
    const loaded = [...byId.values()].filter((g) => g.legal_entity_id === summaryEntity).length;
    if (summary.total > loaded) problems.push(`The register of ${names.entity(summaryEntity)} holds ${summary.total} grants and ${loaded} were read.`);
  }

  const elevated =
    bgRead.ok && jitRead.ok
      ? (bgRead.data.sessions ?? []).filter((s) => s.status === "ACTIVE").length +
        (jitRead.data.sessions ?? []).filter((s) => s.status === "ACTIVE").length
      : null;

  return {
    grants: [...byId.values()],
    viewableEntities: viewable,
    viewableEntityIds: viewableIds,
    summary,
    approvalBound: policyRead.ok ? policyRead.data.approval_bound_actions ?? [] : [],
    hiddenEntity,
    ownOnly: viewable === 0,
    problems: [...new Set(problems)],
    unread: !ownRead.ok && viewable === 0,
    truncated,
    sod: sodRead.ok ? (sodRead.data ?? []) : null,
    sodRules: rulesRead.ok ? Object.fromEntries((rulesRead.data ?? []).map((r) => [r.sod_rule_id, `${r.action_a} ↔ ${r.action_b}`])) : {},
    elevated,
    entities,
    people: [...pickable.entries()].sort((a, b) => a[1].localeCompare(b[1])),
    names,
    now,
  };
});

// ── evidence reads, loaded only on the tab that shows them ───────────────────

export type EvidenceRead<T> = { rows: T[]; problems: string[]; unread: boolean; truncated: boolean };

/** Merge one scope read per viewable entity plus the reader's own, keyed by id. */
async function readScopes<T>(
  identity: SessionIdentity,
  entityIds: string[],
  read: (identity: SessionIdentity, entity?: string) => Promise<{ ok: true; data: T[]; truncated?: boolean } | { ok: false; error: ApiError }>,
  keyOf: (row: T) => string,
  noun: string,
): Promise<EvidenceRead<T>> {
  const reads = await Promise.all([read(identity), ...entityIds.map((id) => read({ ...identity, legalEntityId: id }, id))]);
  const byKey = new Map<string, T>();
  const problems: string[] = [];
  let ok = 0;
  let truncated = false;
  for (const r of reads) {
    if (r.ok) {
      ok++;
      if (r.truncated) truncated = true;
      for (const row of r.data) byKey.set(keyOf(row), row);
    } else if (r.error.status !== 403) {
      problems.push(`${noun}: ${why(r.error)}.`);
    }
  }
  if (truncated) problems.push(`${noun}: only the newest 1,000 per scope are listed.`);
  return { rows: [...byKey.values()], problems: [...new Set(problems)], unread: ok === 0, truncated };
}

/** The lifecycle event log (every transition) across the register the reader can see. */
export const loadEventLog = cache(async (identity: SessionIdentity, entityIds: string): Promise<EvidenceRead<HistoryEntry>> =>
  readScopes(
    identity,
    entityIds ? entityIds.split(",") : [],
    (id, entity) => listDelegationHistory({ identity: id, legalEntityId: entity }),
    (e) => String(e.history_id),
    "Lifecycle history",
  ),
);

/** Refused attempts to grant or widen authority, across the register the reader can see. */
export const loadRefusals = cache(async (identity: SessionIdentity, entityIds: string): Promise<EvidenceRead<RefusedEscalation>> =>
  readScopes(
    identity,
    entityIds ? entityIds.split(",") : [],
    (id, entity) => listDelegationRefusals({ identity: id, legalEntityId: entity }),
    (r) => r.refused_id,
    "Refused attempts",
  ),
);
