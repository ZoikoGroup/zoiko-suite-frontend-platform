// The Obligation Register card: title, tabs with counts, search and four
// filters, the table with row selection for export, and a pager with page
// numbers and a rows-per-page choice — the mock's layout over live rows.

import Link from "next/link";
import Form from "next/form";
import { ChevronLeft, ChevronRight, MoreHorizontal, Search } from "lucide-react";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import type { LegalEntity } from "@/lib/api/tenants";
import type { Jurisdiction } from "@/lib/api/jurisdictions/registry";
import { SOURCE_LABEL, SOURCE_ORDER, STATE_LABEL, TABS, type Row, type State, type TabKey } from "./model";
import { BASE, PAGE_SIZES, href, isFiltered, type Query } from "./data";
import { StateChip } from "./overview";
import { SelectAll } from "./forms";
import { LiveSearchInput } from "@/components/admin/console/LiveSearchInput";

export const EXPORT_FORM = "ob-export";

const INPUT =
  "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition-colors placeholder:text-slate-500 focus:border-navy-500 focus:ring-2 focus:ring-navy-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

const STATES: State[] = ["overdue", "due", "review", "track", "closed"];

export function RegisterTabs({ query, counts, tab }: { query: Query; counts: Record<TabKey, number>; tab: TabKey }) {
  return (
    <nav aria-label="Register views" className="flex gap-1 overflow-x-auto border-b border-slate-200 px-4 scrollbar-thin dark:border-slate-800">
      {TABS.map((t) => {
        const on = t.key === tab;
        return (
          <Link
            key={t.key}
            href={href(query, { tab: t.key === "all" ? undefined : t.key, page: undefined, id: undefined, pane: undefined })}
            scroll={false}
            aria-current={on ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3.5 py-2.5 text-[14px] transition-colors",
              on
                ? "border-navy-900 font-semibold text-navy-950 dark:border-navy-400 dark:text-white"
                : "border-transparent text-navy-950/80 hover:border-slate-300 hover:text-navy-950 dark:text-slate-400 dark:hover:text-slate-200",
            )}
          >
            {t.label} <span className="tabular-nums">({counts[t.key].toLocaleString()})</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function RegisterToolbar({
  query,
  entities,
  jurisdictions,
}: {
  query: Query;
  entities: { id: string; name: string }[];
  jurisdictions: { id: string; code: string }[];
}) {
  return (
    <Form action={BASE} scroll={false} className="px-4 py-3.5">
      {(["tab", "size"] as const).map((k) => (query[k] ? <input key={k} type="hidden" name={k} value={query[k]} /> : null))}
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-44 flex-1">
          <span className="sr-only">Search obligations</span>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <LiveSearchInput
            name="q"
            defaultValue={query.q ?? ""}
            maxLength={200}
            placeholder="Search obligations by ID, title, or keyword..."
            className={cn(INPUT, "bg-slate-50/60 pl-9 dark:bg-slate-900")}
          />
        </label>
        <FilterSelect name="entity" aria-label="Entity" defaultValue={query.entity ?? ""} className="w-[9.6rem]" selectClassName="h-10 text-[12.5px] pr-7"
          options={[["", "Entity: All Entities"], ...entities.map((e) => [e.id, `Entity: ${e.name}`] as const)]} />
        <FilterSelect name="jurisdiction" aria-label="Jurisdiction" defaultValue={query.jurisdiction ?? ""} className="w-[8.4rem]" selectClassName="h-10 text-[12.5px] pr-7"
          options={[["", "Jurisdiction: All"], ...jurisdictions.map((j) => [j.id, `Jurisdiction: ${j.code}`] as const)]} />
        <FilterSelect name="source" aria-label="Source" defaultValue={query.source ?? ""} className="w-[7.4rem]" selectClassName="h-10 text-[12.5px] pr-7"
          options={[["", "Source: All"], ...SOURCE_ORDER.map((g) => [g, `Source: ${SOURCE_LABEL[g]}`] as const)]} />
        <FilterSelect name="status" aria-label="Status" defaultValue={query.status ?? ""} className="w-[7.4rem]" selectClassName="h-10 text-[12.5px] pr-7"
          options={[["", "Status: All"], ...STATES.map((s) => [s, `Status: ${STATE_LABEL[s]}`] as const)]} />
        <noscript>
          <button type="submit" className="h-10 rounded-lg border border-slate-200 px-3 text-[12.5px]">Apply</button>
        </noscript>
      </div>
      {isFiltered(query) && (
        <p className="mt-2 text-[12px] text-slate-500">
          <Link href={href({ tab: query.tab, size: query.size })} scroll={false} className="font-medium text-navy-600 hover:text-navy-800 dark:text-navy-300">
            Clear filters
          </Link>
        </p>
      )}
    </Form>
  );
}

function RowMenu({ row, query }: { row: Row; query: Query }) {
  const item = "block rounded-md px-2.5 py-1.5 text-[12.5px] text-navy-950 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800";
  return (
    <details className="group relative">
      <summary
        aria-label={`Actions for ${row.code}`}
        className="inline-flex h-7 w-7 cursor-pointer list-none items-center justify-center rounded-md text-navy-950 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 [&::-webkit-details-marker]:hidden"
      >
        <MoreHorizontal className="h-4 w-4" />
      </summary>
      <div className="absolute right-0 z-30 mt-1 w-48 rounded-lg border border-slate-200 bg-white p-1 text-left shadow-lg dark:border-slate-700 dark:bg-slate-900">
        <Link href={href(query, { id: row.id, pane: undefined, drawer: undefined })} scroll={false} className={item}>Open details</Link>
        <Link href={`${BASE}/${row.id}`} className={item}>Open full record</Link>
        {!row.archived && (
          <Link href={href(query, { id: row.id, pane: "review", drawer: undefined })} scroll={false} className={item}>Request review</Link>
        )}
      </div>
    </details>
  );
}

export function RegisterTable({ rows, query, selectedId }: { rows: Row[]; query: Query; selectedId?: string }) {
  const head = ["Obligation ID", "Title / Description", "Entity", "Jurisdiction", "Due Date", "Owner", "Status", "Actions"];
  return (
    <div className="overflow-x-auto px-2.5 scrollbar-thin" data-testid="ob-table">
      <table className="min-w-full text-[12.5px]">
        <thead>
          <tr className="bg-slate-50/80 dark:bg-slate-800/40">
            <th scope="col" className="w-9 rounded-l-lg py-2.5 pl-2.5">
              <SelectAll form={EXPORT_FORM} />
            </th>
            {head.map((h) => (
              <th
                key={h}
                scope="col"
                className={cn(
                  "whitespace-nowrap px-1.5 py-2.5 text-left text-[12.5px] font-semibold text-navy-950 dark:text-slate-300",
                  h === "Actions" && "rounded-r-lg pl-1 pr-2 text-center",
                )}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((r) => {
            const open = href(query, { id: r.id, pane: undefined, drawer: undefined });
            const selected = selectedId === r.id;
            return (
              <tr
                key={r.id}
                data-selected={selected || undefined}
                className={cn("align-middle transition-colors", selected ? "bg-blue-50/70 dark:bg-blue-500/10" : "hover:bg-slate-50/70 dark:hover:bg-slate-800/30")}
              >
                <td className="py-2.5 pl-2.5">
                  <input type="checkbox" name="ids" value={r.id} form={EXPORT_FORM} aria-label={`Select ${r.code}`}
                    className="h-4 w-4 rounded border-slate-300 accent-blue-600 dark:border-slate-600" />
                </td>
                <td className="whitespace-nowrap px-1.5 py-2.5">
                  <Link href={open} scroll={false} title={r.id} className="font-medium text-blue-600 hover:text-blue-800 hover:underline dark:text-blue-300">
                    {r.code}
                  </Link>
                </td>
                <td className="min-w-32 max-w-[9.4rem] px-1.5 py-2.5">
                  <span className={cn("line-clamp-2 leading-snug", r.untitled ? "text-slate-500 italic dark:text-slate-400" : "text-navy-950 dark:text-slate-100")} title={r.description ?? r.title}>
                    {r.title}
                  </span>
                </td>
                <td className="max-w-[6.25rem] truncate whitespace-nowrap px-1.5 py-2.5 text-navy-950 dark:text-slate-300" title={r.entityName}>{r.entityName}</td>
                <td className="whitespace-nowrap px-1.5 py-2.5 text-navy-950 dark:text-slate-300" title={r.jurisdictionName}>{r.jurisdictionCode}</td>
                <td className={cn("whitespace-nowrap px-1.5 py-2.5 tabular-nums", r.state === "overdue" ? "text-rose-700 dark:text-rose-400" : "text-navy-950 dark:text-slate-300")}>
                  {formatDate(r.dueDate.slice(0, 10))}
                </td>
                <td className="max-w-28 truncate whitespace-nowrap px-1.5 py-2.5 text-navy-950 dark:text-slate-300" title={r.owner ? `${r.ownerName} · ${r.func}` : `Function: ${r.func}`}>
                  {shortName(r.ownerName)}
                </td>
                <td className="whitespace-nowrap px-1.5 py-2.5">
                  <StateChip state={r.state} className="px-1.5 text-[11.5px]" />
                </td>
                <td className="pr-2 text-center">
                  <RowMenu row={r} query={query} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** "James Okafor, Esq." → "James Okafor"; "Lingaraj (Super Admin)" → "Lingaraj". */
export function shortName(name: string): string {
  return name.replace(/\s*\(.*?\)\s*/g, " ").replace(/,\s*(Esq\.?|Jr\.?|Sr\.?)$/i, "").replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/i, "").trim();
}

/** Five consecutive pages around the current one, plus the first and last. */
function pageList(page: number, pages: number): (number | "gap")[] {
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  const run = Array.from({ length: 5 }, (_, i) => start + i);
  const wanted = new Set([1, pages, ...run].filter((p) => p >= 1 && p <= pages));
  const sorted = [...wanted].sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push("gap");
    out.push(p);
  });
  return out;
}

const BOX = "inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 text-[13px] font-medium tabular-nums transition-colors";
const IDLE = "border-slate-200 text-navy-950 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800";
const OFF = "pointer-events-none border-slate-100 text-slate-300 dark:border-slate-800 dark:text-slate-600";

export function Pager({ query, page, size, total }: { query: Query; page: number; size: number; total: number }) {
  if (total === 0) return null;
  const pages = Math.max(1, Math.ceil(total / size));
  const from = (page - 1) * size + 1;
  const to = Math.min(total, page * size);
  const at = (p: number) => href(query, { page: String(p), id: undefined, pane: undefined });
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-[13px] text-navy-950 dark:text-slate-400">
      <p>
        Showing {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}
      </p>
      <nav aria-label="Pages" className="flex items-center gap-1.5">
        <Link href={at(page - 1)} scroll={false} aria-label="Previous page" aria-disabled={page <= 1} className={cn(BOX, page <= 1 ? OFF : IDLE)}>
          <ChevronLeft className="h-4 w-4" />
        </Link>
        {pageList(page, pages).map((p, i) =>
          p === "gap" ? (
            <span key={`g${i}`} className="px-1 text-slate-500">…</span>
          ) : (
            <Link key={p} href={at(p)} scroll={false} aria-current={p === page ? "page" : undefined}
              className={cn(BOX, p === page ? "border-navy-900 bg-navy-900 text-white dark:border-navy-500 dark:bg-navy-600" : IDLE)}>
              {p}
            </Link>
          ),
        )}
        <Link href={at(page + 1)} scroll={false} aria-label="Next page" aria-disabled={page >= pages} className={cn(BOX, page >= pages ? OFF : IDLE)}>
          <ChevronRight className="h-4 w-4" />
        </Link>
      </nav>
      <Form action={BASE} scroll={false} className="flex items-center gap-0 rounded-lg border border-slate-200 dark:border-slate-700">
        {Object.entries(query).map(([k, v]) => (k !== "size" && k !== "page" && k !== "id" && v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
        <span className="border-r border-slate-200 px-3 py-2 text-[13px] dark:border-slate-700">Rows per page</span>
        <FilterSelect name="size" aria-label="Rows per page" defaultValue={String(size)} className="w-20"
          selectClassName="border-0 hover:border-0 focus:ring-0 h-9"
          options={PAGE_SIZES.map((n) => [String(n), String(n)] as const)} />
      </Form>
    </div>
  );
}

export function entityOptions(rows: Row[], entities: Map<string, LegalEntity>): { id: string; name: string }[] {
  const ids = [...new Set(rows.map((r) => r.entityId))];
  return ids
    .map((id) => {
      const e = entities.get(id);
      return { id, name: e ? e.trading_name || e.legal_name : `${id.slice(0, 8)}…` };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function jurisdictionOptions(rows: Row[], jurisdictions: Map<string, Jurisdiction>): { id: string; code: string }[] {
  const ids = [...new Set(rows.map((r) => r.jurisdictionId))];
  return ids.map((id) => ({ id, code: jurisdictions.get(id)?.jurisdiction_code ?? `${id.slice(0, 8)}…` })).sort((a, b) => a.code.localeCompare(b.code));
}
