import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlertTriangle, Check, Layers, ServerCrash } from "lucide-react";
import { Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { DomainReading, DomainState } from "@/lib/api/domain-health";
import { href, utcTime, type HealthQuery } from "./state";

export const STATE_VIEW: Record<DomainState, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  operational: { label: "Operational", tone: "success" },
  degraded: { label: "Degraded", tone: "warning" },
  "config-required": { label: "Config required", tone: "warning" },
  unavailable: { label: "Unavailable", tone: "danger" },
  "not-deployed": { label: "Not deployed", tone: "neutral" },
  unmonitored: { label: "Not monitored", tone: "neutral" },
};

// ── source banner ────────────────────────────────────────────────────────────

/**
 * Shown only when Prometheus history could not be read: the readiness probes
 * still run, the timeline does not. When everything loads it renders nothing.
 */
export function SourceBanner({ checkedAt, historyError }: { checkedAt: string; historyError: string | null }) {
  const offline = historyError;
  if (!offline) return null;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 dark:border-amber-500/30 dark:bg-amber-500/10">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300">
        <AlertTriangle className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-amber-950 dark:text-amber-100">Availability history is not connected</p>
        <p className="mt-0.5 text-[11.5px] leading-snug text-amber-900/80 dark:text-amber-200/80">
          {`${offline}. Readiness below is still probed live on /readyz (${utcTime(checkedAt)}); the timeline needs Prometheus.`}
        </p>
      </div>
      <span className="shrink-0 rounded-full border border-amber-400 px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
        Partial data
      </span>
    </div>
  );
}

// ── KPI row ──────────────────────────────────────────────────────────────────

type Tone = "navy" | "green" | "amber" | "red" | "neutral";

const TILE: Record<Tone, string> = {
  navy: "bg-navy-50 text-navy-700 dark:bg-navy-500/15 dark:text-navy-300",
  green: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300",
  amber: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300",
  red: "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300",
  neutral: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
};

function HealthKpi({
  label,
  value,
  icon: Icon,
  tone,
  helper,
  href: link,
}: {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  tone: Tone;
  helper: ReactNode;
  href?: string;
}) {
  const body = (
    <div className="flex items-start gap-3.5">
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", TILE[tone])}>
        <Icon className="h-[19px] w-[19px]" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600 dark:text-slate-400">{label}</p>
        <p className="mt-2 text-[28px] font-bold leading-none tracking-tight text-navy-950 tabular-nums dark:text-white">{value}</p>
        <p className="mt-3 text-[11.5px] leading-snug text-slate-500 dark:text-slate-400">{helper}</p>
      </div>
    </div>
  );
  if (!link) return <Card className="px-4 py-4">{body}</Card>;
  return (
    <Link href={link} scroll={false} className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500">
      <Card className="h-full px-4 py-4 group-hover:border-navy-200 dark:group-hover:border-navy-500/40">{body}</Card>
    </Link>
  );
}

export function HealthKpis({ q, domains }: { q: HealthQuery; domains: DomainReading[] }) {
  const count = (s: DomainState) => domains.filter((d) => d.state === s).length;
  const monitored = domains.length - count("unmonitored") - count("not-deployed");
  const probes = domains.flatMap((d) => d.probes);
  const services = new Set(probes.map((p) => p.service)).size;
  // Probed = deployed: a service the deployment profile leaves out and that
  // did not answer is "not deployed", not down.
  const probed = new Set(probes.filter((p) => p.state !== "unconfigured" && p.state !== "not-deployed").map((p) => p.service)).size;
  const notDeployed = new Set(probes.filter((p) => p.state === "not-deployed").map((p) => p.service)).size;
  const outOfScope = new Set(probes.filter((p) => p.state === "unconfigured").map((p) => p.service)).size;
  // Running = the live probe answered ready, the same test as the registry.
  const running = new Set(probes.filter((p) => p.state === "ready").map((p) => p.service)).size;
  const operational = count("operational");
  const degraded = count("degraded");
  const down = probed - running;
  const filter = (status: DomainState) => href(q, { status: q.status === status ? undefined : status, domains: "all" });

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <HealthKpi
        label="Domains monitored"
        value={monitored}
        icon={Layers}
        tone="navy"
        helper={
          <span title={`${probed} of ${services} services deployed and probed; ${notDeployed} not deployed; ${outOfScope} out of scope`}>
            <span className="font-semibold text-navy-950 dark:text-slate-200">Running:</span> {running}/{probed} services
          </span>
        }
      />
      <HealthKpi label="Domains operational" value={operational} icon={Check} tone="green" helper="All services ready" href={filter("operational")} />
      <HealthKpi label="Domains degraded" value={degraded} icon={AlertTriangle} tone="amber" helper="Reduced availability" href={filter("degraded")} />
      {/* Counts services, not domains: probed services whose live probe did not answer ready. */}
      <HealthKpi
        label="Services not available"
        value={
          down > 0 ? (
            <>
              {down}
              <span className="text-[18px] font-semibold text-slate-400 dark:text-slate-500">/{probed}</span>
            </>
          ) : (
            <span className="text-emerald-600 dark:text-emerald-400">All running</span>
          )
        }
        icon={down > 0 ? ServerCrash : Check}
        tone={down > 0 ? "red" : "green"}
        helper={
          (down > 0 ? "Immediate action" : `${probed}/${probed} deployed services ready`) +
          (notDeployed > 0 ? ` · ${notDeployed} not deployed` : "")
        }
      />
    </div>
  );
}
