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

import { cache } from "react";
import type { SessionIdentity } from "@/lib/auth";
import type { ApiError } from "@/lib/api/client";
import { explainDelegationError, listDelegations, type DelegationGrant } from "@/lib/api/delegations";
import { listBreakGlassSessions, listPrivilegedSessions, listSoDExceptions, listSoDRules, type SoDException } from "@/lib/api/authorization";
import { listEntities, type LegalEntity } from "@/lib/api/tenants";
import { listPrincipals } from "@/lib/api/identity";
import { directory, person } from "@/lib/directory";
import type { Names } from "@/lib/delegated-authority";

const READ_LIMIT = 500;

export type DelegationsData = {
  grants: DelegationGrant[];
  /** Entities whose whole register was readable (DELEGATION_VIEW). */
  viewableEntities: number;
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
    listDelegations({ identity, limit: READ_LIMIT }),
  ]);

  const entities = entitiesRead?.ok ? (entitiesRead.data ?? []) : [];
  const picked = pickedEntity && /^[0-9a-f-]{36}$/i.test(pickedEntity) ? pickedEntity : undefined;
  const entityIds = [...new Set([identity.legalEntityId, picked].filter((id): id is string => !!id))];
  const entityReads = await Promise.all(
    entityIds.map((id) => listDelegations({ identity: { ...identity, legalEntityId: id }, legalEntityId: id, limit: READ_LIMIT })),
  );

  const problems: string[] = [];
  const byId = new Map<string, DelegationGrant>();
  let viewable = 0;
  let truncated = false;
  let hiddenEntity: string | null = null;
  entityReads.forEach((r, i) => {
    if (!r.ok && r.error.status === 403 && entityIds[i] === picked) hiddenEntity = picked;
    if (r.ok) {
      viewable++;
      if (r.data.length >= READ_LIMIT) truncated = true;
      for (const g of r.data) byId.set(g.delegation_id, g);
    } else if (r.error.status !== 403) {
      problems.push(`Delegation register: ${why(r.error)}.`);
    }
  });
  if (ownRead.ok) {
    if (ownRead.data.length >= READ_LIMIT) truncated = true;
    for (const g of ownRead.data) byId.set(g.delegation_id, g);
  } else {
    problems.push(`Your own delegations: ${why(ownRead.error)}.`);
  }
  if (truncated) problems.push(`A register read hit its ${READ_LIMIT}-row limit, so older grants may be missing.`);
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

  const elevated =
    bgRead.ok && jitRead.ok
      ? (bgRead.data.sessions ?? []).filter((s) => s.status === "ACTIVE").length +
        (jitRead.data.sessions ?? []).filter((s) => s.status === "ACTIVE").length
      : null;

  return {
    grants: [...byId.values()],
    viewableEntities: viewable,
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
