// My Work → Assigned Actions (ZS-MW-AA-002): one queue of the work that names
// you as owner — obligations you own and exception cases assigned to you —
// with a details card that says where each item stands and links to where
// the next step is taken. The page only reads: approvals stay in Tasks &
// Approvals, and the work itself is done on the source record, never here.

import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/admin/shared";
import { ControlsFooter, RegisterCard, RegisterPager } from "@/components/admin/console";
import { SignInAgain } from "@/components/admin/authorization/kit";
import { currentSession } from "@/lib/authz-inbox";
import { utcTime } from "@/lib/my-work-tasks";
import { loadActions } from "@/components/admin/my-work/actions/data";
import { ActionKpis } from "@/components/admin/my-work/actions/kpis";
import { ActionTable, ActionToolbar } from "@/components/admin/my-work/actions/register";
import { ActionDrawer } from "@/components/admin/my-work/actions/drawer";
import { BASE, PAGE_SIZE, TABS, href, isFiltered, kpisOf, pageOf, rowsFor, tabOf, type Query } from "@/lib/my-work-actions";

export const metadata: Metadata = { title: "Assigned Actions | Zoiko Suite" };

const LINK = "font-medium text-blue-700 hover:underline dark:text-blue-300";

export default async function AssignedActionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query: Query = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const tab = tabOf(query);
  query.tab = tab === "mine" ? undefined : tab;

  const current = await currentSession();
  if (!current) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <SignInAgain returnTo={BASE} />
      </div>
    );
  }
  const identity = current.identity;
  const me = identity.principalId;

  const data = await loadActions(identity);
  const view = data.tabs[tab];
  const filtered = rowsFor(view, query, tab);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(pageOf(query), pages);
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // The mock opens with the first row in the card; a reader who closed it
  // (?drawer=closed) keeps it closed until they pick a row.
  const selectedId = query.id ?? (query.drawer !== "closed" ? visible[0]?.id : undefined);
  const all = [...data.tabs.mine, ...data.tabs.team, ...data.tabs.done];
  const row = selectedId ? all.find((r) => r.id === selectedId) : undefined;

  const kpis = kpisOf(data.tabs.mine);
  const readable = !data.obligationsUnread || !data.casesUnread;
  const counts: Record<string, number | null> = {
    mine: readable ? data.tabs.mine.length : null,
    team: data.obligationsUnread ? null : data.tabs.team.length,
    done: readable ? data.tabs.done.length : null,
  };
  const entities = [...new Map(view.map((r) => [r.entityId, r.entity] as const)).entries()].sort((a, b) => a[1].localeCompare(b[1]));

  const drawer = row ? <ActionDrawer row={row} tab={tab} query={query} me={me} now={data.now} /> : null;

  const unreadable = tab === "team" ? data.obligationsUnread : !readable;
  const empty =
    tab === "mine" ? (
      <>
        <p className="text-[15px] font-semibold text-navy-950 dark:text-slate-100">Nothing is assigned to you</p>
        <p className="mt-1">
          Decisions waiting on you are in{" "}
          <Link href="/admin/my-work/tasks" className={LINK}>
            Tasks &amp; Approvals
          </Link>
          .
        </p>
      </>
    ) : tab === "team" ? (
      data.readEntities === 0 ? (
        "You cannot read any entity's obligations, so there are no team actions to show."
      ) : (
        "Nobody else has open obligations on the entities you can see."
      )
    ) : (
      "You have not finished any action yet."
    );

  const note = [
    tab === "team" ? `Entities you can read: ${data.readEntities}` : "Your own actions only",
    `as of ${utcTime(data.asOf)}`,
    data.truncated ? "first 2,000 per entity" : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="space-y-5">
      <PageHeader
        title="Assigned Actions"
        description="Finish the work you own, clear what blocks it, and keep the evidence with the record."
        meta={
          <span className="rounded-full bg-blue-50 px-3 py-1 text-[12px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
            obligations-svc · exception-escalation-svc · live data
          </span>
        }
        actions={
          <Link
            href="/admin/my-work/tasks"
            className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-5 text-[14px] font-semibold text-navy-950 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            Tasks &amp; Approvals
          </Link>
        }
      />

      <ActionKpis kpis={kpis} readable={readable} partial={data.problems.length > 0} horizonDays={data.horizonDays} />

      {data.problems.length > 0 && (
        <div
          role="status"
          data-testid="aa-problems"
          className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[12.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <p className="flex items-center gap-1.5 font-semibold">
            <CircleAlert aria-hidden className="h-4 w-4" /> Some of your work could not be read, so the list may be incomplete.
          </p>
          <ul className="mt-1 list-disc pl-5">
            {data.problems.map((p) => (
              <li key={p.source}>
                {p.source}: {p.message}.
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Mock: the queue (≈70%) and the selected action's details (≈30%)
          side by side at xl; narrower, the details drop below the queue. */}
      <div className={cn("grid min-w-0 grid-cols-1 items-start gap-4", drawer && "xl:grid-cols-[minmax(0,1fr)_22rem]")}>
        <RegisterCard
          active={tab}
          tabs={TABS.map((t) => ({
            key: t.key,
            label: t.label,
            count: counts[t.key],
            href: href({}, { tab: t.key === "mine" ? undefined : t.key }),
          }))}
        >
          <ActionToolbar query={query} tab={tab} entities={entities} />
          {visible.length === 0 ? (
            <div className="px-5 py-14 text-center text-[13px] text-slate-500 dark:text-slate-400" data-testid="aa-empty">
              {isFiltered(query) && view.length > 0 ? (
                <>
                  Nothing matches these filters.{" "}
                  <Link href={href({ tab: query.tab })} scroll={false} className={LINK}>
                    Clear filters
                  </Link>
                </>
              ) : unreadable ? (
                "This list could not be read. The reasons are listed above."
              ) : (
                empty
              )}
            </div>
          ) : (
            <>
              <ActionTable rows={visible} tab={tab} query={query} selectedId={selectedId} now={data.now} />
              <RegisterPager
                page={page}
                pageSize={PAGE_SIZE}
                total={filtered.length}
                noun={filtered.length === 1 ? "action" : "actions"}
                hrefFor={(p) => href(query, { page: String(p), id: undefined })}
                note={note}
              />
            </>
          )}
        </RegisterCard>
        {drawer}
      </div>

      <ControlsFooter right="obligations-svc · exception-escalation-svc · authorization-svc">
        Required controls: this page only reads · you see work you own, and your team&apos;s only where you hold a read grant · every change is
        made on the source record, where its service checks your grants · finishing work is not an approval, a signature or a payment. Due
        dates are UTC calendar dates; &ldquo;due soon&rdquo; skips weekends, not public holidays.
      </ControlsFooter>
    </div>
  );
}
