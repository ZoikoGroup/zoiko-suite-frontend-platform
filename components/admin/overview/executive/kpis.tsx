// The KPI row: two figures from the decision ledger, two from the obligation
// register. Each compares with the window (or the moment) 14 days earlier and
// draws its daily trend underneath.

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, FileSpreadsheet, FileText, ShieldCheck, TriangleAlert } from "lucide-react";
import { Card, Skeleton } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { ApiError } from "@/lib/api/client";
import { describeReadError } from "@/components/admin/my-work/RegisterCard";
import { snapshotAt } from "@/components/admin/obligations/console/model";
import { readObligations, readSummary } from "./data";
import { DAY, KPI_DAYS, carryForward, dailyPoints, decisionKpis, onTrackPct, percentChange, pointChange, type Change } from "./model";
import { Sparkline, TILE, type TileTone } from "./parts";

const SPARK = { blue: "#4f8fe6", red: "#ee7272", green: "#2fb862" } as const;

function KpiCard({
  label,
  value,
  icon,
  tile,
  change,
  versus,
  spark,
  href,
  hint,
}: {
  label: string;
  value: ReactNode;
  icon: ReactNode;
  tile: TileTone;
  /** null: no figure to compare; `versus` then carries the reason. */
  change: Change | null;
  versus: string;
  spark?: ReactNode;
  href: string;
  hint?: string;
}) {
  const tone =
    change === null || change.good === null
      ? "text-slate-500 dark:text-slate-400"
      : change.good
        ? "text-[#16a34a] dark:text-emerald-400"
        : "text-[#e04848] dark:text-rose-400";
  return (
    <Link href={href} title={hint} className="group block h-[145px] rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500">
      <Card className="relative h-full overflow-hidden group-hover:border-navy-200 dark:group-hover:border-navy-500/40">
        <span className={cn("absolute left-[16px] top-[15px] flex h-[47px] w-[47px] items-center justify-center rounded-[10px]", TILE[tile])}>{icon}</span>
        <div className="absolute left-[83px] right-[14px] top-[19px]">
          <p className="truncate text-[14px] font-semibold leading-5 text-[#0b1838] dark:text-slate-100">{label}</p>
          <p className="mt-[6px] text-[28px] font-bold leading-[32px] tracking-[-0.01em] text-[#0b1838] tabular-nums dark:text-white">{value}</p>
          <p className="mt-[8px] flex items-center gap-1 text-[12.5px] leading-5">
            {change && change.direction === "up" && <ArrowUp className={cn("h-4 w-4 shrink-0", tone)} strokeWidth={2.25} aria-label="up" />}
            {change && change.direction === "down" && <ArrowDown className={cn("h-4 w-4 shrink-0", tone)} strokeWidth={2.25} aria-label="down" />}
            {change && <span className={cn("font-semibold tabular-nums", tone)}>{change.text}</span>}
            <span className="ml-1 truncate text-slate-500 dark:text-slate-400">{versus}</span>
          </p>
        </div>
        {spark && <div className="pointer-events-none absolute bottom-[10px] left-[83px] right-[14px] h-[32px]">{spark}</div>}
      </Card>
    </Link>
  );
}

function why(service: string, error: ApiError): string {
  return describeReadError(service, error).label;
}

const VS_WINDOW = `vs prior ${KPI_DAYS} days`;
const VS_MOMENT = `vs ${KPI_DAYS} days ago`;

