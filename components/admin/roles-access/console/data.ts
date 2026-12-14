// Roles & Access console: the reads one render needs, live with the reader's
// own session, mapped into lib/roles-access.ts's inputs.
//
// - access-control-svc: role definitions, their permission sets, the
//   permission taxonomy (risk tiers), role templates and open access-review
//   campaigns (each read once for its items). Reads need only a signed-in
//   principal in the tenant.
// - authorization-svc: the roles it enforces (to show platform roles that were
//   never authored here, with their permission sets), the live grants with
//   each holder's standing (iam.assignment.read), SoD rules and exceptions,
//   and ABAC conditions. The administrator reads answer 403 to everyone else;
//   a figure built on one shows "—", never zero, and the reason is listed
//   under "Partial data".
// - identity + tenant registry: names for people and entities.

import { cache } from "react";
import type { SessionIdentity } from "@/lib/auth";
import type { ApiError } from "@/lib/api/client";
import {
  explainAccessControlError,
  getReviewCampaign,
  listAllPermissionBundles,
  listPermissionDefinitions,
  listReviewCampaigns,
  listRoleDefinitions,
  listRoleTemplates,
  type PermissionBundleDef,
  type RoleTemplate,
} from "@/lib/api/access-control";
import {
  listABACRules,
  listPermissionBundles as listAuthzBundles,
  listRoleAssignments,
  listRoles,
  listSoDExceptions,
  listSoDRules,
} from "@/lib/api/authorization";
import { listEntities, type LegalEntity } from "@/lib/api/tenants";
import { listPrincipals } from "@/lib/api/identity";
import { directory, person } from "@/lib/directory";
import { buildModel, unreadOf, unreadOfAll, type Bundle, type Campaign, type Causes, type Input, type Model, type Names, type Role, type Tier } from "@/lib/roles-access";

const ASSIGNMENT_LIMIT = 2000;
const CAMPAIGN_LIMIT = 25;
const PLATFORM_ROLE_LIMIT = 80;

export type RolesAccessData = {
  model: Model;
  /** Which figures could be read (false → shown as "—"). */
  can: { roles: boolean; assignments: boolean; sod: boolean; reviews: boolean };
  /** For each unreadable figure, whether the reader's role was refused (403) or the source did not answer. */
  cause: Causes;
  problems: string[];
  /** Nothing about roles could be read at all. */
  unread: boolean;
  templates: RoleTemplate[];
  entities: LegalEntity[];
  people: [string, string][];
  names: Names;
  now: number;
};

function why(e: ApiError): string {
  if (e.status === 401) return "it did not accept your sign-in. Sign out and sign in again";
  if (e.status === 403) return "your role is not granted this read";
  if (e.status === 503) return "it could not confirm your access just now (it fails closed). Reload in a minute";
  if (e.kind === "unreachable") return "the service is not reachable";
  if (e.kind === "timeout") return "the service did not answer in time";
  return explainAccessControlError(e.message);
}

function tier(t: string): Tier {
  return t === "CRITICAL" || t === "HIGH" ? t : "STANDARD";
}

function bundleOf(b: PermissionBundleDef): Bundle {
  return {
    id: b.bundle_id,
    code: b.bundle_code,
    actions: b.permitted_actions ?? [],
    active: b.active_flag,
    template: !!b.template_code,
    version: b.record_version ?? 0,
    createdAt: b.created_at,
    updatedAt: b.updated_at,
    updatedBy: b.updated_by_principal_id ?? null,
  };
}

