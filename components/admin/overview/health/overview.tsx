import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Activity, AlertTriangle, ArrowRight, Check, Layers, RadioTower, ServerCrash } from "lucide-react";
import { Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import { PROBE_TIMEOUT_MS, type DomainReading, type DomainState } from "@/lib/api/domain-health";
import { PROMETHEUS_URL, type FiringAlert, type PromResult } from "@/lib/api/prometheus";
import { href, utcTime, type HealthQuery } from "./state";

export const STATE_VIEW: Record<DomainState, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  operational: { label: "Operational", tone: "success" },
  degraded: { label: "Degraded", tone: "warning" },
  unavailable: { label: "Unavailable", tone: "danger" },
  unmonitored: { label: "Not monitored", tone: "neutral" },
};

// ── source banner ────────────────────────────────────────────────────────────

/**
 * Says where every figure on the page comes from. Amber when part of it could
 * not be read — the readiness probes still run, history and alerts do not.
 */
export function SourceBanner({
  q,
  checkedAt,
  historyError,
  alertsError,
}: {
  q: HealthQuery;
  checkedAt: string;
  historyError: string | null;
  alertsError: string | null;
}) {
  const offline = historyError ?? alertsError;
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:gap-4",
        offline
          ? "border-amber-200 bg-amber-50/80 dark:border-amber-500/30 dark:bg-amber-500/10"
          : "border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10",
      )}
    >
      <span
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
          offline ? "bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300" : "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300",
        )}
      >
        {offline ? <AlertTriangle className="h-[18px] w-[18px]" /> : <RadioTower className="h-[18px] w-[18px]" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("text-[13px] font-semibold", offline ? "text-amber-950 dark:text-amber-100" : "text-emerald-950 dark:text-emerald-100")}>
          {offline ? "Availability history is not connected" : "Live health data is connected"}
        </p>
        <p className={cn("mt-0.5 text-[11.5px] leading-snug", offline ? "text-amber-900/80 dark:text-amber-200/80" : "text-emerald-900/75 dark:text-emerald-200/80")}>
          {offline
            ? `${offline}. Readiness below is still probed live on /readyz (${utcTime(checkedAt)}); the timeline and incidents need Prometheus.`
            : `Readiness probed live on every service's /readyz at ${utcTime(checkedAt)}. Timeline and incidents read from Prometheus scrapes and alert rules.`}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-4">
        <span
          className={cn(
            "rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider",
            offline ? "border-amber-400 text-amber-800 dark:text-amber-300" : "border-emerald-400 text-emerald-800 dark:text-emerald-300",
          )}
        >
          {offline ? "Partial data" : "Live data"}
        </span>
        <Link
          href={href(q, { diag: q.diag ? undefined : "1" })}
          scroll={false}
          className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-semibold text-navy-900 hover:underline dark:text-slate-200"
        >
          {q.diag ? "Hide diagnostics" : "Integration diagnostics"}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}

/** What was asked of whom, and what came back — for whoever has to fix the wiring. */
export function Diagnostics({
  domains,
  history,
  alerts,
}: {
  domains: DomainReading[];
  history: PromResult<unknown>;
  alerts: PromResult<FiringAlert[]>;
}) {
  const probes = domains.flatMap((d) => d.probes);
  const addresses = new Set(probes.filter((p) => p.url).map((p) => p.url));
  const shared = [...new Map(probes.filter((p) => p.sharedWith.length).map((p) => [p.url, [p.service, ...p.sharedWith].sort().join(" · ")])).values()];
  const unconnected = [...new Set(probes.filter((p) => p.state === "unconfigured").map((p) => p.service))];
  const rows: [string, ReactNode][] = [
    ["Readiness probes", `${addresses.size} addresses for ${new Set(probes.filter((p) => p.url).map((p) => p.service)).size} services, ${PROBE_TIMEOUT_MS / 1000} s timeout each`],
    ["Prometheus", PROMETHEUS_URL],
    ["History (query_range)", history.ok ? "Answered" : history.error],
    ["Alerts (/api/v1/alerts)", alerts.ok ? `Answered · ${alerts.data.length} active` : alerts.error],
    ["Shared addresses", shared.length ? shared.join("; ") : "None"],
    ["No probe address", unconnected.length ? unconnected.join(", ") : "None"],
  ];
  return (
    <Card className="px-5 py-4">
      <dl className="grid grid-cols-1 gap-x-8 gap-y-2 text-[12px] md:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex min-w-0 gap-3">
            <dt className="w-40 shrink-0 font-semibold text-navy-950 dark:text-slate-200">{k}</dt>
            <dd className="min-w-0 break-words text-slate-600 dark:text-slate-400">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[11.5px] text-slate-500 dark:text-slate-400">
        Set <code className="font-mono">ZOIKO_PROMETHEUS_URL</code> to point at another Prometheus. A shared address answers for every service on it,
        so a ready answer there cannot say which one replied.
      </p>
    </Card>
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

export function HealthKpis({ q, domains, alerts }: { q: HealthQuery; domains: DomainReading[]; alerts: PromResult<FiringAlert[]> }) {
  const count = (s: DomainState) => domains.filter((d) => d.state === s).length;
  const monitored = domains.length - count("unmonitored");
  const probes = domains.flatMap((d) => d.probes);
  const services = new Set(probes.map((p) => p.service)).size;
  const probed = new Set(probes.filter((p) => p.state !== "unconfigured").map((p) => p.service)).size;
  const operational = count("operational");
  const degraded = count("degraded");
  const unavailable = count("unavailable");
  const firing = alerts.ok ? alerts.data.filter((a) => a.state === "firing") : [];
  const critical = firing.filter((a) => a.priority === "P1").length;
  const filter = (status: DomainState) => href(q, { status: q.status === status ? undefined : status, domains: "all" });

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      <HealthKpi
        label="Domains monitored"
        value={monitored}
        icon={Layers}
        tone="navy"
        helper={
          <>
            <span className="font-semibold text-navy-950 dark:text-slate-200">Coverage:</span> {probed}/{services} services
          </>
        }
      />
      <HealthKpi label="Operational" value={operational} icon={Check} tone="green" helper="All services ready" href={filter("operational")} />
      <HealthKpi label="Degraded" value={degraded} icon={AlertTriangle} tone="amber" helper="Reduced availability" href={filter("degraded")} />
      <HealthKpi
        label="Unavailable"
        value={unavailable}
        icon={ServerCrash}
        tone="red"
        helper={unavailable > 0 ? "Immediate action" : "No domain down"}
        href={filter("unavailable")}
      />
      <HealthKpi
        label="Active incidents"
        value={alerts.ok ? firing.length : "—"}
        icon={Activity}
        tone={alerts.ok ? (critical > 0 ? "red" : firing.length > 0 ? "amber" : "green") : "neutral"}
        helper={alerts.ok ? `${critical} critical • ${firing.length - critical} elevated` : "Prometheus offline"}
      />
    </div>
  );
}
