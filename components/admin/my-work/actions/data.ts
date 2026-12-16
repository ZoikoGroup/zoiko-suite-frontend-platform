// Assigned Actions: the reads one render needs. Everything a reader can change
// lives in the URL (lib/my-work-actions.ts), so the page renders on the server
// with no client state.
//
// Sources, read live with the caller's own session:
// - obligations-svc. Every list is authorised at ONE legal entity, so the
//   register is read entity by entity: the entities the summary names (a
//   platform-scope read), else the session's own entity. Reading an entity is
//   what the Team tab rests on: no read grant, no row. Where the caller holds
//   no read grant, they still get the obligations they OWN (obligations-svc
//   answers owner_principal_id = the caller without the grant), on every
//   entity of the tenant, so an owner always sees their own work.
// - exception-escalation-svc: cases whose assignee is the caller, one read per
//   status so an old open case is never hidden behind newer closed ones.
// - workflow-svc: pending OBLIGATION_REVIEW approvals, which put an obligation
//   "In review". The tenant-wide list needs WORKFLOW_READ; the caller's own
//   requests (/v1/workflows/mine) need nothing, so both are merged.

import type { SessionIdentity } from "@/lib/auth";
import { apiGet, type ApiError, type ApiResult, type Identity } from "@/lib/api/client";
import * as O from "@/lib/api/obligations";
import { listEscalatedExceptions, type ExceptionCaseStatus } from "@/lib/api/compliance";
import { listEntities, type LegalEntity } from "@/lib/api/tenants";
import { listPrincipals } from "@/lib/api/identity";
import { listMyWork, listWorkflows } from "@/lib/api/workflow";
import { person } from "@/lib/directory";
import { businessHorizon, dueSoonBusinessDays } from "@/lib/my-work-tasks";
import {
  exceptionRow,
  obligationRow,
  splitTabs,
  type ActionRow,
  type CaseRecord,
  type Names,
  type ObligationRecord,
  type TabKey,
} from "@/lib/my-work-actions";

export type SourceProblem = { source: string; message: string };

export type ActionsData = {
  tabs: Record<TabKey, ActionRow[]>;
  /** Sources that could not be read, in words; the rows they hold are missing. */
  problems: SourceProblem[];
  /** Every obligation read failed: "Assigned to me" may be incomplete, Team is unknown. */
  obligationsUnread: boolean;
  /** The exception cases could not be read. */
  casesUnread: boolean;
  /** No platform-scope summary: only the session's own entity was read. */
  scopedToSession: boolean;
  /** Entities whose obligations were read (the Team tab's reach). */
  readEntities: number;
  truncated: boolean;
  names: Names;
  asOf: string;
  now: number;
  horizonDays: number;
};

/** The caller's own obligations on one entity: allowed without OBLIGATION_READ. */
async function listOwned(legalEntityId: string, identity: Identity, owner: string, cap = 2000): Promise<ApiResult<ObligationRecord[]>> {
  const out: ObligationRecord[] = [];
  let cursor: string | undefined;
  while (out.length < cap) {
    let next: string | undefined;
    const r = await apiGet<ObligationRecord[]>("obligations", "/v1/obligations", {
      identity,
      query: { legal_entity_id: legalEntityId, owner_principal_id: owner, limit: 200, cursor },
      onHeaders: (h) => {
        next = h.get("X-Next-Cursor") || undefined;
      },
    });
    if (!r.ok) return r;
    if (!Array.isArray(r.data)) return { ok: false, error: { kind: "malformed", message: "obligations returned a non-array list" } };
    out.push(...r.data);
    if (!next) break;
    cursor = next;
  }
  return { ok: true, data: out };
}

const CASE_STATUSES: ExceptionCaseStatus[] = ["OPEN", "INVESTIGATING", "ESCALATED", "RESOLVED", "CLOSED"];
const PENDING = new Set(["PENDING", "ESCALATED"]);

function why(e: ApiError): string {
  if (e.status === 403) return "your grants do not allow this read";
  if (e.status === 503) return "the service could not confirm your access just now, so it refused the read (it fails closed). Reload in a minute";
  if (e.kind === "unreachable") return "the service is not reachable";
  if (e.kind === "timeout") return "the service did not answer in time";
  return e.message;
}

