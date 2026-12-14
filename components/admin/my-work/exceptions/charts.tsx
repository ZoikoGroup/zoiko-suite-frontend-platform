// The analytic cards of the Exceptions mock: Exception Insights (severity
// donut + domain bars) beside the register, and the bottom row — Exceptions
// Trend, Ageing Analysis, Top 5 Recurring Exception Types. Sizes are the
// mock's pixels. Every figure is counted from the register's rows; a bar or a
// slice opens the register filtered to what it counts.

import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  PERIODS,
  SEVERITY_LABEL,
  href,
  type Bar,
  type Query,
  type Slice,
  type TrendDay,
} from "@/lib/my-work-exceptions";
import { AGE_FILL, CARD, INK, MUTED, SEVERITY_COLOR, TOP_FILL, TREND, domainFill } from "./palette";
import { PeriodSelect } from "./register-client";

function periodOptions(query: Query, key: "ip" | "tp" | "rp") {
  return PERIODS.map(([value, label]) => ({ value, label, href: href(query, { [key]: value === "30" ? undefined : value }) }));
}

function Title({ children }: { children: React.ReactNode }) {
  return <h2 className={cn("text-[14.5px] font-bold leading-[20px] tracking-[-0.01em]", INK)}>{children}</h2>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className={cn("flex flex-1 items-center justify-center px-4 text-center text-[12.5px]", MUTED)}>{children}</p>;
}

// ── Exception Insights ───────────────────────────────────────────────────────

function Donut({ slices, total }: { slices: Slice[]; total: number }) {
  const r = 55;
  const c = 2 * Math.PI * r;
  const shown = slices.filter((s) => s.count > 0);
  const gap = shown.length > 1 ? 1.6 : 0;
  const lengths = shown.map((s) => (s.count / Math.max(1, total)) * c);
  const starts = lengths.map((_, i) => lengths.slice(0, i).reduce((a, b) => a + b, 0));
  return (
    <svg viewBox="0 0 132 132" className="h-[132px] w-[132px] shrink-0" role="img" aria-label={`${total} exceptions by severity`}>
      <circle cx="66" cy="66" r={r} fill="none" stroke="#edf1f6" strokeWidth="22" className="dark:stroke-slate-800" />
      {shown.map((s, i) => (
          <circle
            key={s.key}
            cx="66"
            cy="66"
            r={r}
            fill="none"
            stroke={SEVERITY_COLOR[s.key]}
            strokeWidth="22"
            strokeDasharray={`${Math.max(0, lengths[i] - gap)} ${c}`}
            strokeDashoffset={-starts[i]}
            transform="rotate(-90 66 66)"
          >
            <title>{`${s.label}: ${s.count} (${s.pct}%)`}</title>
          </circle>
      ))}
      <text x="66" y="66" textAnchor="middle" className="fill-[#0b1838] text-[26px] font-bold dark:fill-white" dy="2">
        {total.toLocaleString()}
      </text>
      <text x="66" y="66" textAnchor="middle" className="fill-[#27324d] text-[13px] dark:fill-slate-300" dy="22">
        Total
      </text>
    </svg>
  );
}

