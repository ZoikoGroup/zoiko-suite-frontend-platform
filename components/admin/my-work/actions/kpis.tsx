// The four KPI cards of Assigned Actions (mock: numbered tiles 1–4 in blue,
// amber, red, red). Live counts of the caller's own open actions only; when
// a source could not be read the helper says the count may be short, and
// with no source read at all the card shows "—", never a guess. Each card
// opens exactly the rows it counts (AC-05). The counts overlap by design.

import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { href, type Kpis } from "@/lib/my-work-actions";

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
      data-testid={`aa-kpi-${n}`}
      className="group flex items-center gap-4 rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-colors hover:border-blue-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500/40"
    >
      <span aria-hidden className={cn("flex h-13 w-13 shrink-0 items-center justify-center rounded-xl text-[26px] font-semibold tabular-nums", tile)}>
        {n}
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold leading-tight text-navy-950 dark:text-slate-100">{label}</span>
        <span className="mt-1 block text-[30px] font-bold leading-none tracking-tight text-navy-950 tabular-nums dark:text-white" data-testid={`aa-kpi-${n}-value`}>
          {value}
        </span>
        <span className="mt-1.5 block truncate text-[12.5px] text-slate-500 dark:text-slate-400">{helper}</span>
      </span>
    </Link>
  );
}

export function ActionKpis({
  kpis,
  readable,
  partial,
  horizonDays,
}: {
  kpis: Kpis;
  /** At least one source was read; false shows "—". */
  readable: boolean;
  /** A source could not be read, so the counts may be short. */
  partial: boolean;
  horizonDays: number;
}) {
  const show = (v: number) => (readable ? v.toLocaleString() : "—");
  const help = (text: string) => (!readable ? "Could not be read" : partial ? `${text} · may be incomplete` : text);
  const overlap = "Counts overlap: one action can be blocked and overdue. They are never added up.";
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi
        n={1}
        tile="bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300"
        label="My open actions"
        value={show(kpis.open)}
        helper={help("Needs work")}
        link={href({})}
        title={`Obligations you own and exception cases assigned to you that are not finished. ${overlap}`}
      />
      <Kpi
        n={2}
        tile="bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300"
        label={`Due in ${horizonDays} days`}
        value={show(kpis.dueSoon)}
        helper={help("Business days, today included")}
        link={href({ status: "soon" })}
        title={`Your open actions due today or within ${horizonDays} business days (weekends skipped, dates in UTC; public holidays are not known). ${overlap}`}
      />
      <Kpi
        n={3}
        tile="bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
        label="Blocked"
        value={show(kpis.blocked)}
        helper={help("Needs resolution")}
        link={href({ status: "blocked" })}
        title={`Your obligations in dispute and exception cases escalated past you — not inferred from lateness. ${overlap}`}
      />
      <Kpi
        n={4}
        tile="bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
        label="Overdue"
        value={show(kpis.overdue)}
        helper={help("Attention required")}
        link={href({ status: "overdue" })}
        title={`Your open actions past their due date. ${overlap}`}
      />
    </div>
  );
}
