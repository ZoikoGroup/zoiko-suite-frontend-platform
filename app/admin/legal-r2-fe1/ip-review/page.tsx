import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/shared";
import { SignInAgain } from "@/components/admin/authorization/kit";
import { currentSession } from "@/lib/authz-inbox";
import { listPackConstraints, listReviewPolicies, previewPolicyRetirement } from "@/lib/api/legal-r2-fe1";
import { R2CommandPanel } from "@/components/admin/legal-r2-fe1/R2CommandForm";
import { Empty, Facts, NotAvailable, Panel, Permissions, R2Nav, Status, Table, Unavailable, day, href, rowVersionOf, str, words } from "@/components/admin/legal-r2-fe1/views";
import { R2_UNAVAILABLE_ENDPOINTS, r2Commands } from "@/lib/legal-r2-fe1-commands";

export const metadata: Metadata = { title: "IP review constraints | Zoiko Suite" };

const BASE = "/admin/legal-r2-fe1/ip-review";
type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

export default async function IpReviewPage({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const current = await currentSession();
  if (!current) return <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"><SignInAgain returnTo={BASE} /></div>;
  const identity = current.identity;
  const entity = first(p.entity) ?? identity.legalEntityId ?? "";
  const header = <PageHeader title="IP review: pack constraints and retirement" description="What a certified mandatory pack requires of IP reviews, and what retiring a review-cadence policy would change. A constraint or retirement counts only once the service confirms it." />;
  if (!entity) return <div className="space-y-5">{header}<R2Nav current={BASE} entity="" /><Empty>No legal entity is selected for this session. Open this page with ?entity=&lt;legal entity id&gt;.</Empty></div>;

  const policyId = first(p.policy) ?? "";
  const constraintId = first(p.constraint) ?? "";
  const successor = first(p.successor) ?? "";
  const exception = first(p.exception) ?? "";
  const [constraints, policies, preview] = await Promise.all([
    listPackConstraints(identity, entity),
    listReviewPolicies(identity, entity),
    policyId ? previewPolicyRetirement(identity, entity, policyId, successor || undefined, exception || undefined) : null,
  ]);
  const cid = randomUUID();
  const here = href(BASE, { entity, policy: policyId, constraint: constraintId });
  const selConstraint = constraints.ok ? constraints.data.rows.find((c) => str(c.constraint_id) === constraintId) : undefined;
  const selPolicy = policies.ok ? policies.data.find((x) => str(x.policy_id) === policyId) : undefined;
  const impact = preview?.ok ? preview.data : undefined;

  return (
    <div className="space-y-5">
      {header}
      <R2Nav current={BASE} entity={entity} />
      <Permissions items={[["Read constraints and policies", "IP_ASSET_READ"], ["Draft a constraint", "IP_REVIEW_PACK_CONSTRAINT_AUTHOR"], ["Certify a constraint (not its author)", "IP_REVIEW_PACK_CONSTRAINT_CERTIFY"], ["Retire a constraint", "IP_REVIEW_PACK_CONSTRAINT_RETIRE"], ["Preview and retire a policy (not its author or approver)", "IP_REVIEW_POLICY_RETIRE"]]} />

      <Panel id="constraints" title="Pack constraints" note="The floor under a cadence: a tenant policy may review more often than the pack requires, never less often. A jurisdiction with no certified record is UNKNOWN, not 'none', and blocks approving a policy for it.">
        {!constraints.ok ? <Unavailable what="Pack constraints" error={constraints.error} /> : (
          <>
            {constraints.data.notice && <p className="mb-2 text-[12.5px] text-slate-500">{constraints.data.notice}</p>}
            {constraints.data.rows.length === 0 ? <Empty>The service holds no pack constraints for this entity. Nothing is seeded, so every jurisdiction reads as UNKNOWN.</Empty> : (
              <Table caption="Pack constraints" head={["Constraint", "Jurisdiction", "Requirement", "Pack", "Effective from", "Status", ""]}
                rows={constraints.data.rows.map((c) => [`${str(c.constraint_key)} v${str(c.constraint_version)}`, `${str(c.jurisdiction)}${c.ip_type ? `, ${str(c.ip_type)}` : ""}`, c.requirement === "MAX_INTERVAL" ? `At most every ${str(c.max_value)} ${str(c.max_unit).toLowerCase()}${c.required_anchor ? `, from ${words(c.required_anchor)}` : ""}` : "None required", `${str(c.pack_id)} ${str(c.pack_version)}`, day(c.effective_from), <Status key="s" value={c.status} />, <Link key="l" className="underline" href={href(BASE, { entity, constraint: str(c.constraint_id), policy: policyId })} aria-label={`Open constraint ${str(c.constraint_key)}`}>Open</Link>])} />
            )}
          </>
        )}
        {selConstraint && (
          <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <h3 className="text-[13px] font-semibold">Constraint {str(selConstraint.constraint_key)} v{str(selConstraint.constraint_version)}</h3>
            <Facts items={[["Status (server)", <Status key="s" value={selConstraint.status} />], ["Row version", str(selConstraint.row_version)], ["Legal source", str(selConstraint.legal_source_ref)], ["Authored", `${str(selConstraint.authored_by)} ${day(selConstraint.authored_at)}`], ["Certified", selConstraint.certified_by ? `${str(selConstraint.certified_by)} ${day(selConstraint.certified_at)}` : "Not certified"], ["Certification note", str(selConstraint.certification_note)], ["Retired", selConstraint.retired_by ? `${str(selConstraint.retired_by)} ${day(selConstraint.retired_at)}: ${str(selConstraint.retirement_reason)}` : "—"], ["Service notice", str(selConstraint.notice)]]} />
            {str(selConstraint.status) === "DRAFT" && <R2CommandPanel commands={r2Commands("ip_constraint_certify", "ip_constraint_retire")} recordId={constraintId} entityId={entity} correlationId={cid} rowVersion={rowVersionOf(selConstraint)} reloadHref={here} />}
            {str(selConstraint.status) === "CERTIFIED" && <R2CommandPanel commands={r2Commands("ip_constraint_retire")} recordId={constraintId} entityId={entity} correlationId={cid} rowVersion={rowVersionOf(selConstraint)} reloadHref={here} />}
            {str(selConstraint.status) === "RETIRED" && <Empty>Retired constraints take no further steps.</Empty>}
          </div>
        )}
        {constraintId && constraints.ok && !selConstraint && <Empty>The service does not list constraint {constraintId} for this entity.</Empty>}
        <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800"><h3 className="mb-2 text-[13px] font-semibold">Draft a constraint</h3><R2CommandPanel commands={r2Commands("ip_constraint_create")} entityId={entity} correlationId={cid} reloadHref={here} /></div>
      </Panel>

      <Panel id="retirement" title="Review policies and retirement preview" note="Previewing writes nothing. It counts the schedules the policy governs and says whether the successor or exception lets the retirement proceed.">
        {!policies.ok ? <Unavailable what="Review policies" error={policies.error} /> : policies.data.length === 0 ? <Empty>The service holds no review policies for this entity.</Empty> : (
          <Table caption="IP review policies" head={["Policy", "Cadence", "Effective from", "Status", ""]}
            rows={policies.data.map((x) => [`${str(x.policy_key)} v${str(x.policy_version)}`, `${str(x.cadence_value)} ${str(x.cadence_unit).toLowerCase()}`, day(x.effective_from), <Status key="s" value={x.status} />, <Link key="l" className="underline" href={href(BASE, { entity, policy: str(x.policy_id), constraint: constraintId })} aria-label={`Preview retirement of ${str(x.policy_key)}`}>Preview retirement</Link>])} />
        )}
        {policyId && (
          <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <form method="get" action={BASE} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="entity" value={entity} /><input type="hidden" name="policy" value={policyId} />{constraintId && <input type="hidden" name="constraint" value={constraintId} />}
              <div><label htmlFor="successor" className="mb-1 block text-xs font-medium">Successor policy id</label><input id="successor" name="successor" defaultValue={successor} className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" /></div>
              <div><label htmlFor="exception" className="mb-1 block text-xs font-medium">Governed exception reference</label><input id="exception" name="exception" defaultValue={exception} className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" /></div>
              <button type="submit" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700">Refresh preview</button>
            </form>
            {preview && !preview.ok ? <Unavailable what="The retirement preview" error={preview.error} /> : impact && (
              <>
                <div role={impact.blocked ? "alert" : "status"} className={`rounded-lg border px-3 py-2 text-[12.5px] ${impact.blocked ? "border-red-200 bg-red-50 text-red-900 dark:bg-red-500/10 dark:text-red-200" : "border-slate-200 bg-slate-50 text-slate-800 dark:bg-slate-800/50 dark:text-slate-200"}`}>
                  <span className="font-semibold">{impact.blocked ? "Retirement would be blocked. " : "Preview only; nothing is retired. "}</span>{str(impact.blocked_reason)}
                </div>
                <Facts items={[["Policy", `${str(impact.policy_key)} v${str(impact.policy_version)}`], ["Status (server)", <Status key="s" value={impact.status} />], ["Policy row version", str(impact.policy_row_version)], ["Schedules governed", str(impact.governed_schedules)], ["Overdue or review required", str(impact.overdue_schedules)], ["Successor", impact.successor_policy_id ? `${str(impact.successor_policy_id)} — in force: ${impact.successor_in_force ? "yes" : "no"}, covers scope: ${impact.successor_covers_scope ? "yes" : "no"}` : "None named"], ["Exception", str(impact.exception_ref)], ["What is preserved", str(impact.preserves)], ["Preview digest", <code key="d" className="break-all text-[11.5px]">{str(impact.digest)}</code>]]} />
                {!impact.blocked && str(impact.status) !== "RETIRED" && (
                  <R2CommandPanel commands={r2Commands("ip_policy_retire")} recordId={policyId} entityId={entity} correlationId={cid} rowVersion={rowVersionOf(impact) ?? (typeof impact.policy_row_version === "number" ? impact.policy_row_version : rowVersionOf(selPolicy))} presets={{ successor_policy_id: successor, exception_ref: exception, impact_digest: str(impact.digest) }} reloadHref={here} />
                )}
                {!!impact.blocked && <Empty>The retire step is withheld while the preview says it is blocked. Name a successor in force that covers the scope, or a governed exception.</Empty>}
              </>
            )}
          </div>
        )}
      </Panel>

      <Panel id="unavailable" title="Not available from the services"><NotAvailable>{R2_UNAVAILABLE_ENDPOINTS.filter((e) => e.startsWith("contract-lifecycle-svc: no endpoint lists")).join(" ")}</NotAvailable></Panel>
    </div>
  );
}
