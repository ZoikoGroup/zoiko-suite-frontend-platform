// Organization & Access → Delegated Authority, laid out on the user's mock
// (1800×1425 at 1:1 CSS px): header, 5 KPI cards (120px), three panels (262px
// at 556/424/461fr), the register card (758px: tabs over toolbar + table +
// pager beside the 353px details card), and the production-gates line.
//
// Everything is live from delegated-authority-svc with the reader's own
// session (components/admin/delegations/console/data.ts); every figure is
// counted from the rows it links to, and a source that could not be read is
// named under "Partial data", never shown as zero. All state is in the URL
// (?tab, ?q, filters, ?page, ?rows, ?id, ?pane); changes go through dialogs
// to the service, which decides.

import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { ChevronRight, CircleAlert, ClipboardCheck, Download, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { currentSession } from "@/lib/authz-inbox";
import {
  PAGE_SIZES,
  auditEvents,
  chainGrant,
  eventsFromHistory,
  filterEvents,
  href,
  isFiltered,
  isOpenSoD,
  kpisOf,
  matrixOf,
  pageOf,
  paneOf,
  refusalRows,
  rowsFor,
  sizeOf,
  tabCounts,
  tabOf,
  toReview,
  watchlist,
  EXPIRY_WINDOW_DAYS,
  type Query,
} from "@/lib/delegated-authority";
import { loadDelegations, loadEventLog, loadRefusals } from "@/components/admin/delegations/console/data";
import { getDelegationHistory, type HistoryEntry } from "@/lib/api/delegations";
import { DelegationKpis } from "@/components/admin/delegations/console/kpis";
import { ChainPanel, GuardrailsPanel, WatchlistPanel } from "@/components/admin/delegations/console/panels";
import { AuditTable, ExceptionsTable, GrantTable, MatrixTable, Pager, RefusalsTable, RegisterTabs, Toolbar, pageList, type PagerModel } from "@/components/admin/delegations/console/register";
import { DelegationDrawer } from "@/components/admin/delegations/console/drawer";
import { ExplainChain, RequestDelegation } from "@/components/admin/delegations/console/actions-client";
import { CARD, INK, LINK, MUTED, OUTLINE } from "@/components/admin/delegations/console/palette";

export const metadata: Metadata = { title: "Delegated Authority | Zoiko Suite" };

const GRANT_TABS = ["register", "queue", "expiring"] as const;

export default async function DelegationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const current = await currentSession();
  if (!current) redirect("/login");
  const { identity } = current;
  const me = identity.principalId;

  const params = await searchParams;
  const query: Query = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const tab = tabOf(query);
  query.tab = tab === "register" ? undefined : tab;
  const pane = paneOf(query);

  const data = await loadDelegations(identity, query.entity);
  const { grants, names, now } = data;
  const counts = tabCounts(grants, now, data.sod);

  // The rows of the current view.
  const isGrantTab = (GRANT_TABS as readonly string[]).includes(tab);
  const grantRows = isGrantTab ? rowsFor(grants, query, tab, now, me, names) : [];
  const matrix = tab === "matrix" ? matrixOf(rowsFor(grants, query, "register", now, me, names), now) : [];
  const sodRows = tab === "exceptions" ? (data.sod ?? []).filter((e) => isOpenSoD(e, now)).sort((a, b) => (a.status === b.status ? b.created_at.localeCompare(a.created_at) : a.status === "REQUESTED" ? -1 : 1)) : [];
  // Audit events: the service's append-only lifecycle history (every transition,
  // resumes and extensions included); the grant rows' own fields only when the
  // history could not be read. Refused attempts: the service's refusal evidence.
  const scopeKey = data.viewableEntityIds.join(",");
  const eventLog = tab === "audit" ? await loadEventLog(identity, scopeKey) : null;
  const refusalRead = tab === "refusals" ? await loadRefusals(identity, scopeKey) : null;
  const events =
    tab !== "audit"
      ? []
      : eventLog && !eventLog.unread
        ? filterEvents(eventsFromHistory(eventLog.rows), query, names)
        : auditEvents(rowsFor(grants, query, "register", now, me, names));
  const refusals = refusalRead ? refusalRows(refusalRead.rows, query, names) : [];
  if (refusalRead && !refusalRead.unread) counts.refusals = refusalRead.rows.length;
  const problems = [...data.problems, ...(eventLog?.problems ?? []), ...(refusalRead?.problems ?? [])];
  if (eventLog?.unread) problems.push("The lifecycle history could not be read, so audit events come from the grants themselves (resumes and extensions are missing).");
  const total = isGrantTab
    ? grantRows.length
    : tab === "matrix"
      ? matrix.length
      : tab === "exceptions"
        ? sodRows.length
        : tab === "refusals"
          ? refusals.length
          : events.length;

  const size = sizeOf(query);
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pageOf(query), pages);
  const slice = <T,>(list: T[]) => list.slice((page - 1) * size, page * size);
  const visibleGrants = slice(grantRows);

  // The details card: the grant named in the URL, else the first row of a grant view; ?id=none closes it.
  const selected =
    query.id === "none"
      ? undefined
      : query.id
        ? grants.find((g) => g.delegation_id === query.id)
        : isGrantTab
          ? visibleGrants[0]
          : undefined;
  const closeHref = href(query, { id: "none", pane: undefined });
  // The selected grant's full history, read only when its history pane is open.
  let history: HistoryEntry[] | null | undefined;
  if (selected && pane === "history") {
    const h = await getDelegationHistory({ identity, delegationId: selected.delegation_id });
    history = h.ok ? h.data : null;
  }

  const at = (p: number) => href(query, { page: String(p), id: undefined, pane: undefined });
  const noun = isGrantTab ? "delegations" : tab === "matrix" ? "authorities" : tab === "exceptions" ? "exceptions" : tab === "refusals" ? "refused attempts" : "events";
  const pager: PagerModel | null =
    total === 0
      ? null
      : {
          from: (page - 1) * size + 1,
          to: Math.min(total, page * size),
          total,
          noun,
          page,
          pages: pageList(page, pages).map((n) => (n === "gap" ? { n } : { n, href: at(n) })),
          prevHref: page > 1 ? at(page - 1) : null,
          nextHref: page < pages ? at(page + 1) : null,
          size,
          sizes: PAGE_SIZES.map((n) => ({ n, href: href(query, { rows: String(n), page: undefined, id: undefined }) })),
        };

  const entityOptions = data.entities
    .map((e) => [e.legal_entity_id, e.trading_name || e.legal_name] as [string, string])
    .sort((a, b) => a[1].localeCompare(b[1]));
  const actionOptions = [...new Set(grants.map((g) => g.action_type))].sort();
  const exportHref = `/admin/delegations/export?${new URLSearchParams(
    Object.entries({ tab: isGrantTab ? query.tab : undefined, q: query.q, entity: query.entity, status: query.status, action: query.action, party: query.party }).filter(
      (e): e is [string, string] => !!e[1],
    ),
  ).toString()}`;

  const clear = (
    <Link href={href({ tab: query.tab, rows: query.rows })} scroll={false} className={cn("font-medium", LINK)}>
      Clear them
    </Link>
  );
  const emptyBox = (body: ReactNode) => (
    <div className={cn("px-6 py-14 text-center text-[12.5px]", MUTED)} data-testid="da-empty">
      {body}
    </div>
  );
  let empty: ReactNode;
  if (data.unread) empty = emptyBox("The delegation register could not be read, so there is nothing to list. The reason is under “Partial data” above.");
  else if (tab === "exceptions")
    empty = emptyBox(
      data.sod === null
        ? "Duty-conflict exceptions are not visible to your role (they need the authorization administrator read)."
        : "No duty-conflict exception is open. Conflicts are requested and decided in Authorization › Duty conflicts.",
    );
  else if (isFiltered(query)) empty = emptyBox(<>Nothing matches this search or these filters. {clear}</>);
  else if (tab === "queue") empty = emptyBox("Nothing is waiting for approval.");
  else if (tab === "expiring") empty = emptyBox(`No delegation ends within ${EXPIRY_WINDOW_DAYS} days.`);
  else if (tab === "audit") empty = emptyBox("No lifecycle event is recorded yet.");
  else if (tab === "refusals")
    empty = emptyBox(
      refusalRead?.unread
        ? "The refused attempts could not be read. The reason is under “Partial data” above."
        : "No attempt to grant or widen authority has been refused in the register you can see.",
    );
  else
    empty = emptyBox(
      <>
        <p className={cn("text-[14px] font-semibold", INK)}>No delegations yet</p>
        <p className="mt-1">
          {data.ownOnly ? "You have given and received none. " : ""}Hand one of your authorities to someone with “Request delegation”.
        </p>
      </>,
    );

  const view = isGrantTab ? (
    <GrantTable rows={visibleGrants} names={names} query={query} now={now} selectedId={selected?.delegation_id} empty={empty} />
  ) : tab === "matrix" ? (
    <MatrixTable rows={slice(matrix)} query={query} empty={empty} />
  ) : tab === "exceptions" ? (
    <ExceptionsTable rows={slice(sodRows)} names={names} rules={data.sodRules} empty={empty} />
  ) : tab === "refusals" ? (
    <RefusalsTable rows={slice(refusals)} names={names} empty={empty} />
  ) : (
    <AuditTable rows={slice(events)} names={names} query={query} empty={empty} />
  );

  const scopeChip = data.unread
    ? "Register unavailable"
    : data.ownOnly
      ? "Live · your delegations only"
      : `Live · ${names.entity(identity.legalEntityId)} + yours`;

  return (
    <div className="@container" data-testid="da-page">
      {/* Breadcrumb + scope */}
      <div className="flex h-[16px] items-center justify-between gap-3">
        <p className="flex items-center gap-[6px] text-[12px]">
          <span className={MUTED}>Identity, Scope &amp; Foundation</span>
          <ChevronRight className="h-[12px] w-[12px] text-[#9aa2ad]" aria-hidden />
          <span className={cn("font-semibold", INK)}>Delegated Authority</span>
        </p>
        <div className="flex items-center gap-2">
          {problems.length > 0 && (
            <details className="relative" data-testid="da-problems">
              <summary className="flex h-[22px] cursor-pointer list-none items-center gap-1 rounded-[5px] bg-amber-50 px-2 text-[10.5px] font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30 [&::-webkit-details-marker]:hidden">
                <CircleAlert aria-hidden className="h-3.5 w-3.5" /> Partial data
              </summary>
              <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[340px] rounded-xl border border-amber-200 bg-white p-3 text-[12px] leading-relaxed text-slate-700 shadow-xl dark:border-amber-500/30 dark:bg-slate-900 dark:text-slate-200">
                <p className="mb-1 font-semibold text-amber-800 dark:text-amber-200">Some delegations may be missing:</p>
                <ul className="list-disc space-y-1 pl-4">
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            </details>
          )}
          <span
            data-testid="da-scope"
            title={
              data.ownOnly
                ? "You hold DELEGATION_VIEW on no legal entity here, so only delegations you gave or received are shown."
                : "Your entity's whole register, plus every delegation you gave or received on any entity. Pick another entity in the filter to read its register."
            }
            className="inline-flex h-[22px] items-center rounded-[5px] bg-[#e9edf2] px-[9px] text-[9.5px] font-semibold uppercase tracking-[0.06em] text-[#5b6472] dark:bg-slate-800 dark:text-slate-300"
          >
            {scopeChip}
          </span>
        </div>
      </div>

      {/* Title + commands */}
      <header className="mt-[14px] flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className={cn("text-[29px] font-bold leading-[36px] tracking-[-0.02em]", INK)}>Delegated Authority</h1>
          <p className={cn("mt-[2px] text-[13.5px] leading-[18px]", MUTED)}>
            Grant, review and revoke time-bound authority across tenants, entities, approval limits and controlled workflows.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-[10px] @min-[64rem]:mt-[9px]">
          <a href={exportHref} download className={cn("inline-flex h-[38px] items-center gap-[9px] rounded-[8px] px-[16px] text-[12.5px] font-semibold", OUTLINE)} data-testid="da-export">
            <Download className="h-[15px] w-[15px]" aria-hidden /> Export register
          </a>
          <ExplainChain people={data.people} entities={entityOptions} defaultEntity={identity.legalEntityId || undefined} actions={actionOptions} />
          <Link href={href({}, { tab: "queue" })} scroll={false} className={cn("inline-flex h-[38px] items-center gap-[9px] rounded-[8px] px-[16px] text-[12.5px] font-semibold", OUTLINE)} data-testid="da-queue">
            <ClipboardCheck className="h-[15px] w-[15px]" aria-hidden /> Approval queue
            {counts.queue ? <span className="rounded-full bg-[#fcf0da] px-[6px] text-[10px] font-bold leading-[16px] text-[#a8711c]">{counts.queue}</span> : null}
          </Link>
          <RequestDelegation
            me={me}
            people={data.people}
            entities={entityOptions}
            defaultEntity={identity.legalEntityId || undefined}
            actions={actionOptions}
            approvalBound={data.approvalBound}
            correlationId={crypto.randomUUID()}
          />
        </div>
      </header>

      {/* KPI row */}
      <div className="mt-[15px]">
        <DelegationKpis kpis={kpisOf(grants, now, me, data.sod, data.elevated)} query={query} unread={data.unread} />
      </div>

      {/* Panels */}
      <div className="mt-[16px] grid grid-cols-1 gap-[14px] @min-[64rem]:grid-cols-2 @min-[80rem]:grid-cols-[minmax(0,556fr)_minmax(0,424fr)_minmax(0,461fr)]">
        <ChainPanel grant={chainGrant(grants, selected, now)} names={names} query={query} now={now} />
        <WatchlistPanel grants={watchlist(grants, now)} names={names} query={query} now={now} />
        <GuardrailsPanel toReview={toReview(grants, now)} refusals30d={data.summary?.refusals_30d ?? null} approvalBound={data.approvalBound} query={query} />
      </div>

      {/* Register */}
      <section aria-label="Delegation register" className={cn(CARD, "mt-[17px] flex flex-col overflow-hidden @min-[80rem]:min-h-[758px]")}>
        <RegisterTabs query={query} tab={tab} counts={counts} />
        <div className={cn("grid min-h-0 flex-1 grid-cols-1", selected && "@min-[80rem]:grid-cols-[minmax(0,1fr)_353px]")}>
          <div className="flex min-w-0 flex-col">
            {tab === "exceptions" ? (
              <p className={cn("flex min-h-[53px] items-center px-[17px] text-[11.5px]", MUTED)}>
                Duty-conflict exceptions held by authorization-svc. They are requested and decided in&nbsp;
                <Link href="/admin/authorization?tab=sod" className={cn("font-semibold", LINK)}>
                  Authorization › Duty conflicts
                </Link>
                .
              </p>
            ) : (
              <Toolbar query={query} tab={tab} entities={entityOptions} actions={actionOptions} />
            )}
            {data.hiddenEntity && tab !== "exceptions" && (
              <p className="mx-[14px] mb-[8px] rounded-[7px] bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" data-testid="da-hidden-entity">
                You may not view the whole register of {names.entity(data.hiddenEntity)}, so only delegations you gave or received there are listed.
              </p>
            )}
            {view}
            {pager && <Pager m={pager} />}
          </div>
          {selected && (
            <div className="relative border-t border-[#edf0f4] @min-[80rem]:border-l @min-[80rem]:border-t-0 dark:border-slate-800">
              <div className="@min-[80rem]:absolute @min-[80rem]:inset-0">
                <DelegationDrawer
                  g={selected}
                  names={names}
                  query={{ ...query, id: selected.delegation_id }}
                  pane={pane}
                  now={now}
                  me={me}
                  closeHref={closeHref}
                  extendKey={crypto.randomUUID()}
                  history={history}
                  people={data.people}
                />
              </div>
            </div>
          )}
        </div>
      </section>
      {query.id && query.id !== "none" && !selected && (
        <p role="status" className={cn("mt-3 text-[12px]", MUTED)}>
          That delegation is not in the register you can see.{" "}
          <Link href={closeHref} scroll={false} className={LINK}>
            Dismiss
          </Link>
        </p>
      )}

      {/* Production gates */}
      <p className={cn("mt-[13px] flex items-center gap-[6px] text-[11px]", MUTED)}>
        <ShieldCheck className="h-[13px] w-[13px]" aria-hidden />
        Production gates: no self-approval · no privilege amplification · tenant isolation · expiry by default · revocation &amp; event evidence
      </p>
    </div>
  );
}
