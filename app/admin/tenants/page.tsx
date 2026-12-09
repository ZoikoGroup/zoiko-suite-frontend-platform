// Identity, Scope & Foundation → Tenants & Entities, laid out on the user's
// mock (1800×1190 at 1:1 CSS px; content 1454 wide): header, 5 KPI cards
// (281×135, gap 12), three panels (258px at 521/525/380fr), and the register
// card (49px tabs over a 61px toolbar, 33px head, 36px rows and the pager,
// beside the 307px details card), then the controls line.
//
// Everything is live with the reader's own session
// (components/admin/tenants/console/data.ts) and computed in
// lib/tenants-console.ts, so every figure is counted from rows its link
// opens; a source that could not be read is named under "Partial data" and its
// figures show "—", never zero. All state is in the URL (?tab, ?q, ?status,
// ?region, ?kind, ?page, ?rows, ?id, ?pane). Changes go through short dialogs
// to the registry, which decides. Every other registry tool (hostnames, profile
// versions, ownership, parties, tax identities…) is on /admin/tenants/registry.

import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { ChevronRight, CircleAlert, Download, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { currentSession } from "@/lib/authz-inbox";
import {
  PAGE_SIZES,
  attentionOf,
  boundaryRows,
  entityRows,
  eventRows,
  href,
  isFiltered,
  kpisOf,
  pageOf,
  paneOf,
  parseKey,
  hasRecord,
  regionBoxes,
  regionOptions,
  regionPolicyGap,
  sizeOf,
  tabCounts,
  tabOf,
  tenantRows,
  treeOf,
  type Query,
} from "@/lib/tenants-console";
import { loadTenants } from "@/components/admin/tenants/console/data";
import { TenantsKpis } from "@/components/admin/tenants/console/kpis";
import { AttentionPanel, HierarchyPanel, IsolationPanel } from "@/components/admin/tenants/console/panels";
import { BoundaryTable, EXPORT_FORM, EntityTable, HistoryTable, Pager, RegisterTabs, TenantTable, Toolbar, type PagerModel } from "@/components/admin/tenants/console/register";
import { DetailCard } from "@/components/admin/tenants/console/drawer";
import { AddMenu } from "@/components/admin/tenants/console/actions-client";
import { pageList } from "@/components/admin/delegations/console/register";
import { CARD, INK, LINK, MUTED, OUTLINE } from "@/components/admin/delegations/console/palette";

export const metadata: Metadata = { title: "Tenants & Entities | Zoiko Suite" };

const VIEWS: { label: string; hint: string; patch: Query }[] = [
  { label: "Tenant & all workspaces", hint: "Everything registered under your tenant", patch: { tab: undefined } },
  { label: "Entities needing review", hint: "Duplicates, pending approvals, no data region", patch: { tab: "entities", status: "review" } },
  { label: "Active legal entities", hint: "Trading entities only", patch: { tab: "entities", status: "active" } },
  { label: "Boundaries without a region", hint: "Residency policies that pin nothing", patch: { tab: "boundaries", status: "review" } },
  { label: "Open change requests", hint: "Waiting for a second approver", patch: { tab: "history", status: "open" } },
];

export default async function TenantsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const current = await currentSession();
  if (!current) redirect("/login");
  const { identity } = current;
  const me = identity.principalId;

  const params = await searchParams;
  const query: Query = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const tab = tabOf(query);
  query.tab = tab === "tenants" ? undefined : tab;

  const data = await loadTenants(identity);
  const { model, input } = data;
  const counts = tabCounts(model);

  // The rows of the current view.
  const rows =
    tab === "tenants"
      ? { kind: "tenants" as const, list: tenantRows(model, query) }
      : tab === "entities"
        ? { kind: "entities" as const, list: entityRows(model, query) }
        : tab === "boundaries"
          ? { kind: "boundaries" as const, list: boundaryRows(model, query) }
          : { kind: "history" as const, list: eventRows(model, query) };
  const total = rows.list.length;
  const size = sizeOf(query);
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pageOf(query), pages);
  const from = (page - 1) * size;

  // The open record: ?id=<kind>:<uuid>; else the first row of the view; ?id=none closes it.
  const firstKey =
    rows.kind === "history"
      ? (rows.list[from]?.subject?.key || undefined)
      : (rows.list[from] as { key: string } | undefined)?.key;
  const parsed = query.id === "none" ? null : parseKey(query.id ?? firstKey);
  const picked = parsed && hasRecord(model, parsed) ? parsed : null;
  const pane = picked ? paneOf(query, picked.kind) : "overview";
  const closeHref = href(query, { id: "none", pane: undefined });

  const at = (p: number) => href(query, { page: String(p) });
  const noun = { tenants: "tenants & workspaces", entities: "legal entities", boundaries: "boundaries", history: "changes" }[tab];
  const pager: PagerModel | null =
    total === 0
      ? null
      : {
          from: from + 1,
          to: Math.min(total, from + size),
          total,
          noun,
          page,
          pages: pageList(page, pages).map((n) => (n === "gap" ? { n } : { n, href: at(n) })),
          prevHref: page > 1 ? at(page - 1) : null,
          nextHref: page < pages ? at(page + 1) : null,
          size,
          sizes: PAGE_SIZES.map((n) => ({ n, href: href(query, { rows: String(n), page: undefined }) })),
        };

  // Empty states, in plain words.
  const emptyBox = (body: ReactNode) => (
    <div className={cn("px-6 py-12 text-center text-[12px]", MUTED)} data-testid="te-empty">
      {body}
    </div>
  );
  let empty: ReactNode;
  if (data.unread && tab === "tenants") empty = emptyBox("Your tenant could not be read, so there is nothing to list. The reason is under “Partial data” above.");
  else if (isFiltered(query))
    empty = emptyBox(
      <>
        Nothing matches this search or these filters.{" "}
        <Link href={href({ tab: query.tab, rows: query.rows })} scroll={false} className={cn("font-medium", LINK)}>
          Clear them
        </Link>
      </>,
    );
  else if (tab === "entities") empty = emptyBox("No legal entity yet. Add one with “Add tenant / entity”.");
  else if (tab === "boundaries") empty = emptyBox("No residency policy could be read for this tenant.");
  else if (tab === "history") empty = emptyBox("No changes recorded yet.");
  else empty = emptyBox("Nothing to list.");

  const view =
    rows.kind === "tenants" ? (
      <TenantTable rows={rows.list.slice(from, from + size)} query={query} selected={query.id ?? firstKey} empty={empty} />
    ) : rows.kind === "entities" ? (
      <EntityTable rows={rows.list.slice(from, from + size)} query={query} selected={query.id ?? firstKey} empty={empty} />
    ) : rows.kind === "boundaries" ? (
      <BoundaryTable rows={rows.list.slice(from, from + size)} query={query} selected={query.id ?? firstKey} empty={empty} />
    ) : (
      <HistoryTable rows={rows.list.slice(from, from + size)} query={query} empty={empty} />
    );

  const drawer = picked ? (
    <DetailCard
      kind={picked.kind}
      id={picked.id}
      model={model}
      input={input}
      query={{ ...query, id: query.id ?? firstKey }}
      pane={pane}
      me={me}
      closeHref={closeHref}
      keys={{ change: crypto.randomUUID() }}
    />
  ) : null;

  // Options for the "Add" dialogs.
  const policyOptions = model.boundaries.map((b) => [b.id, `${b.name}${b.region ? ` · ${b.region.name}` : " · no region"}${b.isDefault ? " (tenant default)" : ""}`] as [string, string]);
  const calendarUse = new Map<string, string[]>();
  for (const e of input.entities) if (e.fiscal_calendar_id) calendarUse.set(e.fiscal_calendar_id, [...(calendarUse.get(e.fiscal_calendar_id) ?? []), e.entity_code]);
  const calendars = [...calendarUse.entries()].map(([id, codes]) => [id, `Same as ${codes.slice(0, 3).join(", ")}${codes.length > 3 ? "…" : ""}`] as [string, string]);
  const jurisdictions = [...input.jurisdictions.values()].map((j) => [j.id, `${j.name} (${j.code})`] as [string, string]).sort((a, b) => a[1].localeCompare(b[1]));
  const entityOptions = model.entities.map((e) => [e.id, `${e.name} (${e.ref})`] as [string, string]);

  const boxes = regionBoxes(model);

  return (
    <div className="@container" data-testid="te-page">
      {/* Breadcrumb + scope */}
      <div className="flex min-h-[22px] items-center justify-between gap-3">
        <p className="flex items-center gap-[6px] text-[12px] leading-[16px]">
          <span className={MUTED}>Identity, Scope &amp; Foundation</span>
          <ChevronRight className="h-[12px] w-[12px] text-[#9aa2ad]" aria-hidden />
          <span className={cn("font-semibold", INK)}>Tenants &amp; Entities</span>
        </p>
        <div className="flex items-center gap-2">
          {data.problems.length > 0 && (
            <details className="relative" data-testid="te-problems">
              <summary className="flex h-[22px] cursor-pointer list-none items-center gap-1 rounded-[5px] bg-amber-50 px-2 text-[10.5px] font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30 [&::-webkit-details-marker]:hidden">
                <CircleAlert aria-hidden className="h-3.5 w-3.5" /> Partial data
              </summary>
              <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[360px] rounded-xl border border-amber-200 bg-white p-3 text-[12px] leading-relaxed text-slate-700 shadow-xl dark:border-amber-500/30 dark:bg-slate-900 dark:text-slate-200">
                <p className="mb-1 font-semibold text-amber-800 dark:text-amber-200">Some figures could not be read:</p>
                <ul className="list-disc space-y-1 pl-4">
                  {data.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            </details>
          )}
          <span
            data-testid="te-scope"
            title="Read live from the tenant & entity registry with your own access. Row-level security shows your tenant only."
            className="hidden h-[22px] shrink-0 items-center rounded-[4px] border border-[#e3e4e8] @min-[40rem]:inline-flex bg-[#f3f4f8] px-[8px] text-[9.5px] font-semibold uppercase tracking-[0.06em] text-[#5b6472] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            {data.unread ? "Registry unavailable" : "Live data · your tenant only"}
          </span>
        </div>
      </div>

      {/* Title + commands */}
      <header className="mt-[8px] flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className={cn("text-[30px] font-bold leading-[38px] tracking-[-0.03em]", INK)}>Tenants &amp; Entities</h1>
          <p className={cn("mt-[4px] text-[13px] leading-[18px]", MUTED)}>Govern tenant boundaries, legal-entity structures, jurisdictions and the full organization lifecycle.</p>
        </div>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-[10px] @min-[64rem]:mt-[12px] @min-[64rem]:shrink-0">
          <button
            type="submit"
            form={EXPORT_FORM}
            title="Download the rows you ticked, or the whole current view, as a CSV file."
            className={cn("inline-flex h-[38px] w-[94px] items-center justify-center gap-[9px] rounded-[7px] text-[12.5px] font-semibold", OUTLINE)}
            data-testid="te-export"
          >
            <Download className="h-[15px] w-[15px]" aria-hidden /> Export
          </button>
          <details className="relative" data-testid="te-views">
            <summary className={cn("inline-flex h-[38px] w-[91px] cursor-pointer list-none items-center justify-center gap-[9px] rounded-[7px] text-[12.5px] font-semibold [&::-webkit-details-marker]:hidden", OUTLINE)}>
              <SlidersHorizontal className="h-[15px] w-[15px]" aria-hidden /> Views
            </summary>
            <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[290px] rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <p className={cn("px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.05em]", MUTED)}>Saved views</p>
              {VIEWS.map((v) => (
                <Link key={v.label} href={href({ rows: query.rows }, v.patch)} scroll={false} className="block rounded-lg px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800">
                  <span className={cn("block text-[13px] font-semibold", INK)}>{v.label}</span>
                  <span className={cn("block text-[12px]", MUTED)}>{v.hint}</span>
                </Link>
              ))}
            </div>
          </details>
          <AddMenu
            o={{
              jurisdictions,
              policies: policyOptions,
              calendars,
              entities: entityOptions,
              defaultPolicy: input.tenant?.default_data_residency_policy_id,
              defaultCurrency: input.tenant?.default_currency_code,
              entityKey: crypto.randomUUID(),
              workspaceKey: crypto.randomUUID(),
            }}
          />
        </div>
      </header>

      {/* KPI row */}
      <div className="mt-[17px]">
        <TenantsKpis k={kpisOf(input, model, data.read)} />
      </div>

      {/* Panels */}
      <div className="mt-[15px] grid grid-cols-1 gap-[14px] @min-[64rem]:grid-cols-2 @min-[80rem]:grid-cols-[minmax(0,521fr)_minmax(0,525fr)_minmax(0,380fr)]">
        <IsolationPanel boxes={boxes.boxes} more={boxes.more} gap={regionPolicyGap(model)} home={model.homeRegion?.code ?? null} query={query} />
        <HierarchyPanel tree={treeOf(model)} query={query} />
        <AttentionPanel items={attentionOf(input, model)} readable={!data.unread} query={query} />
      </div>

      {/* Register */}
      <section aria-label="Tenants and entities register" className={cn(CARD, "mt-[15px] flex flex-col overflow-hidden @min-[80rem]:min-h-[534px]")}>
        <RegisterTabs query={query} tab={tab} counts={counts} />
        <div className={cn("grid min-h-0 flex-1 grid-cols-1", drawer && "@min-[80rem]:grid-cols-[minmax(0,1fr)_307px]")}>
          <div className="flex min-w-0 flex-col">
            <Toolbar query={query} tab={tab} regions={regionOptions(model)} />
            {view}
            {pager && <Pager m={pager} />}
          </div>
          {drawer && (
            <div className="relative border-t border-[#e9eaec] @min-[80rem]:border-l @min-[80rem]:border-t-0 dark:border-slate-800">
              <div className="@min-[80rem]:absolute @min-[80rem]:inset-0">{drawer}</div>
            </div>
          )}
        </div>
      </section>
      {query.id && query.id !== "none" && !drawer && (
        <p role="status" className={cn("mt-3 text-[12px]", MUTED)}>
          That record is not in the registry you can see.{" "}
          <Link href={closeHref} scroll={false} className={LINK}>
            Dismiss
          </Link>
        </p>
      )}

      {/* The export form: ticked rows (ids) or, with none ticked, the current view. */}
      <form id={EXPORT_FORM} action="/admin/tenants/export" method="get" className="hidden">
        {Object.entries({ tab: query.tab, q: query.q, status: query.status, region: query.region, kind: query.kind }).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      </form>

      {/* Controls line */}
      <p className={cn("mt-[12px] flex items-center gap-[6px] text-[11px]", MUTED)}>
        <ShieldCheck className="h-[13px] w-[13px]" aria-hidden />
        Required controls: tenant isolation by row-level security · maker-checker on termination and renames · residency pinned per entity · no hard deletes · full lifecycle history
      </p>
    </div>
  );
}