export async function DecisionKpiCards() {
  const read = await readSummary(KPI_DAYS);
  const icons = {
    decisions: <FileSpreadsheet className="h-[22px] w-[22px]" strokeWidth={1.75} />,
    exceptions: <TriangleAlert className="h-[24px] w-[24px]" strokeWidth={1.75} />,
  };
  if (!read.ok) {
    const reason = why("governance-decision-log-svc", read.error);
    return (
      <>
        <KpiCard label="Governed Decisions" value="—" icon={icons.decisions} tile="navy" change={null} versus={reason} href="/admin/governance" hint={read.error.message} />
        <KpiCard label="Governance Exceptions" value="—" icon={icons.exceptions} tile="amber" change={null} versus={reason} href="/admin/governance" hint={read.error.message} />
      </>
    );
  }
  const s = read.data;
  const k = decisionKpis(s);
  const window = `/admin/governance?tab=decisions&from=${encodeURIComponent(s.from)}&to=${encodeURIComponent(s.to)}`;
  return (
    <>
      <KpiCard
        label="Governed Decisions"
        value={k.total.toLocaleString()}
        icon={icons.decisions}
        tile="navy"
        change={k.totalChange}
        versus={VS_WINDOW}
        spark={<Sparkline id="decisions" values={k.totalSeries} color={SPARK.blue} />}
        href={window}
        hint={`Decisions the Governance Plane recorded in the last ${KPI_DAYS} days (${s.previous_totals.total.toLocaleString()} in the ${KPI_DAYS} days before).`}
      />
      <KpiCard
        label="Governance Exceptions"
        value={k.exceptions.toLocaleString()}
        icon={icons.exceptions}
        tile="amber"
        change={k.exceptionsChange}
        versus={VS_WINDOW}
        spark={<Sparkline id="exceptions" values={k.exceptionsSeries} color={SPARK.red} />}
        href={window}
        hint={`Escalated (${s.totals.escalated}) and denied (${s.totals.denied}) decisions in the last ${KPI_DAYS} days.`}
      />
    </>
  );
}

export async function ObligationKpiCards() {
  const data = await readObligations();
  const icons = {
    open: <FileText className="h-[22px] w-[22px]" strokeWidth={1.75} />,
    track: <ShieldCheck className="h-[23px] w-[23px]" strokeWidth={1.75} />,
  };
  if (!data || data.obligations.data === null) {
    const error = data?.obligations.error ?? { kind: "http", status: 401, message: "No signed-in session" };
    const reason = why("obligations-svc", error);
    return (
      <>
        <KpiCard label="Open Obligations" value="—" icon={icons.open} tile="navy" change={null} versus={reason} href="/admin/obligations" hint={error.message} />
        <KpiCard label="Obligations on Track" value="—" icon={icons.track} tile="navy" change={null} versus={reason} href="/admin/obligations" hint={error.message} />
      </>
    );
  }

  const { model, asOf } = data;
  // Today's figures from each row's own state (as the Obligations console
  // counts them); earlier ones reconstructed from the rows' dates.
  const open = model.rows.filter((r) => !r.archived).length;
  const overdue = model.rows.filter((r) => r.state === "overdue").length;
  const before = snapshotAt(model, asOf - KPI_DAYS * DAY);
  const history = dailyPoints(asOf).map((t) => snapshotAt(model, t));
  const track = onTrackPct(open, overdue);
  const trackBefore = onTrackPct(before.applicable, before.overdue);
  const trackSeries = carryForward(history.map((h) => onTrackPct(h.applicable, h.overdue)));
  const partial = data.entityErrors.length > 0 ? ` ${data.entityErrors.length} legal entit${data.entityErrors.length === 1 ? "y" : "ies"} could not be read.` : "";

  return (
    <>
      <KpiCard
        label="Open Obligations"
        value={open.toLocaleString()}
        icon={icons.open}
        tile="navy"
        change={percentChange(open, before.applicable, "down")}
        versus={VS_MOMENT}
        spark={<Sparkline id="open" values={history.map((h) => h.applicable)} color={SPARK.blue} />}
        href="/admin/obligations"
        hint={`Obligations not yet discharged, waived or closed (${before.applicable} ${KPI_DAYS} days ago).${partial}`}
      />
      <KpiCard
        label="Obligations on Track"
        value={track === null ? "—" : `${track}%`}
        icon={icons.track}
        tile="navy"
        change={track !== null && trackBefore !== null ? pointChange(track, trackBefore, "up") : null}
        versus={track === null ? "No open obligations" : trackBefore === null ? `None open ${KPI_DAYS} days ago` : VS_MOMENT}
        spark={<Sparkline id="track" values={trackSeries} color={SPARK.green} />}
        href={overdue > 0 ? "/admin/obligations?tab=overdue" : "/admin/obligations"}
        hint={`Open obligations not past their due date: ${open - overdue} of ${open}.${partial}`}
      />
    </>
  );
}

export function KpiSkeletons({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} className="h-[145px] rounded-xl" />
      ))}
    </>
  );
}
