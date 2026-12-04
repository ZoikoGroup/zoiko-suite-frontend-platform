"use client";

// Events per day: one series, so one hue, no legend box (the panel title names
// it). Thin bars with rounded tops, a recessive grid, and a hover tooltip. The
// series is computed on the server and handed in; recharts needs the client.
// A table of the same numbers is rendered for screen readers.

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type DayRow = { date: string; label: string; count: number };

export function EventsChart({ data }: { data: DayRow[] }) {
  const ticks = Math.max(1, Math.floor(data.length / 7));
  const total = data.reduce((n, d) => n + d.count, 0);
  return (
    <div className="text-navy-600 dark:text-navy-300">
      <div className="h-52 w-full" role="img" aria-label={`Events per day, ${total} in total over ${data.length} days`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="currentColor" className="text-slate-200 dark:text-slate-800" />
            <XAxis
              dataKey="label"
              interval={ticks - 1}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10.5, fill: "currentColor" }}
              className="text-slate-500 dark:text-slate-400"
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              width={36}
              tick={{ fontSize: 10.5, fill: "currentColor" }}
              className="text-slate-500 dark:text-slate-400"
            />
            <Tooltip
              cursor={{ fill: "currentColor", fillOpacity: 0.08 }}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as DayRow | undefined;
                return active && row ? (
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[12px] shadow-md dark:border-slate-700 dark:bg-slate-900">
                    <p className="font-semibold text-navy-950 dark:text-slate-100">{row.date}</p>
                    <p className="text-slate-600 dark:text-slate-300">
                      <span className="font-semibold tabular-nums text-navy-950 dark:text-slate-100">{row.count.toLocaleString("en-GB")}</span>{" "}
                      {row.count === 1 ? "event" : "events"}
                    </p>
                  </div>
                ) : null;
              }}
            />
            <Bar dataKey="count" name="Events" fill="currentColor" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Events per day (UTC)</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Events</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.date}>
              <th scope="row">{d.date}</th>
              <td>{d.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
