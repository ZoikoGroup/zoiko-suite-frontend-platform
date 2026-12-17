import type { ReactNode } from "react";
import { CloudOff } from "lucide-react";
import { Card } from "@/components/ui";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import { cn } from "@/lib/utils";
import { serviceDisplayName, type DomainReading, type Probe } from "@/lib/api/domain-health";
import { downFirst, everyService } from "@/lib/domain-health-timeline";
import { HISTORY_RANGES, type AvailabilityHistory, type PromResult, type ServiceHistory } from "@/lib/api/prometheus";
import { BASE, carried, type HealthQuery } from "./state";

/** Row label, history buckets, then the live "Now" cell. */
const ROW_COLS = "grid grid-cols-[9.5rem_minmax(0,1fr)_1.5rem] gap-x-3 sm:grid-cols-[10.5rem_minmax(0,1fr)_1.5rem]";

type Cell = "up" | "partial" | "down" | "none";

function cellOf(v: number | null): Cell {
  if (v === null) return "none";
  if (v >= 0.999) return "up";
  if (v <= 0.001) return "down";
  return "partial";
}

const CELL: Record<Cell, string> = {
  up: "bg-emerald-500/85 dark:bg-emerald-500/70",
  partial: "bg-amber-400 dark:bg-amber-400/80",
  down: "bg-rose-500 dark:bg-rose-500/80",
  none: "bg-slate-100 ring-1 ring-inset ring-slate-200 dark:bg-slate-800 dark:ring-slate-700",
};

function mean(values: (number | null)[]): number | null {
  const seen = values.filter((v): v is number => v !== null);
  return seen.length ? seen.reduce((a, b) => a + b, 0) / seen.length : null;
}

/**
 * The axis label over bucket `i`, if it carries one: every `tick` hours plus the
 * last hour on the day view, each UTC midnight on the week view.
 */
function tickAt(history: AvailabilityHistory, i: number, tick: number): string | null {
  const at = new Date(history.starts[i] * 1000);
  if (history.range === "24h") {
    return i % tick === 0 || i === history.starts.length - 1 ? at.toISOString().slice(11, 16) : null;
  }
  return at.getUTCHours() === 0 ? at.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }) : null;
}

function bucketTitle(s: ServiceHistory, i: number, history: AvailabilityHistory, scraped: boolean): string {
  const from = new Date(history.starts[i] * 1000).toISOString().slice(0, 16).replace("T", " ");
  const v = s.values[i];
  const share = !scraped ? "not scraped by Prometheus, no history" : v === null ? "no samples" : `${(v * 100).toFixed(v === 1 || v === 0 ? 0 : 1)}% ready`;
  return `${s.job} · ${from} UTC +${history.stepSec / 3600}h · ${share}`;
}

/**
 * The service's state at page load: its live /readyz probe, the same reading
 * as the registry. A scraped job the page does not probe falls back to
 * Prometheus's last scrape.
 */
function nowOf(s: ServiceHistory, p: Probe | undefined): { cell: Cell; title: string } {
  if (p) {
    if (p.state === "ready") return { cell: "up", title: `Now · ready${p.latencyMs !== undefined ? ` in ${p.latencyMs} ms` : ""} (live probe)` };
    if (p.state === "not-deployed") return { cell: "none", title: `Now · not deployed · ${p.reason ?? ""}` };
    const why = p.state === "unreachable" ? `unreachable · ${p.reason ?? "no answer"}` : `not ready${p.httpStatus ? ` · HTTP ${p.httpStatus}` : ""}${p.reason ? ` · ${p.reason}` : ""}`;
    return { cell: "down", title: `Now · ${why} (live probe)` };
  }
  if (s.target?.health === "up") return { cell: "up", title: "Now · up at Prometheus's last scrape" };
  if (s.target?.health === "down") return { cell: "down", title: `Now · down at Prometheus's last scrape${s.target.lastError ? ` · ${s.target.lastError}` : ""}` };
  return { cell: "none", title: "Now · not probed" };
}

function Legend({ right }: { right: ReactNode }) {
  const item = (cls: string, label: string) => (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("h-2 w-2 rounded-full", cls)} />
      {label}
    </span>
  );
  return (
    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
      <div className="flex flex-wrap items-center gap-4">
        {item("bg-emerald-500", "Operational")}
        {item("bg-amber-400", "Degraded")}
        {item("bg-rose-500", "Unavailable")}
        {item("bg-slate-300 dark:bg-slate-600", "No samples")}
      </div>
      <span>{right}</span>
    </div>
  );
}

