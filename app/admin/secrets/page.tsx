// Identity, Scope & Foundation → Secret Vault, laid out on the user's mock
// (2048×1751 = a 1536 window at the 0.75 ui-zoom, built 1:1 CSS px): header
// with three commands, five 144px KPI cards, three 325px panels (516/550/568fr),
// the register card (55px tabs, 72px toolbar, 44px head, 54px rows, pager)
// beside the 415px details card, and three "how it is kept safe" cards.
//
// Everything is live with the reader's own session
// (components/admin/secrets/console/data.ts) and computed in
// lib/secret-vault-console.ts, so every figure is counted from rows its link
// opens; a read that failed is named under "Partial data" and its figures show
// "—". State is in the URL (?tab, ?q, ?env, ?type, ?scope, ?outcome, ?page,
// ?rows, ?id, ?pane, ?ev, ?days). Changes go through short dialogs; the vault
// decides. Every vault tool is on this page: the old "Access policies" page
// (/admin/secrets/tools) now redirects here. Its unique tools live in the
// details card (Store a value; Change who can use it, rule history and ended
// leases on Access) and in the "Audit log" register tab.

import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { ChevronRight, CircleAlert, Download, Lock, RefreshCcw, Timer } from "lucide-react";
import { cn } from "@/lib/utils";
import { currentSession } from "@/lib/authz-inbox";
import {
  PAGE_SIZES,
  auditRows,
  chartOf,
  href,
  isFiltered,
  kpisOf,
  pageOf,
  paneOf,
  periodOf,
  postureOf,
  requestRows,
  secretRows,
  sizeOf,
  tabCounts,
  tabOf,
  toAuditRows,
  versionRows,
  WINDOW_DAYS,
  type Query,
} from "@/lib/secret-vault-console";
import { principalLabel } from "@/lib/directory";
import { loadAuditPeriod, loadRuleHistory, loadVault } from "@/components/admin/secrets/console/data";
import { VaultKpis } from "@/components/admin/secrets/console/kpis";
import { EventsPanel, PathwayPanel, PosturePanel } from "@/components/admin/secrets/console/panels";
import { AuditTable, Pager, RegisterTabs, RequestTable, SecretTable, Toolbar, type PagerModel } from "@/components/admin/secrets/console/register";
import { DetailCard } from "@/components/admin/secrets/console/drawer";
import { RegisterSecretButton } from "@/components/admin/secrets/console/actions-client";
import { pageList } from "@/components/admin/delegations/console/register";
import { CARD, INK, LINK, MUTED, OUTLINE } from "@/components/admin/delegations/console/palette";

export const metadata: Metadata = { title: "Secret Vault | Zoiko Suite" };

const SAFE = [
  {
    icon: Lock,
    title: "Values hidden by design",
    body: "Only names, dates and lease records are shown. A value leaves the vault only through one governed emergency retrieval, shown once to the person who asked, never in logs or the audit report.",
  },
  {
    icon: Timer,
    title: "Short-lived access only",
    body: "A workload must be on a secret's allow list. It gets a lease that ends on its own, and anyone with the right role can end it early.",
  },
  {
    icon: RefreshCcw,
    title: "Governed rotation & recovery",
    body: "Rotating gives the secret a new value and ends every live lease. Emergency access needs a recorded exception and a second person.",
  },
];

