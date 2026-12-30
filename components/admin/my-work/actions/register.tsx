// The queue of Assigned Actions: its toolbar (search, Entity, Status, Due
// order) and the table of the open tab. Mock columns: Action ID · Title /
// Source · Entity · Due · State · Next. States and deadlines carry an icon
// and a word, never colour alone (spec §9).

import Link from "next/link";
import Form from "next/form";
import { Ban, CheckCircle2, CircleDashed, CircleDot, Clock3, Eye, Minus, PlayCircle, Search, TriangleAlert } from "lucide-react";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import { cn } from "@/lib/utils";
import type { Deadline } from "@/lib/my-work-tasks";
import { LiveSearchInput } from "@/components/admin/console/LiveSearchInput";
import {
  BASE,
  SORTS,
  STATUS_OPTIONS,
  href,
  isFiltered,
  relativeDue,
  sortOf,
  utcDate,
  type ActionRow,
  type Lifecycle,
  type Query,
  type TabKey,
} from "@/lib/my-work-actions";

const DEADLINE: Record<Deadline, { label: string; icon: typeof Clock3; cls: string }> = {
  overdue: { label: "Overdue", icon: TriangleAlert, cls: "text-rose-600 dark:text-rose-400" },
  today: { label: "Due today", icon: Clock3, cls: "text-amber-600 dark:text-amber-400" },
  soon: { label: "Due soon", icon: Clock3, cls: "text-amber-600 dark:text-amber-400" },
  on_track: { label: "On track", icon: CheckCircle2, cls: "text-emerald-700 dark:text-emerald-400" },
  none: { label: "No due date", icon: Minus, cls: "text-slate-500 dark:text-slate-400" },
  closed: { label: "Finished", icon: CircleDot, cls: "text-slate-500 dark:text-slate-400" },
};

export function DeadlineMark({ deadline }: { deadline: Deadline }) {
  const d = DEADLINE[deadline];
  const Icon = d.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap font-semibold", d.cls)}>
      <Icon aria-hidden className="h-3.5 w-3.5" />
      {d.label}
    </span>
  );
}

const STATE: Record<Lifecycle, { icon: typeof Clock3; cls: string }> = {
  not_started: { icon: CircleDashed, cls: "text-amber-600 dark:text-amber-400" },
  open: { icon: CircleDashed, cls: "text-amber-600 dark:text-amber-400" },
  in_progress: { icon: PlayCircle, cls: "text-emerald-700 dark:text-emerald-400" },
  blocked: { icon: Ban, cls: "text-rose-600 dark:text-rose-400" },
  in_review: { icon: Eye, cls: "text-blue-700 dark:text-blue-300" },
  done: { icon: CheckCircle2, cls: "text-slate-600 dark:text-slate-300" },
};

export function StateMark({ row }: { row: Pick<ActionRow, "lifecycle" | "stateLabel" | "blocker"> }) {
  const s = STATE[row.lifecycle];
  const Icon = s.icon;
  return (
    <span title={row.blocker} className={cn("inline-flex items-center gap-1 whitespace-nowrap font-semibold", s.cls)}>
      <Icon aria-hidden className="h-3.5 w-3.5" />
      {row.stateLabel}
    </span>
  );
}

/** Search and up to three selects on one line (the mock): each select applies as it changes. */
export function ActionToolbar({ query, tab, entities }: { query: Query; tab: TabKey; entities: (readonly [string, string])[] }) {
  const done = tab === "done";
  // Keyed on the filters: the selects are uncontrolled, so a KPI card or
  // "Clear filters" link (a soft navigation) must remount them to show the
  // new values. The search (q) is left out: it searches as the person types,
  // and a remount on every result would take the cursor out of the box.
  const key = [tab, query.entity, query.status, query.sort].join("|");
  return (
    <Form key={key} action={BASE} scroll={false} className="px-4 pb-3 pt-4" aria-label="Search and filter">
      {query.tab && <input type="hidden" name="tab" value={query.tab} />}
      <div
        className={cn(
          "flex flex-wrap items-center gap-2.5",
          done ? "lg:grid lg:grid-cols-[minmax(10rem,1fr)_10rem_10rem]" : "lg:grid lg:grid-cols-[minmax(10rem,1fr)_9.5rem_11rem_9.5rem]",
        )}
      >
        <label className="relative min-w-52 flex-1 lg:min-w-0">
          <span className="sr-only">Search action ID, title or owner</span>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <LiveSearchInput
            name="q"
            defaultValue={query.q ?? ""}
            maxLength={200}
            placeholder="Search action ID, title or owner…"
            className="h-11 w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-9 pr-3 text-[13px] text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </label>
        <FilterSelect
          name="entity"
          aria-label="Entity"
          defaultValue={query.entity ?? ""}
          options={[["", "Entity: All"], ...entities]}
          className="min-w-36 lg:min-w-0"
          selectClassName="h-11 text-[13px]"
        />
        {!done && (
          <FilterSelect
            name="status"
            aria-label="Status"
            defaultValue={query.status ?? ""}
            options={[["", "Status: All open"], ...STATUS_OPTIONS]}
            className="min-w-36 lg:min-w-0"
            selectClassName="h-11 text-[13px]"
          />
        )}
        <FilterSelect
          name="sort"
          aria-label="Order"
          defaultValue={sortOf(query, tab)}
          options={SORTS}
          className="min-w-36 lg:min-w-0"
          selectClassName="h-11 text-[13px]"
        />
      </div>
      <noscript>
        <button type="submit" className="mt-2 h-9 rounded-lg border border-slate-200 px-3 text-[12.5px]">
          Apply
        </button>
      </noscript>
      {isFiltered(query) && (
        <p className="mt-2 text-[12px]">
          <Link href={href({ tab: query.tab })} scroll={false} className="font-medium text-blue-700 hover:underline dark:text-blue-300">
            Clear filters
          </Link>
        </p>
      )}
    </Form>
  );
}

