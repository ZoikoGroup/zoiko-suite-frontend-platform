import Link from "next/link";
import { ArrowRight, CheckCircle2, CloudOff, Info } from "lucide-react";
import { Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import { domainOfService, serviceDisplayName } from "@/lib/api/domain-health";
import type { AlertPriority, FiringAlert, PromResult } from "@/lib/api/prometheus";
import { href, type HealthQuery } from "./state";

/** Shown before "Show all". */
const SHOWN = 3;

const CHIP: Record<AlertPriority, { word: string; cls: string }> = {
  P1: { word: "Critical", cls: "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/30" },
  P2: { word: "High", cls: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30" },
  P3: { word: "Review", cls: "bg-navy-50 text-navy-700 ring-navy-200 dark:bg-navy-500/15 dark:text-navy-200 dark:ring-navy-500/30" },
};

function since(iso: string | null): string {
  if (!iso) return "";
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  return hours < 48 ? `${hours} h` : `${Math.round(hours / 24)} d`;
}

export function IncidentsPanel({ q, alerts }: { q: HealthQuery; alerts: PromResult<FiringAlert[]> }) {
  const list = alerts.ok ? alerts.data : [];
  const shown = q.alerts === "all" ? list : list.slice(0, SHOWN);

  return (
    <Card className="flex min-w-0 flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-tight text-navy-950 dark:text-slate-100">Incidents requiring attention</h2>
          <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">Prometheus alerts by impact and urgency</p>
        </div>
        <Link
          href={href(q, { alerts: q.alerts === "all" ? undefined : "all" })}
          scroll={false}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 text-[12px] font-semibold text-navy-900 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          {q.alerts === "all" ? "Most urgent" : "All incidents"}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {!alerts.ok ? (
        <div className="mt-4 flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-200 px-5 py-8 text-center dark:border-slate-700">
          <CloudOff className="h-5 w-5 text-slate-400" />
          <p className="text-[13px] font-semibold text-navy-950 dark:text-slate-200">Alert state could not be read</p>
          <p className="text-[12px] leading-snug text-slate-500 dark:text-slate-400">{alerts.error}.</p>
        </div>
      ) : list.length === 0 ? (
        <div className="mt-4 flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-emerald-200 bg-emerald-50/40 px-5 py-8 text-center dark:border-emerald-500/30 dark:bg-emerald-500/5">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
          <p className="text-[13px] font-semibold text-navy-950 dark:text-slate-200">No alert is firing</p>
          <p className="text-[12px] text-slate-500 dark:text-slate-400">Every Prometheus alert rule is inactive right now.</p>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
          {shown.map((a, i) => {
            const domain = a.service ? domainOfService(a.service) : null;
            const owner = domain?.short ?? (a.service ? serviceDisplayName(a.service) : "Platform");
            const chip = CHIP[a.priority];
            return (
              <li key={`${a.name}-${a.service}-${i}`} className="flex items-start gap-3 py-2.5">
                <span className={cn("mt-0.5 shrink-0 rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wide ring-1", chip.cls)}>
                  {a.priority} • {chip.word}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-navy-950 dark:text-slate-100" title={a.name}>
                    {a.summary}
                  </p>
                  <p className="mt-0.5 truncate text-[11.5px] text-slate-500 dark:text-slate-400" title={a.description || undefined}>
                    {a.state === "pending" ? "Pending · " : ""}
                    {a.description || `${a.name}${a.service ? ` on ${a.service}` : ""}`}
                    {a.activeAt ? ` · active ${since(a.activeAt)}` : ""}
                  </p>
                </div>
                <span
                  className="max-w-[7.5rem] shrink-0 truncate pt-0.5 text-right text-[11.5px] font-semibold text-navy-900 dark:text-slate-300"
                  title={domain ? `${domain.label}${a.service ? ` · ${a.service}` : ""}` : (a.service ?? undefined)}
                >
                  {owner}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {alerts.ok && q.alerts !== "all" && list.length > SHOWN && (
        <p className="mb-2 text-[11.5px] font-semibold text-navy-700 dark:text-navy-300">+{list.length - SHOWN} more under All incidents</p>
      )}

      <p className="mt-auto flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-[11.5px] leading-snug text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
        <Info className="mt-px h-3.5 w-3.5 shrink-0" />
        <span>Rule severity sets the priority: page → P1, ticket → P2, info → P3. Create incident writes a brief for the domain an alert is on.</span>
      </p>
    </Card>
  );
}
