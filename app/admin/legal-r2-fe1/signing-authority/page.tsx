import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/shared";
import { SignInAgain } from "@/components/admin/authorization/kit";
import { currentSession } from "@/lib/authz-inbox";
import { getSigningProfile, listSigningProfiles } from "@/lib/api/legal-r2-fe1";
import { R2CommandPanel } from "@/components/admin/legal-r2-fe1/R2CommandForm";
import { Empty, Facts, NotAvailable, Panel, Permissions, R2Nav, Status, Table, Unavailable, day, href, rowVersionOf, str } from "@/components/admin/legal-r2-fe1/views";
import { r2Commands } from "@/lib/legal-r2-fe1-commands";

export const metadata: Metadata = { title: "Signing authority | Zoiko Suite" };

const BASE = "/admin/legal-r2-fe1/signing-authority";
type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);
const STATUSES = ["DRAFT", "APPROVED", "RETIRED"];

/** Limits are whole numbers in the currency's minor unit; shown exactly, with the unit named. */
const limit = (v: unknown, p: Record<string, unknown>): string => (v === undefined || v === null || v === "" ? "Not set" : `${str(v)} minor units (exponent ${str(p.minor_unit_exponent)}) ${str(p.currency)}`);

export default async function SigningAuthorityPage({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const current = await currentSession();
  if (!current) return <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"><SignInAgain returnTo={BASE} /></div>;
  const identity = current.identity;
  const entity = first(p.entity) ?? identity.legalEntityId ?? "";
  const header = <PageHeader title="Signing authority profiles" description="Who may sign what, up to which amount: one profile per legal entity, contract type and currency. Content is supplied by Legal; the service ships none. A profile is approved only when a second person approves it and the service confirms it." />;
  if (!entity) return <div className="space-y-5">{header}<R2Nav current={BASE} entity="" /><Empty>No legal entity is selected for this session. Open this page with ?entity=&lt;legal entity id&gt;.</Empty></div>;

  const status = STATUSES.includes(first(p.status) ?? "") ? first(p.status) : undefined;
  const profileId = first(p.profile) ?? "";
  const [profiles, detail] = await Promise.all([
    listSigningProfiles(identity, { status, profile_legal_entity_id: first(p.profile_entity) || undefined, contract_type: first(p.contract_type) || undefined }),
    profileId ? getSigningProfile(identity, profileId) : null,
  ]);
  const cid = randomUUID();
  const here = href(BASE, { entity, profile: profileId, status });
  const prof = detail?.ok ? detail.data : undefined;
  const st = str(prof?.status);

  return (
    <div className="space-y-5">
      {header}
      <R2Nav current={BASE} entity={entity} />
      <Permissions items={[["Read profiles", "none (any authenticated reader)"], ["Draft a profile", "SIGNING_AUTHORITY_PROFILE_AUTHOR"], ["Approve a draft (not its author)", "SIGNING_AUTHORITY_PROFILE_APPROVE"], ["Retire a profile", "SIGNING_AUTHORITY_PROFILE_RETIRE"]]} />

      <Panel id="profiles" title="Profiles (all versions)">
        <form method="get" action={BASE} className="mb-3 flex flex-wrap items-end gap-3">
          <input type="hidden" name="entity" value={entity} />
          <div><label htmlFor="status" className="mb-1 block text-xs font-medium">Status</label>
            <select id="status" name="status" defaultValue={status ?? ""} className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"><option value="">All</option>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
          <div><label htmlFor="contract_type" className="mb-1 block text-xs font-medium">Contract type</label><input id="contract_type" name="contract_type" defaultValue={first(p.contract_type) ?? ""} className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" /></div>
          <div><label htmlFor="profile_entity" className="mb-1 block text-xs font-medium">Profile legal entity</label><input id="profile_entity" name="profile_entity" defaultValue={first(p.profile_entity) ?? ""} className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" /></div>
          <button type="submit" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700">Filter</button>
        </form>
        {!profiles.ok ? <Unavailable what="Signing authority profiles" error={profiles.error} /> : profiles.data.length === 0 ? <Empty>The service holds no profiles matching this filter. With no approved profile for an entity, contract type and currency there is no signing authority on record; none is implied.</Empty> : (
          <Table caption="Signing authority profiles" head={["Profile", "Entity", "Contract type", "Currency", "Single signer limit", "Effective", "Status", ""]}
            rows={profiles.data.map((x) => [`${str(x.profile_key)} v${str(x.profile_version)}`, str(x.legal_entity_id), str(x.contract_type), str(x.currency), limit(x.single_signer_limit_minor, x), day(x.effective_from) || "—", <Status key="s" value={x.status} />, <Link key="l" className="underline" href={href(BASE, { entity, profile: str(x.profile_id), status })} aria-label={`Open profile ${str(x.profile_key)}`}>Open</Link>])} />
        )}
      </Panel>

      {profileId && detail && !detail.ok && <Unavailable what="The profile" error={detail.error} />}
      {prof && (
        <Panel id="profile" title={`${str(prof.profile_key)} v${str(prof.profile_version)}`}>
          <Facts items={[["Status (server)", <Status key="s" value={prof.status} />], ["Row version", str(prof.row_version)], ["Legal entity", str(prof.legal_entity_id)], ["Contract type", str(prof.contract_type)], ["Allowed capacities", Array.isArray(prof.allowed_capacities) ? (prof.allowed_capacities as unknown[]).map(str).join(", ") : ""], ["Single signer limit", limit(prof.single_signer_limit_minor, prof)], ["Joint signer limit", prof.joint_signer_limit_minor == null ? "No joint rule" : `${limit(prof.joint_signer_limit_minor, prof)}, at least ${str(prof.joint_min_signatories)} signatories`], ["Board resolution required above", limit(prof.board_resolution_required_above_minor, prof)], ["Legal source", str(prof.legal_source_ref)], ["Effective", `${day(prof.effective_from)} to ${day(prof.effective_to) || "open"}`], ["Authored", `${str(prof.authored_by)} ${day(prof.authored_at)}`], ["Approved", prof.approved_by ? `${str(prof.approved_by)} ${day(prof.approved_at)}${prof.approval_note ? `: ${str(prof.approval_note)}` : ""}` : "Not approved"], ["Retired", prof.retired_by ? `${str(prof.retired_by)} ${day(prof.retired_at)}: ${str(prof.retirement_reason)}` : "—"]]} />
          <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            {st === "DRAFT" && <R2CommandPanel commands={r2Commands("signing_profile_approve", "signing_profile_retire")} recordId={profileId} entityId={entity} correlationId={cid} rowVersion={rowVersionOf(prof)} reloadHref={here} />}
            {st === "APPROVED" && <R2CommandPanel commands={r2Commands("signing_profile_retire")} recordId={profileId} entityId={entity} correlationId={cid} rowVersion={rowVersionOf(prof)} reloadHref={here} />}
            {st === "RETIRED" && <Empty>Retired profiles take no further steps.</Empty>}
          </div>
        </Panel>
      )}

      <Panel id="draft" title="Draft a profile"><R2CommandPanel commands={r2Commands("signing_profile_create")} entityId={entity} correlationId={cid} reloadHref={here} /></Panel>
      <Panel id="na" title="Not available from the services"><NotAvailable>contract-lifecycle-svc has no history or audit-trail endpoint for signing authority profiles, so only each stored version is shown.</NotAvailable></Panel>
    </div>
  );
}
