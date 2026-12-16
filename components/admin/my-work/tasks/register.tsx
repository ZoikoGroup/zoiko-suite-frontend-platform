// The queue of Tasks & Approvals: its toolbar (search, Entity, Status, Due
// order) and the table of the open tab. Mock columns: ID · Item / action ·
// Entity · Due · Status · Action. Status pills carry an icon and a label,
// never colour alone (spec §5).

import Link from "next/link";
import Form from "next/form";
import { CheckCircle2, CircleDot, Clock3, Minus, Search, TriangleAlert } from "lucide-react";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import { LiveSearchInput } from "@/components/admin/console/LiveSearchInput";
import {
  BASE,
  DEADLINE_OPTIONS,
  SORTS,
  href,
  isFiltered,
  myDecisionOf,
  outcomeOf,
  sortOf,
  utcDateTime,
  utcShortDate,
  waitingOn,
  type Deadline,
  type Names,
  type Query,
  type TabKey,
  type TaskRow,
} from "@/lib/my-work-tasks";

const DEADLINE: Record<Deadline, { label: string; icon: typeof Clock3; cls: string }> = {
  overdue: { label: "Overdue", icon: TriangleAlert, cls: "text-rose-600 dark:text-rose-400" },
  today: { label: "Due today", icon: Clock3, cls: "text-amber-600 dark:text-amber-400" },
  soon: { label: "Due soon", icon: Clock3, cls: "text-amber-600 dark:text-amber-400" },
  on_track: { label: "On track", icon: CheckCircle2, cls: "text-emerald-700 dark:text-emerald-400" },
  none: { label: "No deadline", icon: Minus, cls: "text-slate-500 dark:text-slate-400" },
  closed: { label: "Finished", icon: CircleDot, cls: "text-slate-500 dark:text-slate-400" },
};

export function DeadlineMark({ deadline, due }: { deadline: Deadline; due?: string }) {
  const d = DEADLINE[deadline];
  const Icon = d.icon;
  return (
    <span title={due ? `Due ${utcDateTime(due)}` : undefined} className={cn("inline-flex items-center gap-1 whitespace-nowrap font-semibold", d.cls)}>
      <Icon aria-hidden className="h-3.5 w-3.5" />
      {d.label}
    </span>
  );
}

