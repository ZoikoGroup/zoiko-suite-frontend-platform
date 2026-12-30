// Notifications & Communications, laid out on the user's mock (2048×1603 at
// 1:1 CSS px — a 1536px-wide window at the 0.75 UI zoom): breadcrumb, title
// and three header commands; five 127px KPI cards; the 1102px inbox card
// (1111fr) beside the details card (822px) and the channel-health card
// (309px) in a 537fr column; a footer line.
//
// Kept simple on purpose: the page is the reader's OWN inbox (no grant
// needed), its two writes are the reader's own (mark read, preferences), and
// everything an operator does — sending, the entity's whole delivery register
// — lives one click away at /admin/notifications/deliveries. All state is in
// the URL (?tab, ?q, ?priority, ?entity, ?unread, ?page, ?id, ?pane).

import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { ArrowUpRight, Check, ChevronRight, CircleAlert, Download, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { currentSession } from "@/lib/authz-inbox";
import {
  BASE,
  CATEGORY_LABEL,
  PAGE_SIZE,
  channelHealth,
  href,
  isFiltered,
  kpisOf,
  pageOf,
  rowsFor,
  tabCounts,
  tabOf,
  toListItem,
  type Query,
} from "@/lib/notification-inbox";
import { loadAttempts, loadInbox } from "@/components/admin/notifications/console/data";
import { InboxKpis } from "@/components/admin/notifications/console/kpis";
import { InboxCard, InboxTabs, InboxToolbar, MARK_VISIBLE, SEARCH_BOX, toolbarHidden } from "@/components/admin/notifications/console/inbox";
import { InboxSearchScope, InstantSearchForm, LiveMarkVisible, LiveResults } from "@/components/admin/notifications/console/live";
import { DetailsCard, EmptyDetails, HealthCard, paneOf } from "@/components/admin/notifications/console/details";
import { PreferencesDialog } from "@/components/admin/notifications/console/client";
import { GOLD, INK, LINK, MUTED, OUTLINE } from "@/components/admin/notifications/console/palette";

export const metadata: Metadata = { title: "Notifications & Communications | Zoiko Suite" };

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const current = await currentSession();
  if (!current) redirect("/login");
  const { identity } = current;

  const params = await searchParams;
  const query: Query = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const tab = tabOf(query);
  query.tab = tab === "all" ? undefined : tab;
  const pane = paneOf(query);

  const data = await loadInbox(identity);
  const { messages, entityName, now } = data;
  const counts = data.unread ? null : tabCounts(messages);

  const rows = rowsFor(messages, query, tab, entityName);
  // The tab and filters without the search: the browser searches these itself, on every keystroke.
  const listItems = rowsFor(messages, { ...query, q: undefined }, tab, entityName).map((m) => toListItem(m, entityName));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(pageOf(query), pages);
  const visible = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // The details card: the notice named in the URL, else the first row shown; ?id=none closes it.
  const selected = query.id === "none" ? undefined : query.id ? messages.find((m) => m.id === query.id) : visible[0];
  const closeHref = href(query, { id: "none", pane: undefined });
  const receiptHref = selected ? `${BASE}/export?id=${encodeURIComponent(selected.id)}` : `${BASE}/export`;

  const deliveriesKnown = data.deliveryScope.kind !== "none";
  const kpis = kpisOf(messages, data.deliveries, now);
  const health = channelHealth(data.deliveries, now, deliveriesKnown);
  const attempts = selected ? await loadAttempts(identity, selected, data) : {};
  const scope =
    data.deliveryScope.kind === "entity"
      ? `${entityName(data.deliveryScope.entityId)}’s deliveries`
      : data.deliveryScope.kind === "own"
        ? "your own notices only (the entity register needs the notification-view grant)"
        : "no deliveries (the register could not be read)";

  const entityOptions = [...new Set(messages.map((m) => m.entityId))]
    .map((id) => [id, entityName(id)] as [string, string])
    .sort((a, b) => a[1].localeCompare(b[1]));

  const emptyBox = (body: ReactNode) => (
    <div className={cn("max-w-[460px] px-6 py-14 text-center text-[13.5px] leading-relaxed", MUTED)} data-testid="nt-empty">
      {body}
    </div>
  );
  let empty: ReactNode;
  if (data.unread) empty = emptyBox("Your notices could not be read, so there is nothing to list. The reason is under “Partial data” above.");
  else if (isFiltered(query))
    empty = emptyBox(
      <>
        Nothing matches this search or these filters.{" "}
        <Link href={href({ tab: query.tab })} scroll={false} className={cn("font-semibold", LINK)}>
          Clear them
        </Link>
      </>,
    );
  else if (tab === "action") empty = emptyBox("Nothing waits on you. Requests for your decision or for changes appear here until you open them.");
  else if (tab !== "all") empty = emptyBox(`No ${CATEGORY_LABEL[tab].toLowerCase()} notices have been sent to you.`);
  else
    empty = emptyBox(
      <>
        <span className={cn("block text-[15px] font-semibold", INK)}>No notices yet</span>
        Approval requests, security alerts and updates sent to you arrive here and in the bell.
      </>,
    );

  return (
    <div className="@container" data-testid="nt-page">
      {/* Breadcrumb */}
      <div className="flex h-[16px] items-center justify-between gap-3">
        <p className="flex items-center gap-[7px] text-[13.5px] leading-[16px]">
          <span className="text-[#818994] dark:text-slate-400">Workspace</span>
          <ChevronRight className="h-[12px] w-[12px] text-[#9aa2ad]" aria-hidden />
          <span className="font-semibold text-[#b88a3e] dark:text-amber-300">Notifications</span>
          <ChevronRight className="h-[12px] w-[12px] text-[#9aa2ad]" aria-hidden />
          <span className="text-[#818994] dark:text-slate-400">Communications</span>
        </p>
        {data.problems.length > 0 && (
          <details className="relative" data-testid="nt-problems">
            <summary className="flex h-[22px] cursor-pointer list-none items-center gap-1 rounded-[5px] bg-amber-50 px-2 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30 [&::-webkit-details-marker]:hidden">
              <CircleAlert aria-hidden className="h-3.5 w-3.5" /> Partial data
            </summary>
            <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[340px] rounded-xl border border-amber-200 bg-white p-3 text-[12px] leading-relaxed text-slate-700 shadow-xl dark:border-amber-500/30 dark:bg-slate-900 dark:text-slate-200">
              <ul className="list-disc space-y-1 pl-4">
                {data.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          </details>
        )}
      </div>

      {/* Title + commands */}
      <header className="mt-[15px] flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className={cn("text-[37px] font-bold leading-[44px] tracking-[-0.025em]", INK)}>Notifications &amp; Communications</h1>
          <p className="mt-[11px] text-[15px] leading-[20px] text-[#606d7d] dark:text-slate-400">
            A single, actionable inbox for approvals, security events, operations, and regulatory updates across ZoikoSuite.
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-[12px] @min-[64rem]:mt-[15px] @min-[64rem]:shrink-0">
          <PreferencesDialog prefs={data.preferences} error={data.preferencesError} />
          <a
            href={receiptHref}
            download
            className={cn("inline-flex h-[44px] items-center gap-[10px] rounded-[9px] px-[18px] text-[15px] font-semibold", OUTLINE)}
            title={selected ? "Download the selected notice's audit receipt" : "Download your inbox as a CSV"}
            data-testid="nt-export"
          >
            <Download className="h-[16px] w-[16px]" aria-hidden /> Export audit receipt
          </a>
          <Link href="/admin/my-work/tasks" className={cn("inline-flex h-[44px] items-center gap-[10px] rounded-[9px] px-[18px] text-[15px] font-semibold", GOLD)} data-testid="nt-my-work">
            <ArrowUpRight className="h-[16px] w-[16px]" aria-hidden /> Open My Work
          </Link>
        </div>
      </header>

      {/* KPI row */}
      <div className="mt-[22px]">
        <InboxKpis kpis={kpis} unread={data.unread} deliveriesKnown={deliveriesKnown} />
      </div>

      {/* Inbox + details */}
      <div className="mt-[20px] grid grid-cols-1 items-start gap-[18px] @min-[80rem]:grid-cols-[minmax(0,1111fr)_minmax(0,537fr)]">
        <InboxCard live={data.unread ? "Inbox unavailable" : "Live · notices sent to you"}>
          <InboxTabs query={query} tab={tab} counts={counts} />
          <InboxSearchScope items={listItems} urlQ={query.q ?? ""} urlPage={pageOf(query)} pageSize={PAGE_SIZE}>
            <InboxToolbar
              query={query}
              tab={tab}
              entities={entityOptions}
              search={<InstantSearchForm hidden={toolbarHidden(query, tab, ["q"])} className={SEARCH_BOX} />}
              markVisible={
                <LiveMarkVisible className={MARK_VISIBLE}>
                  <Check className="h-[13px] w-[13px]" strokeWidth={2.6} aria-hidden /> Mark visible read
                </LiveMarkVisible>
              }
            />
            <LiveResults
              query={query}
              serverSelectedId={selected?.id}
              now={now}
              empty={empty}
              note="newest first, across the entities you belong to"
            />
          </InboxSearchScope>
        </InboxCard>

        <div className="flex min-w-0 flex-col gap-[19px]">
          {selected ? (
            <DetailsCard
              m={selected}
              query={{ ...query, id: selected.id }}
              pane={pane}
              entityName={entityName}
              closeHref={closeHref}
              receiptHref={receiptHref}
              attempts={attempts}
              now={now}
            />
          ) : query.id && query.id !== "none" ? (
            // Asked for by link but not here: say so rather than show nothing.
            <EmptyDetails text="That notice is not in your inbox. It may belong to someone else, or be older than the newest 500." />
          ) : // Closed, or nothing to show: no empty card (18 Dec 2026, the user's call).
          null}
          <HealthCard rows={health} scope={scope} />
        </div>
      </div>

      {/* Footer */}
      <p className={cn("mt-[20px] flex items-center gap-[6px] text-[12.5px]", MUTED)} data-testid="nt-footer">
        <Info className="h-[13px] w-[13px] shrink-0" aria-hidden />
        Live from notification-svc. In-app notices count as delivered once recorded; for email, “accepted” means a mail provider took it — not that it was read.
      </p>
    </div>
  );
}
