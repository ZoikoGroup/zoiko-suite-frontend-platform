import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/shared";
import { Empty, EvidenceList, Facts, Notice, ReadFailure, Section, ServerConfirms, StatusPill, when } from "@/components/admin/legal-round2/ui";
import { CommandForm } from "@/components/admin/legal-round2/CommandForm";
import { OUTBOX_SERVICES } from "@/lib/legal-round2/commands";
import { listParked, listQuarantine, listRedrives, type QuarantinedDispute, type Reconciliation } from "@/lib/api/legal-round2";
import { sessionIdentity } from "@/lib/legal-round2/session";

export const metadata: Metadata = { title: "Reconciliation | Legal | Zoiko Suite" };

type SP = Promise<{ view?: string; svc?: string; rs?: string; offset?: string }>;
const PAGE = 25;
const TAB = "rounded-lg px-3 py-1.5 text-sm font-medium";

function ReconciliationRow({ r, caseVersion }: { r: Reconciliation; caseVersion: number }) {
  return (
    <li className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs">{r.reconciliation_id}</span>
        <StatusPill value={r.status} label="Proposal status" />
        <span>Proposes {r.target_state?.toLowerCase()} / {r.outcome_code?.replace(/_/g, " ").toLowerCase()}</span>
      </div>
      <Facts items={[["Reason", r.reason], ["Rule version", r.policy_version], ["Decision date", r.decision_date], ["Effective date", r.effective_date], ["Proposed", r.proposed_at ? `${when(r.proposed_at)} by ${r.proposed_by}` : undefined], ["Decided", r.decided_at ? `${when(r.decided_at)} by ${r.decided_by}` : undefined], ["Decision note", r.decision_note]]} />
      {!!r.scope_items?.length && <ul className="list-disc pl-5">{r.scope_items.map((s) => <li key={s.issue}><strong>{s.issue}</strong>: {s.reason}</li>)}</ul>}
      <EvidenceList refs={r.evidence_refs} />
      <EvidenceList refs={r.remedy_command_refs} label="Remedy references" />
      {r.status === "PROPOSED" && (
        <div className="space-y-2">
          <CommandForm commandKey="quarantine.approve" targetId={r.dispute_id} targetSub={r.reconciliation_id} version={caseVersion} />
          <CommandForm commandKey="quarantine.reject" targetId={r.dispute_id} targetSub={r.reconciliation_id} version={caseVersion} />
        </div>
      )}
    </li>
  );
}

function CaseCard({ c }: { c: QuarantinedDispute }) {
  const rec = c.reconciliations ?? [];
  const pending = rec.some((r) => r.status === "PROPOSED");
  return (
    <li className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-mono text-sm font-semibold">{c.dispute_id}</span>
        <StatusPill value={c.reconciliation_status} label="Reconciliation" />
        <StatusPill value={c.status} label="Case status" />
        <span className="text-xs text-slate-500">Version {c.row_version}</span>
      </div>
      <Facts items={[["Obligation", c.obligation_id], ["Raised by", c.raised_by], ["Recorded outcome", c.outcome_code], ["Quarantined", when(c.quarantined_at)], ["Why quarantined", c.quarantine_reason]]} />
      {rec.length > 0 && <ul className="space-y-2">{rec.map((r) => <ReconciliationRow key={r.reconciliation_id} r={r} caseVersion={c.row_version} />)}</ul>}
      {c.reconciliation_status === "QUARANTINED" && !pending && <CommandForm commandKey="quarantine.propose" targetId={c.dispute_id} version={c.row_version} />}
      {pending && <p className="text-xs text-slate-500">One proposal may wait per case. Decide it before proposing another.</p>}
    </li>
  );
}

