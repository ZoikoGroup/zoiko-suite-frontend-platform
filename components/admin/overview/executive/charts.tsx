// The two chart cards: governed actions per day (stacked bars) and the outcome
// split (donut). Both read GET /v1/decisions/summary for the chosen period.

import Link from "next/link";
import { BarChart3, PieChart } from "lucide-react";
import { Skeleton } from "@/components/ui";
import { cn } from "@/lib/utils";
import { readSummary } from "./data";
import {
  ACTION_RANGES,
  OUTCOME_RANGES,
  arcsOf,
  axisOf,
  barDays,
  href,
  outcomeSlices,
  shares,
  type OutcomeKey,
  type Query,
} from "./model";
import { Empty, Panel, Unavailable } from "./parts";
import { RangeSelect } from "./RangeSelect";

const AUTHORIZED = "bg-[#0b3d72] dark:bg-[#5b8fd0]";
const ESCALATED = "bg-[#d4a957] dark:bg-[#d9b25f]";

function rangeOptions(query: Query, key: "actions" | "outcomes", ranges: readonly number[]) {
  return ranges.map((d) => ({ value: String(d), label: `Last ${d} days`, href: href(query, { [key]: String(d) }) }));
}

export async function GovernedActionsCard({ days, query }: { days: number; query: Query }) {
  const read = await readSummary(days);
  const action = <RangeSelect label="Governed actions period" value={String(days)} options={rangeOptions(query, "actions", ACTION_RANGES)} />;
  const subtitle = `Authorized vs. escalated or denied executions, last ${days} days`;

  if (!read.ok) {
    return (
      <Panel title="Governed actions over time" subtitle={subtitle} action={action} className="h-[257px]">
        <Unavailable service="governance-decision-log-svc" error={read.error} />
      </Panel>
    );
  }
  const bars = barDays(read.data.trend);
  const max = Math.max(0, ...bars.map((b) => b.authorized + b.escalated));
  if (max === 0) {
    return (
      <Panel title="Governed actions over time" subtitle={subtitle} action={action} className="h-[257px]">
        <Empty icon={<BarChart3 className="h-4.5 w-4.5" />} label={`No governed actions in the last ${days} days`} hint="Bars appear as the Governance Plane records decisions." />
      </Panel>
    );
  }
  const { top, ticks } = axisOf(max);
  // At most fourteen date labels fit under the bars.
  const every = Math.ceil(bars.length / 14);

  return (
    <Panel title="Governed actions over time" subtitle={subtitle} action={action} className="h-[257px]">
      <div className="@container/bars pl-[24px] pr-[25px] pt-[19px]">
        <div className="relative h-[110px]">
          {/* y axis */}
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute left-0 w-[18px] -translate-y-1/2 text-right text-[11.5px] leading-none text-slate-500 tabular-nums dark:text-slate-400"
              style={{ top: `${(1 - t / top) * 100}%` }}
            >
              {t}
            </span>
          ))}
          <div className="absolute inset-y-0 left-[26px] right-0">
            {ticks.map((t) => (
              <span
                key={t}
                className={cn("absolute inset-x-0 border-t", t === 0 ? "border-slate-300 dark:border-slate-600" : "border-[#edf0f5] dark:border-slate-800")}
                style={{ top: `${(1 - t / top) * 100}%` }}
              />
            ))}
            <div className="absolute inset-0 flex">
              {bars.map((b) => {
                const total = b.authorized + b.escalated;
                return (
                  <div
                    key={b.date}
                    className="flex flex-1 items-end justify-center"
                    title={`${b.label}: ${b.authorized} authorized, ${b.escalated} escalated or not approved`}
                  >
                    <div className="flex w-[52%] max-w-[24px] flex-col-reverse" style={{ height: `${(total / top) * 100}%` }}>
                      <div className={AUTHORIZED} style={{ height: total ? `${(b.authorized / total) * 100}%` : 0 }} />
                      <div className={cn("rounded-t-[1px]", ESCALATED)} style={{ height: total ? `${(b.escalated / total) * 100}%` : 0 }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        {/* Each label is centred under its own bar and may be wider than the
            bar; a narrow card shows every other one. */}
        <div className="relative ml-[26px] mt-[7px] h-4">
          {bars.map((b, i) =>
            i % every === 0 ? (
              <span
                key={b.date}
                className={cn(
                  "absolute top-0 -translate-x-1/2 whitespace-nowrap text-[11.5px] leading-4 text-slate-500 dark:text-slate-400",
                  (i / every) % 2 === 1 && "hidden @min-[36rem]/bars:inline",
                )}
                style={{ left: `${((i + 0.5) / bars.length) * 100}%` }}
              >
                {b.label}
              </span>
            ) : null,
          )}
        </div>
        <div className="mt-[14px] flex items-center justify-center gap-6 text-[12.5px] leading-4 text-[#1e293b] dark:text-slate-300">
          <span className="flex items-center gap-2">
            <span className={cn("h-[10px] w-[10px] rounded-full", AUTHORIZED)} />
            Authorized
          </span>
          <span className="flex items-center gap-2" title="Escalated, pending or denied: every decision that was not approved">
            <span className={cn("h-[10px] w-[10px] rounded-full", ESCALATED)} />
            {/* The mock says "Escalated", but this series is every decision that
                was not approved, denials included, so the label says so. */}
            Escalated / denied
          </span>
        </div>
      </div>
    </Panel>
  );
}

const SLICE_COLOR: Record<OutcomeKey, string> = {
  approved: "#2f9e5f",
  review: "#d4a24f",
  rejected: "#d84646",
  other: "#94a3b8",
};

export async function ApprovalOutcomesCard({ days, query }: { days: number; query: Query }) {
  const read = await readSummary(days);
  const action = <RangeSelect label="Approval outcomes period" value={String(days)} options={rangeOptions(query, "outcomes", OUTCOME_RANGES)} />;
  const subtitle = `Governance Plane decisions, trailing ${days} days`;

  if (!read.ok) {
    return (
      <Panel title="Approval outcomes" subtitle={subtitle} action={action} className="h-[257px]">
        <Unavailable service="governance-decision-log-svc" error={read.error} />
      </Panel>
    );
  }
  const s = read.data;
  const total = s.totals.total;
  if (total === 0) {
    return (
      <Panel title="Approval outcomes" subtitle={subtitle} action={action} className="h-[257px]">
        <Empty icon={<PieChart className="h-4.5 w-4.5" />} label={`No decisions in the last ${days} days`} hint="The split appears once the Governance Plane records a decision." />
      </Panel>
    );
  }

  const slices = outcomeSlices(s.totals);
  const pcts = shares(slices.map((x) => x.value));
  const r = 63;
  const c = 2 * Math.PI * r;
  const arcs = arcsOf(
    slices.map((x) => x.value),
    c,
  ).map((a, i) => ({ ...a, key: slices[i].key, label: slices[i].label, value: slices[i].value }));
  const window = (status?: string) =>
    `/admin/governance?tab=decisions${status ? `&status=${status}` : ""}&from=${encodeURIComponent(s.from)}&to=${encodeURIComponent(s.to)}`;

  return (
    <Panel title="Approval outcomes" subtitle={subtitle} action={action} className="h-[257px]">
      {/* Mock size from 25rem of card; a phone-width card draws a smaller ring. */}
      <div className="@container/donut">
        <div className="flex items-center pl-4 pr-4 pt-[13px] @min-[25rem]/donut:pl-[29px] @min-[25rem]/donut:pr-[24px]">
          <svg
            viewBox="0 0 150 150"
            className="h-[120px] w-[120px] shrink-0 -rotate-90 @min-[25rem]/donut:h-[150px] @min-[25rem]/donut:w-[150px]"
            role="img"
            aria-label={`${total} decisions by outcome`}
          >
            <circle cx="75" cy="75" r={r} fill="none" strokeWidth="24" className="stroke-slate-100 dark:stroke-slate-800" />
            {arcs.map((a) =>
              a.len > 0 ? (
                <circle
                  key={a.key}
                  cx="75"
                  cy="75"
                  r={r}
                  fill="none"
                  stroke={SLICE_COLOR[a.key]}
                  strokeWidth="24"
                  strokeDasharray={`${a.len} ${c}`}
                  strokeDashoffset={-a.offset}
                >
                  <title>{`${a.label}: ${a.value}`}</title>
                </circle>
              ) : null,
            )}
            <g className="rotate-90" style={{ transformOrigin: "75px 75px" }}>
              <text x="75" y="76" textAnchor="middle" className="fill-[#0b1838] text-[24px] font-bold dark:fill-white">
                {total.toLocaleString()}
              </text>
              <text x="75" y="97" textAnchor="middle" className="fill-slate-600 text-[14px] dark:fill-slate-300">
                Total
              </text>
            </g>
          </svg>
          <ul className="ml-4 min-w-0 flex-1 space-y-[16px] @min-[25rem]/donut:ml-[32px]">
            {slices.map((x, i) => {
              const row = (
                <>
                  <span className="h-[10px] w-[10px] shrink-0 rounded-full" style={{ background: SLICE_COLOR[x.key] }} />
                  {/* One line at the mock's width; a narrower card wraps it rather than cutting it. */}
                  <span className="min-w-0 flex-1 text-[12.5px] leading-4 text-[#1e293b] dark:text-slate-300">{x.label}</span>
                  <span className="w-[36px] text-right text-[12.5px] font-semibold text-[#0b1838] tabular-nums dark:text-slate-100">{pcts[i]}%</span>
                  <span className="w-[44px] text-right text-[12.5px] text-slate-600 tabular-nums dark:text-slate-400">{x.value.toLocaleString()}</span>
                </>
              );
              const cls = "flex items-center gap-[7px] rounded-md py-[2px]";
              return (
                <li key={x.key}>
                  {x.status ? (
                    <Link href={window(x.status)} className={cn(cls, "hover:bg-slate-50 dark:hover:bg-slate-800/50")}>
                      {row}
                    </Link>
                  ) : (
                    <div className={cls} title="Outcomes the ledger maps to no status category">
                      {row}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Panel>
  );
}

export function ChartSkeleton() {
  return <Skeleton className="h-[257px] rounded-xl" />;
}