export function InsightsCard({
  slices,
  domains,
  total,
  period,
  query,
  className,
}: {
  slices: Slice[];
  domains: Bar[];
  total: number;
  period: number;
  query: Query;
  className?: string;
}) {
  const max = Math.max(1, ...domains.map((d) => d.count));
  return (
    <section aria-label="Exception insights" className={cn(CARD, "flex flex-col px-[16px] pb-[14px] pt-[10px]", className)}>
      <div className="flex h-[30px] items-center justify-between gap-3">
        <Title>Exception Insights</Title>
        <PeriodSelect label="Insights period" value={String(period)} options={periodOptions(query, "ip")} className="w-[114px]" />
      </div>
      <p className="sr-only">Exceptions raised in the last {period} days.</p>

      <div className="mt-[11px] flex items-center gap-[24px]">
        <Donut slices={slices} total={total} />
        <ul className="min-w-0 flex-1 space-y-[9px]">
          {slices.map((s) => (
            <li key={s.key}>
              <Link
                href={href(query, { severity: s.key, page: undefined, id: undefined })}
                scroll={false}
                title={`Show ${s.label.toLowerCase()} exceptions`}
                className="grid grid-cols-[12px_minmax(0,1fr)_auto] items-center gap-[10px] rounded text-[13px] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <span className="h-[11px] w-[11px] rounded-full" style={{ background: SEVERITY_COLOR[s.key] }} />
                <span className={cn("truncate", MUTED)}>{s.label}</span>
                <span className={cn("tabular-nums", MUTED)}>
                  {s.count} <span className="inline-block min-w-[38px] text-right">({s.pct}%)</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-[14px] border-t border-[#edf1f6] pt-[12px] dark:border-slate-800">
        <h3 className={cn("text-[14px] font-bold leading-[20px]", INK)}>Exceptions by Domain</h3>
        {domains.length === 0 ? (
          <p className={cn("mt-3 text-[12.5px]", MUTED)}>No exception raised in the last {period} days.</p>
        ) : (
          <ul className="mt-[11px] space-y-[5px]">
            {domains.map((d, i) => (
              <li key={d.label}>
                <Link
                  href={href(query, { domain: d.label, page: undefined, id: undefined })}
                  scroll={false}
                  title={`${d.label}: ${d.count} raised in the last ${period} days`}
                  className="grid h-[16px] grid-cols-[minmax(0,1fr)_96px_18px] items-center gap-[10px] rounded text-[12px] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <span className={cn("truncate", MUTED)}>{d.label}</span>
                  <span className="h-[9px] overflow-hidden rounded-full bg-[#edf1f6] dark:bg-slate-800">
                    <span className="block h-full rounded-full" style={{ width: `${(d.count / max) * 100}%`, background: domainFill(i) }} />
                  </span>
                  <span className={cn("text-right tabular-nums", INK)}>{d.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      {total === 0 && <p className={cn("mt-2 text-[12px]", MUTED)}>Nothing was raised in the last {period} days.</p>}
      <span className="sr-only">{slices.map((s) => `${SEVERITY_LABEL[s.key]} ${s.count}`).join(", ")}</span>
    </section>
  );
}

// ── Exceptions Trend ─────────────────────────────────────────────────────────

function ticks(max: number): number[] {
  const top = Math.max(4, Math.ceil(max / 2) * 2);
  const step = top <= 10 ? 2 : Math.ceil(top / 5);
  const out: number[] = [];
  for (let v = 0; v <= top; v += step) out.push(v);
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}

const fmtDay = (at: number) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(at));

export function TrendCard({ days, period, query, className }: { days: TrendDay[]; period: number; query: Query; className?: string }) {
  const W = 338;
  const H = 102;
  const max = Math.max(1, ...days.flatMap((d) => [d.opened, d.resolved, d.overdue]));
  const axis = ticks(max);
  const top = axis[axis.length - 1];
  const x = (i: number) => (days.length > 1 ? (i / (days.length - 1)) * W : W / 2);
  const y = (v: number) => H - (v / top) * H;
  const series = (["opened", "resolved", "overdue"] as const).map((k) => ({
    k,
    pts: days.map((d, i) => [x(i), y(d[k])] as const),
  }));
  const every = period <= 7 ? 1 : period <= 30 ? 5 : 15;
  const labels = days.map((d, i) => ({ i, at: d.at })).filter(({ i }) => (days.length - 1 - i) % every === 0);
  const any = days.some((d) => d.opened || d.resolved || d.overdue);
  return (
    <section aria-label="Exceptions trend" className={cn(CARD, "flex flex-col px-[16px] pb-[12px] pt-[12px]", className)}>
      <div className="flex h-[30px] items-center justify-between gap-3">
        <Title>Exceptions Trend</Title>
        <PeriodSelect label="Trend period" value={String(period)} options={periodOptions(query, "tp")} className="w-[114px]" />
      </div>
      <div className="relative mt-[12px] h-[136px] pl-[26px] pr-[2px]">
        {/* y axis */}
        {axis.map((v) => (
          <span key={v} className={cn("absolute left-0 w-[18px] -translate-y-1/2 text-right text-[11px] tabular-nums", MUTED)} style={{ top: `${(y(v) / H) * 102}px` }}>
            {v}
          </span>
        ))}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-[102px] w-full overflow-visible" role="img" aria-label={`Exceptions opened, resolved and overdue per day over the last ${period} days`}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.k} id={`exc-trend-${s.k}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={TREND[s.k]} stopOpacity={s.k === "opened" ? 0.16 : 0.2} />
                <stop offset="100%" stopColor={TREND[s.k]} stopOpacity={0.02} />
              </linearGradient>
            ))}
          </defs>
          {axis.map((v) => (
            <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} stroke="#eef1f6" strokeWidth="1" vectorEffect="non-scaling-stroke" className="dark:stroke-slate-800" />
          ))}
          {series.map((s) => (
            <g key={s.k}>
              <path d={`M0,${H} ${s.pts.map(([px, py]) => `L${px.toFixed(1)},${py.toFixed(1)}`).join(" ")} L${W},${H} Z`} fill={`url(#exc-trend-${s.k})`} />
              <path
                d={s.pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ")}
                fill="none"
                stroke={TREND[s.k]}
                strokeWidth="1.6"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          ))}
          {days.map((d, i) => (
            <rect key={d.at} x={x(i) - W / days.length / 2} y="0" width={W / days.length} height={H} fill="transparent">
              <title>{`${fmtDay(d.at)}: ${d.opened} opened, ${d.resolved} resolved, ${d.overdue} overdue`}</title>
            </rect>
          ))}
        </svg>
        {/* x axis */}
        <div className="relative mt-[10px] h-[16px]">
          {labels.map(({ i, at }) => (
            <span
              key={at}
              className={cn("absolute -translate-x-1/2 whitespace-nowrap text-[11.5px]", MUTED, i === days.length - 1 && "-translate-x-[85%]")}
              style={{ left: `${(x(i) / W) * 100}%` }}
            >
              {fmtDay(at)}
            </span>
          ))}
        </div>
        {!any && <p className={cn("absolute inset-x-0 top-[38px] text-center text-[12px]", MUTED)}>Nothing was opened, resolved or overdue in this period.</p>}
      </div>
      <ul className="mt-auto flex items-center justify-center gap-[26px] text-[12.5px]">
        {(
          [
            ["opened", "Opened"],
            ["resolved", "Resolved"],
            ["overdue", "Overdue"],
          ] as const
        ).map(([k, label]) => (
          <li key={k} className={cn("flex items-center gap-[8px]", MUTED)}>
            <span className="h-[11px] w-[11px] rounded-full" style={{ background: TREND[k] }} />
            {label}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Ageing Analysis ──────────────────────────────────────────────────────────

export function AgeingCard({ buckets, className }: { buckets: (Bar & { key: string })[]; className?: string }) {
  const max = Math.max(1, ...buckets.map((b) => b.count));
  const open = buckets.reduce((n, b) => n + b.count, 0);
  return (
    <section aria-label="Ageing analysis" className={cn(CARD, "flex flex-col px-[17px] pb-[12px] pt-[12px]", className)}>
      <div className="flex h-[30px] items-center">
        <Title>Ageing Analysis</Title>
      </div>
      {open === 0 ? (
        <Empty>No exception is waiting: everything raised has been resolved.</Empty>
      ) : (
        <ul className="mt-[16px] space-y-[14px]">
          {buckets.map((b) => (
            <li
              key={b.key}
              title={`${b.count} unresolved exception${b.count === 1 ? "" : "s"} raised ${b.label} ago`}
              className="grid h-[16px] grid-cols-[74px_minmax(0,1fr)_28px_44px] items-center gap-[12px] text-[12.5px]"
            >
              <span className={cn("truncate", MUTED)}>{b.label}</span>
              <span className="h-[12px] overflow-hidden rounded-full bg-[#edf1f6] dark:bg-slate-800">
                <span className="block h-full rounded-full" style={{ width: `${(b.count / max) * 100}%`, background: AGE_FILL[b.key] }} />
              </span>
              <span className={cn("text-right tabular-nums", INK)}>{b.count}</span>
              <span className={cn("text-right tabular-nums", MUTED)}>{b.pct}%</span>
            </li>
          ))}
        </ul>
      )}
      <p className="sr-only">Unresolved exceptions by how long ago they were raised.</p>
    </section>
  );
}

// ── Top 5 Recurring Exception Types ──────────────────────────────────────────

export function TopTypesCard({ types, period, query, className }: { types: Bar[]; period: number; query: Query; className?: string }) {
  const max = Math.max(1, ...types.map((t) => t.count));
  return (
    <section aria-label="Top recurring exception types" className={cn(CARD, "flex flex-col px-[17px] pb-[12px] pt-[12px]", className)}>
      <div className="flex h-[30px] items-center justify-between gap-3">
        <Title>Top 5 Recurring Exception Types</Title>
        <PeriodSelect label="Recurring types period" value={String(period)} options={periodOptions(query, "rp")} className="w-[114px]" />
      </div>
      {types.length === 0 ? (
        <Empty>No exception was raised in the last {period} days.</Empty>
      ) : (
        <ul className="mt-[16px] space-y-[13px]">
          {types.map((t, i) => (
            <li key={t.label}>
              <Link
                href={href(query, { q: t.label, page: undefined, id: undefined })}
                scroll={false}
                title={`${t.label}: ${t.count} raised in the last ${period} days. Show them.`}
                className="grid h-[16px] grid-cols-[minmax(0,144px)_minmax(0,1fr)_18px] items-center gap-[12px] rounded text-[12.5px] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <span className={cn("truncate", MUTED)}>{t.label}</span>
                <span className="h-[12px] overflow-hidden rounded-full bg-[#edf1f6] dark:bg-slate-800">
                  <span className="block h-full rounded-full" style={{ width: `${(t.count / max) * 100}%`, background: TOP_FILL[i] }} />
                </span>
                <span className={cn("text-right tabular-nums", INK)}>{t.count}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
