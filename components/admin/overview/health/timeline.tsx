import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, CloudOff } from "lucide-react";
import { Card } from "@/components/ui";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import { cn } from "@/lib/utils";
import { serviceDisplayName } from "@/lib/api/domain-health";
import { HISTORY_RANGES, type AvailabilityHistory, type PromResult, type ServiceHistory } from "@/lib/api/prometheus";
import { BASE, carried, href, type HealthQuery } from "./state";

/** Rows shown before "All scraped services". */
const ROWS = 8;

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

function bucketTitle(s: ServiceHistory, i: number, history: AvailabilityHistory): string {
  const from = new Date(history.starts[i] * 1000).toISOString().slice(0, 16).replace("T", " ");
  const v = s.values[i];
  const share = v === null ? "no samples" : `${(v * 100).toFixed(v === 1 || v === 0 ? 0 : 1)}% ready`;
  return `${s.job} · ${from} UTC +${history.stepSec / 3600}h · ${share}`;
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

export function AvailabilityTimeline({ q, history }: { q: HealthQuery; history: PromResult<AvailabilityHistory> }) {
  const range = HISTORY_RANGES[q.range];
  const scraped = history.ok ? history.data.series.length : 0;

  return (
    <Card className="flex min-w-0 flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-tight text-navy-950 dark:text-slate-100">Service availability timeline</h2>
          <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
            Share of each {q.range === "24h" ? "hour" : "6-hour window"} every scraped service was ready, from Prometheus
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
      ) : scraped === 0 ? (
        <>
          <div className="mt-5 flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-200 px-6 py-10 text-center text-[12px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Prometheus answered but scrapes no service, so there is no history yet.
          </div>
          <Legend right="0 scraped services" />
        </>
      ) : (
        <TimelineGrid q={q} history={history.data} />
      )}
      {history.ok && scraped > 0 && (
        <Legend
          right={
            <>
              {range.label} · times in UTC ·{" "}
              {scraped > ROWS ? (
                <Link
                  href={href(q, { rows: q.rows === "all" ? undefined : "all" })}
                  scroll={false}
                  className="inline-flex items-center gap-1 font-semibold text-navy-700 hover:underline dark:text-navy-300"
                >
                  {q.rows === "all" ? `${ROWS} least available` : `All ${scraped} services`}
                  <ArrowRight className="h-3 w-3" />
                </Link>
              ) : (
                `${scraped} scraped services`
              )}
            </>
          }
        />
      )}
    </Card>
  );
}

function TimelineGrid({ q, history }: { q: HealthQuery; history: AvailabilityHistory }) {
  const { tick } = HISTORY_RANGES[history.range];
  const n = history.starts.length;
  // Least available first, so the rows that need a look are the ones shown.
  const sorted = [...history.series].sort((a, b) => (mean(a.values) ?? -1) - (mean(b.values) ?? -1) || a.job.localeCompare(b.job));
  const rows = q.rows === "all" ? sorted : sorted.slice(0, ROWS);
  const cols = { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` };

  return (
    <div className="mt-5 mb-4 min-w-0">
      <div className="grid grid-cols-[9.5rem_minmax(0,1fr)] items-end gap-x-3 sm:grid-cols-[10.5rem_minmax(0,1fr)]">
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
      </div>
      <ul className="mt-2 space-y-[9px]">
        {rows.map((s) => {
          const avg = mean(s.values);
          return (
            <li key={s.job} className="grid grid-cols-[9.5rem_minmax(0,1fr)] items-center gap-x-3 sm:grid-cols-[10.5rem_minmax(0,1fr)]">
              <span className="truncate text-[12px] text-navy-950 dark:text-slate-200" title={`${s.job}${avg !== null ? ` · ${(avg * 100).toFixed(1)}% over the window` : ""}`}>
                {serviceDisplayName(s.job)}
              </span>
              <div className="grid gap-[3px]" style={cols}>
                {s.values.map((v, i) => (
                  <span key={i} className={cn("h-[17px] rounded-[3px]", CELL[cellOf(v)])} title={bucketTitle(s, i, history)} />
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
