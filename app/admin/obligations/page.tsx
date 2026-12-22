import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Calculator, Info, Plus, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { Breadcrumbs } from "@/components/admin/shared/Breadcrumbs";
import { ControlsFooter } from "@/components/admin/console";
import { SignInAgain } from "@/components/admin/authorization/kit";
import { currentSession } from "@/lib/authz-inbox";
import { getWorkflow } from "@/lib/api/workflow";
import {
  BASE,
  filterOf,
  href,
  isFiltered,
  loadConsole,
  loadLinks,
  pageOf,
  queryOf,
  type Query,
} from "@/components/admin/obligations/console/data";
import { TABS, filterRows, inTab, tabCounts, tabOf } from "@/components/admin/obligations/console/model";
import { ObligationKpis, ObligationPanels } from "@/components/admin/obligations/console/overview";
import {
  EXPORT_FORM,
  Pager,
  RegisterTable,
  RegisterTabs,
  RegisterToolbar,
  entityOptions,
  jurisdictionOptions,
} from "@/components/admin/obligations/console/register";
import { DetailsCard, MissingCard } from "@/components/admin/obligations/console/drawer";
import { AddObligationPanel, EvaluatePanel } from "@/components/admin/obligations/console/create";
import { listEscalationPolicies, listObligationDefinitions } from "@/lib/api/obligations";

export const metadata: Metadata = { title: "Obligations | Zoiko Suite" };

function Notice({ tone = "amber", children }: { tone?: "amber" | "slate"; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "rounded-xl border px-4 py-3 text-[12.5px]",
        tone === "amber"
          ? "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          : "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300",
      )}
    >
      {children}
    </div>
  );
}