export default async function SecretVaultPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const current = await currentSession();
  if (!current) redirect("/login");
  const { identity } = current;

  const params = await searchParams;
  const query: Query = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const tab = tabOf(query);
  query.tab = tab === "all" ? undefined : tab;

  const { input, model, problems } = await loadVault(identity);
  const counts = tabCounts(model);
  const names = principalLabel;

  // The Audit log tab: the page's own 30 days, or a longer period read only when asked for.
  const period = periodOf(query);
  const longer = tab === "audit" && period > WINDOW_DAYS ? await loadAuditPeriod(identity, period) : null;
  const auditSource = longer ? (longer.rows ? toAuditRows(longer.rows, model.byPath) : null) : input.audit ? model.events : null;
  const events = tab === "audit" && auditSource ? auditRows(auditSource, query, input.now, names) : [];

  const secrets = tab === "requests" || tab === "audit" ? [] : secretRows(model, query, names);
  const requests = tab === "requests" ? requestRows(model, query, names) : [];
  const total = tab === "requests" ? requests.length : tab === "audit" ? events.length : secrets.length;
  const size = sizeOf(query);
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pageOf(query), pages);
  const from = (page - 1) * size;

  // The open secret: ?id=<policy id>; else the first row of the view; ?id=none closes it.
  const firstId =
    tab === "requests"
      ? (requests.slice(from).find((r) => r.secretId)?.secretId ?? undefined)
      : tab === "audit"
        ? (events.slice(from).find((r) => r.secretId)?.secretId ?? undefined)
        : secrets[from]?.id;
  const picked = query.id === "none" ? null : (model.byId.get(query.id ?? firstId ?? "") ?? null);
  const pane = paneOf(query);
  const closeHref = href(query, { id: "none", pane: undefined });
  // The pathway panel follows the open secret; with none open, the most urgent one.
  const focus = picked ?? model.secrets[0] ?? null;
  const focusRequests = focus ? model.requests.filter((r) => r.path === focus.path) : [];

  const at = (p: number) => href(query, { page: String(p) });
  const pager: PagerModel | null =
    total === 0
      ? null
      : {
          from: from + 1,
          to: Math.min(total, from + size),
          total,
          noun: tab === "requests" ? "requests" : tab === "audit" ? "events" : "secrets",
          page,
          pages: pageList(page, pages).map((n) => (n === "gap" ? { n } : { n, href: at(n) })),
          prevHref: page > 1 ? at(page - 1) : null,
          nextHref: page < pages ? at(page + 1) : null,
          size,
          sizes: PAGE_SIZES.map((n) => ({ n, href: href(query, { rows: String(n), page: undefined }) })),
        };

  // Empty states, in plain words.
  const emptyBox = (body: ReactNode) => (
    <div className={cn("px-6 py-14 text-center text-[12.5px]", MUTED)} data-testid="sv-empty">
      {body}
    </div>
  );
  let empty: ReactNode;
  if (input.versions === null && tab !== "requests" && tab !== "audit") empty = emptyBox("The vault could not be read, so there is nothing to list. The reason is under “Partial data” above.");
  else if (tab === "requests" && input.audit === null) empty = emptyBox("The access audit log could not be read, so requests cannot be listed.");
  else if (tab === "audit" && auditSource === null) empty = emptyBox(longer?.problem ?? "The access audit log could not be read. The reason is under “Partial data” above.");
  else if (isFiltered(query))
    empty = emptyBox(
      <>
        Nothing matches this search or these filters.{" "}
        <Link href={href({ tab: query.tab, rows: query.rows })} scroll={false} className={cn("font-medium", LINK)}>
          Clear them
        </Link>
      </>,
    );
  else if (tab === "requests") empty = emptyBox("No access request in the last 30 days.");
  else if (tab === "audit") empty = emptyBox(`Nothing was recorded in the last ${period} days.`);
  else if (tab === "all") empty = emptyBox("No secret has a switched-on access rule yet. Add one with “Register secret”.");
  else if (tab === "overdue") empty = emptyBox("Nothing is past its rotation target.");
  else if (tab === "due") empty = emptyBox("Nothing reaches its rotation target in the next 14 days.");
  else if (tab === "locked") empty = emptyBox("No secret is locked: every one has at least one workload on its allow list.");
  else empty = emptyBox("No secret is fully healthy right now.");

  const view =
    tab === "requests" ? (
      <RequestTable rows={requests.slice(from, from + size)} query={query} selected={picked?.id} now={input.now} empty={empty} />
    ) : tab === "audit" ? (
      <AuditTable rows={events.slice(from, from + size)} query={query} selected={picked?.id} empty={empty} />
    ) : (
      <SecretTable rows={secrets.slice(from, from + size)} query={query} selected={picked?.id} empty={empty} />
    );

  // Rule history: one read, only while the Access pane of an open secret is shown.
  const history =
    picked && pane === "access"
      ? await loadRuleHistory(identity, picked.id).then((h) => ({ rows: h.versions ? versionRows(h.versions) : null, problem: h.problem }))
      : undefined;

  const drawer = picked ? (
    <DetailCard
      s={picked}
      query={{ ...query, id: query.id ?? firstId }}
      pane={pane}
      closeHref={closeHref}
      events={input.audit ? input.audit.filter((e) => e.secret_path === picked.path) : null}
      rotations={input.rotations ? input.rotations.filter((e) => e.secret_path === picked.path) : null}
      requests={input.audit ? model.requests.filter((r) => r.path === picked.path) : null}
      now={input.now}
      keys={{ access: crypto.randomUUID(), rotate: crypto.randomUUID() }}
      me={identity.principalId}
      history={history}
    />
  ) : null;

  return (
    <div className="@container" data-testid="sv-page">
      {/* Breadcrumb + data scope */}
      <div className="flex min-h-[24px] items-center justify-between gap-3">
        <p className="flex items-center gap-[8px] text-[12.5px] leading-[16px]">
          <span className={MUTED}>Identity, Scope &amp; Foundation</span>
          <ChevronRight className="h-[12px] w-[12px] text-[#9aa2ad]" aria-hidden />
          <span className={cn("font-semibold", INK)}>Secret Vault</span>
        </p>
        <div className="flex items-center gap-2">
          {problems.length > 0 && (
            <details className="relative" data-testid="sv-problems">
              <summary className="flex h-[26px] cursor-pointer list-none items-center gap-1 rounded-full bg-amber-50 px-3 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30 [&::-webkit-details-marker]:hidden">
                <CircleAlert aria-hidden className="h-3.5 w-3.5" /> Partial data
              </summary>
              <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[380px] rounded-xl border border-amber-200 bg-white p-3 text-[12px] leading-relaxed text-slate-700 shadow-xl dark:border-amber-500/30 dark:bg-slate-900 dark:text-slate-200">
                <p className="mb-1 font-semibold text-amber-800 dark:text-amber-200">Some figures could not be read:</p>
                <ul className="list-disc space-y-1 pl-4">
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            </details>
          )}
          <span
            data-testid="sv-scope"
            title="Read live from secret-vault-integration-svc with your own access. Leases and the audit log are limited to your tenant."
            className="hidden h-[26px] shrink-0 items-center rounded-full border border-[#ecd9b4] bg-[#fdf8ee] px-[12px] text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#9a6a1c] @min-[40rem]:inline-flex dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          >
            {input.versions === null ? "Vault unavailable" : "Live data · your tenant"}
          </span>
        </div>
      </div>

      {/* Title + commands */}
      <header className="mt-[14px] flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className={cn("text-[36px] font-bold leading-[44px] tracking-[-0.03em]", INK)}>Secret Vault</h1>
          <p className={cn("mt-[6px] text-[14px] leading-[20px]", MUTED)}>Keep credentials, keys and service secrets safe: only named workloads get short-lived access, and every secret is rotated on time.</p>
        </div>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-[12px] @min-[64rem]:mt-[8px] @min-[64rem]:shrink-0">
          <a
            href="/admin/secrets/export"
            title="Download the last 30 days of the access audit log as CSV. It holds no secret values."
            className={cn("inline-flex h-[44px] items-center justify-center gap-[8px] rounded-[8px] px-[16px] text-[13px] font-semibold", OUTLINE)}
            data-testid="sv-audit-report"
          >
            <Download className="h-[15px] w-[15px]" aria-hidden /> Audit report
          </a>
          <RegisterSecretButton />
        </div>
      </header>

      {/* KPI row */}
      <div className="mt-[22px]">
        <VaultKpis k={kpisOf(input, model)} />
      </div>

      {/* Panels */}
      <div className="mt-[18px] grid grid-cols-1 gap-[16px] @min-[64rem]:grid-cols-2 @min-[90rem]:grid-cols-[minmax(0,516fr)_minmax(0,550fr)_minmax(0,568fr)]">
        <EventsPanel days={chartOf(input)} />
        <PosturePanel rows={postureOf(input, model)} />
        <PathwayPanel
          secret={focus}
          query={query}
          requests={input.audit ? focusRequests.length : null}
          refused={input.audit ? focusRequests.filter((r) => r.outcome === "refused").length : null}
        />
      </div>

      {/* Register + details */}
      <div className={cn("mt-[18px] grid grid-cols-1 gap-[17px]", drawer && "@min-[90rem]:grid-cols-[minmax(0,1fr)_415px]")}>
        <section aria-label="Secrets register" className={cn(CARD, "flex min-w-0 flex-col overflow-hidden @min-[90rem]:min-h-[867px]")}>
          <RegisterTabs query={query} tab={tab} counts={counts} />
          <Toolbar query={query} tab={tab} />
          {view}
          {pager && <Pager m={pager} />}
        </section>
        {drawer && (
          <div className="relative min-h-[640px]">
            <div className="@min-[90rem]:absolute @min-[90rem]:inset-0">{drawer}</div>
          </div>
        )}
      </div>
      {query.id && query.id !== "none" && !picked && (
        <p role="status" className={cn("mt-3 text-[12px]", MUTED)}>
          That secret is not in the register you can see.{" "}
          <Link href={closeHref} scroll={false} className={LINK}>
            Dismiss
          </Link>
        </p>
      )}

      {/* How it is kept safe */}
      <div className="mt-[18px] grid grid-cols-1 gap-[16px] @min-[64rem]:grid-cols-3">
        {SAFE.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.title} className={cn(CARD, "px-[20px] py-[17px]")}>
              <p className={cn("flex items-center gap-[10px] text-[13.5px] font-semibold", INK)}>
                <Icon className="h-[15px] w-[15px] text-[#b98222] dark:text-amber-300" aria-hidden /> {c.title}
              </p>
              <p className={cn("mt-[7px] text-[12px] leading-[18px]", MUTED)}>{c.body}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
