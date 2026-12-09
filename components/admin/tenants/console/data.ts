// Tenants & Entities console: the reads one render needs, live with the
// reader's own session, mapped into lib/tenants-console.ts's inputs.
//
// tenant-entity-registry-svc answers every list as {items, next_cursor} (50 a
// page unless asked), so lists are read here to the end, 200 at a time. Row-
// level security scopes every read to the session's own tenant. Relationships
// and jurisdiction assignments exist only per entity, so they cost one read
// per entity; that is bounded, and the page says when it has been.
//
// A read that fails is named under "Partial data" and its figures show "—".

import { cache } from "react";
import type { SessionIdentity } from "@/lib/auth";
import { apiGet, type ApiError, type ApiResult } from "@/lib/api/client";
import { getResidencyPolicy, getTenant, resolveTenantRegion, type EntityHierarchy, type EntityJurisdictionAssignment, type LegalEntity, type ResidencyRegion, type Workspace } from "@/lib/api/tenants";
import type { ApprovalRequest, EntityRegistryConflict, TenantHostBinding, TenantLifecycleEvent } from "@/lib/api/tenants-org";
import { listJurisdictions } from "@/lib/api/jurisdictions/registry";
import { listPrincipals } from "@/lib/api/identity";
import { buildModel, type Input, type Juris, type Model, type Policy, type Region } from "@/lib/tenants-console";

/** Entities whose relationships and jurisdiction assignments are read (one request each). */
export const PER_ENTITY_LIMIT = 25;
const PAGE = 200;
const MAX_PAGES = 10;

export type TenantsData = {
  input: Input;
  model: Model;
  read: { tenant: boolean; entities: boolean };
  problems: string[];
  /** The tenant itself could not be read. */
  unread: boolean;
  tenantId: string;
};

function why(e: ApiError): string {
  if (e.status === 401) return "it did not accept your sign-in. Sign out and sign in again";
  if (e.status === 403) return "your role is not granted this read";
  if (e.status === 404) return "it has no record of it";
  if (e.status === 503) return "it could not confirm your access just now. Reload in a minute";
  if (e.kind === "unreachable") return "the service is not reachable";
  if (e.kind === "timeout") return "the service did not answer in time";
  return e.message;
}

/** Every page of a registry list ({items, next_cursor}; a bare array is accepted too). */
async function all<T>(path: string, identity: SessionIdentity, query: Record<string, string> = {}): Promise<ApiResult<T[]>> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let n = 0; n < MAX_PAGES; n++) {
    const r = await apiGet<unknown>("tenantRegistry", path, { identity, query: { ...query, limit: PAGE, cursor } });
    if (!r.ok) return r;
    if (Array.isArray(r.data)) {
      out.push(...(r.data as T[]));
      break;
    }
    const body = r.data as { items?: unknown; next_cursor?: string } | null;
    if (!Array.isArray(body?.items)) return { ok: false, error: { kind: "malformed", message: `${path} answered in an unexpected shape` } };
    out.push(...(body.items as T[]));
    cursor = body.next_cursor || undefined;
    if (!cursor) break;
  }
  return { ok: true, data: out };
}

