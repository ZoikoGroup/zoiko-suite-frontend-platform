// Obligations console: URL state and the reads one render needs.
//
// Everything a reader can change lives in the URL (?tab, ?q, filters, ?page,
// ?size, ?id, ?pane, ?new, ?drawer), so a filtered view or an open record can
// be bookmarked and shared, and the page renders on the server.
//
// obligations-svc authorizes every list at ONE legal entity (OBLIGATION_READ on
// that entity), so the register is read entity by entity. The summary
// (platform-scope read) names the entities that hold obligations; without it the
// console reads the session's own entity only, and says so.

import type { ApiError, ApiResult } from "@/lib/api/client";
import type { SessionIdentity } from "@/lib/auth";
import * as O from "@/lib/api/obligations";
import { listEntities, type LegalEntity } from "@/lib/api/tenants";
import { listPrincipals } from "@/lib/api/identity";
import { listAllJurisdictions, type Jurisdiction } from "@/lib/api/jurisdictions/registry";
import { listControlTestDefinitions, type ControlTestDefinition } from "@/lib/api/policies";
import { listWorkflows, type WorkflowInstance } from "@/lib/api/workflow";
import { person } from "@/lib/directory";
import { buildModel, type Model, type RowFilter } from "./model";

export const BASE = "/admin/obligations";

export type Query = {
  /** Register tab: all | due | overdue | review | archived. */
  tab?: string;
  q?: string;
  entity?: string;
  jurisdiction?: string;
  source?: string;
  status?: string;
  page?: string;
  size?: string;
  /** The obligation open in the details card. */
  id?: string;
  /** "review": the Request Review form in the card. */
  pane?: string;
  /** "closed" keeps the card shut until a row is picked. */
  drawer?: string;
  /** "1": the Add Obligation panel under the header; "evaluate": Evaluate from Rule. */
  new?: string;
  /** The catalogue definition Evaluate starts from (linked from the catalogue). */
  definition?: string;
};

const KEYS: (keyof Query)[] = ["tab", "q", "entity", "jurisdiction", "source", "status", "page", "size", "id", "pane", "drawer", "new", "definition"];

export function queryOf(params: Record<string, string | string[] | undefined>): Query {
  const out: Query = {};
  for (const k of KEYS) {
    const v = params[k];
    const one = Array.isArray(v) ? v[0] : v;
    if (one) out[k] = one;
  }
  return out;
}

/** A link to this page with `changes` applied over `base` (undefined drops a key). */
export function href(base: Query, changes: Query = {}): string {
  const merged: Query = { ...base, ...changes };
  const sp = new URLSearchParams();
  for (const k of KEYS) {
    const v = merged[k];
    if (v !== undefined && v !== "") sp.set(k, v);
  }
  const s = sp.toString();
  return s ? `${BASE}?${s}` : BASE;
}

export const FILTER_KEYS = ["q", "entity", "jurisdiction", "source", "status"] as const;

export function filterOf(q: Query): RowFilter {
  return { tab: q.tab, q: q.q, entity: q.entity, jurisdiction: q.jurisdiction, source: q.source, status: q.status };
}

export function isFiltered(q: Query): boolean {
  return FILTER_KEYS.some((k) => !!q[k]);
}

export const PAGE_SIZES = [10, 25, 50] as const;

export function pageOf(q: Query): { page: number; size: number } {
  const size = PAGE_SIZES.includes(Number(q.size) as (typeof PAGE_SIZES)[number]) ? Number(q.size) : 10;
  const page = Math.max(1, Math.floor(Number(q.page) || 1));
  return { page, size };
}

/** One read's outcome, kept with its error so a panel can say what failed. */
export type Read<T> = { data: T | null; error: ApiError | null };

export function settle<T>(r: ApiResult<T>): Read<T> {
  return r.ok ? { data: r.data, error: null } : { data: null, error: r.error };
}

export type Person = { id: string; name: string };

export type ConsoleData = {
  asOf: number;
  model: Model;
  /** Entities whose register was read, and those that refused or failed. */
  readEntities: string[];
  entityErrors: { entityId: string; name: string; error: ApiError }[];
  /** No summary: only the session's entity was read. */
  scopedToSession: boolean;
  /** Entities (names) whose whole register was refused, so only the caller's own obligations there were read. */
  ownedOnly: string[];
  obligations: Read<O.Obligation[]>;
  clocksError: ApiError | null;
  reviewsError: ApiError | null;
  truncated: boolean;
  entities: Map<string, LegalEntity>;
  jurisdictions: Map<string, Jurisdiction>;
  people: Person[];
  names: Map<string, string>;
  controls: ControlTestDefinition[];
};

export function entityName(entities: Map<string, LegalEntity>, id: string): string {
  const e = entities.get(id);
  return e ? e.trading_name || e.legal_name : `${id.slice(0, 8)}…`;
}

/** Review workflows that point at an obligation (Request Review) or one of its clocks (waiver / N-A). */
const REVIEW_TYPES = new Set(["OBLIGATION_REVIEW", "OBLIGATION_WAIVER", "OBLIGATION_NOT_APPLICABLE"]);