export async function loadActions(identity: SessionIdentity): Promise<ActionsData> {
  const me = identity.principalId;
  const [summary, entitiesRead, principals, reviewsAll, mine, caseReads] = await Promise.all([
    O.getObligationSummary(identity),
    identity.tenantId ? listEntities(identity.tenantId, identity) : Promise.resolve(null),
    listPrincipals(identity, { pageSize: 200 }),
    listWorkflows(identity, { workflowType: "OBLIGATION_REVIEW", limit: 200 }),
    listMyWork(identity, "requested"),
    Promise.all(CASE_STATUSES.map((status) => listEscalatedExceptions(identity, { status, assignedToUser: me, limit: 200 }))),
  ]);

  // Names: the identity directory and the entity registry, else short ids.
  const people = new Map<string, string>();
  if (principals.ok) for (const p of principals.data.items ?? []) people.set(p.principal_id, p.display_name || p.email || p.principal_id);
  const entityMap = new Map<string, LegalEntity>();
  if (entitiesRead?.ok) for (const e of entitiesRead.data ?? []) entityMap.set(e.legal_entity_id, e);
  const names: Names = {
    person: (id) => (!id ? "—" : id === me ? "You" : people.get(id) ?? person(id).name),
    entity: (id) => {
      if (!id) return "—";
      const e = entityMap.get(id);
      return e ? e.trading_name || e.legal_name : `${id.slice(0, 8)}…`;
    },
  };

  // Obligations, entity by entity.
  // An empty map means the tenant holds no obligations yet, not that the
  // session has no entity: read the session's own entity as when there is no
  // summary, so an empty tenant shows an empty list instead of an error.
  const summarised = summary.ok ? summary.data.obligations_by_entity : undefined;
  const byEntity = summarised && Object.keys(summarised).length > 0 ? summarised : undefined;
  const scopedToSession = !byEntity;
  const targets = byEntity ? Object.keys(byEntity) : identity.legalEntityId ? [identity.legalEntityId] : [];
  const reads = await Promise.all(
    targets.map(async (entityId) => ({ entityId, r: await O.listAllObligations(entityId, { ...identity, legalEntityId: entityId }) })),
  );
  const obligations: ObligationRecord[] = [];
  const problems: SourceProblem[] = [];
  let truncated = false;
  let readEntities = 0;
  const fullyRead = new Set<string>();
  for (const { entityId, r } of reads) {
    if (r.ok) {
      readEntities++;
      fullyRead.add(entityId);
      obligations.push(...(r.data.obligations as ObligationRecord[]));
      truncated ||= r.data.truncated;
    } else if (r.error.status !== 403) {
      problems.push({ source: `Obligations of ${names.entity(entityId)}`, message: why(r.error) });
    }
  }
  // No read grant (or no summary): the caller's own obligations, entity by
  // entity across the tenant. A 403 here only means the entity holds nothing
  // of theirs to show.
  const ownTargets = [...new Set([...targets, ...(scopedToSession ? entityMap.keys() : [])])].filter((e) => !fullyRead.has(e));
  const owned = await Promise.all(ownTargets.map(async (entityId) => ({ entityId, r: await listOwned(entityId, { ...identity, legalEntityId: entityId }, me) })));
  let ownRead = 0;
  for (const { entityId, r } of owned) {
    if (r.ok) {
      ownRead++;
      obligations.push(...r.data);
    } else if (r.error.status !== 403) {
      problems.push({ source: `Your obligations on ${names.entity(entityId)}`, message: why(r.error) });
    }
  }
  const obligationsUnread = readEntities === 0 && ownRead === 0;
  if (targets.length === 0 && ownTargets.length === 0) problems.push({ source: "Obligations", message: "your session names no legal entity to read" });

  // Pending reviews, by the obligation they are about.
  const reviewOf = new Map<string, string>();
  const reviewRecords = [
    ...(reviewsAll.ok ? reviewsAll.data.records : []),
    ...(mine.ok ? mine.data.records.filter((w) => w.workflow_type === "OBLIGATION_REVIEW") : []),
  ];
  for (const w of reviewRecords) {
    if (!PENDING.has(String(w.workflow_status))) continue;
    if ((w.subject_type ?? "").toLowerCase() !== "obligation" || !w.subject_id) continue;
    if (!reviewOf.has(w.subject_id)) reviewOf.set(w.subject_id, w.workflow_instance_id);
  }

  // Exception cases assigned to the caller.
  const caseFailure = caseReads.find((r) => !r.ok);
  const cases: CaseRecord[] = [];
  for (const r of caseReads) if (r.ok) cases.push(...(r.data as CaseRecord[]));
  if (caseFailure && !caseFailure.ok) problems.push({ source: "Exception cases", message: why(caseFailure.error) });

  const now = Date.now();
  const horizonDays = dueSoonBusinessDays();
  const horizon = businessHorizon(now, horizonDays);
  const seen = new Set<string>();
  const rows: ActionRow[] = [];
  for (const o of obligations) {
    if (seen.has(o.obligation_id)) continue;
    seen.add(o.obligation_id);
    rows.push(obligationRow(o, { names, now, horizon, reviewOf: (id) => reviewOf.get(id) }));
  }
  for (const c of cases) {
    // The filter is the service's; the check here keeps a foreign row out even if it were ignored.
    if (c.assigned_to_user !== me || seen.has(c.exception_case_id)) continue;
    seen.add(c.exception_case_id);
    rows.push(exceptionRow(c, { names }));
  }

  const tabs = splitTabs(rows, me);

  return {
    tabs,
    problems,
    obligationsUnread,
    casesUnread: !!caseFailure,
    scopedToSession,
    readEntities,
    truncated,
    names,
    asOf: new Date(now).toISOString(),
    now,
    horizonDays,
  };
}