export const loadTenants = cache(async (identity: SessionIdentity): Promise<TenantsData> => {
  const now = Date.now();
  const tenantId = identity.tenantId;
  const problems: string[] = [];

  const [tenantRead, regionRead, entitiesRead, workspacesRead, regionsRead, approvalsRead, conflictsRead, lifecycleRead, hostsRead, jurisRead, peopleRead] =
    await Promise.all([
      getTenant(tenantId, identity),
      resolveTenantRegion(tenantId, identity),
      all<LegalEntity>(`/v1/tenants/${tenantId}/entities`, identity),
      all<Workspace>(`/v1/tenants/${tenantId}/workspaces`, identity),
      all<ResidencyRegion>("/v1/residency-regions", identity),
      all<ApprovalRequest>("/v1/approval-requests", identity, { status: "all" }),
      all<EntityRegistryConflict>("/v1/registry-conflicts", identity, { status: "all" }),
      all<TenantLifecycleEvent>(`/v1/tenants/${tenantId}/lifecycle-history`, identity),
      all<TenantHostBinding>(`/v1/tenants/${tenantId}/host-bindings`, identity),
      listJurisdictions(identity),
      listPrincipals(identity, { status: "ACTIVE", principalType: "HUMAN", pageSize: 200 }),
    ]);

  if (!tenantRead.ok) problems.push(`Your tenant: ${why(tenantRead.error)}.`);
  if (!entitiesRead.ok) problems.push(`Legal entities: ${why(entitiesRead.error)}.`);
  if (!workspacesRead.ok) problems.push(`Workspaces: ${why(workspacesRead.error)}.`);
  if (!regionsRead.ok) problems.push(`Residency regions: ${why(regionsRead.error)}. Regions show as not set.`);
  if (!approvalsRead.ok) problems.push(`Change requests: ${why(approvalsRead.error)}.`);
  if (!conflictsRead.ok) problems.push(`Registry duplicates: ${why(conflictsRead.error)}.`);
  if (!lifecycleRead.ok) problems.push(`Tenant lifecycle history: ${why(lifecycleRead.error)}.`);
  if (!hostsRead.ok) problems.push(`Hostnames: ${why(hostsRead.error)}.`);
  if (!jurisRead.ok) problems.push(`Jurisdiction names (jurisdiction-rules-svc): ${why(jurisRead.error)}. Jurisdictions show by short id.`);
  if (!peopleRead.ok) problems.push(`People (identity directory): ${why(peopleRead.error)}. User counts show "—".`);
  // 409 is the documented "no region assigned yet", not a failure.
  if (!regionRead.ok && regionRead.error.status !== 409) problems.push(`Tenant hosting region: ${why(regionRead.error)}.`);

  const entities = entitiesRead.ok ? entitiesRead.data : [];
  const tenant = tenantRead.ok ? tenantRead.data : null;

  // Residency policies (no list route): the tenant default plus every one an entity names.
  const policyIds = [...new Set([tenant?.default_data_residency_policy_id, ...entities.map((e) => e.data_residency_policy_id)].filter((v): v is string => !!v))];
  const policyReads = await Promise.all(policyIds.map((id) => getResidencyPolicy(id, identity)));
  const policies = new Map<string, Policy>();
  let policyFails = 0;
  policyReads.forEach((r) => {
    if (!r.ok) {
      policyFails += 1;
      return;
    }
    const p = r.data;
    policies.set(p.data_residency_policy_id, {
      id: p.data_residency_policy_id,
      code: p.policy_code,
      name: p.policy_name,
      mode: p.residency_mode,
      conflict: p.conflict_resolution_mode,
      regionId: p.residency_region_id ?? null,
      active: p.active_flag,
    });
  });
  if (policyFails) problems.push(`${policyFails} residency ${policyFails === 1 ? "policy" : "policies"} could not be read, so some regions show as not set.`);

  // Per-entity reads: relationships and jurisdiction assignments.
  const scanned = entities.slice(0, PER_ENTITY_LIMIT);
  const [hierReads, assignReads] = await Promise.all([
    Promise.all(scanned.map((e) => all<EntityHierarchy>(`/v1/entities/${e.legal_entity_id}/hierarchies`, identity))),
    Promise.all(scanned.map((e) => all<EntityJurisdictionAssignment>(`/v1/entities/${e.legal_entity_id}/jurisdictions`, identity))),
  ]);
  const hierarchies = new Map<string, EntityHierarchy>();
  hierReads.forEach((r) => r.ok && r.data.forEach((h) => hierarchies.set(h.hierarchy_id, h)));
  const assignments = new Map<string, EntityJurisdictionAssignment[]>();
  assignReads.forEach((r, n) => r.ok && assignments.set(scanned[n].legal_entity_id, r.data));
  if (entities.length > scanned.length)
    problems.push(`Parent/subsidiary links and extra jurisdictions are read for the first ${scanned.length} of ${entities.length} entities only.`);
  const hierFails = hierReads.filter((r) => !r.ok).length;
  if (hierFails) problems.push(`Parent/subsidiary links could not be read for ${hierFails} ${hierFails === 1 ? "entity" : "entities"}.`);

  const regions = new Map<string, Region>(
    (regionsRead.ok ? regionsRead.data : []).map((r) => [r.residency_region_id, { id: r.residency_region_id, code: r.region_code, name: r.region_name }]),
  );
  let tenantRegion: Region | null = null;
  if (regionRead.ok) {
    const hit = [...regions.values()].find((r) => r.code === regionRead.data.region_code);
    tenantRegion = hit ?? { id: regionRead.data.region_code, code: regionRead.data.region_code, name: regionRead.data.region_name || regionRead.data.region_code };
  }
  const jurisdictions = new Map<string, Juris>(
    (jurisRead.ok ? jurisRead.data : []).map((j) => [j.jurisdiction_id, { id: j.jurisdiction_id, code: j.jurisdiction_code, name: j.jurisdiction_name }]),
  );

  const input: Input = {
    now,
    tenant,
    tenantRegion,
    entities,
    workspaces: workspacesRead.ok ? workspacesRead.data : [],
    policies,
    regions,
    jurisdictions,
    assignments: scanned.length && assignReads.every((r) => !r.ok) ? null : assignments,
    hierarchies: [...hierarchies.values()],
    approvals: approvalsRead.ok ? approvalsRead.data : null,
    conflicts: conflictsRead.ok ? conflictsRead.data : null,
    lifecycle: lifecycleRead.ok ? lifecycleRead.data : null,
    hosts: hostsRead.ok ? hostsRead.data : null,
    people: peopleRead.ok
      ? { count: peopleRead.data.items.filter((p) => p.status === "ACTIVE").length, more: !!peopleRead.data.next_cursor }
      : null,
  };

  return {
    input,
    model: buildModel(input),
    read: { tenant: tenantRead.ok, entities: entitiesRead.ok },
    problems,
    unread: !tenantRead.ok,
    tenantId,
  };
});
