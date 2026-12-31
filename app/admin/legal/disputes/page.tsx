import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/shared";
import { Empty, Notice, ReadFailure, Section, ServerConfirms, StatusPill } from "@/components/admin/legal-round2/ui";
import { DisputeCard } from "@/components/admin/legal-round2/DisputeCard";
import { listObligationsPage } from "@/lib/api/legal";
import { getDispute, listDisputes, type DisputeDetail } from "@/lib/api/legal-round2";
import { sessionIdentity } from "@/lib/legal-round2/session";

export const metadata: Metadata = { title: "Dispute outcomes | Legal | Zoiko Suite" };

type SP = Promise<{ obligation?: string }>;

export default async function DisputesPage({ searchParams }: { searchParams: SP }) {
  const { obligation } = await searchParams;
  const identity = await sessionIdentity();
  if (!identity) return <Notice tone="warning" title="Sign in again">Your session has expired.</Notice>;
  const obligationId = (obligation ?? "").trim();

  const [list, disputes] = await Promise.all([
    listObligationsPage(identity, { legalEntityId: identity.legalEntityId, limit: 100 }),
    obligationId ? listDisputes(identity, obligationId) : Promise.resolve(null),
  ]);

  const details: { id: string; result: Awaited<ReturnType<typeof getDispute>> }[] = disputes?.ok
    ? await Promise.all((disputes.data.disputes ?? []).map(async (d) => ({ id: d.dispute_id, result: await getDispute(identity, d.dispute_id) })))
    : [];

  const overlaid = list.ok
    ? list.data.obligations.filter((o) => o.status === "DISPUTED" || (o as Record<string, unknown>).dispute_overlay || (o as Record<string, unknown>).effective_status === "DISPUTED")
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dispute outcomes"
        description="Decide obligation disputes with a controlled outcome, rule version, decision and effective dates, scope, evidence and remedy references, and correct a decision with a versioned successor."
      />
      <ServerConfirms />

      <Section id="pick" title="Find an obligation" subtitle="Disputes are read per obligation: there is no list of all disputes in the service.">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="obl" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">Obligation id</label>
            <input id="obl" name="obligation" defaultValue={obligationId} placeholder="obg-…" className="block w-80 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900" />
          </div>
          <button className="h-9 rounded-xl bg-navy-900 px-4 text-sm font-semibold text-white">Show disputes</button>
        </form>
        {!list.ok ? (
          <ReadFailure error={list.error} what="the obligation list" />
        ) : overlaid.length === 0 ? (
          <Empty>No obligation among the first 100 carries a dispute overlay. Enter an obligation id above to look one up.</Empty>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {overlaid.map((o) => (
              <li key={o.obligation_id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-800">
                <Link className="min-w-0 truncate font-medium underline" href={`/admin/legal/disputes?obligation=${encodeURIComponent(o.obligation_id)}`}>{o.title}</Link>
                <StatusPill value="OPEN" label="Under dispute" />
              </li>
            ))}
          </ul>
        )}
      </Section>

      {obligationId && (
        <Section id="cases" title={`Disputes on ${obligationId}`}>
          {disputes && !disputes.ok ? (
            <ReadFailure error={disputes.error} what="the disputes of this obligation" />
          ) : !details.length ? (
            <Empty>No dispute has been raised on this obligation.</Empty>
          ) : (
            details.map(({ id, result }) =>
              result.ok ? <DisputeCard key={id} d={result.data as DisputeDetail} /> : <ReadFailure key={id} error={result.error} what={`dispute ${id}`} />,
            )
          )}
        </Section>
      )}
    </div>
  );
}
