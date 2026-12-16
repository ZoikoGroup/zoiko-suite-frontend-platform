// The register card of the mock (515px): tabs with counts (48px) and the audit
// log link, the toolbar (search, status, region, Filters), then one of four
// tables — tenant & workspaces, legal entities, access boundaries, change
// history — with 36px rows, row checkboxes for the export, and the pager.

import Link from "next/link";
import Form from "next/form";
import type { ReactNode } from "react";
import { ArrowUpRight, Building, Building2, ChevronLeft, ChevronRight, FolderKanban, Search, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import { person } from "@/lib/directory";
import {
  BASE,
  KIND_FILTERS,
  STATUS_FILTERS,
  TABS,
  filterCount,
  href,
  type BoundaryRow,
  type EntityRow,
  type EventRow,
  type Query,
  type TabKey,
  type TenantRow,
  type Tone,
} from "@/lib/tenants-console";
import { ClickRow, RowMenu, RowsPerPage } from "@/components/admin/delegations/console/client";
import { CHIP, INK, LINK, MUTED } from "@/components/admin/delegations/console/palette";
import { SelectAll } from "./client";
import { LiveSearchInput } from "@/components/admin/console/LiveSearchInput";

export const EXPORT_FORM = "te-export";

export function Chip({ tone, children, title }: { tone: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex h-[21px] max-w-full items-center truncate rounded-[5px] px-[9px] text-[10px] font-semibold", CHIP[tone])}>
      {children}
    </span>
  );
}

const TH = "h-[33px] whitespace-nowrap px-[8px] text-left text-[10px] font-semibold text-[#4e5864] dark:text-slate-400";
const TD = "px-[8px] align-middle text-[11px]";
const ROW = "h-[36px]";
const fmtTime = (v: string) => new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(v));

function Box({ id, label }: { id: string; label: string }) {
  return (
    <input
      type="checkbox"
      name="ids"
      value={id}
      form={EXPORT_FORM}
      aria-label={`Select ${label} for export`}
      className="h-[13px] w-[13px] rounded-[3px] border-slate-300 accent-[#173f6e] dark:border-slate-600"
    />
  );
}

function Head({ cols, widths, min }: { cols: string[]; widths: number[]; min: number }) {
  return (
    <>
      <colgroup>
        {widths.map((w, n) => (
          <col key={n} style={{ width: `${w}%` }} />
        ))}
      </colgroup>
      <thead className="bg-[#f3f6fb] dark:bg-slate-800/50">
        <tr className="border-b border-[#edf0f4] dark:border-slate-800" data-min={min}>
          <th scope="col" className={cn(TH, "pl-[9px] pr-0")}>
            <SelectAll form={EXPORT_FORM} />
          </th>
          {cols.map((c) => (
            <th key={c} scope="col" className={TH}>
              {c ? c : <span className="sr-only">Actions</span>}
            </th>
          ))}
        </tr>
      </thead>
    </>
  );
}

// ── tabs + toolbar ───────────────────────────────────────────────────────────

export function RegisterTabs({ query, tab, counts }: { query: Query; tab: TabKey; counts: Record<TabKey, number> }) {
  return (
    <div className="flex h-[49px] items-end justify-between gap-4 border-b border-[#edf0f4] px-[18px] dark:border-slate-800">
      <nav aria-label="Register views" className="flex h-full items-end gap-[23px] overflow-x-auto">
        {TABS.map((t) => {
          const on = t.key === tab;
          return (
            <Link
              key={t.key}
              href={href({ rows: query.rows }, { tab: t.key })}
              scroll={false}
              aria-current={on ? "page" : undefined}
              data-testid={`te-tab-${t.key}`}
              className={cn(
                "relative flex h-full shrink-0 items-center whitespace-nowrap text-[11.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1b4b7a]/40",
                on ? "font-semibold text-[#0d1f3c] dark:text-white" : "font-medium text-[#7d8591] hover:text-[#0d1f3c] dark:text-slate-400 dark:hover:text-slate-100",
              )}
            >
              {t.label} ({counts[t.key].toLocaleString()})
              {on && <span className="absolute inset-x-0 bottom-[1px] h-[3px] rounded-full bg-[#c69751]" />}
            </Link>
          );
        })}
      </nav>
      <Link href="/admin/audit-events" className={cn("mb-[15px] hidden shrink-0 items-center gap-[3px] text-[11px] font-semibold @min-[48rem]:inline-flex", LINK)}>
        View organization audit log <ArrowUpRight className="h-[12px] w-[12px]" aria-hidden />
      </Link>
    </div>
  );
}

