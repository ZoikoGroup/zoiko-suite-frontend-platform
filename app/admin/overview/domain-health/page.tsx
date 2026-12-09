import type { Metadata } from "next";
import Link from "next/link";
import { Clock, Download, Plus } from "lucide-react";
import { Breadcrumbs } from "@/components/admin/shared/Breadcrumbs";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import { readDomainHealth } from "@/lib/api/domain-health";
import { HISTORY_RANGES, activeAlerts, availabilityHistory } from "@/lib/api/prometheus";
import { Diagnostics, HealthKpis, SourceBanner } from "@/components/admin/overview/health/overview";
import { AvailabilityTimeline } from "@/components/admin/overview/health/timeline";
import { IncidentsPanel } from "@/components/admin/overview/health/incidents";
import { DependencyInspector, DomainRegistry, selectedDomain } from "@/components/admin/overview/health/registry";
import { IncidentPanel } from "@/components/admin/overview/health/incident";
import { BASE, carried, href, queryOf, utcTime } from "@/components/admin/overview/health/state";

export const metadata: Metadata = {
  title: "Domain Health | Zoiko Suite",
};

// Probed on every request: a cached readiness page would report a service as up
// after it went down.
export const dynamic = "force-dynamic";

export default async function DomainHealthPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q = queryOf(await searchParams);

  // Readiness is probed live; history and alerts are Prometheus's. Each part
  // that cannot be read says so where it would have been shown.
  const [{ domains, checkedAt }, history, alerts] = await Promise.all([
    readDomainHealth(),
    availabilityHistory(q.range),
    activeAlerts(),
  ]);

  const selected = selectedDomain(q, domains);
  const incidentDomain = q.incident ? (domains.find((d) => d.key === q.incident) ?? selected) : undefined;

  return (
    <div className="space-y-4">
      <header className="mb-2 animate-fade-up">
        <Breadcrumbs />
        <div className="mt-2 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h1 className="text-[28px] font-bold leading-tight tracking-tight text-navy-950 sm:text-[30px] dark:text-white">Domain Health</h1>
            <p className="mt-1.5 text-[14px] text-slate-500 dark:text-slate-400">
              Monitor cross-domain availability, critical dependencies, incidents, and recovery readiness.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5 lg:pt-1">
            <form action={BASE} method="get">
              {carried(q, ["range"]).map(([k, v]) => (
                <input key={k} type="hidden" name={k} value={v} />
              ))}
              <FilterSelect
                name="range"
                defaultValue={q.range}
                aria-label="Period"
                icon={<Clock className="h-4 w-4" />}
                options={Object.entries(HISTORY_RANGES).map(([k, r]) => [k, r.label] as const)}
                selectClassName="h-[38px] min-w-[10.5rem] text-[14px] font-semibold text-navy-950 dark:text-slate-100"
              />
            </form>
            <a
              href={`${BASE}/export`}
              className="inline-flex h-[38px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-[14px] font-semibold text-navy-950 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              title="Every domain's service probes as CSV, probed again at download"
            >
              <Download className="h-4 w-4" />
              Export
            </a>
            <Link
              href={href(q, { incident: q.incident ? undefined : (selected?.key ?? domains[0]?.key) })}
              scroll={false}
              className="inline-flex h-[38px] items-center gap-2 rounded-lg bg-gold-500 px-4 text-[14px] font-semibold text-white shadow-sm shadow-gold-600/25 transition-colors hover:bg-gold-600"
            >
              <Plus className="h-4 w-4" />
              Create incident
            </Link>
          </div>
        </div>
      </header>

      <SourceBanner q={q} checkedAt={checkedAt} historyError={history.ok ? null : history.error} alertsError={alerts.ok ? null : alerts.error} />
      {q.diag && <Diagnostics domains={domains} history={history} alerts={alerts} />}

      {incidentDomain && <IncidentPanel q={q} domains={domains} domain={incidentDomain} alerts={alerts} checkedAt={checkedAt} />}

      <HealthKpis q={q} domains={domains} alerts={alerts} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.58fr)_minmax(0,1fr)]">
        <AvailabilityTimeline q={q} history={history} />
        <IncidentsPanel q={q} alerts={alerts} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.48fr)_minmax(0,1fr)]">
        <DomainRegistry q={q} domains={domains} selected={selected?.key} />
        {/* As tall as the registry beside it; a long dependency list scrolls inside. */}
        <div className="relative min-h-[26rem]">
          <div className="xl:absolute xl:inset-0">
            <DependencyInspector q={q} domain={selected} />
          </div>
        </div>
      </div>

      <p className="pt-1 text-right text-[11.5px] text-slate-500 dark:text-slate-400">
        ZoikoSuite • Domain Health • readiness probed live at {utcTime(checkedAt)} • history and alerts from Prometheus
      </p>
    </div>
  );
}