export const loadRolesAccess = cache(async (identity: SessionIdentity, selectedRoleId?: string): Promise<RolesAccessData> => {
  const now = Date.now();
  const [defsRead, bundlesRead, permsRead, templatesRead, campaignsRead, authzRolesRead, assignRead, rulesRead, excRead, abacRead, entitiesRead, principals] =
    await Promise.all([
      listRoleDefinitions(identity),
      listAllPermissionBundles(identity),
      listPermissionDefinitions(identity),
      listRoleTemplates(identity),
      listReviewCampaigns(identity, { status: "OPEN", limit: CAMPAIGN_LIMIT }),
      listRoles(identity),
      listRoleAssignments(identity, { includeUsage: true, limit: ASSIGNMENT_LIMIT }),
      listSoDRules(identity),
      listSoDExceptions(identity),
      listABACRules(identity),
      identity.tenantId ? listEntities(identity.tenantId, identity) : Promise.resolve(null),
      listPrincipals(identity, { pageSize: 200 }),
    ]);

  const problems: string[] = [];
  if (!defsRead.ok) problems.push(`Role catalogue (access-control): ${why(defsRead.error)}.`);
  if (!bundlesRead.ok) problems.push(`Permission sets: ${why(bundlesRead.error)}.`);
  if (!permsRead.ok) problems.push(`Permission risk tiers: ${why(permsRead.error)}. Every permission is treated as Standard.`);
  if (!authzRolesRead.ok) problems.push(`Platform roles (authorization): ${why(authzRolesRead.error)}.`);
  if (!assignRead.ok) problems.push(`Role assignments: ${why(assignRead.error)}. People counts, privileged access and posture are not shown.`);
  else if (assignRead.data.length >= ASSIGNMENT_LIMIT) problems.push(`The assignment read hit its ${ASSIGNMENT_LIMIT}-row limit, so some grants may be missing.`);
  if (!rulesRead.ok) problems.push(`Separation-of-duties rules: ${why(rulesRead.error)}.`);
  else if (!excRead.ok) problems.push(`Separation-of-duties exceptions: ${why(excRead.error)}. Conflicts may include ones with an approved exception.`);
  if (!abacRead.ok) problems.push(`Conditions (ABAC): ${why(abacRead.error)}. No permission is shown as conditional.`);
  if (!campaignsRead.ok) problems.push(`Access reviews: ${why(campaignsRead.error)}.`);
  if (!entitiesRead?.ok && identity.tenantId) problems.push("The entity registry could not be read, so entities show by short id.");

  // Roles: the catalogue, plus enforcement-only roles from authorization-svc.
  const catalogBundles = new Map<string, Bundle[]>();
  if (bundlesRead.ok)
    for (const b of bundlesRead.data ?? []) catalogBundles.set(b.role_definition_id, [...(catalogBundles.get(b.role_definition_id) ?? []), bundleOf(b)]);

  const roles: Role[] = (defsRead.ok ? (defsRead.data ?? []) : []).map((d) => ({
    id: d.role_definition_id,
    code: d.role_code,
    name: d.role_name,
    scope: d.role_scope_type,
    active: d.status === "ACTIVE",
    source: "catalog",
    templateCode: d.template_code || null,
    templateVersion: d.template_version || null,
    createdBy: d.created_by_principal_id || null,
    updatedBy: d.updated_by_principal_id || null,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
    version: d.record_version ?? 0,
    bundles: catalogBundles.get(d.role_definition_id) ?? [],
  }));
  // Platform roles (in authorization-svc only) have no flat bundle list, and
  // each per-role read is a recorded authorization decision. So read the ones
  // the figures need: every role somebody holds (KPIs, duty conflicts,
  // posture) and the role open in the details card. The rest show "—" for
  // risk until opened.
  const known = new Set(roles.map((r) => r.id));
  const platform = authzRolesRead.ok ? (authzRolesRead.data ?? []).filter((r) => !known.has(r.role_id)) : [];
  const held = new Set(assignRead.ok ? (assignRead.data ?? []).map((a) => a.role_id) : platform.map((r) => r.role_id));
  const wanted = platform.filter((r) => held.has(r.role_id) || r.role_id === selectedRoleId).slice(0, PLATFORM_ROLE_LIMIT);
  const reads = new Map<string, Awaited<ReturnType<typeof listAuthzBundles>>>();
  for (let i = 0; i < wanted.length; i += 8) {
    const batch = wanted.slice(i, i + 8);
    const got = await Promise.all(batch.map((r) => listAuthzBundles(identity, r.role_id)));
    batch.forEach((r, j) => reads.set(r.role_id, got[j]));
  }
  if (platform.filter((r) => held.has(r.role_id)).length > PLATFORM_ROLE_LIMIT) problems.push(`Only ${PLATFORM_ROLE_LIMIT} held platform roles' permissions were read.`);
  if ([...reads.values()].some((b) => !b.ok)) problems.push("Some platform roles' permissions could not be read, so they may show as granting nothing.");
  platform.forEach((r) => {
    const read = reads.get(r.role_id);
    roles.push({
      bundlesRead: !!read?.ok,
      id: r.role_id,
      code: r.role_code,
      name: r.role_name,
      scope: r.role_scope_type,
      active: r.active_flag,
      source: "platform",
      templateCode: null,
      templateVersion: null,
      createdBy: r.created_by_principal_id || null,
      updatedBy: null,
      createdAt: r.created_at,
      updatedAt: r.created_at,
      version: r.version ?? 0,
      bundles:
        read && read.ok
          ? (read.data ?? []).map((b) => ({
              id: b.permission_bundle_id,
              code: b.bundle_code,
              actions: b.permitted_actions ?? [],
              active: b.active_flag,
              template: false,
              version: b.version ?? 0,
              createdAt: b.created_at,
              updatedAt: b.created_at,
              updatedBy: null,
            }))
          : [],
    });
  });

  // Access reviews: each open campaign read once for its items.
  const campaignList = campaignsRead.ok ? (campaignsRead.data ?? []) : [];
  const campaignReads = await Promise.all(campaignList.map((c) => getReviewCampaign(c.campaign_id, identity)));
  if (campaignReads.some((c) => !c.ok)) problems.push("Some access-review campaigns could not be read, so their items are missing.");
  const campaigns: Campaign[] = campaignReads
    .filter((c) => c.ok)
    .map((c) => {
      const d = c.data;
      return {
        id: d.campaign_id,
        name: d.campaign_name,
        type: d.review_type,
        entity: d.legal_entity_id,
        reviewer: d.default_reviewer_principal_id,
        dueAt: d.due_at,
        status: d.status,
        createdAt: d.created_at,
        items: (d.items ?? []).map((it) => ({
          id: it.item_id,
          campaignId: it.campaign_id,
          assignmentId: it.authz_assignment_id,
          principal: it.target_principal_id,
          roleId: it.role_definition_id,
          roleCode: it.role_code,
          entity: it.legal_entity_id || null,
          risk: it.risk_tier,
          flags: it.flags ?? [],
          reviewer: it.reviewer_principal_id,
          status: it.status,
          decision: it.decision || null,
          reason: it.decision_reason || null,
          decidedBy: it.decided_by_principal_id || null,
          decidedAt: it.decided_at || null,
        })),
      };
    });

  const input: Input = {
    roles,
    perms: permsRead.ok
      ? (permsRead.data ?? []).map((p) => ({ action: p.action_name, risk: tier(p.risk_tier), description: p.description, protected: !!p.protected }))
      : [],
    assignments: assignRead.ok
      ? (assignRead.data ?? []).map((a) => ({
          id: a.principal_role_assignment_id,
          principal: a.principal_id,
          roleId: a.role_id,
          entity: a.legal_entity_id,
          from: a.effective_from,
          to: a.effective_to,
          approval: a.approval_status ?? "APPROVED",
          suspended: !!a.suspended_at,
          principalStatus: a.principal_status ?? null,
          lastUsed: a.last_granted_at ?? null,
          assignedBy: a.assigned_by || null,
          approvedBy: a.approved_by ?? null,
          createdAt: a.created_at,
        }))
      : [],
    sodRules: rulesRead.ok
      ? (rulesRead.data ?? []).map((r) => ({
          id: r.sod_rule_id,
          domain: r.domain_code,
          a: r.action_a,
          b: r.action_b,
          type: r.conflict_type,
          active: r.active_flag && (r.publication_status ?? "PUBLISHED") === "PUBLISHED",
        }))
      : [],
    sodExceptions: excRead.ok
      ? (excRead.data ?? []).map((e) => ({ rule: e.sod_rule_id, principal: e.principal_id, status: e.status, from: e.effective_from, expires: e.expires_at }))
      : [],
    conditions: abacRead.ok
      ? (abacRead.data ?? [])
          .filter((r) => r.active_flag && (r.publication_status ?? "PUBLISHED") === "PUBLISHED")
          .map((r) => ({ code: r.rule_code, action: r.action_type, effect: r.effect, attribute: r.attribute_key, operator: r.operator, value: r.attribute_value }))
      : [],
    campaigns,
  };

  const entities = entitiesRead?.ok ? (entitiesRead.data ?? []) : [];
  const people = new Map<string, string>();
  if (principals.ok) for (const p of principals.data.items ?? []) people.set(p.principal_id, p.display_name || p.email || p.principal_id);
  const entityMap = new Map(entities.map((e) => [e.legal_entity_id, e] as const));
  const names: Names = {
    // A non-UUID principal (e.g. seed-bootstrap) reads better whole than cut to 8 characters.
    person: (id) => {
      if (!id) return "—";
      const p = people.get(id) ?? person(id).name;
      return p.endsWith("…") && !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id) ? id : p;
    },
    entity: (id) => {
      if (!id) return "Tenant-wide";
      const e = entityMap.get(id);
      return e ? e.trading_name || e.legal_name : `${id.slice(0, 8)}…`;
    },
  };

  // The reviewer picker: the identity directory, else the people this console
  // knows by name, plus everyone who holds a role.
  const pickable = new Map(people);
  if (pickable.size === 0) for (const p of directory()) pickable.set(p.principalId, p.name);
  for (const a of input.assignments) if (!pickable.has(a.principal)) pickable.set(a.principal, names.person(a.principal));

  return {
    model: buildModel(input, now),
    can: { roles: defsRead.ok || authzRolesRead.ok, assignments: assignRead.ok, sod: rulesRead.ok && assignRead.ok, reviews: campaignsRead.ok },
    cause: {
      roles: defsRead.ok || authzRolesRead.ok ? null : unreadOfAll(defsRead, authzRolesRead),
      assignments: unreadOf(assignRead),
      sod: unreadOfAll(rulesRead, assignRead),
      reviews: unreadOf(campaignsRead),
    },
    problems: [...new Set(problems)],
    unread: !defsRead.ok && !authzRolesRead.ok,
    templates: templatesRead.ok ? (templatesRead.data ?? []).filter((t) => t.status !== "RETIRED") : [],
    entities,
    people: [...pickable.entries()].sort((a, b) => a[1].localeCompare(b[1])),
    names,
    now,
  };
});
