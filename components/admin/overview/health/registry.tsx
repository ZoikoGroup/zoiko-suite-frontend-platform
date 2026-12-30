import { createElement } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, CircleAlert, Filter, MoreHorizontal, XCircle } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import { cn } from "@/lib/utils";
import { BUSINESS_DOMAINS } from "@/lib/constants";
import type { DomainReading, Probe } from "@/lib/api/domain-health";
import { STATE_VIEW } from "./overview";
import { RetryChecks } from "./RetryChecks";
import { BASE, carried, href, type HealthQuery } from "./state";

/** Rows shown before "View all domains". */
const SHOWN = 8;

const ICON = new Map(BUSINESS_DOMAINS.map((d) => [d.key, d.icon]));

function DomainIcon({ domain, className }: { domain: string; className?: string }) {
  const icon = ICON.get(domain);
  // A module-level lookup, not a component made during render.
  return icon ? createElement(icon, { className }) : null;
}

/** The domain the inspector opens on: the one asked for, else the first that is not operational. */
export function selectedDomain(q: HealthQuery, domains: DomainReading[]): DomainReading | undefined {
  return (
    domains.find((d) => d.key === q.domain) ??
    domains.find((d) => d.state === "unavailable" || d.state === "degraded") ??
    domains[0]
  );
}

// ── registry ─────────────────────────────────────────────────────────────────