export function AvailabilityTimeline({
  q,
  history,
  domains,
}: {
  q: HealthQuery;
  history: PromResult<AvailabilityHistory>;
  domains: DomainReading[];
}) {
  const range = HISTORY_RANGES[q.range];
  const scraped = history.ok ? history.data.series.length : 0;
  // Every service the page probes gets a row, scraped or not, so the panel
  // holds the whole estate. Not running now on top, whatever the domain; then
  // the running ones. Running = the live probe the registry reads.
  const probes = domains.flatMap((d) => d.probes).filter((p) => p.state !== "unconfigured" && p.state !== "not-deployed");
  const live = new Map(probes.map((p) => [p.service, p]));
  const ready = new Set(probes.filter((p) => p.state === "ready").map((p) => p.service));
  const rows = history.ok
    ? downFirst(everyService(history.data.series, [...live.keys()], history.data.starts.length), ready, new Set(live.keys()))
    : [];

  return (
    <Card className="flex min-w-0 flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-tight text-navy-950 dark:text-slate-100">Service availability timeline</h2>
          <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
            Share of each {q.range === "24h" ? "hour" : "6-hour window"} every service was ready, from Prometheus · Now is the live probe
          </p>
        </div>
        <form action={BASE} method="get" className="shrink-0">
          {carried(q, ["range"]).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <FilterSelect
            name="range"
            defaultValue={q.range}
            aria-label="History window"
            options={Object.entries(HISTORY_RANGES).map(([k, r]) => [k, r.view] as const)}
            selectClassName="h-8 bg-slate-50 text-[12px] font-semibold text-navy-900 dark:bg-slate-800"
          />
          <noscript>
            <button type="submit" className="ml-2 text-[12px] font-semibold text-navy-700">Apply</button>
          </noscript>
        </form>
      </div>

      {!history.ok ? (
        <>
          <div className="mt-5 flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-200 px-6 py-10 text-center dark:border-slate-700">
            <CloudOff className="h-5 w-5 text-slate-400" />
            <p className="text-[13px] font-semibold text-navy-950 dark:text-slate-200">No availability history to show</p>
            <p className="max-w-md text-[12px] leading-snug text-slate-500 dark:text-slate-400">
              {history.error}. History comes from Prometheus scraping each service; the live readiness of every domain is still in the registry below.
            </p>
          </div>
          <Legend right="Prometheus not reachable" />
        </>
      ) : rows.length === 0 ? (
        <>
          <div className="mt-5 flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-200 px-6 py-10 text-center text-[12px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
            No service is probed and Prometheus scrapes none, so there is nothing to show yet.
          </div>
          <Legend right="0 services" />
        </>
      ) : (
        <>
          <TimelineGrid history={history.data} rows={rows} live={live} />
          <Legend
            right={
              <span title={`${scraped} of ${rows.length} services are scraped by Prometheus; the rest have no history, only the live probe under Now`}>
                {range.label} · times in UTC · {rows.length} services · {scraped} with history
              </span>
            }
          />
        </>
      )}
    </Card>
  );
}

function TimelineGrid({ history, rows, live }: { history: AvailabilityHistory; rows: ServiceHistory[]; live: ReadonlyMap<string, Probe> }) {
  const { tick } = HISTORY_RANGES[history.range];
  const n = history.starts.length;
  const scraped = new Set(history.series.map((s) => s.job));
  const cols = { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` };

  return (
    // Every service is listed; the list scrolls inside the panel under a
    // pinned time axis.
    <div className="mt-5 mb-4 max-h-[26rem] min-w-0 overflow-y-auto pr-1 scrollbar-thin">
      <div className={cn(ROW_COLS, "sticky top-0 z-10 items-end bg-white pb-2 dark:bg-slate-900")}>
        <span />
        <div className="grid gap-[3px]" style={cols}>
          {history.starts.map((s, i) => {
            const label = tickAt(history, i, tick);
            return (
              <span key={s} className="relative h-4 text-[10px] text-slate-400 dark:text-slate-500">
                {label && (
                  <span className={cn("absolute bottom-0 whitespace-nowrap", i === n - 1 ? "right-0" : "left-0")}>{label}</span>
                )}
              </span>
            );
          })}
        </div>
        <span className="h-4 text-center text-[10px] font-semibold text-slate-500 dark:text-slate-400">Now</span>
      </div>
      <ul className="space-y-[9px]">
        {rows.map((s) => {
          const avg = mean(s.values);
          const isScraped = scraped.has(s.job);
          const now = nowOf(s, live.get(s.job));
          return (
            <li key={s.job} className={cn(ROW_COLS, "items-center")}>
              <span
                className="truncate text-[12px] text-navy-950 dark:text-slate-200"
                title={`${s.job}${!isScraped ? " · not scraped by Prometheus, no history" : avg !== null ? ` · ${(avg * 100).toFixed(1)}% over the window` : ""}`}
              >
                {serviceDisplayName(s.job)}
              </span>
              <div className="grid gap-[3px]" style={cols}>
                {s.values.map((v, i) => (
                  <span key={i} className={cn("h-[17px] rounded-[3px]", CELL[cellOf(v)])} title={bucketTitle(s, i, history, isScraped)} />
                ))}
              </div>
              <span className={cn("h-[17px] rounded-[3px]", CELL[now.cell])} title={now.title} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