async function Quarantine({ sp }: { sp: Awaited<SP> }) {
  const identity = (await sessionIdentity())!;
  const rs = sp.rs === "RECONCILED" ? "RECONCILED" : "QUARANTINED";
  const offset = Math.max(0, Number(sp.offset) || 0);
  const res = await listQuarantine(identity, { reconciliationStatus: rs, limit: PAGE, offset });
  const link = (o: number, s = rs) => `/admin/legal/reconciliation?view=quarantine&rs=${s}&offset=${o}`;
  return (
    <Section id="q" title="Quarantined dispute cases" subtitle="Historical cases that could not be mapped to the decision taxonomy. Reconciliation is proposed by one person and approved by another; approval changes only the case's reconciliation status.">
      <nav aria-label="Filter by reconciliation status" className="flex gap-2">
        {(["QUARANTINED", "RECONCILED"] as const).map((s) => (
          <Link key={s} href={link(0, s)} aria-current={rs === s ? "page" : undefined} className={`${TAB} ${rs === s ? "bg-navy-900 text-white" : "bg-slate-100 dark:bg-slate-800"}`}>{s === "QUARANTINED" ? "Awaiting reconciliation" : "Reconciled"}</Link>
        ))}
      </nav>
      {!res.ok ? (
        <ReadFailure error={res.error} what="the quarantine list" />
      ) : (() => {
        const rows = res.data.quarantined_disputes ?? [];
        const total = res.data.total;
        const hasNext = total !== undefined ? offset + rows.length < total : rows.length === PAGE;
        return (
          <>
            <p className="text-sm text-slate-600 dark:text-slate-400" aria-live="polite">
              {total !== undefined ? `Showing ${rows.length ? offset + 1 : 0} to ${offset + rows.length} of ${total}.` : `Showing ${rows.length} on this page.`}
            </p>
            {rows.length === 0 ? <Empty>No cases in this state.</Empty> : <ul className="space-y-3">{rows.map((c) => <CaseCard key={c.dispute_id} c={c} />)}</ul>}
            <nav aria-label="Pages" className="flex gap-3 text-sm">
              {offset > 0 && <Link className="underline" href={link(Math.max(0, offset - PAGE))}>Previous page</Link>}
              {hasNext && <Link className="underline" href={link(offset + PAGE)}>Next page</Link>}
            </nav>
          </>
        );
      })()}
    </Section>
  );
}