export function DomainRegistry({ q, domains, selected }: { q: HealthQuery; domains: DomainReading[]; selected?: string }) {
  const filtered = q.status ? domains.filter((d) => d.state === q.status) : domains;
  const shown = q.domains === "all" ? filtered : filtered.slice(0, SHOWN);

  return (
    <Card className="flex min-w-0 flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-tight text-navy-950 dark:text-slate-100">Domain status registry</h2>
          <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">Select a domain to inspect its service dependencies and operator actions</p>
        </div>
        <form action={BASE} method="get" className="shrink-0">
          {carried(q, ["status", "domain"]).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <FilterSelect
            name="status"
            defaultValue={q.status ?? ""}
            aria-label="Filter by health"
            icon={<Filter className="h-3.5 w-3.5" />}
            options={[
              ["", "All statuses"],
              ["operational", "Operational"],
              ["degraded", "Degraded"],
              ["config-required", "Config required"],
              ["unavailable", "Unavailable"],
              ["not-deployed", "Not deployed"],
              ["unmonitored", "Not monitored"],
            ]}
            selectClassName="h-8 bg-slate-50 text-[12px] font-semibold text-navy-900 dark:bg-slate-800"
          />
          <noscript>
            <button type="submit" className="ml-2 text-[12px] font-semibold text-navy-700">Apply</button>
          </noscript>
        </form>
      </div>

      <div className="mt-4 min-w-0 overflow-x-auto">
        <div className="min-w-[34rem]">
          <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,0.8fr)_minmax(0,1.5fr)_1.25rem] gap-3 rounded-lg bg-slate-50 px-3 py-2.5 text-[11.5px] font-semibold text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            <span>Business domain</span>
            <span>Health</span>
            <span>Latest observed condition</span>
            <span />
          </div>
          {shown.length === 0 ? (
            <p className="px-3 py-10 text-center text-[12.5px] text-slate-500 dark:text-slate-400">No domain is {STATE_VIEW[q.status!].label.toLowerCase()} right now.</p>
          ) : (
            <ul>
              {shown.map((d) => {
                const view = STATE_VIEW[d.state];
                const active = d.key === selected;
                return (
                  <li key={d.key} className="border-b border-slate-100 last:border-b-0 dark:border-slate-800">
                    <Link
                      href={href(q, { domain: d.key })}
                      scroll={false}
                      aria-current={active ? "true" : undefined}
                      className={cn(
                        "grid grid-cols-[minmax(0,1.5fr)_minmax(0,0.8fr)_minmax(0,1.5fr)_1.25rem] items-center gap-3 px-3 py-[9px] transition-colors",
                        active ? "bg-slate-50 dark:bg-slate-800/50" : "hover:bg-slate-50/70 dark:hover:bg-slate-800/30",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <DomainIcon domain={d.key} className="h-4 w-4 shrink-0 text-navy-700 dark:text-navy-300" />
                        <span className="truncate text-[12.5px] font-semibold text-navy-950 dark:text-slate-100">{d.label}</span>
                      </span>
                      <span>
                        <Badge tone={view.tone} dot className="text-[11.5px]">
                          {view.label}
                        </Badge>
                      </span>
                      <span className="truncate text-[12px] text-slate-500 dark:text-slate-400" title={d.condition}>
                        {d.condition}
                      </span>
                      <ArrowRight className={cn("h-4 w-4 justify-self-end", active ? "text-navy-700 dark:text-navy-300" : "text-slate-400")} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-auto flex items-center justify-between gap-3 pt-3 text-[11.5px] font-semibold text-navy-700 dark:text-navy-300">
        <span>
          Showing {shown.length} of {filtered.length} {q.status ? STATE_VIEW[q.status].label.toLowerCase() : ""} domains
        </span>
        {filtered.length > SHOWN && (
          <Link href={href(q, { domains: q.domains === "all" ? undefined : "all" })} scroll={false} className="inline-flex items-center gap-1 hover:underline">
            {q.domains === "all" ? "Show fewer" : "View all domains"}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </Card>
  );
}

// ── inspector ────────────────────────────────────────────────────────────────

const PROBE_ORDER: Record<Probe["state"], number> = {
  unreachable: 0,
  "not-ready": 1,
  "config-required": 2,
  ready: 3,
  "not-deployed": 4,
  unconfigured: 5,
};

function ProbeStatus({ p }: { p: Probe }) {
  switch (p.state) {
    case "ready":
      return (
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Ready{p.latencyMs !== undefined ? ` · ${p.latencyMs} ms` : ""}
        </span>
      );
    case "not-ready":
      return (
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-rose-600 dark:text-rose-400">
          <XCircle className="h-3.5 w-3.5" />
          Not ready{p.httpStatus ? ` · ${p.httpStatus}` : ""}
        </span>
      );
    case "unreachable":
      return (
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-rose-600 dark:text-rose-400">
          <XCircle className="h-3.5 w-3.5" />
          Unreachable
        </span>
      );
    case "config-required":
      return (
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-amber-600 dark:text-amber-400">
          <CircleAlert className="h-3.5 w-3.5" />
          Config required
        </span>
      );
    case "not-deployed":
      return (
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
          <CircleAlert className="h-3.5 w-3.5" />
          Not deployed
        </span>
      );
    case "unconfigured":
      return (
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
          <CircleAlert className="h-3.5 w-3.5" />
          Out of scope
        </span>
      );
  }
}

function probeCaption(p: Probe): string {
  switch (p.state) {
    case "unconfigured":
      return `${p.service} · no probe address in this console`;
    case "not-deployed":
    case "config-required":
      return `${p.service} · ${p.reason ?? ""}`;
    case "unreachable":
      return `${p.service} · ${p.reason ?? "no answer"}`;
    case "not-ready":
      return `${p.service}${p.reason ? ` · ${p.reason}` : ""}`;
    case "ready":
      // The answer on a shared address may have come from the other service.
      return p.sharedWith.length ? `${p.service} · ready answer may be ${p.sharedWith.join(" or ")}'s (shared address)` : p.service;
  }
}

export function DependencyInspector({ domain }: { domain?: DomainReading }) {
  if (!domain) {
    return (
      <Card className="flex h-full flex-col items-center justify-center p-5 text-[12.5px] text-slate-500 dark:text-slate-400">
        Select a domain in the registry.
      </Card>
    );
  }
  const view = STATE_VIEW[domain.state];
  const probes = [...domain.probes].sort((a, b) => PROBE_ORDER[a.state] - PROBE_ORDER[b.state]);
  const tint =
    domain.state === "unavailable"
      ? "border-rose-200 bg-rose-50/50 dark:border-rose-500/30 dark:bg-rose-500/5"
      : domain.state === "degraded" || domain.state === "config-required"
        ? "border-amber-200 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-500/5"
        : "border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-800/40";

  return (
    <Card className="flex h-full min-w-0 flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-tight text-navy-950 dark:text-slate-100">Domain dependency inspector</h2>
          <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">Selected domain • service-level observations</p>
        </div>
        {domain.href ? (
          <Link
            href={domain.href}
            title={`Open ${domain.label}`}
            aria-label={`Open ${domain.label}`}
            className="flex h-8 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <MoreHorizontal className="h-4 w-4" />
          </Link>
        ) : null}
      </div>

      <div className={cn("mt-4 flex items-center gap-3 rounded-xl border px-4 py-3.5", tint)}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
          <DomainIcon domain={domain.key} className="h-[18px] w-[18px] text-navy-700 dark:text-navy-300" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold text-navy-950 dark:text-slate-100">{domain.label}</p>
          <p className="truncate text-[11.5px] text-slate-500 dark:text-slate-400" title={domain.condition}>
            {domain.condition}
          </p>
        </div>
        <Badge tone={view.tone} dot className="shrink-0 text-[11.5px]">
          {view.label}
        </Badge>
      </div>

      <p className="mt-5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
        <span>Service dependencies</span>
        <span className="normal-case tracking-normal">
          {domain.ready} of {domain.monitored} ready{domain.notDeployed ? ` · ${domain.notDeployed} not deployed` : ""}
        </span>
      </p>
      <ul className="mt-2 min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto border-t border-slate-100 scrollbar-thin dark:divide-slate-800 dark:border-slate-800">
        {probes.map((p) => (
          <li key={p.service} className="flex items-center justify-between gap-3 py-[7px] pr-1" title={p.url}>
            <div className="min-w-0">
              <p className="truncate text-[12.5px] font-semibold text-navy-950 dark:text-slate-100">{p.label}</p>
              <p className="truncate text-[11px] text-slate-400 dark:text-slate-500">{probeCaption(p)}</p>
            </div>
            <span className="shrink-0">
              <ProbeStatus p={p} />
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-4 grid grid-cols-1">
        <RetryChecks />
      </div>
    </Card>
  );
}
