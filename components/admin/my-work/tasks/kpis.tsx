// The four KPI cards of Tasks & Approvals (mock: numbered tiles 1–4 in blue,
// amber, red and green). Live counts only: when a list cannot be read the
// card shows "—" and says why, never a guess. The counts overlap by design.

import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { href, type Kpis, type Query } from "@/lib/my-work-tasks";

function Kpi({
  n,
  tile,
  label,
  value,
  helper,
  link,
  title,
}: {
  n: number;
  tile: string;
  label: string;
  value: ReactNode;
  helper: string;
  link: string;
  title: string;
}) {
  return (
    <Link
      href={link}
      scroll={false}
      title={title}
      data-testid={`ta-kpi-${n}`}
      className="group flex items-center gap-4 rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-colors hover:border-blue-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500/40"
    >
      <span aria-hidden className={cn("flex h-13 w-13 shrink-0 items-center justify-center rounded-xl text-[26px] font-semibold tabular-nums", tile)}>
        {n}
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold leading-tight text-navy-950 dark:text-slate-100">{label}</span>
        <span className="mt-1 block text-[30px] font-bold leading-none tracking-tight text-navy-950 tabular-nums dark:text-white" data-testid={`ta-kpi-${n}-value`}>
          {value}
        </span>
        <span className="mt-1.5 block truncate text-[12.5px] text-slate-500 dark:text-slate-400">{helper}</span>
      </span>
    </Link>
  );
}

export function TaskKpis({
  kpis,
  readable,
  horizonDays,
  query,
}: {
  kpis: Kpis;
  /** decide / requested were read; false shows "—". */
  readable: { decide: boolean; requested: boolean };
  horizonDays: number;
  query: Query;
}) {
  const show = (ok: boolean, v: number) => (ok ? v.toLocaleString() : "—");
  const overlap = "Counts overlap: one item can need your decision and be due soon or overdue.";
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi
        n={1}
        tile="bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300"
        label="Needs my decision"
        value={show(readable.decide, kpis.needs)}
        helper={readable.decide ? "Open approvals" : "Could not be read"}
        link={href({}, { tab: undefined })}
        title={`Open workflows whose current stage waits on you. ${overlap}`}
      />
      <Kpi
        n={2}
        tile="bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300"
        label="Due soon"
        value={show(readable.decide, kpis.dueSoon)}
        helper={readable.decide ? `Next ${horizonDays} business days` : "Could not be read"}
        link={href({ size: query.size, status: "soon" })}
        title={`Decisions of yours due today or within ${horizonDays} business days (weekends skipped, UTC). ${overlap}`}
      />
      <Kpi
        n={3}
        tile="bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
        label="Overdue"
        value={show(readable.decide, kpis.overdue)}
        helper={readable.decide ? "Requires attention" : "Could not be read"}
        link={href({ size: query.size, status: "overdue" })}
        title={`Decisions of yours past their deadline. ${overlap}`}
      />
      <Kpi
        n={4}
        tile="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300"
        label="Awaiting others"
        value={show(readable.requested, kpis.awaiting)}
        helper={readable.requested ? "Requested by me" : "Could not be read"}
        link={href({ tab: "requested" })}
        title={`Your open requests, waiting on someone else. ${overlap}`}
      />
    </div>
  );
}
