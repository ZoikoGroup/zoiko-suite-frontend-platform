import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/shared";
import { SignInAgain } from "@/components/admin/authorization/kit";
import { currentSession } from "@/lib/authz-inbox";
import { getPermitDetail, listPermitRegister, readPermitSections } from "@/lib/api/legal-r2-fe1";
import { R2CommandPanel } from "@/components/admin/legal-r2-fe1/R2CommandForm";
import { Empty, Facts, NotAvailable, Panel, Permissions, R2Nav, Status, Table, Unavailable, day, href, rowVersionOf, str, words } from "@/components/admin/legal-r2-fe1/views";
import { r2Commands } from "@/lib/legal-r2-fe1-commands";

export const metadata: Metadata = { title: "Permit lifecycle | Zoiko Suite" };

const BASE = "/admin/legal-r2-fe1/permits";
type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

export default async function PermitLifecyclePage({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const current = await currentSession();
  if (!current) return <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"><SignInAgain returnTo={BASE} /></div>;
  const identity = current.identity;
  const entity = first(p.entity) ?? identity.legalEntityId ?? "";
  const header = <PageHeader title="Permit lifecycle" description="Permits and licences with their maker-checker change requests, authority conflicts, evidence and renewal history. A change applies only when a second person approves it and the service confirms it." />;
  if (!entity) return <div className="space-y-5">{header}<R2Nav current={BASE} entity="" /><Empty>No legal entity is selected for this session. Open this page with ?entity=&lt;legal entity id&gt;.</Empty></div>;

  const permitId = first(p.permit) ?? "";
  const [register, detail, sections] = await Promise.all([
    listPermitRegister(identity, entity),
    permitId ? getPermitDetail(identity, permitId) : null,
    permitId ? readPermitSections(identity, permitId) : null,
  ]);
  const cid = randomUUID();
  const here = href(BASE, { entity, permit: permitId });
  const permit = detail?.ok ? detail.data : undefined;
  const version = rowVersionOf(permit);
  const final = ["REVOKED", "SURRENDERED", "WITHDRAWN", "REJECTED", "EXPIRED"].includes(str(permit?.status));
  const pending = sections?.changes.ok ? sections.changes.data.filter((c) => str(c.status) === "PENDING") : [];
  const openConflicts = sections?.conflicts.ok ? sections.conflicts.data.filter((c) => str(c.status) === "OPEN") : [];
  const evidence = sections?.evidence.ok ? sections.evidence.data : [];

  return (
    <div className="space-y-5">
      {header}
      <R2Nav current={BASE} entity={entity} />
      <Permissions items={[["Read permits", "PERMIT_READ"], ["Request suspend or reinstate", "PERMIT_STATUS_CHANGE"], ["Request revoke", "PERMIT_TERMINATE"], ["Request variation or correction; record facts; link evidence", "PERMIT_UPDATE"], ["Approve or decline a request (not the requester)", "PERMIT_CHANGE_APPROVE"], ["Resolve an authority conflict (independent of both recorders)", "PERMIT_CONFLICT_RESOLVE"], ["Verify evidence (not the person who linked it)", "PERMIT_EVIDENCE_VERIFY"]]} />
      <NotAvailable>Direct suspend, revoke and reinstate commands now refuse with 409 where a request workflow applies; this screen only raises change requests.</NotAvailable>

      <Panel id="register" title="Permits and licences">
        {!register.ok ? <Unavailable what="The permit register" error={register.error} /> : register.data.length === 0 ? <Empty>The service holds no permits for this entity.</Empty> : (
          <Table caption="Permits" head={["Permit", "Authority", "Jurisdiction", "Expires", "Status", "Authority conflict", ""]}
            rows={register.data.map((x) => [`${str(x.title)}${x.permit_no ? ` (${str(x.permit_no)})` : ""}`, str(x.authority), str(x.jurisdiction_id), day(x.expires_on) || "—", <Status key="s" value={x.effective_status || x.status} />, <Status key="c" value={x.conflict_status} />, <Link key="l" className="underline" href={href(BASE, { entity, permit: str(x.permit_id) })} aria-label={`Open permit ${str(x.title)}`}>Open</Link>])} />
        )}
      </Panel>

      {permitId && detail && !detail.ok && <Unavailable what="The permit" error={detail.error} />}
      {permit && sections && (
        <>
          <Panel id="permit" title={str(permit.title) || "Permit"}>
            {permit.certification_blocked === true && <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-900 dark:bg-red-500/10 dark:text-red-200"><span className="font-semibold">Certification blocked. </span>An authority conflict is open; reinstatement and variation are refused until Legal resolves it. Deadlines and alerts continue.</div>}
            <Facts items={[["Status (server)", <Status key="s" value={permit.status} />], ["Derived status", <Status key="d" value={permit.effective_status} />], ["Authority conflict", <Status key="c" value={permit.conflict_status} />], ["Row version", str(permit.row_version)], ["Permit number", str(permit.permit_no)], ["Authority", str(permit.authority)], ["Valid from", day(permit.valid_from)], ["Expires on", `${day(permit.expires_on) || "—"}${permit.expiry_basis ? ` (basis: ${words(permit.expiry_basis)})` : ""}`], ["Status reason", str(permit.status_reason)], ["Open / overdue conditions", `${str(permit.open_conditions)} / ${str(permit.overdue_conditions)}`], ["Authority verified", permit.authority_verified === false ? "No: carried as given, not checked with the authority" : str(permit.authority_verified)], ["Jurisdiction check", str(permit.jurisdiction_check)]]} />
          </Panel>

          <Panel id="changes" title="Change requests (maker-checker)" note="Raising a request changes nothing. The permit changes only when a different person approves and the service answers. A stale version, or an open authority conflict, is refused and nothing is applied.">
            {!sections.changes.ok ? <Unavailable what="Change requests" error={sections.changes.error} /> : sections.changes.data.length === 0 ? <Empty>No change requests have been raised.</Empty> : (
              <Table caption="Change requests" head={["Kind", "Status", "Reason", "Requested", "Decided", "Evidence"]}
                rows={sections.changes.data.map((c) => [`${words(c.kind)}${c.effective_on ? ` from ${day(c.effective_on)}` : ""}`, <Status key="s" value={c.status} />, str(c.reason), `${str(c.requested_by)} ${day(c.requested_at)} (permit v${str(c.base_version)})`, c.decided_by ? `${str(c.decided_by)} ${day(c.decided_at)}${c.decision_note ? `: ${str(c.decision_note)}` : ""}` : "Awaiting decision", str(c.evidence_ref) || "—"])} />
            )}
            {!final && <div className="mt-4 space-y-4 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div><h3 className="mb-2 text-[13px] font-semibold">Raise a request</h3><R2CommandPanel commands={r2Commands("permit_change_request")} recordId={permitId} entityId={entity} correlationId={cid} rowVersion={version} reloadHref={here} /></div>
              <div><h3 className="mb-2 text-[13px] font-semibold">Decide a pending request</h3><R2CommandPanel commands={r2Commands("permit_change_approve", "permit_change_decline")} recordId={permitId} entityId={entity} correlationId={cid} rowVersion={version} subOptions={pending.map((c) => ({ value: str(c.request_id), label: `${words(c.kind)} requested by ${str(c.requested_by)} ${day(c.requested_at)}` }))} reloadHref={here} disabledReason={pending.length ? undefined : "No request is pending."} /></div>
            </div>}
            {final && <Empty>This permit is in a final status; the service takes no further change requests.</Empty>}
          </Panel>

          <Panel id="conflicts" title="Authority conflict status" note="A regulator source that disagrees with a standing fact opens a conflict routed to Legal. Both facts are kept as recorded.">
            {!sections.conflicts.ok ? <Unavailable what="Authority conflicts" error={sections.conflicts.error} /> : sections.conflicts.data.length === 0 ? <Empty>No authority conflicts have been raised. This does not mean the authority has confirmed the permit.</Empty> : (
              <Table caption="Authority conflicts" head={["Field", "Fact A", "Fact B", "Status", "Resolution"]}
                rows={sections.conflicts.data.map((c) => { const a = (c.fact_a ?? {}) as Record<string, unknown>; const b = (c.fact_b ?? {}) as Record<string, unknown>; return [words(c.field), `${str(a.value)} (${str(a.source)}, ${str(a.fact_id)})`, `${str(b.value)} (${str(b.source)}, ${str(b.fact_id)})`, <Status key="s" value={c.status} />, c.resolved_by ? `${str(c.resolution)} — ${str(c.resolved_by)} ${day(c.resolved_at)}` : "Open, routed to Legal"]; })} />
            )}
            {!final && <div className="mt-4 grid gap-6 border-t border-slate-100 pt-4 lg:grid-cols-2 dark:border-slate-800">
              <div><h3 className="mb-2 text-[13px] font-semibold">Record a regulator fact</h3><R2CommandPanel commands={r2Commands("permit_authority_fact")} recordId={permitId} entityId={entity} correlationId={cid} rowVersion={version} reloadHref={here} /></div>
              <div><h3 className="mb-2 text-[13px] font-semibold">Resolve an open conflict</h3><R2CommandPanel commands={r2Commands("permit_conflict_resolve")} recordId={permitId} entityId={entity} correlationId={cid} rowVersion={version} subOptions={openConflicts.map((c) => ({ value: str(c.conflict_id), label: `${words(c.field)} raised by ${str(c.raised_by)}` }))} reloadHref={here} disabledReason={openConflicts.length ? undefined : "No conflict is open."} /></div>
            </div>}
          </Panel>

          <Panel id="evidence" title="Evidence" note="Preview shows the reference, role, stored digest and review verdict as recorded. The document itself cannot be previewed: no service endpoint returns it, and the link is never checked against the vault. Unverified evidence never establishes validity.">
            {!sections.evidence.ok ? <Unavailable what="Evidence" error={sections.evidence.error} /> : evidence.length === 0 ? <Empty>No evidence is linked.</Empty> : (
              <Table caption="Permit evidence" head={["Document reference", "Role", "Digest (SHA-256)", "Review", "Vault link", "Linked"]}
                rows={evidence.map((e) => [<span key="r"><span className="font-medium">{str(e.document_ref)}</span>{e.description ? <span className="block text-slate-500">{str(e.description)}</span> : null}<span className="block text-[11.5px] text-slate-500">id {str(e.evidence_id)}</span></span>, words(e.evidence_role) || "—", e.evidence_digest ? <code key="d" className="break-all text-[11.5px]">{str(e.evidence_digest)}</code> : "None supplied", <Status key="v" value={e.verification_status} />, e.link_verified === false ? "Not checked against the vault" : str(e.link_verified), `${str(e.added_by)} ${day(e.added_at)}`])} />
            )}
            {!final && <div className="mt-4 grid gap-6 border-t border-slate-100 pt-4 lg:grid-cols-2 dark:border-slate-800">
              <div><h3 className="mb-2 text-[13px] font-semibold">Link evidence</h3><R2CommandPanel commands={r2Commands("permit_evidence_link")} recordId={permitId} entityId={entity} correlationId={cid} reloadHref={here} /></div>
              <div><h3 className="mb-2 text-[13px] font-semibold">Independent verification</h3><R2CommandPanel commands={r2Commands("permit_evidence_verify")} recordId={permitId} entityId={entity} correlationId={cid} subOptions={evidence.filter((e) => str(e.verification_status) !== "VERIFIED").map((e) => ({ value: str(e.evidence_id), label: `${str(e.document_ref)} (${words(e.verification_status)})` }))} reloadHref={here} disabledReason={evidence.length ? undefined : "No evidence is linked."} /></div>
            </div>}
          </Panel>

          <Panel id="renewals" title="Renewal history" note="Append-only. An application never moves the expiry; only a granted renewal does.">
            {!sections.renewals.ok ? <Unavailable what="Renewal history" error={sections.renewals.error} /> : sections.renewals.data.length === 0 ? <Empty>No renewal has been applied for or granted.</Empty> : (
              <Table caption="Renewal history" head={["Event", "On", "Application", "Expiry", "Evidence", "Recorded by"]}
                rows={sections.renewals.data.map((r) => [<Status key="e" value={r.event} />, day(r.occurred_on), str(r.application_ref) || "—", r.event === "GRANTED" ? `${day(r.previous_expires_on)} → ${day(r.new_expires_on)}` : "Unchanged", str(r.evidence_ref) || "—", `${str(r.recorded_by)} ${day(r.recorded_at)}`])} />
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
