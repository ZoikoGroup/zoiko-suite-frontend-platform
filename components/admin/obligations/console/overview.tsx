// The KPI row and the two analytic panels of the Obligations console (the
// mock's "Obligations by Source" donut and "Upcoming Deadlines" timeline), all
// derived from obligations-svc's register (see model.ts). A figure that could
// not be read says so; it is never shown as zero.

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, CalendarDays, Clock3, FileText, ShieldCheck, TriangleAlert } from "lucide-react";
import { Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import {
  SOURCE_LABEL,
  SOURCE_ORDER,
  STATE_HINT,
  STATE_LABEL,
  coverage,
  delta,
  pct,
  snapshotAt,
  trendPoints,
  upcoming,
  type Model,
  type Row,
  type State,
} from "./model";
import { href, type ConsoleData, type Query } from "./data";
import { C, OB_VARS, SOURCE_COLOR } from "./palette";

const DAY = 86_400_000;

/** A smooth curve through the points (each segment bends through the midpoint). */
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

/** The card's trend: a line over a fill that fades downward, as in the mock. */
function Sparkline({ id, values, color: wanted }: { id: string; values: number[]; color: string }) {
  const flat = !values.some((v) => v !== values[0]);
  const color = values.some((v) => v > 0) ? wanted : C.grey;
  const w = 120;
  const h = 40;
  const max = Math.max(1, ...values);
  const min = flat ? 0 : Math.min(...values);
  const span = Math.max(1, max - min);
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => [i * step, h - 3 - ((v - min) / span) * (h - 8)] as [number, number]);
  const line = curve(pts);
  const fill = `ob-spark-${id}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-10 w-full overflow-visible" aria-hidden>
      <defs>
        <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.28} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      {line && <path d={`${line} L${w},${h} L0,${h} Z`} fill={`url(#${fill})`} stroke="none" />}
      {line && <path d={line} fill="none" stroke={color} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

const TILE = {
  blue: "bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300",
  green: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300",
  red: "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300",
  amber: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300",
};

function Kpi({
  label,
  value,
  icon,
  tile,
  change,
  unit = "%",
  goodWhen,
  helper = "vs. last 30 days",
  hint,
  spark,
  link,
}: {
  label: string;
  value: ReactNode;
  icon: ReactNode;
  tile: string;
  /** Signed change against 30 days ago; null when there was nothing to compare with. */
  change: number | null;
  unit?: "%" | " pp";
  goodWhen: "up" | "down";
  helper?: string;
  hint: string;
  spark: ReactNode;
  link: string;
}) {
  const up = change !== null && change > 0;
  const down = change !== null && change < 0;
  const good = (up && goodWhen === "up") || (down && goodWhen === "down");
  const bad = (up && goodWhen === "down") || (down && goodWhen === "up");
  return (
    <Link href={link} scroll={false} title={hint} className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500">
      <Card className="relative h-full min-h-[7.6rem] overflow-hidden px-3 py-3.5 group-hover:border-navy-200 dark:group-hover:border-navy-500/40">
        <div className="pointer-events-none absolute bottom-3 right-3 w-[40%] max-w-[7.5rem]">{spark}</div>
        <div className="relative flex items-start gap-2.5">
          <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", tile)}>{icon}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold tracking-tight text-navy-950 dark:text-slate-100" title={label}>{label}</p>
            <p className="mt-0.5 text-[26px] font-bold leading-tight tracking-tight text-navy-950 tabular-nums dark:text-white">{value}</p>
            {/* The text sits on the card's own colour so the sparkline passes behind it, never through it. */}
            <p
              className={cn(
                "mt-1 inline-flex w-fit items-center gap-1 rounded-sm bg-white pr-1 text-[12.5px] font-semibold tabular-nums dark:bg-slate-900",
                good ? "text-emerald-600 dark:text-emerald-400" : bad ? "text-rose-600 dark:text-rose-400" : "text-slate-500 dark:text-slate-400",
              )}
            >
              {up && <ArrowUp className="h-3.5 w-3.5" aria-label="up" />}
              {down && <ArrowDown className="h-3.5 w-3.5" aria-label="down" />}
              {change === null ? "New this period" : change === 0 ? "No change" : `${change > 0 ? "+" : "−"}${Math.abs(change)}${unit}`}
            </p>
            <p className="w-fit rounded-sm bg-white pr-1 text-[11.5px] leading-snug text-slate-500 dark:bg-slate-900 dark:text-slate-400">{helper}</p>
          </div>
        </div>
      </Card>
    </Link>
  );
}

function UnreadKpi({ label, icon, tile, why }: { label: string; icon: ReactNode; tile: string; why: string }) {
  return (
    <Card className="h-full min-h-[7.6rem] p-3.5">
      <div className="flex items-start gap-3">
        <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", tile)}>{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold text-navy-950 dark:text-slate-100">{label}</p>
          <p className="mt-0.5 text-[26px] font-bold leading-tight text-slate-400">—</p>
          <p className="mt-1 text-[11.5px] leading-snug text-slate-500 dark:text-slate-400">{why}</p>
        </div>
      </div>
    </Card>
  );
}

export function ObligationKpis({ data }: { data: ConsoleData }) {
  const { model } = data;
  const now = data.asOf;
  const cur = snapshotAt(model, now);
  const before = snapshotAt(model, now - 30 * DAY);
  const snaps = trendPoints(now).map((p) => snapshotAt(model, p));
  const series = (k: keyof typeof cur) => snaps.map((s) => s[k]);
  const read = data.obligations.data !== null;
  const why = "The obligation register could not be read";

  // Current figures come from the rows' own states (as the tabs count them);
  // history is reconstructed from each row's dates.
  const applicable = model.rows.filter((r) => !r.archived).length;
  const overdue = model.rows.filter((r) => r.state === "overdue").length;
  const review = model.rows.filter((r) => !r.archived && (r.candidate || r.reviews.length > 0)).length;
  const due30 = model.rows.filter((r) => !r.archived && r.state !== "overdue" && r.dueDays >= 0 && r.dueDays < 30).length;
  const cov = coverage(cur);
  const covBefore = coverage(before);

  if (!read) {
    return (
      <div className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5", OB_VARS)}>
        <UnreadKpi label="Applicable Obligations" icon={<FileText className="h-5 w-5" />} tile={TILE.blue} why={why} />
        <UnreadKpi label="Due in 30 Days" icon={<CalendarDays className="h-5 w-5" />} tile={TILE.green} why={why} />
        <UnreadKpi label="Overdue" icon={<TriangleAlert className="h-5 w-5" />} tile={TILE.red} why={why} />
        <UnreadKpi label="Awaiting Review" icon={<Clock3 className="h-5 w-5" />} tile={TILE.amber} why={why} />
        <UnreadKpi label="Evidence Coverage" icon={<ShieldCheck className="h-5 w-5" />} tile={TILE.blue} why={why} />
      </div>
    );
  }

  return (
    <div className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5", OB_VARS)}>
      <Kpi
        label="Applicable Obligations"
        value={applicable.toLocaleString()}
        icon={<FileText className="h-5 w-5" />}
        tile={TILE.blue}
        change={delta(applicable, before.applicable)}
        goodWhen="up"
        hint="Obligations still owed: not discharged, waived, not applicable or superseded."
        spark={<Sparkline id="applicable" values={series("applicable")} color={C.blue} />}
        link={href({}, { tab: "all" })}
      />
      <Kpi
        label="Due in 30 Days"
        value={due30.toLocaleString()}
        icon={<CalendarDays className="h-5 w-5" />}
        tile={TILE.green}
        change={delta(due30, before.due30)}
        goodWhen="down"
        hint="Open obligations falling due in the next 30 days that are not already overdue."
        spark={<Sparkline id="due" values={series("due30")} color={C.green} />}
        link={href({}, { tab: "due" })}
      />
      <Kpi
        label="Overdue"
        value={overdue.toLocaleString()}
        icon={<TriangleAlert className="h-5 w-5" />}
        tile={TILE.red}
        change={delta(overdue, before.overdue)}
        goodWhen="down"
        hint="Past their due date (or marked overdue or breached) and not discharged. A deadline clock past its due instant counts too."
        spark={<Sparkline id="overdue" values={series("overdue")} color={C.red} />}
        link={href({}, { tab: "overdue" })}
      />
      <Kpi
        label="Awaiting Review"
        value={review.toLocaleString()}
        icon={<Clock3 className="h-5 w-5" />}
        tile={TILE.amber}
        change={delta(review, before.review)}
        goodWhen="down"
        hint={
          data.reviewsError
            ? `AI-extracted candidates awaiting validation. Review approvals could not be read from workflow-svc: ${data.reviewsError.message}`
            : "AI-extracted candidates awaiting validation, and obligations with a review, waiver or not-applicable approval pending in workflow-svc."
        }
        spark={<Sparkline id="review" values={series("review")} color={C.amber} />}
        link={href({}, { tab: "review" })}
      />
      <Kpi
        label="Evidence Coverage"
        value={cov === null ? "—" : `${cov}%`}
        icon={<ShieldCheck className="h-5 w-5" />}
        tile={TILE.blue}
        change={cov === null || covBefore === null ? null : cov - covBefore}
        unit=" pp"
        goodWhen="up"
        helper={cov === null ? "nothing discharged yet" : `of ${cur.discharged} discharged`}
        hint="Share of discharged obligations whose discharge carries evidence: a fulfilment evidence reference, or a deadline clock fulfilled with evidence. A legacy CLOSED obligation records none."
        spark={<Sparkline id="coverage" values={snaps.map((s) => coverage(s) ?? 0)} color={C.blue} />}
        link={href({}, { tab: "archived" })}
      />
    </div>
  );
}

// ── panels ───────────────────────────────────────────────────────────────────

function Panel({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={cn("flex min-w-0 flex-col p-4 2xl:p-5", className)}>
      <div className="flex min-h-8 items-start justify-between gap-3">
        <h2 className="pt-0.5 text-[17px] font-bold tracking-tight text-navy-950 dark:text-slate-100">{title}</h2>
        {action}
      </div>
      <div className="mt-3 flex min-w-0 flex-1 flex-col">{children}</div>
    </Card>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-[12.5px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
      <div>{children}</div>
    </div>
  );
}

/** Donut of the open obligations by where they come from, with a labelled legend. */
function BySource({ model }: { model: Model }) {
  const open = model.rows.filter((r) => !r.archived);
  const total = open.length;
  const count = (g: (typeof SOURCE_ORDER)[number]) => open.filter((r) => r.group === g).length;
  const r = 62;
  const c = 2 * Math.PI * r;
  const lens = SOURCE_ORDER.map((g) => (total ? (count(g) / total) * c : 0));
  const gap = SOURCE_ORDER.filter((g) => count(g) > 0).length > 1 ? 1.5 : 0;
  return (
    <div className="flex flex-1 flex-col items-center gap-3 sm:flex-row">
      <svg viewBox="0 0 160 160" className="h-36 w-36 shrink-0 -rotate-90 2xl:h-40 2xl:w-40" role="img" aria-label="Open obligations by source">
        <circle cx="80" cy="80" r={r} fill="none" strokeWidth="26" className="stroke-slate-100 dark:stroke-slate-800" />
        {SOURCE_ORDER.map((g, i) =>
          lens[i] > 0 ? (
            <circle
              key={g}
              cx="80"
              cy="80"
              r={r}
              fill="none"
              stroke={SOURCE_COLOR[g]}
              strokeWidth="26"
              strokeDasharray={`${Math.max(0.5, lens[i] - gap)} ${c}`}
              strokeDashoffset={-lens.slice(0, i).reduce((a, b) => a + b, 0)}
            >
              <title>{`${SOURCE_LABEL[g]}: ${count(g)}`}</title>
            </circle>
          ) : null,
        )}
        <g className="rotate-90" style={{ transformOrigin: "80px 80px" }}>
          <text x="80" y="80" textAnchor="middle" className="fill-navy-950 text-[24px] font-bold dark:fill-white">
            {total.toLocaleString()}
          </text>
          <text x="80" y="99" textAnchor="middle" className="fill-navy-950 text-[13px] dark:fill-slate-300">
            Obligations
          </text>
        </g>
      </svg>
      <ul className="w-full min-w-0 space-y-2.5">
        {SOURCE_ORDER.map((g) => (
          <li key={g}>
            <Link
              href={href({}, { source: g })}
              scroll={false}
              className="grid grid-cols-[max-content_minmax(1rem,1fr)_auto] items-center gap-x-1.5 rounded-md px-1 py-0.5 text-[13px] hover:bg-slate-50 dark:hover:bg-slate-800/50"
            >
              <span className="flex min-w-0 items-center gap-2 whitespace-nowrap text-navy-950 dark:text-slate-200">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: SOURCE_COLOR[g] }} />
                {SOURCE_LABEL[g]}
              </span>
              <span className="text-right tabular-nums text-navy-950 dark:text-slate-100">{count(g).toLocaleString()}</span>
              <span className="text-right tabular-nums text-navy-950 dark:text-slate-300">({pct(count(g), total)}%)</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const CHIP: Record<State, string> = {
  due: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30",
  track: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30",
  review: "bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/30",
  overdue: "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/30",
  closed: "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700",
};

export function StateChip({ state, className }: { state: State; className?: string }) {
  return (
    <span title={STATE_HINT[state]} className={cn("inline-flex items-center whitespace-nowrap rounded-md px-2 py-1 text-[12px] font-medium ring-1", CHIP[state], className)}>
      {STATE_LABEL[state]}
    </span>
  );
}

function DeadlineItem({ row, first, last, query }: { row: Row; first: boolean; last: boolean; query: Query }) {
  const d = new Date(row.dueDate);
  const day = d.getUTCDate();
  const month = d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
  return (
    <li className="relative grid grid-cols-[1.25rem_3rem_minmax(0,1fr)_auto] items-center gap-3 py-2">
      {!last && <span aria-hidden className="absolute left-[0.6rem] top-1/2 h-full w-px bg-slate-200 dark:bg-slate-700" />}
      <span
        aria-hidden
        className={cn(
          "relative z-10 mx-auto h-3 w-3 rounded-full",
          first ? "bg-amber-400 ring-4 ring-amber-100 dark:ring-amber-500/20" : "border-2 border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900",
        )}
      />
      <span className="flex h-11 flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 leading-none dark:border-slate-700 dark:bg-slate-800/60">
        <span className="text-[16px] font-bold tabular-nums text-navy-950 dark:text-white">{String(day).padStart(2, "0")}</span>
        <span className="mt-0.5 text-[11.5px] text-navy-950 dark:text-slate-300">{month}</span>
      </span>
      <Link href={href(query, { id: row.id, pane: undefined, drawer: undefined })} scroll={false} className="min-w-0 group">
        <span className="block truncate text-[13px] font-semibold text-navy-950 group-hover:underline dark:text-slate-100">{row.title}</span>
        <span className="block truncate text-[12px] text-slate-500 dark:text-slate-400">
          {SOURCE_LABEL[row.group]} <span aria-hidden>•</span> {row.entityName}
        </span>
      </Link>
      <StateChip state={row.state} />
    </li>
  );
}

export function ObligationPanels({ data, query }: { data: ConsoleData; query: Query }) {
  const { model } = data;
  const read = data.obligations.data !== null;
  const next = upcoming(model.rows, 4);
  return (
    <div className={cn("grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-[0.92fr_1fr]", OB_VARS)}>
      <Panel title="Obligations by Source">
        {!read ? (
          <Empty>The obligation register could not be read.</Empty>
        ) : model.rows.filter((r) => !r.archived).length === 0 ? (
          <Empty>No open obligation is recorded yet. Add one with Add Obligation.</Empty>
        ) : (
          <BySource model={model} />
        )}
      </Panel>
      <Panel
        title="Upcoming Deadlines"
        action={
          <Link href={href({}, { tab: "due" })} scroll={false} className="whitespace-nowrap pt-1 text-[13px] font-medium text-blue-600 hover:text-blue-800 dark:text-blue-300">
            View all
          </Link>
        }
      >
        {!read ? (
          <Empty>The obligation register could not be read.</Empty>
        ) : next.length === 0 ? (
          <Empty>No open obligation falls due from today on.</Empty>
        ) : (
          <ul className="-my-1">
            {next.map((r, i) => (
              <DeadlineItem key={r.id} row={r} first={i === 0} last={i === next.length - 1} query={query} />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