/** Search and three selects on one line (the mock): each select applies as it changes. */
export function TaskToolbar({ query, tab, entities }: { query: Query; tab: TabKey; entities: (readonly [string, string])[] }) {
  return (
    <Form action={BASE} scroll={false} className="px-4 pb-3 pt-4" aria-label="Search and filter">
      {query.tab && <input type="hidden" name="tab" value={query.tab} />}
      <div className="flex flex-wrap items-center gap-2.5 lg:grid lg:grid-cols-[minmax(10rem,1fr)_9rem_10.5rem_9.5rem]">
        <label className="relative min-w-52 flex-1 lg:min-w-0">
          <span className="sr-only">Search ID, title or requester</span>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <LiveSearchInput
            name="q"
            defaultValue={query.q ?? ""}
            maxLength={200}
            placeholder="Search ID, title or requester…"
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
        <FilterSelect
          name="status"
          aria-label="Status"
          defaultValue={query.status ?? ""}
          options={[["", "Status: All"], ...DEADLINE_OPTIONS]}
          className="min-w-36 lg:min-w-0"
          selectClassName="h-11 text-[13px]"
        />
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

const TH = "px-2.5 py-3 text-left text-[12.5px] font-semibold text-slate-600 first:pl-4 dark:text-slate-300";
const TD = "px-2.5 py-3.5 first:pl-4";

function ActionLink({ to, label, reference }: { to: string; label: string; reference: string }) {
  return (
    <Link
      href={to}
      scroll={false}
      aria-label={`${label} ${reference}`}
      className="inline-flex h-8 items-center rounded-md border border-blue-300 bg-white px-2.5 text-[12.5px] font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-blue-500/50 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-blue-500/10"
    >
      {label}
    </Link>
  );
}

export function TaskTable({
  rows,
  tab,
  query,
  selectedId,
  names,
  now,
}: {
  rows: TaskRow[];
  tab: TabKey;
  query: Query;
  selectedId?: string;
  names: Names;
  now: number;
}) {
  const head =
    tab === "decide"
      ? ["ID", "Item / action", "Entity", "Due", "Status"]
      : tab === "requested"
        ? ["ID", "Item / action", "Waiting on", "Due", "Status"]
        : ["ID", "Item / action", "My decision", "Outcome"];
  return (
    <div className="overflow-x-auto px-4 scrollbar-thin">
      <table className="min-w-full text-[13px]" data-testid="ta-table">
        <caption className="sr-only">
          {tab === "decide" ? "Decisions waiting on you" : tab === "requested" ? "Requests you started" : "Decisions you made"}
        </caption>
        <thead>
          <tr className="rounded-lg bg-slate-50 dark:bg-slate-800/40">
            {head.map((h) => (
              <th key={h} scope="col" className={TH}>
                {h}
              </th>
            ))}
            <th scope="col" className={cn(TH, "pr-4 text-right")}>
              Action
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((r) => {
            const open = href(query, { id: r.id, drawer: undefined });
            const selected = selectedId === r.id;
            const outcome = outcomeOf(r.item, tab === "decide");
            return (
              <tr
                key={r.id}
                data-selected={selected || undefined}
                data-testid="ta-row"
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
                  {/* The decide tab shows the entity in its own column (the
                      mock); the other two fold it in here to stay in width. */}
                  <span className="block truncate text-[11.5px] text-slate-500 dark:text-slate-400">
                    {tab === "decide" ? `${r.typeLabel} · ${r.requester}` : tab === "requested" ? `${r.typeLabel} · ${r.entity}` : `${r.requester} · ${r.entity}`}
                  </span>
                </td>
                {tab === "decide" && (
                  <td className={cn(TD, "max-w-36 truncate whitespace-nowrap text-slate-600 dark:text-slate-300")} title={r.entity}>
                    {r.entity}
                  </td>
                )}
                {tab === "decide" && (
                  <>
                    <td className={cn(TD, "whitespace-nowrap tabular-nums text-navy-950 dark:text-slate-200")} title={r.due ? utcDateTime(r.due) : undefined}>
                      {r.due ? utcShortDate(r.due, now) : "—"}
                    </td>
                    <td className={TD}>
                      <DeadlineMark deadline={r.deadline} due={r.due} />
                    </td>
                  </>
                )}
                {tab === "requested" && (
                  <>
                    <td className={cn(TD, "max-w-40 truncate text-slate-700 dark:text-slate-300")} title={waitingOn(r, names.person)}>
                      {waitingOn(r, names.person)}
                    </td>
                    <td className={cn(TD, "whitespace-nowrap")} title={r.due ? utcDateTime(r.due) : undefined}>
                      <span className="block tabular-nums text-navy-950 dark:text-slate-200">{r.due ? utcShortDate(r.due, now) : "—"}</span>
                      {r.open && r.due && (
                        <span className="text-[11.5px]">
                          <DeadlineMark deadline={r.deadline} due={r.due} />
                        </span>
                      )}
                    </td>
                    <td className={cn(TD, "whitespace-nowrap")}>
                      <Badge tone={outcome.tone}>{outcome.label}</Badge>
                    </td>
                  </>
                )}
                {tab === "history" && (
                  <>
                    <td className={cn(TD, "whitespace-nowrap")} title={utcDateTime(r.item.my_last_action?.acted_at)}>
                      <Badge tone={myDecisionOf(r.item.my_last_action).tone}>{myDecisionOf(r.item.my_last_action).label}</Badge>
                      <span className="mt-0.5 block text-[11.5px] tabular-nums text-slate-500 dark:text-slate-400">
                        {utcShortDate(r.item.my_last_action?.acted_at, now)}
                      </span>
                    </td>
                    <td className={cn(TD, "whitespace-nowrap")}>
                      <Badge tone={outcomeOf(r.item, false).tone}>{outcomeOf(r.item, false).label}</Badge>
                    </td>
                  </>
                )}
                <td className={cn(TD, "pr-4 text-right")}>
                  <ActionLink to={open} label={tab === "decide" ? "Review" : "View"} reference={r.ref} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
