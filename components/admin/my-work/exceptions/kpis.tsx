// The five KPI cards of the Exceptions mock (229×135 at 1:1): tinted icon
// tile, label, number, change against 30 days ago and a sparkline. Each card
// is the count of the tab it opens.

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, CircleCheck, Clock3, Settings, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { href, type Kpis, type Query, type Snapshot, type TabKey } from "@/lib/my-work-exceptions";
import { INK, MUTED, SPARK, TILE } from "./palette";

/** A smooth curve through the points. */
function curve(pts: [number, number][]): string {
  if (pts.length === 0) return "";
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    d += ` C${mx.toFixed(1)},${y0.toFixed(1)} ${mx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return d;
}

function Sparkline({ id, values, color }: { id: string; values: number[]; color: string }) {
  const w = 140;
  const h = 37;
  const flat = !values.some((v) => v !== values[0]);
  const max = Math.max(1, ...values);
  const min = flat ? 0 : Math.min(...values);
  const span = Math.max(1, max - min);
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => [i * step, h - 3 - ((v - min) / span) * (h - 8)] as [number, number]);
  const line = curve(pts);
  const tint = values.some((v) => v > 0) ? color : "#aab3c2";
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-hidden>
      <defs>
        <linearGradient id={`exc-spark-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={tint} stopOpacity={0.3} />
          <stop offset="100%" stopColor={tint} stopOpacity={0} />
        </linearGradient>
      </defs>
      {line && <path d={`${line} L${w},${h} L0,${h} Z`} fill={`url(#exc-spark-${id})`} />}
      {line && <path d={line} fill="none" stroke={tint} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

type CardSpec = {
  key: keyof Snapshot;
  tab: TabKey;
  label: string;
  icon: ReactNode;
  tile: string;
  spark: string;
  /** Which way is good news. */
  good: "up" | "down";
  hint: string;
};

export function cardsSpec(targets: string): CardSpec[] {
  const icon = "h-[26px] w-[26px]";
  return [
    {
      key: "total",
      tab: "all",
      label: "Total Exceptions",
      icon: <TriangleAlert className={icon} strokeWidth={1.8} />,
      tile: TILE.red,
      spark: SPARK.red,
      good: "down",
      hint: "Every exception the three services hold that you can read: open, in progress and resolved.",
    },
    {
      key: "open",
      tab: "open",
      label: "Open Exceptions",
      icon: <Clock3 className={icon} strokeWidth={1.8} />,
      tile: TILE.amber,
      spark: SPARK.amber,
      good: "down",
      hint: "Raised and not yet picked up: open cases, open payroll exceptions and duty-conflict exceptions awaiting approval.",
    },
    {
      key: "progress",
      tab: "progress",
      label: "In Progress",
      icon: <Settings className={icon} strokeWidth={1.8} />,
      tile: TILE.blue,
      spark: SPARK.blue,
      good: "down",
      hint: "Being handled: cases under investigation or escalated, payroll exceptions in review, duty-conflict exceptions in force.",
    },
    {
      key: "resolved",
      tab: "resolved",
      label: "Resolved",
      icon: <CircleCheck className={icon} strokeWidth={1.8} />,
      tile: TILE.green,
      spark: SPARK.green,
      good: "up",
      hint: "Finished: resolved or closed cases, resolved or waived payroll exceptions, and rejected, revoked or expired duty-conflict exceptions.",
    },
    {
      key: "overdue",
      tab: "overdue",
      label: "Overdue",
      icon: <TriangleAlert className={icon} strokeWidth={1.8} />,
      tile: TILE.red,
      spark: SPARK.red,
      good: "down",
      hint: `Not resolved within its target (${targets}); a duty-conflict exception still requested or in force after its expiry.`,
    },
  ];
}

export function ExceptionKpis({ kpis, query, unread, targets }: { kpis: Kpis; query: Query; unread: boolean; targets: string }) {
  return (
    <div className="grid grid-cols-1 gap-3 @min-[36rem]:grid-cols-2 @min-[52rem]:grid-cols-3 @min-[67.5rem]:grid-cols-5 @min-[67.5rem]:gap-[13px]">
      {cardsSpec(targets).map((c) => {
        const value = kpis.current[c.key];
        const change = kpis.change[c.key];
        const up = change !== null && change > 0;
        const down = change !== null && change < 0;
        const good = (up && c.good === "up") || (down && c.good === "down");
        const bad = (up && c.good === "down") || (down && c.good === "up");
        const active = (query.tab ?? "all") === c.tab;
        // A card opens its tab with the filters cleared; the chart periods and page size stay.
        const keep: Query = { ip: query.ip, tp: query.tp, rp: query.rp, rows: query.rows };
        return (
          <Link
            key={c.key}
            href={href(keep, { tab: c.tab === "all" ? undefined : c.tab })}
            aria-current={active ? "page" : undefined}
            scroll={false}
            title={c.hint}
            data-testid={`exc-kpi-${c.key}`}
            className="group block rounded-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <div
              className={cn(
                "relative h-[135px] overflow-hidden rounded-[12px] border bg-white shadow-[0_1px_3px_rgba(16,24,40,0.05)] transition-colors group-hover:border-[#c9d6ea] dark:bg-slate-900 dark:group-hover:border-slate-600",
                active ? "border-[#c3d3ea] dark:border-slate-600" : "border-[#e6ebf3] dark:border-slate-800",
              )}
            >
              {!unread && (
                <div className="pointer-events-none absolute bottom-[7px] left-[82px] right-[7px] h-[37px]">
                  <Sparkline id={c.key} values={kpis.spark[c.key]} color={c.spark} />
                </div>
              )}
              <span className={cn("absolute left-[14px] top-[13px] flex h-[47px] w-[47px] items-center justify-center rounded-[10px]", c.tile)}>{c.icon}</span>
              <div className="absolute left-[82px] right-[10px] top-[16px]">
                <p className={cn("truncate text-[14px] font-semibold leading-[18px] tracking-[-0.01em]", INK)}>{c.label}</p>
                <p className={cn("mt-[6px] text-[28px] font-bold leading-[30px] tracking-[-0.02em] tabular-nums", unread ? "text-slate-400" : INK)}>
                  {unread ? "—" : value.toLocaleString()}
                </p>
                {unread ? (
                  <p className={cn("mt-[3px] text-[12px] leading-[16px]", MUTED)}>could not be read</p>
                ) : (
                  <>
                    {/* The words sit on the card's colour so the sparkline passes behind them. */}
                    <p
                      className={cn(
                        "mt-[3px] inline-flex w-fit items-center gap-[5px] rounded-sm bg-white pr-1 text-[13px] font-semibold leading-[16px] tabular-nums dark:bg-slate-900",
                        good ? "text-[#1f9d55] dark:text-emerald-400" : bad ? "text-[#e5322d] dark:text-rose-400" : "text-slate-500 dark:text-slate-400",
                      )}
                    >
                      {up && <ArrowUp aria-label="up" className="h-[15px] w-[15px]" strokeWidth={2.4} />}
                      {down && <ArrowDown aria-label="down" className="h-[15px] w-[15px]" strokeWidth={2.4} />}
                      {change === null ? "New this period" : change === 0 ? "No change" : `${change > 0 ? "+" : "−"}${Math.abs(change)}%`}
                    </p>
                    <p className={cn("mt-[2px] w-fit rounded-sm bg-white pr-1 text-[12px] leading-[16px] dark:bg-slate-900", MUTED)}>vs. last 30 days</p>
                  </>
                )}
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