async function Outbox({ sp }: { sp: Awaited<SP> }) {
  const identity = (await sessionIdentity())!;
  const selected = OUTBOX_SERVICES.find((s) => s.svc === sp.svc) ?? OUTBOX_SERVICES[0];
  const overview = await Promise.all(
    OUTBOX_SERVICES.map(async (s) => ({ ...s, parked: await listParked(identity, s.svc, 1), pending: await listRedrives(identity, s.svc, "PENDING_APPROVAL") })),
  );
  const [parked, redrives] = await Promise.all([listParked(identity, selected.svc, 50), listRedrives(identity, selected.svc)]);
  return (
    <>
      <Section id="ov" title="Outbox redrive across services" subtitle="Events that can never be delivered as they are are quarantined; redriving puts the original event back. No business command is re-run.">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Quarantined events and redrives waiting for approval, by service</caption>
            <thead><tr><th scope="col" className="py-2 pr-4">Service</th><th scope="col" className="py-2 pr-4">Quarantined events</th><th scope="col" className="py-2">Redrives waiting for approval</th></tr></thead>
            <tbody>
              {overview.map((o) => (
                <tr key={o.svc} className="border-t border-slate-100 dark:border-slate-800">
                  <th scope="row" className="py-2 pr-4 font-medium"><Link className="underline" href={`/admin/legal/reconciliation?view=outbox&svc=${o.svc}`} aria-current={o.svc === selected.svc ? "page" : undefined}>{o.label}</Link></th>
                  <td className="py-2 pr-4">{o.parked.ok ? (o.parked.data.count ?? o.parked.data.parked.length) + (o.parked.data.parked.length ? "+" : "") : "Unavailable"}</td>
                  <td className="py-2">{o.pending.ok ? (o.pending.data.count ?? o.pending.data.redrives.length) : "Unavailable"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="svc" title={selected.label}>
        <h3 className="text-sm font-semibold">Quarantined events</h3>
        {!parked.ok ? <ReadFailure error={parked.error} what="the quarantined events" action="OUTBOX_PARKED_READ" /> : parked.data.parked.length === 0 ? <Empty>No event is quarantined.</Empty> : (
          <ul className="space-y-2">
            {parked.data.parked.map((e) => (
              <li key={e.outbox_event_id} className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800">
                <p className="font-mono text-xs">{e.outbox_event_id}</p>
                <Facts items={[["Event type", e.event_type], ["Why quarantined", e.quarantine_reason], ["Last error", e.last_error ?? undefined], ["Error class", e.last_error_class ?? undefined], ["Attempts", e.publish_attempts], ["Parked", e.parked_at ? when(e.parked_at) : "before the time was recorded"], ["Requeued before", e.requeues]]} />
                <CommandForm commandKey={`outbox.${selected.svc}.requeue`} targetId={e.outbox_event_id} />
              </li>
            ))}
          </ul>
        )}
        <CommandForm commandKey={`outbox.${selected.svc}.request`} />

        <h3 className="pt-2 text-sm font-semibold">Redrive requests</h3>
        {!redrives.ok ? <ReadFailure error={redrives.error} what="the redrive requests" action="OUTBOX_REDRIVE_READ" /> : redrives.data.redrives.length === 0 ? <Empty>No redrive has been requested.</Empty> : (
          <ul className="space-y-2">
            {redrives.data.redrives.map((r) => (
              <li key={r.redrive_id} className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs">{r.redrive_id}</span>
                  <StatusPill value={r.status} label="Redrive status" />
                  <span>{r.mode === "BULK" ? "Bulk (needs a second person)" : "Direct"}</span>
                </div>
                <Facts items={[["Reason", r.reason], ["Evidence", r.evidence_ref ?? undefined], ["Events named", r.requested_count], ["Requested", r.requested_at ? `${when(r.requested_at)} by ${r.requested_by}` : undefined], ["Expires", when(r.expires_at)], ["Decided", r.decided_at ? `${when(r.decided_at)} by ${r.decided_by}` : undefined], ["Decision note", r.decision_note ?? undefined], ["Events requeued", r.requeued_count ?? undefined], ["Events skipped", r.skipped_count ?? undefined]]} />
                {r.status === "PENDING_APPROVAL" && (
                  <div className="space-y-2">
                    <CommandForm commandKey={`outbox.${selected.svc}.approve`} targetId={r.redrive_id} />
                    <CommandForm commandKey={`outbox.${selected.svc}.reject`} targetId={r.redrive_id} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

export default async function ReconciliationPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const identity = await sessionIdentity();
  if (!identity) return <Notice tone="warning" title="Sign in again">Your session has expired.</Notice>;
  const view = sp.view === "outbox" ? "outbox" : "quarantine";
  return (
    <div className="space-y-6">
      <PageHeader title="Reconciliation status" description="Supervised reconciliation of quarantined dispute cases, and governed redrive of quarantined outbox events." />
      <ServerConfirms />
      <nav aria-label="Reconciliation views" className="flex gap-2">
        <Link href="/admin/legal/reconciliation?view=quarantine" aria-current={view === "quarantine" ? "page" : undefined} className={`${TAB} ${view === "quarantine" ? "bg-navy-900 text-white" : "bg-slate-100 dark:bg-slate-800"}`}>Dispute quarantine</Link>
        <Link href="/admin/legal/reconciliation?view=outbox" aria-current={view === "outbox" ? "page" : undefined} className={`${TAB} ${view === "outbox" ? "bg-navy-900 text-white" : "bg-slate-100 dark:bg-slate-800"}`}>Outbox redrive</Link>
      </nav>
      {view === "quarantine" ? <Quarantine sp={sp} /> : <Outbox sp={sp} />}
    </div>
  );
}
