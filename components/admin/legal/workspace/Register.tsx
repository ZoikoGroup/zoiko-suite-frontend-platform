import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate, formatMoney } from "@/lib/format";
import type { Contract, ContractSummary } from "@/lib/api/contracts";
import type { ObligationRollupRow } from "@/lib/api/legal";
import { ContractStatusBadge } from "../ContractStatusBadge";
import { hrefFor, PAGE_SIZE, TABS, type WorkspaceParams } from "./params";
import { LiveSearchInput } from "@/components/admin/console/LiveSearchInput";

const HEAD = "px-3 py-2.5 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400";
const CELL = "px-3 py-3 text-sm text-slate-700 dark:text-slate-300";

function tabCount(key: string, s: ContractSummary | null, obligationsOpen: number | null): number | null {
  if (!s) return null;
  switch (key) {
    case "register": return s.total;
    case "draft-review": return (s.by_status.DRAFT ?? 0) + (s.by_status.REVIEW ?? 0);
    case "signatures": return s.pending_signatures;
    case "renewals": return s.renewals_due;
    case "obligations": return obligationsOpen;
    case "clause-risk": return s.with_open_deviations;
    default: return null;
  }
}

export function Tabs({ p, s, obligationsOpen }: { p: WorkspaceParams; s: ContractSummary | null; obligationsOpen: number | null }) {
  return (
    <nav aria-label="Contract views" className="flex flex-wrap gap-x-5 gap-y-1 border-b border-slate-200 px-4 dark:border-slate-800">
      {TABS.map((t) => {
        const n = tabCount(t.key, s, obligationsOpen);
        const active = t.key === p.tab;
        return (
          <Link
            key={t.key}
            href={hrefFor(p, { tab: t.key, page: 1, contract: undefined, status: undefined })}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 py-3 text-sm transition-colors",
              active ? "border-amber-500 font-medium text-slate-900 dark:text-slate-100" : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200",
            )}
          >
            {t.label}
            {n !== null && <span className="ml-1.5 text-xs tabular-nums text-slate-400">{n}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

const STATUS_OPTIONS = ["DRAFT", "REVIEW", "APPROVED", "EFFECTIVE", "TERMINATED"];

/** A plain GET form: the filters live in the URL, so a filtered view is a shareable link. */
export function Filters({ p }: { p: WorkspaceParams }) {
  const field = "h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-900";
  return (
    <form method="get" action="/admin/legal" className="flex flex-wrap items-center gap-2 px-4 py-3">
      <input type="hidden" name="tab" value={p.tab} />
      <label className="relative min-w-[16rem] flex-1">
        <span className="sr-only">Search contracts</span>
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" aria-hidden="true" />
        <LiveSearchInput name="q" defaultValue={p.q ?? ""} placeholder="Find contract or counterparty" className={cn(field, "w-full pl-8")} />
      </label>
      {p.tab === "register" && (
        <label>
          <span className="sr-only">Status</span>
          <select name="status" defaultValue={p.status ?? ""} className={field}>
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((st) => <option key={st} value={st}>{st[0] + st.slice(1).toLowerCase()}</option>)}
          </select>
        </label>
      )}
      <label>
        <span className="sr-only">Jurisdiction</span>
        <input name="jurisdiction" defaultValue={p.jurisdiction} placeholder="Jurisdiction, e.g. GB" maxLength={16} className={cn(field, "w-40")} />
      </label>
      <button type="submit" className="h-9 rounded-md bg-slate-900 px-3.5 text-sm font-medium text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900">Apply</button>
      {(p.q || p.status || p.jurisdiction) && (
        <Link href={hrefFor(p, { q: "", status: undefined, jurisdiction: "", page: 1 })} className="text-sm text-slate-500 underline-offset-4 hover:underline">Clear</Link>
      )}
    </form>
  );
}

function renewal(c: Contract): string {
  return c.effective_to ? formatDate(c.effective_to) : "Open-ended";
}

export function ContractRows({ contracts, p }: { contracts: Contract[]; p: WorkspaceParams }) {
  if (contracts.length === 0) {
    return <p className="px-4 py-10 text-center text-sm text-slate-500">No contracts match these filters.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[52rem] border-collapse text-left">
        <thead className="border-y border-slate-200 dark:border-slate-800">
          <tr>
            <th scope="col" className={HEAD}>Contract / Counterparty</th>
            <th scope="col" className={HEAD}>Entity / Jurisdiction</th>
            <th scope="col" className={HEAD}>Type</th>
            <th scope="col" className={cn(HEAD, "text-right")}>Value</th>
            <th scope="col" className={HEAD}>Renewal / End</th>
            <th scope="col" className={HEAD}>Stage</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {contracts.map((c) => {
            const selected = c.contract_id === p.contract;
            return (
              <tr key={c.contract_id} className={cn("hover:bg-slate-50 dark:hover:bg-slate-800/60", selected && "bg-amber-50/60 dark:bg-amber-500/5")}>
                <td className={CELL}>
                  <Link href={hrefFor(p, { contract: c.contract_id, itab: "overview" })} className="font-medium text-slate-900 underline-offset-4 hover:underline dark:text-slate-100">
                    {c.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-slate-400">{c.counterparty_name || c.counterparty_id}</p>
                </td>
                <td className={CELL}>
                  <span className="block max-w-[11rem] truncate font-mono text-xs" title={c.legal_entity_id}>{c.legal_entity_id}</span>
                  <span className="text-xs text-slate-400">{c.jurisdiction || "Jurisdiction not set"}</span>
                </td>
                <td className={CELL}>{c.contract_type}</td>
                <td className={cn(CELL, "text-right tabular-nums")}>{formatMoney(c.total_value, c.currency)}</td>
                <td className={cn(CELL, "whitespace-nowrap")}>{renewal(c)}</td>
                <td className={CELL}><ContractStatusBadge status={c.status} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ p, total }: { p: WorkspaceParams; total: number }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (p.page - 1) * PAGE_SIZE + 1;
  const to = Math.min(total, p.page * PAGE_SIZE);
  const btn = "inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs dark:border-slate-700";
  return (
    <div className="flex items-center justify-between px-4 py-3 text-xs text-slate-500">
      <span>Showing {from}–{to} of {total} · amounts in transaction currencies</span>
      <span className="flex items-center gap-2">
        {p.page > 1 ? <Link href={hrefFor(p, { page: p.page - 1 })} className={btn}><ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />Previous</Link> : null}
        <span className="tabular-nums">Page {p.page} of {pages}</span>
        {p.page < pages ? <Link href={hrefFor(p, { page: p.page + 1 })} className={btn}>Next<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></Link> : null}
      </span>
    </div>
  );
}

/** Per-contract obligation position, from obligation-tracking-svc's rollup. */
export function ObligationRollupTable({ rows, titles, p }: { rows: ObligationRollupRow[]; titles: Map<string, string>; p: WorkspaceParams }) {
  if (rows.length === 0) return <p className="px-4 py-10 text-center text-sm text-slate-500">No contract obligations recorded.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] border-collapse text-left">
        <thead className="border-y border-slate-200 dark:border-slate-800">
          <tr>
            <th scope="col" className={HEAD}>Contract</th>
            <th scope="col" className={cn(HEAD, "text-right")}>Open</th>
            <th scope="col" className={cn(HEAD, "text-right")}>Overdue</th>
            <th scope="col" className={HEAD}>Next due</th>
            <th scope="col" className={HEAD}>Highest open risk</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((r) => (
            <tr key={`${r.source_type}:${r.source_id}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
              <td className={CELL}>
                <Link href={hrefFor(p, { contract: r.source_id, itab: "obligations" })} className="font-medium underline-offset-4 hover:underline">
                  {titles.get(r.source_id) ?? r.source_id}
                </Link>
              </td>
              <td className={cn(CELL, "text-right tabular-nums")}>{r.open} <span className="text-slate-400">/ {r.total}</span></td>
              <td className={cn(CELL, "text-right tabular-nums", r.overdue > 0 && "font-semibold text-red-600")}>{r.overdue}</td>
              <td className={CELL}>{r.next_due_date ? formatDate(r.next_due_date) : "—"}</td>
              <td className={CELL}>{r.highest_open_risk ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