async function readReviews(identity: SessionIdentity): Promise<Read<WorkflowInstance[]>> {
  const r = await listWorkflows(identity, { limit: 200 });
  if (!r.ok) return { data: null, error: r.error };
  return { data: r.data.records.filter((w) => REVIEW_TYPES.has(w.workflow_type)), error: null };
}

export async function loadConsole(identity: SessionIdentity): Promise<ConsoleData> {
  const asOf = Date.now();
  const [summary, entitiesRead, jurisdictionsRead, principals, reviews, controlsRead] = await Promise.all([
    O.getObligationSummary(identity),
    identity.tenantId ? listEntities(identity.tenantId, identity) : Promise.resolve({ ok: false, error: { kind: "http", message: "no tenant in session" } } as ApiResult<LegalEntity[]>),
    listAllJurisdictions(identity),
    listPrincipals(identity, { pageSize: 200 }),
    readReviews(identity),
    listControlTestDefinitions(identity, undefined, 200),
  ]);

  const entities = new Map<string, LegalEntity>();
  if (entitiesRead.ok) for (const e of entitiesRead.data ?? []) entities.set(e.legal_entity_id, e);
  const jurisdictions = new Map<string, Jurisdiction>();
  if (jurisdictionsRead.ok) for (const j of jurisdictionsRead.data) jurisdictions.set(j.jurisdiction_id, j);

  // Which entities to read: those the summary says hold obligations, else the session's own.
  const byEntity = summary.ok ? summary.data.obligations_by_entity : undefined;
  const scopedToSession = !byEntity;
  const targets = byEntity ? Object.keys(byEntity) : identity.legalEntityId ? [identity.legalEntityId] : [];

  const reads = await Promise.all(
    targets.map(async (entityId) => {
      const caller = { ...identity, legalEntityId: entityId };
      const [obl, clk] = await Promise.all([O.listAllObligations(entityId, caller), O.listEntityClocks(entityId, caller)]);
      // No read grant on the entity's register: the caller's own obligations
      // there, which obligations-svc lets an owner list. Without this an owner
      // such as hr.director@ saw "the register could not be read" and none of
      // their own rows (hand walkthrough 22 Dec 2026).
      const own =
        !obl.ok && obl.error.status === 403 && identity.principalId
          ? await O.listAllObligations(entityId, caller, undefined, identity.principalId)
          : null;
      return { entityId, obl, clk, own };
    }),
  );

  const obligations: O.Obligation[] = [];
  const clocks: O.Clock[] = [];
  const entityErrors: ConsoleData["entityErrors"] = [];
  const readEntities: string[] = [];
  const ownedOnly: string[] = [];
  let truncated = false;
  let clocksError: ApiError | null = null;
  for (const { entityId, obl, clk, own } of reads) {
    if (obl.ok) {
      readEntities.push(entityId);
      obligations.push(...obl.data.obligations);
      truncated ||= obl.data.truncated;
    } else if (own?.ok) {
      readEntities.push(entityId);
      ownedOnly.push(entityName(entities, entityId));
      obligations.push(...own.data.obligations);
      truncated ||= own.data.truncated;
    } else {
      entityErrors.push({ entityId, name: entityName(entities, entityId), error: obl.error });
    }
    if (clk.ok) clocks.push(...clk.data.clocks);
    else clocksError ??= clk.error;
  }
  const allFailed = targets.length > 0 && readEntities.length === 0;

  // Names for owners and reviewers: the identity directory, else the console's known accounts.
  const names = new Map<string, string>();
  const people: Person[] = [];
  if (principals.ok) {
    for (const p of principals.data.items ?? []) {
      const name = p.display_name || p.email || p.principal_id;
      names.set(p.principal_id, name);
      if (p.principal_type === "HUMAN" && (p.status === "ACTIVE" || !p.status)) people.push({ id: p.principal_id, name });
    }
  }
  people.sort((a, b) => a.name.localeCompare(b.name));
  const nameOf = (id: string | null | undefined) => (id ? names.get(id) ?? person(id).name : "—");

  const model = buildModel({
    obligations,
    clocks,
    reviews: reviews.data ?? [],
    entities,
    jurisdictions,
    nameOf,
    asOf,
  });

  return {
    asOf,
    model,
    readEntities,
    entityErrors,
    scopedToSession,
    ownedOnly,
    obligations: allFailed ? { data: null, error: entityErrors[0].error } : { data: obligations, error: null },
    clocksError,
    reviewsError: reviews.error,
    truncated,
    entities,
    jurisdictions,
    people,
    names,
    controls: controlsRead.ok ? controlsRead.data.items : [],
  };
}

/** The details card's extra reads for one obligation: its control links. */
export async function loadLinks(identity: SessionIdentity, row: { id: string; entityId: string }): Promise<Read<O.ControlLink[]>> {
  return settle(await O.listControlLinks(row.id, { ...identity, legalEntityId: row.entityId }, true));
}