const PLACEHOLDER: Record<TabKey, string> = {
  tenants: "Search tenants, IDs, workspaces or regions…",
  entities: "Search entities, codes, registry numbers or jurisdictions…",
  boundaries: "Search boundary policies or regions…",
  history: "Search changes, records or notes…",
};

export function Toolbar({ query, tab, regions }: { query: Query; tab: TabKey; regions: [string, string][] }) {
  const keep = (omit: string[]) =>
    Object.entries({ tab: tab === "tenants" ? undefined : tab, q: query.q, status: query.status, region: query.region, kind: query.kind, rows: query.rows }).filter(
      ([k, v]) => v && !omit.includes(k),
    ) as [string, string][];
  const extra = filterCount(query);
  const kinds = KIND_FILTERS[tab];
  const select = "h-[35px] rounded-[7px] border-[#e3e8ef] pl-[9px] pr-[22px] text-[10.5px] font-normal";
  return (
    <div className="flex flex-col gap-[8px] px-[15px] pb-[12px] pt-[14px] @min-[64rem]:flex-row @min-[64rem]:items-center">
      <Form action={BASE} scroll={false} role="search" className="relative min-w-0 flex-1">
        {keep(["q"]).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <Search aria-hidden className="pointer-events-none absolute left-[13px] top-1/2 h-[14px] w-[14px] -translate-y-1/2 text-[#8a93a0]" />
        <LiveSearchInput
          name="q"
          defaultValue={query.q ?? ""}
          aria-label="Search the register"
          placeholder={PLACEHOLDER[tab]}
          data-testid="te-search"
          className="h-[35px] w-full rounded-[7px] border border-[#e3e8ef] bg-white pl-[35px] pr-3 text-[11px] text-[#0d1f3c] outline-none placeholder:text-[#8a93a0] focus:border-[#1b4b7a] focus:ring-2 focus:ring-[#1b4b7a]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
      </Form>
      <Form action={BASE} scroll={false} key={`${tab}|${query.status}|${query.region}|${query.kind}`} className="flex flex-wrap items-center gap-[8px]">
        {keep(["status", "region", "kind"]).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <FilterSelect name="status" aria-label="Status" defaultValue={query.status ?? ""} options={STATUS_FILTERS[tab]} className="w-[90px]" selectClassName={select} />
        {tab !== "history" && <FilterSelect name="region" aria-label="Region" defaultValue={query.region ?? ""} options={regions} className="w-[87px]" selectClassName={select} />}
        <details className="relative">
          <summary
            data-testid="te-filters"
            className="flex h-[35px] min-w-[68px] cursor-pointer list-none items-center justify-center gap-[7px] rounded-[7px] border border-[#e3e8ef] bg-white px-[8px] text-[10.5px] text-[#1d2a40] hover:bg-[#f6f8fb] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 [&::-webkit-details-marker]:hidden"
          >
            <SlidersHorizontal className="h-[13px] w-[13px]" aria-hidden /> Filters
            {extra > 0 && <span className="rounded-full bg-[#1b4b7a] px-[6px] text-[10px] font-semibold leading-[16px] text-white">{extra}</span>}
          </summary>
          <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[250px] space-y-3 rounded-xl border border-slate-200 bg-white p-3 text-[12px] shadow-xl dark:border-slate-700 dark:bg-slate-900">
            {kinds.options.length > 1 ? (
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-200">{kinds.label}</span>
                <FilterSelect name="kind" defaultValue={query.kind ?? ""} options={kinds.options} className="w-full" selectClassName="h-[32px] text-[12px] font-normal" />
              </label>
            ) : (
              <p className={MUTED}>No more filters for this view.</p>
            )}
            <div className="flex items-center justify-between">
              <Link href={href({ tab: query.tab, rows: query.rows })} scroll={false} className={cn("text-[12px] font-medium", LINK)}>
                Clear all
              </Link>
              <button type="submit" className="h-[30px] rounded-[6px] bg-[#0d1f3c] px-3 text-[12px] font-medium text-white hover:bg-[#1b2f52] dark:bg-blue-600">
                Apply
              </button>
            </div>
          </div>
        </details>
      </Form>
    </div>
  );
}

// ── tenants & workspaces ─────────────────────────────────────────────────────

export function TenantTable({ rows, query, selected, empty }: { rows: TenantRow[]; query: Query; selected?: string; empty: ReactNode }) {
  return (
    <div className="min-h-0 overflow-x-auto px-[15px]">
      <table className="w-full min-w-[860px] table-fixed border-collapse">
        <Head cols={["Tenant ID", "Tenant / workspace", "Environment", "Primary region", "Entities", "Users", "Status", ""]} widths={[2.15, 9.34, 29.08, 16.16, 13.73, 6.55, 5.12, 13.64, 4.23]} min={860} />
        <tbody>
          {rows.map((r) => {
            const open = href(query, { id: r.key, pane: undefined });
            const Icon = r.kind === "tenant" ? Building2 : FolderKanban;
            return (
              <ClickRow key={r.key} href={open} selected={r.key === selected} testId="te-row" className={ROW}>
                <td className={cn(TD, "pl-[9px] pr-0")}>
                  <Box id={r.key} label={r.ref} />
                </td>
                <td className={TD}>
                  <Link href={open} scroll={false} title={r.id} className={cn("block truncate font-semibold", LINK)}>
                    {r.ref}
                  </Link>
                </td>
                <td className={TD}>
                  <span className="flex min-w-0 items-center gap-[9px]">
                    <span className="flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-[4px] border border-[#dfe5ee] bg-[#f7f9fc] text-[#1b4b7a] dark:border-slate-700 dark:bg-slate-800 dark:text-blue-300">
                      <Icon className="h-[10px] w-[10px]" aria-hidden />
                    </span>
                    <span className={cn("truncate font-semibold", INK)} title={`${r.name} · ${r.sub}`}>
                      {r.name}
                      <span className={cn("ml-[6px] font-normal", MUTED)}>{r.sub}</span>
                    </span>
                  </span>
                </td>
                <td className={cn(TD, "truncate", MUTED)}>{r.env}</td>
                <td className={cn(TD, "truncate text-[#2b3445] dark:text-slate-200")}>{r.region ? r.region.name : <span className="text-[#b07a22] dark:text-amber-300">Not set</span>}</td>
                <td className={cn(TD, "tabular-nums", INK)}>{r.entities}</td>
                <td className={cn(TD, "tabular-nums", INK)} title={r.kind === "workspace" ? "People belong to the tenant, not to a workspace." : undefined}>
                  {r.users === null ? <span className={MUTED}>—</span> : `${r.users}${r.usersMore ? "+" : ""}`}
                </td>
                <td className={TD}>
                  <Chip tone={r.status.tone} title={r.status.hint}>
                    {r.status.label}
                  </Chip>
                </td>
                <td className={cn(TD, "text-right")}>
                  <RowMenu label={r.ref} detailHref={open} historyHref={r.kind === "tenant" ? href(query, { id: r.key, pane: "history" }) : undefined} copyValue={r.id} />
                </td>
              </ClickRow>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && empty}
    </div>
  );
}

// ── legal entities ───────────────────────────────────────────────────────────

export function EntityTable({ rows, query, selected, empty }: { rows: EntityRow[]; query: Query; selected?: string; empty: ReactNode }) {
  return (
    <div className="min-h-0 overflow-x-auto px-[15px]">
      <table className="w-full min-w-[900px] table-fixed border-collapse">
        <Head cols={["Entity ID", "Legal entity", "Type", "Primary jurisdiction", "Region", "Parent", "Status", ""]} widths={[2.15, 9.34, 25.5, 9.5, 14.5, 12.5, 12, 10.28, 4.23]} min={900} />
        <tbody>
          {rows.map((r) => {
            const open = href(query, { id: r.key, pane: undefined });
            return (
              <ClickRow key={r.key} href={open} selected={r.key === selected} testId="te-row" className={ROW}>
                <td className={cn(TD, "pl-[9px] pr-0")}>
                  <Box id={r.key} label={r.ref} />
                </td>
                <td className={TD}>
                  <Link href={open} scroll={false} title={r.id} className={cn("block truncate font-semibold", LINK)}>
                    {r.ref}
                  </Link>
                </td>
                <td className={TD}>
                  <span className="flex min-w-0 items-center gap-[9px]">
                    <span className="flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-[4px] border border-[#dfe5ee] bg-[#f7f9fc] text-[#1b4b7a] dark:border-slate-700 dark:bg-slate-800 dark:text-blue-300">
                      <Building className="h-[10px] w-[10px]" aria-hidden />
                    </span>
                    <span className={cn("truncate font-semibold", INK)} title={`${r.name} · ${r.sub}`}>
                      {r.name}
                      {r.entity.trading_name && r.entity.trading_name !== r.name ? <span className={cn("ml-[6px] font-normal", MUTED)}>{r.entity.trading_name}</span> : null}
                    </span>
                  </span>
                </td>
                <td className={cn(TD, "truncate", MUTED)}>{r.type}</td>
                <td className={cn(TD, "truncate text-[#2b3445] dark:text-slate-200")} title={r.jurisdiction?.name}>
                  {r.jurisdiction ? (
                    <>
                      <span className="font-semibold">{r.jurisdiction.code}</span>
                      <span className={cn("ml-[5px]", MUTED)}>{r.jurisdiction.name}</span>
                    </>
                  ) : (
                    <span className={MUTED}>{r.entity.primary_jurisdiction_id.slice(0, 8)}…</span>
                  )}
                </td>
                <td className={cn(TD, "truncate text-[#2b3445] dark:text-slate-200")}>{r.region ? r.region.name : <span className="text-[#b07a22] dark:text-amber-300">Not set</span>}</td>
                <td className={cn(TD, "truncate")}>
                  {r.parent ? (
                    <Link href={href(query, { id: r.parent.key, pane: undefined })} scroll={false} className={LINK}>
                      {r.parent.name}
                    </Link>
                  ) : (
                    <span className={MUTED}>—</span>
                  )}
                </td>
                <td className={TD}>
                  <Chip tone={r.status.tone} title={r.review.length ? r.review.join(" ") : r.status.hint}>
                    {r.status.label}
                  </Chip>
                </td>
                <td className={cn(TD, "text-right")}>
                  <RowMenu label={r.ref} detailHref={open} copyValue={r.id} />
                </td>
              </ClickRow>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && empty}
    </div>
  );
}

// ── access boundaries ────────────────────────────────────────────────────────

export function BoundaryTable({ rows, query, selected, empty }: { rows: BoundaryRow[]; query: Query; selected?: string; empty: ReactNode }) {
  return (
    <div className="min-h-0 overflow-x-auto px-[15px]">
      <table className="w-full min-w-[860px] table-fixed border-collapse">
        <Head cols={["Policy code", "Boundary", "Data rule", "Region", "Entities", "If a request breaks it", "Status", ""]} widths={[2.15, 11, 24.5, 12.5, 14, 7, 15, 9.62, 4.23]} min={860} />
        <tbody>
          {rows.map((r) => {
            const open = href(query, { id: r.key, pane: undefined });
            return (
              <ClickRow key={r.key} href={open} selected={r.key === selected} testId="te-row" className={ROW}>
                <td className={cn(TD, "pl-[9px] pr-0")}>
                  <Box id={r.key} label={r.ref} />
                </td>
                <td className={TD}>
                  <Link href={open} scroll={false} title={r.id} className={cn("block truncate font-mono text-[10.5px] font-semibold", LINK)}>
                    {r.ref}
                  </Link>
                </td>
                <td className={TD}>
                  <span className="flex min-w-0 items-center gap-[9px]">
                    <span className="flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-[4px] border border-[#dfe5ee] bg-[#f7f9fc] text-[#1b4b7a] dark:border-slate-700 dark:bg-slate-800 dark:text-blue-300">
                      <ShieldCheck className="h-[10px] w-[10px]" aria-hidden />
                    </span>
                    <span className={cn("truncate font-semibold", INK)}>
                      {r.name}
                      {r.isDefault ? <span className={cn("ml-[6px] font-normal", MUTED)}>Tenant default</span> : null}
                    </span>
                  </span>
                </td>
                <td className={cn(TD, "truncate", MUTED)}>{r.mode}</td>
                <td className={cn(TD, "truncate text-[#2b3445] dark:text-slate-200")}>{r.region ? r.region.name : <span className="text-[#b07a22] dark:text-amber-300">Not set</span>}</td>
                <td className={cn(TD, "tabular-nums", INK)}>{r.entities.length}</td>
                <td className={cn(TD, "truncate", MUTED)}>{r.conflict}</td>
                <td className={TD}>
                  <Chip tone={r.status.tone} title={r.status.hint}>
                    {r.status.label}
                  </Chip>
                </td>
                <td className={cn(TD, "text-right")}>
                  <RowMenu label={r.ref} detailHref={open} copyValue={r.id} />
                </td>
              </ClickRow>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && empty}
    </div>
  );
}

// ── change history ───────────────────────────────────────────────────────────

export function HistoryTable({ rows, query, empty }: { rows: EventRow[]; query: Query; empty: ReactNode }) {
  return (
    <div className="min-h-0 overflow-x-auto px-[15px]">
      <table className="w-full min-w-[900px] table-fixed border-collapse">
        <Head cols={["When", "Change", "Record", "By", "Detail", "Status"]} widths={[2.15, 14.5, 17.5, 17, 12, 25.85, 11]} min={900} />
        <tbody>
          {rows.map((r) => {
            const open = r.subject?.key ? href(query, { tab: r.subject.key.startsWith("t:") ? "tenants" : "entities", id: r.subject.key, pane: r.subject.key.startsWith("t:") ? "history" : undefined, status: undefined, kind: undefined, q: undefined, page: undefined }) : null;
            const by = r.actor ? person(r.actor) : null;
            const cells = (
              <>
                <td className={cn(TD, "pl-[9px] pr-0")}>
                  <Box id={r.key} label={r.label} />
                </td>
                <td className={cn(TD, "whitespace-nowrap tabular-nums text-[#3c4655] dark:text-slate-300")}>{fmtTime(r.at)}</td>
                <td className={cn(TD, "truncate font-semibold", INK)}>{r.label}</td>
                <td className={cn(TD, "truncate")}>
                  {r.subject ? (
                    open ? (
                      <Link href={open} scroll={false} className={LINK}>
                        {r.subject.name}
                      </Link>
                    ) : (
                      r.subject.name
                    )
                  ) : (
                    <span className={MUTED}>—</span>
                  )}
                </td>
                <td className={cn(TD, "truncate")} title={by?.principalId}>
                  {by ? by.name : <span className={MUTED}>System</span>}
                </td>
                <td className={cn(TD, "truncate", MUTED)} title={r.detail}>
                  {r.detail || "—"}
                </td>
                <td className={TD}>
                  <Chip tone={r.status.tone} title={r.status.hint}>
                    {r.status.label}
                  </Chip>
                </td>
              </>
            );
            return open ? (
              <ClickRow key={r.key} href={open} testId="te-row" className={ROW}>
                {cells}
              </ClickRow>
            ) : (
              <tr key={r.key} data-testid="te-row" className={cn(ROW, "border-b border-[#edf0f4] dark:border-slate-800")}>
                {cells}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && empty}
    </div>
  );
}



// ── pager (46px: "Showing …", page numbers, rows per page) ───────────────────

export type PagerModel = {
  from: number;
  to: number;
  total: number;
  noun: string;
  page: number;
  pages: { n: number | "gap"; href?: string }[];
  prevHref: string | null;
  nextHref: string | null;
  size: number;
  sizes: { n: number; href: string }[];
};

const PAGE_BTN = "inline-flex h-[26px] min-w-[25px] items-center justify-center rounded-[5px] border px-[7px] text-[10.5px] tabular-nums";

export function Pager({ m }: { m: PagerModel }) {
  const idle = "border-[#e3e8ef] bg-white text-[#3c4655] hover:bg-[#f6f8fb] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300";
  const off = "border-[#eef1f5] text-[#c2c8d0] dark:border-slate-800 dark:text-slate-600";
  return (
    <div className="grid h-[46px] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 px-[22px]">
      <p className={cn("truncate text-[10.5px]", MUTED)} data-testid="te-showing">
        Showing {m.from.toLocaleString()}–{m.to.toLocaleString()} of {m.total.toLocaleString()} {m.noun}
      </p>
      <nav aria-label="Pages" className="flex items-center gap-[5px]">
        {m.prevHref ? (
          <Link href={m.prevHref} scroll={false} aria-label="Previous page" className={cn(PAGE_BTN, idle)}>
            <ChevronLeft className="h-3 w-3" />
          </Link>
        ) : (
          <span aria-hidden className={cn(PAGE_BTN, off)}>
            <ChevronLeft className="h-3 w-3" />
          </span>
        )}
        {m.pages.map((p, i) =>
          p.n === "gap" ? (
            <span key={`g${i}`} className={cn(PAGE_BTN, "border-transparent text-[#727b87]")}>
              …
            </span>
          ) : p.n === m.page ? (
            <span key={p.n} aria-current="page" className={cn(PAGE_BTN, "border-[#173f6e] bg-[#173f6e] font-semibold text-white dark:border-blue-500 dark:bg-blue-600")}>
              {p.n}
            </span>
          ) : (
            <Link key={p.n} href={p.href!} scroll={false} className={cn(PAGE_BTN, idle)}>
              {p.n}
            </Link>
          ),
        )}
        {m.nextHref ? (
          <Link href={m.nextHref} scroll={false} aria-label="Next page" className={cn(PAGE_BTN, idle)}>
            <ChevronRight className="h-3 w-3" />
          </Link>
        ) : (
          <span aria-hidden className={cn(PAGE_BTN, off)}>
            <ChevronRight className="h-3 w-3" />
          </span>
        )}
      </nav>
      <div className="flex justify-end">
        <RowsPerPage value={m.size} options={m.sizes} />
      </div>
    </div>
  );
}
