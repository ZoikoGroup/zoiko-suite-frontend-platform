// My Work → Exceptions: one console for every governance exception the
// platform holds — compliance cases, duty-conflict (SoD) exceptions and
// payroll exceptions — laid out on the user's 1536×1024 mock at 1:1 (header
// 61px, KPI row 135px, register strip 55px, table 377px beside the 389px
// insights card, bottom row 234px), so on a 1536×1024 screen it fills the view
// without scrolling. Every figure is counted from the rows, read live with the
// reader's own session; a source that could not be read is named, never shown
// as zero. Details open over the page (?id=); the buttons there move the
// exception in the service that owns it.

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { currentSession } from "@/lib/authz-inbox";
import { listEscalationRecords } from "@/lib/api/compliance";
import {
  PAGE_SIZES,
  RESOLUTION_TARGET_DAYS,
  SEVERITY_LABEL,
  SOURCE_CONSOLE,
  ageDays,
  ageText,
  ageing,
  byDomain,
  dueText,
  href,
  inTab,
  isFiltered,
  isOverdue,
  kpisOf,
  pageOf,
  periodOf,
  raisedWithin,
  rowsFor,
  severitySplit,
  sizeOf,
  tabCounts,
  tabOf,
  topTypes,
  trend,
  type Query,
  type Severity,
} from "@/lib/my-work-exceptions";
import { loadExceptions } from "@/components/admin/my-work/exceptions/data";
import { ExceptionKpis } from "@/components/admin/my-work/exceptions/kpis";
import { RegisterStrip } from "@/components/admin/my-work/exceptions/register";
import { ExceptionTable, type PagerModel, type TableRow } from "@/components/admin/my-work/exceptions/register-client";
import { AgeingCard, InsightsCard, TopTypesCard, TrendCard } from "@/components/admin/my-work/exceptions/charts";
import { ExceptionDrawer } from "@/components/admin/my-work/exceptions/drawer";
import { LogException } from "@/components/admin/my-work/exceptions/actions-client";
import { CARD } from "@/components/admin/my-work/exceptions/palette";

export const metadata: Metadata = { title: "Exceptions | Zoiko Suite" };

const LINK = "font-medium text-[#1d58c9] hover:underline dark:text-blue-300";

function pageList(page: number, pages: number): (number | "gap")[] {
  const want = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  if (pages <= 5) for (let p = 1; p <= pages; p++) want.add(p);
  const sorted = [...want].sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push("gap");
    out.push(p);
  });
  return out;
}