export default async function ObligationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query: Query = queryOf(await searchParams);

  const current = await currentSession();
  if (!current) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <SignInAgain returnTo={BASE} />
      </div>
    );
  }
  const identity = current.identity;
  const data = await loadConsole(identity);
  // The catalogue, read only while the Evaluate panel is open.
  const [definitions, policies] =
    query.new === "evaluate" ? await Promise.all([listObligationDefinitions(identity), listEscalationPolicies(identity)]) : [null, null];
  const policyOptions = policies?.ok
    ? policies.data.items
        .filter((p) => p.status === "ACTIVE")
        .sort((a, b) => a.policy_code.localeCompare(b.policy_code))
        .map((p) => ({ value: p.escalation_policy_id, label: `${p.policy_code} v${p.version} (${p.milestones?.length ?? 0} steps)` }))
    : [];
  const { model } = data;

  // Tabs count over the search and filters; the table shows the chosen tab.
  const filtered = filterRows(model.rows, filterOf(query));
  const counts = tabCounts(filtered);
  const tab = tabOf(query.tab);
  const rows = filtered.filter((r) => inTab(r, tab));
  const elsewhere = isFiltered(query) && rows.length === 0 ? TABS.filter((t) => t.key !== tab && counts[t.key] > 0) : [];
  const { page, size } = pageOf(query);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const at = Math.min(page, pages);
  const shown = rows.slice((at - 1) * size, at * size);

  // The mock opens with the first row in the card; ?drawer=closed keeps it shut.
  const openId = query.id ?? (query.drawer !== "closed" ? shown[0]?.id : undefined);
  const open = openId ? model.rows.find((r) => r.id === openId) : undefined;
  const [links, reviewer] = await Promise.all([
    open ? loadLinks(identity, open) : Promise.resolve({ data: [], error: null }),
    (async () => {
      const w = open?.reviews[0];
      if (!w) return null;
      const r = await getWorkflow(w.workflow_instance_id, identity);
      const id = r.ok ? r.data.stages?.find((s) => s.stage_status === "PENDING")?.approver_principal_id ?? r.data.stages?.[0]?.approver_principal_id : null;
      return id ? data.names.get(id) ?? null : null;
    })(),
  ]);
  const people = data.people.map((p) => ({ value: p.id, label: p.name }));
  const card = open ? (
    <DetailsCard row={open} links={links} reviewer={reviewer} query={query} people={people} viewer={identity.principalId} />
  ) : query.id ? (
    <MissingCard query={query} />
  ) : null;

  const readError = data.obligations.error;

  return (
    <div className="space-y-3">
      <header className="mb-1 animate-fade-up">
        <Breadcrumbs />
        <div className="mt-1.5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">
            <h1 className="text-[28px] font-bold leading-tight tracking-tight text-navy-950 sm:text-[32px] dark:text-white">Obligations Console</h1>
            <span
              className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3.5 py-1.5 text-[13.5px] font-medium text-navy-950 ring-1 ring-blue-100 dark:bg-blue-500/10 dark:text-blue-200 dark:ring-blue-500/30"
              title="Every figure below is read live from obligations-svc, workflow-svc, jurisdiction-rules-svc and policy-svc as you."
            >
              <Info className="h-4 w-4" />
              obligations-svc · live data
            </span>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {/* Exports the ticked rows, or every row under the current tab and filters when none is ticked. */}
            <form id={EXPORT_FORM} action={`${BASE}/export`} method="get">
              {Object.entries({ ...filterOf(query), tab }).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
              <button
                type="submit"
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-[15px] font-medium text-navy-950 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Upload className="h-4 w-4" />
                Export
              </button>
            </form>
            <Link
              href="/admin/obligations/catalogue"
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-[15px] font-medium text-navy-950 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <BookOpen className="h-4 w-4" />
              Catalogue
            </Link>
            <Link
              href={href(query, { new: query.new === "evaluate" ? undefined : "evaluate" })}
              scroll={false}
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-[15px] font-medium text-navy-950 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Calculator className="h-4 w-4" />
              Evaluate from Rule
            </Link>
            <Link
              href={href(query, { new: query.new === "1" ? undefined : "1" })}
              scroll={false}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-gold-500 px-5 text-[15px] font-semibold text-white shadow-sm shadow-gold-600/20 hover:bg-gold-600"
            >
              <Plus className="h-5 w-5" />
              Add Obligation
            </Link>
          </div>
        </div>
        <p className="mt-1 text-[15px] text-navy-950/80 dark:text-slate-400">Track regulatory, contractual and internal obligations across entities and jurisdictions.</p>
      </header>

      <AddObligationPanel data={data} query={query} defaultEntity={identity.legalEntityId} />
      <EvaluatePanel data={data} query={query} definitions={definitions} defaultEntity={identity.legalEntityId} policies={policyOptions} />

      {readError && <Notice><span className="font-semibold">The obligation register could not be read.</span> {readError.message}</Notice>}
      {!readError && data.entityErrors.length > 0 && (
        <Notice>
          <span className="font-semibold">Part of the register could not be read:</span>{" "}
          {data.entityErrors.map((e) => `${e.name} (${e.error.status === 403 ? "no read grant" : e.error.message})`).join("; ")}.
        </Notice>
      )}
      {!readError && data.ownedOnly.length > 0 && (
        <Notice tone="slate">
          Showing only the obligations you own on {data.ownedOnly.join(", ")}: your grants do not allow reading the whole register there.
        </Notice>
      )}
      {data.scopedToSession && !readError && (
        <Notice tone="slate">Showing your session&apos;s legal entity only: the tenant-wide summary needs OBLIGATION_READ at platform scope.</Notice>
      )}
      {data.truncated && <Notice tone="slate">The register is larger than one view reads; figures cover the first 2,000 obligations of each legal entity.</Notice>}

      <ObligationKpis data={data} />

      {/* Mock layout: the two panels and the register on the left, the
          details card on the right from the panels to the register's foot. */}
      <div className={cn("grid min-w-0 grid-cols-1 items-stretch gap-3", card && "xl:grid-cols-[minmax(0,1fr)_21rem]")}>
        <div className="flex min-w-0 flex-col gap-3">
          <ObligationPanels data={data} query={query} />
          <section aria-label="Obligation register" className="min-w-0 overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-slate-800 dark:bg-slate-900">
            <h2 className="px-4 pt-4 text-[20px] font-bold tracking-tight text-navy-950 dark:text-slate-100">Obligation Register</h2>
            <div className="mt-2">
              <RegisterTabs query={query} counts={counts} tab={tab} />
            </div>
            <RegisterToolbar query={query} entities={entityOptions(model.rows, data.entities)} jurisdictions={jurisdictionOptions(model.rows, data.jurisdictions)} />
            {rows.length > 0 ? (
              <>
                <RegisterTable rows={shown} query={query} selectedId={open?.id} />
                <Pager query={query} page={at} size={size} total={rows.length} />
              </>
            ) : (
              <div className="px-5 py-14 text-center text-[13px] text-slate-500 dark:text-slate-400" data-testid="ob-empty">
                {readError ? (
                  "Nothing to show: the register could not be read."
                ) : elsewhere.length > 0 ? (
                  // The match is in another view (a closed obligation is only
                  // under Archived): say where, rather than "no match".
                  <>
                    Nothing in this view matches. Found in{" "}
                    {elsewhere.map((t, i) => (
                      <span key={t.key}>
                        {i > 0 && ", "}
                        <Link
                          href={href(query, { tab: t.key === "all" ? undefined : t.key, page: undefined, id: undefined, pane: undefined })}
                          scroll={false}
                          className="font-medium text-blue-600 hover:underline dark:text-blue-300"
                        >
                          {t.label} ({counts[t.key]})
                        </Link>
                      </span>
                    ))}
                    .
                  </>
                ) : isFiltered(query) ? (
                  "No obligation matches this search and these filters."
                ) : tab === "all" ? (
                  "No open obligation is recorded yet. Start with Add Obligation."
                ) : (
                  "Nothing in this view."
                )}
              </div>
            )}
          </section>
        </div>
        {card && <div className="min-w-0 xl:row-span-1">{card}</div>}
      </div>

      <ControlsFooter right="obligations-svc · live data">
        Required controls: every obligation is bound to a legal entity and an active jurisdiction · its source document is recorded · writes are
        authorized on the obligation&apos;s own entity · edits name the version they were read at (If-Match) · a control is confirmed in policy-svc
        before it is linked, and links are ended, never deleted · a review is decided by someone other than the requester
      </ControlsFooter>
    </div>
  );
}