const TH = "px-2 py-3 text-left text-[12.5px] font-semibold text-slate-600 first:pl-4 dark:text-slate-300";
const TD = "px-2 py-3.5 first:pl-4";

export function ActionTable({ rows, tab, query, selectedId, now }: { rows: ActionRow[]; tab: TabKey; query: Query; selectedId?: string; now: number }) {
  const third = tab === "team" ? "Owner" : "Entity";
  const fourth = tab === "done" ? "Finished" : "Due";
  return (
    <div className="overflow-x-auto px-4 scrollbar-thin">
      <table className="min-w-full text-[13px]" data-testid="aa-table">
        <caption className="sr-only">
          {tab === "mine" ? "Actions assigned to you" : tab === "team" ? "Open actions owned by others on your entities" : "Your finished actions"}
        </caption>
        <thead>
          <tr className="bg-slate-50 dark:bg-slate-800/40">
            {["Action ID", "Title / Source", third, fourth, tab === "done" ? "Outcome" : "State"].map((h) => (
              <th key={h} scope="col" className={TH}>
                {h}
              </th>
            ))}
            <th scope="col" className={cn(TH, "pr-4 text-right")}>
              Next
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((r) => {
            const open = href(query, { id: r.id, drawer: undefined });
            const selected = selectedId === r.id;
            const label = "View";
            const showDeadline = r.deadline === "overdue" || r.deadline === "today" || r.deadline === "soon";
            return (
              <tr
                key={r.id}
                data-selected={selected || undefined}
                data-testid="aa-row"
                className={cn("align-middle transition-colors", selected ? "bg-blue-50/70 dark:bg-blue-500/10" : "hover:bg-slate-50/70 dark:hover:bg-slate-800/30")}
              >
                <td className={cn(TD, "whitespace-nowrap")}>
                  <Link href={open} scroll={false} title={r.id} className="font-semibold tabular-nums text-blue-700 hover:underline dark:text-blue-300">
                    {r.ref}
                  </Link>
                </td>
                <td className={cn(TD, "min-w-40 max-w-60")}>
                  <span className="block truncate font-semibold text-navy-950 dark:text-slate-100" title={r.title}>
                    {r.title}
                  </span>
                  <span className="block truncate text-[11.5px] text-slate-500 dark:text-slate-400">{r.subtitle}</span>
                </td>
                <td className={cn(TD, "max-w-36 truncate whitespace-nowrap text-slate-600 dark:text-slate-300")} title={tab === "team" ? r.owner : r.entity}>
                  {tab === "team" ? r.owner : r.entity}
                </td>
                <td className={cn(TD, "whitespace-nowrap")}>
                  {tab === "done" ? (
                    <span className="tabular-nums text-navy-950 dark:text-slate-200">{utcDate(r.closedAt ?? (r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined))}</span>
                  ) : r.due ? (
                    <>
                      <span className="block tabular-nums text-navy-950 dark:text-slate-200" title={relativeDue(r.due, now)}>
                        {utcDate(r.due)}
                      </span>
                      {showDeadline && (
                        <span className="text-[11.5px]">
                          <DeadlineMark deadline={r.deadline} />
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-slate-500 dark:text-slate-400">—</span>
                  )}
                </td>
                <td className={TD}>
                  <StateMark row={r} />
                </td>
                <td className={cn(TD, "pr-4 text-right")}>
                  <Link
                    href={open}
                    scroll={false}
                    aria-label={`${label} ${r.ref}`}
                    className="inline-flex h-8 min-w-18 items-center justify-center rounded-md border border-blue-300 bg-white px-2.5 text-[12.5px] font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-blue-500/50 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-blue-500/10"
                  >
                    {label}
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