export default async function ExceptionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await currentSession();
  if (!current) redirect("/login");
  const { identity } = current;
  const me = identity.principalId;

  const params = await searchParams;
  const query: Query = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const tab = tabOf(query);
  query.tab = tab === "all" ? undefined : tab;
  const insightDays = periodOf(query.ip);
  const trendDays = periodOf(query.tp);
  const recurDays = periodOf(query.rp);

  const data = await loadExceptions(identity);
  const { rows, now } = data;

  const counts = tabCounts(rows, now);
  const filtered = rowsFor(rows, query, tab, now, me);
  const size = sizeOf(query);
  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const page = Math.min(pageOf(query), pages);
  const visible = filtered.slice((page - 1) * size, page * size);

  const tableRows: TableRow[] = visible.map((r) => ({
    key: r.key,
    id: r.id,
    ref: r.ref,
    title: r.title,
    detail: r.detail,
    domain: r.domain,
    entity: r.entity,
    severity: r.severity,
    status: r.status,
    statusLabel: r.statusLabel,
    stage: r.stage,
    age: ageText(ageDays(r, now)),
    overdue: isOverdue(r, now),
    dueText: dueText(r, now),
    owner: r.owner,
    createdAt: r.createdAt,
    detailHref: href(query, { id: r.key, page: page > 1 ? String(page) : undefined }),
    consoleHref: SOURCE_CONSOLE[r.source].href,
    consoleLabel: SOURCE_CONSOLE[r.source].label,
  }));

  const at = (p: number) => href(query, { page: p > 1 ? String(p) : undefined, id: undefined });
  const pager: PagerModel | null =
    filtered.length === 0
      ? null
      : {
          from: (page - 1) * size + 1,
          to: Math.min(filtered.length, page * size),
          total: filtered.length,
          page,
          pages: pageList(page, pages).map((n) => (n === "gap" ? { n } : { n, href: at(n) })),
          prevHref: page > 1 ? at(page - 1) : null,
          nextHref: page < pages ? at(page + 1) : null,
          size,
          sizes: PAGE_SIZES.map((n) => ({ n, href: href(query, { rows: n === 8 ? undefined : String(n), page: undefined, id: undefined }) })),
        };

  // The details card: the row named in the URL, wherever it sits.
  const selected = query.id ? rows.find((r) => r.key === query.id) : undefined;
  let escalations: Awaited<ReturnType<typeof listEscalationRecords>> | undefined;
  if (selected?.source === "case") escalations = await listEscalationRecords(selected.id, identity);
  const closeHref = href(query, { id: undefined });

  const inPeriod = raisedWithin(rows, now, insightDays);
  const entityOptions = data.entities
    .map((e) => [e.legal_entity_id, e.trading_name || e.legal_name] as [string, string])
    .sort((a, b) => a[1].localeCompare(b[1]));
  const targets = (Object.keys(RESOLUTION_TARGET_DAYS) as Severity[])
    .filter((s) => s !== "unrated")
    .map((s) => `${SEVERITY_LABEL[s]} ${RESOLUTION_TARGET_DAYS[s]}d`)
    .join(", ");

  const notes = [
    ...data.problems.map((p) => `${p.source}: ${p.message}.`),
    ...(data.truncated ? ["Compliance cases: only the newest 200 per status were read."] : []),
    ...(data.sodUnrated ? ["Duty-conflict rules could not be read, so those exceptions show as Unrated."] : []),
  ];

  const empty = (
    <div className="px-5 py-14 text-center text-[13px] text-[#5d6982] dark:text-slate-400" data-testid="exc-empty">
      {data.unread ? (
        "No exception source could be read, so there is nothing to list. The reasons are under “Partial data” above."
      ) : isFiltered(query) && rows.some((r) => inTab(r, tab, now)) ? (
        <>
          Nothing matches this search or these filters.{" "}
          <Link href={href({ tab: query.tab })} scroll={false} className={LINK}>
            Clear them
          </Link>
        </>
      ) : tab === "overdue" ? (
        "Nothing is overdue. Every open exception is within its resolution target."
      ) : tab === "resolved" ? (
        "Nothing has been resolved yet."
      ) : tab === "all" ? (
        <>
          <p className="text-[15px] font-semibold text-[#0b1838] dark:text-slate-100">No exceptions</p>
          <p className="mt-1">When something goes wrong, log it with the gold button above.</p>
        </>
      ) : (
        `No exception is ${tab === "open" ? "open" : "in progress"}.`
      )}
    </div>
  );

  return (
    // The mock grid needs the mock's width, so it switches on the content
    // width (container query), not the window. In the mock grid the page also
    // takes back part of the shell's gutters (mock: 24px left, 23px right).
    <div className="@container">
      <div className="@min-[67.5rem]:-mb-[10px] @min-[67.5rem]:-ml-[12px] @min-[67.5rem]:-mr-[13px] @min-[67.5rem]:-mt-[14px]">
        <header className="flex flex-wrap items-start justify-between gap-3 @min-[67.5rem]:h-[61px] @min-[67.5rem]:flex-nowrap">
          <div className="min-w-0">
            <h1 className="text-[30px] font-bold leading-[36px] tracking-[-0.025em] text-[#0b1838] dark:text-white">My Work — Exceptions</h1>
            <p className="mt-[3px] text-[15px] leading-[20px] text-[#5d6982] dark:text-slate-400">
              Manage, investigate and resolve governance, compliance and operational exceptions across all domains.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3 @min-[67.5rem]:mt-[4px]">
            {notes.length > 0 && (
              <details className="relative" data-testid="exc-problems">
                <summary className="flex h-[32px] cursor-pointer list-none items-center gap-1.5 rounded-full bg-amber-50 px-3 text-[12.5px] font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30 [&::-webkit-details-marker]:hidden">
                  <CircleAlert aria-hidden className="h-4 w-4" /> Partial data
                </summary>
                <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[340px] rounded-xl border border-amber-200 bg-white p-3 text-[12.5px] leading-relaxed text-slate-700 shadow-xl dark:border-amber-500/30 dark:bg-slate-900 dark:text-slate-200">
                  <p className="mb-1 font-semibold text-amber-800 dark:text-amber-200">Some exceptions may be missing from this page:</p>
                  <ul className="list-disc space-y-1 pl-4">
                    {notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </div>
              </details>
            )}
            <LogException entities={entityOptions} defaultEntity={identity.legalEntityId || undefined} />
          </div>
        </header>

        <div className="mt-4 @min-[67.5rem]:mt-[14px]">
          <ExceptionKpis kpis={kpisOf(rows, now)} query={query} unread={data.unread} targets={targets} />
        </div>

        <section aria-label="Exception register" className="mt-4 grid grid-cols-1 gap-y-3 @min-[67.5rem]:mt-[10px] @min-[67.5rem]:grid-cols-[minmax(0,863fr)_minmax(0,322fr)] @min-[67.5rem]:gap-x-[15px] @min-[67.5rem]:gap-y-0">
          <div className="overflow-visible rounded-[12px] border border-[#e6ebf3] shadow-[0_1px_3px_rgba(16,24,40,0.05)] @min-[67.5rem]:contents dark:border-slate-800">
            <RegisterStrip
              query={query}
              tab={tab}
              counts={data.unread ? null : counts}
              entities={entityOptions}
              className="rounded-t-[12px] border-b border-[#eef1f6] @min-[67.5rem]:col-span-2 @min-[67.5rem]:rounded-br-[12px] @min-[67.5rem]:border @min-[67.5rem]:border-[#e6ebf3] dark:border-slate-800"
            />
            <div className="flex flex-col rounded-b-[12px] bg-white @min-[67.5rem]:min-h-[377px] @min-[67.5rem]:border @min-[67.5rem]:border-t-0 @min-[67.5rem]:border-[#e6ebf3] @min-[67.5rem]:shadow-[0_1px_3px_rgba(16,24,40,0.05)] dark:border-slate-800 dark:bg-slate-900">
              <ExceptionTable rows={tableRows} selectedKey={selected?.key} pager={pager} empty={empty} />
            </div>
          </div>
          <InsightsCard
            slices={severitySplit(inPeriod)}
            domains={byDomain(inPeriod)}
            total={inPeriod.length}
            period={insightDays}
            query={query}
            className="self-start @min-[67.5rem]:mt-[4px] @min-[67.5rem]:h-[389px]"
          />
        </section>

        <div className="mt-4 grid grid-cols-1 gap-3 @min-[48rem]:grid-cols-2 @min-[67.5rem]:mt-[13px] @min-[67.5rem]:grid-cols-[minmax(0,394fr)_minmax(0,370fr)_minmax(0,406fr)] @min-[67.5rem]:gap-[14px]">
          <TrendCard days={trend(rows, now, trendDays)} period={trendDays} query={query} className="h-[234px]" />
          <AgeingCard buckets={ageing(rows, now)} className="h-[234px]" />
          <TopTypesCard
            types={topTypes(raisedWithin(rows, now, recurDays))}
            period={recurDays}
            query={query}
            className={cn("h-[234px] @min-[48rem]:col-span-2 @min-[67.5rem]:col-span-1")}
          />
        </div>
      </div>

      {selected && (
        <ExceptionDrawer
          row={selected}
          closeHref={closeHref}
          me={me}
          now={now}
          escalations={escalations === undefined ? undefined : escalations.ok ? escalations.data : null}
        />
      )}
      {query.id && !selected && (
        <div role="status" className={cn(CARD, "fixed bottom-6 right-6 z-40 max-w-sm px-4 py-3 text-[13px] text-slate-700 dark:text-slate-200")}>
          That exception is not in this register (it may be in a source that could not be read).{" "}
          <Link href={closeHref} scroll={false} className={LINK}>
            Dismiss
          </Link>
        </div>
      )}
    </div>
  );
}
