"use client";

// A part-to-whole ring with the total in the middle and a legend that carries the
// exact figures, so no value is read from colour alone. Thin ring, a gap between
// slices, a hover tooltip, and a table of the same numbers for screen readers.
//
// Keep to six slices or fewer: a ring is read at a glance, not compared. Colours
// come in as classes (a single-hue ramp for an ordered scale), one pair for the
// light surface and one for the dark, so the ramp is chosen by the caller.

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

export type DonutSlice = {
  key: string;
  label: string;
  value: number;
  /** Tailwind `fill-*` classes for the slice, light and dark. */
  fillClass: string;
  /** Tailwind `bg-*` classes for the legend dot: the same colour as the slice. */
  dotClass: string;
};

const n = (v: number) => v.toLocaleString("en-GB");

export function Donut({ slices, unit, caption }: { slices: DonutSlice[]; /** "documents" under the total. */ unit: string; /** Names the chart for screen readers. */ caption: string }) {
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const shown = slices.filter((s) => s.value > 0);
  const pct = (v: number) => (total > 0 ? `${Math.round((v / total) * 100)}%` : "0%");

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <div className="relative h-36 w-36 shrink-0" role="img" aria-label={`${caption}: ${n(total)} ${unit} in total`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={shown}
              dataKey="value"
              nameKey="label"
              innerRadius="68%"
              outerRadius="100%"
              paddingAngle={shown.length > 1 ? 2 : 0}
              startAngle={90}
              endAngle={-270}
              stroke="none"
              isAnimationActive={false}
            >
              {shown.map((s) => (
                <Cell key={s.key} className={s.fillClass} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as DonutSlice | undefined;
                return active && row ? (
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[12px] shadow-md dark:border-slate-700 dark:bg-slate-900">
                    <p className="font-semibold text-navy-950 dark:text-slate-100">{row.label}</p>
                    <p className="text-slate-600 dark:text-slate-300">
                      <span className="font-semibold tabular-nums text-navy-950 dark:text-slate-100">{n(row.value)}</span> {unit} · {pct(row.value)}
                    </p>
                  </div>
                ) : null;
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-semibold tabular-nums text-navy-950 dark:text-slate-100">{n(total)}</span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">{unit}</span>
        </div>
      </div>

      <ul className="min-w-[10rem] flex-1 space-y-2 text-[12.5px]">
        {slices.map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${s.dotClass}`} aria-hidden />
              {s.label}
            </span>
            <span className="tabular-nums text-navy-950 dark:text-slate-100">
              <span className="font-semibold">{n(s.value)}</span> <span className="text-slate-500 dark:text-slate-400">· {pct(s.value)}</span>
            </span>
          </li>
        ))}
      </ul>

      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Class</th>
            <th scope="col">Count</th>
          </tr>
        </thead>
        <tbody>
          {slices.map((s) => (
            <tr key={s.key}>
              <th scope="row">{s.label}</th>
              <td>{s.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
