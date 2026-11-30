import Link from "next/link";
import { Download, X } from "lucide-react";
import { Card } from "@/components/ui";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import { cn } from "@/lib/utils";
import type { DomainReading } from "@/lib/api/domain-health";
import type { FiringAlert, PromResult } from "@/lib/api/prometheus";
import { alertsFor, briefPriority, incidentBrief } from "./brief";
import { BASE, carried, href, type HealthQuery } from "./state";

const CHIP = {
  P1: "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/30",
  P2: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30",
  P3: "bg-navy-50 text-navy-700 ring-navy-200 dark:bg-navy-500/15 dark:text-navy-200 dark:ring-navy-500/30",
} as const;

/**
 * "Create incident": the brief for one domain, ready to hand on. No service
 * stores platform incidents yet, so nothing is written — the panel says so.
 */
export function IncidentPanel({
  q,
  domains,
  domain,
  alerts,
  checkedAt,
}: {
  q: HealthQuery;
  domains: DomainReading[];
  domain: DomainReading;
  alerts: PromResult<FiringAlert[]>;
  checkedAt: string;
}) {
  const own = alerts.ok ? alertsFor(domain, alerts.data) : [];
  const priority = briefPriority(domain, own);
  const brief = incidentBrief(domain, alerts.ok ? alerts.data : null, checkedAt);

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-[16px] font-semibold tracking-tight text-navy-950 dark:text-slate-100">Create incident</h2>
            <span className={cn("rounded-md px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide ring-1", CHIP[priority])}>{priority}</span>
          </div>
          <p className="mt-0.5 max-w-3xl text-[12px] leading-snug text-slate-500 dark:text-slate-400">
            No platform service stores incidents yet, and exception-escalation-svc takes compliance exceptions only. This brief records what the probes and
            alerts show; download it and hand it to whoever runs the platform.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <form action={BASE} method="get">
            {carried(q, ["incident", "domain"]).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <FilterSelect
              name="incident"
              defaultValue={domain.key}
              aria-label="Domain"
              options={domains.map((d) => [d.key, d.label] as const)}
              selectClassName="h-9 text-[12.5px] font-semibold text-navy-900"
            />
          </form>
          <Link
            href={href(q, { incident: undefined })}
            scroll={false}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </Link>
        </div>
      </div>
      <pre className="mt-4 max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-navy-950 scrollbar-thin dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
        {brief}
      </pre>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <a
          href={`${BASE}/export?brief=${encodeURIComponent(domain.key)}`}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-gold-500 px-4 text-[13px] font-semibold text-white shadow-sm shadow-gold-600/20 hover:bg-gold-600"
        >
          <Download className="h-4 w-4" />
          Download brief
        </a>
        <span className="text-[11.5px] text-slate-500 dark:text-slate-400">The download re-probes, so it holds the state at the moment you take it.</span>
      </div>
    </Card>
  );
}
