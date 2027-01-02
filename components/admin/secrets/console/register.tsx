// The register card of the Secret Vault mock: tabs with counts (55px), the
// toolbar (search, environment, type, Filters), the secrets table (54px rows)
// or the access-requests table, and the pager. Values are never shown: every
// row is a name, dates and counts.

import Link from "next/link";
import Form from "next/form";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, KeyRound, Search, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { person, principalLabel } from "@/lib/directory";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import { RowMenu, RowsPerPage } from "@/components/admin/delegations/console/client";
import { CHIP, INK, LINK, MUTED } from "@/components/admin/delegations/console/palette";
import { SECRET_CLASSES } from "@/lib/api/secret-vault";
import {
  AUDIT_EVENTS,
  AUDIT_PERIODS,
  BASE,
  ENVIRONMENTS,
  SCOPE_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  TABS,
  envLabel,
  envOf,
  filterCount,
  href,
  isLive,
  typeLabel,
  periodOf,
  type AuditRow,
  type Query,
  type Request,
  type Secret,
  type TabKey,
  type Tone,
} from "@/lib/secret-vault-console";
import { EndLeaseButton } from "./actions-client";
import { LiveSearchInput } from "@/components/admin/console/LiveSearchInput";

export function Chip({ tone, children, title }: { tone: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex h-[24px] max-w-full items-center truncate rounded-[6px] px-[9px] text-[11px] font-semibold", CHIP[tone])}>
      {children}
    </span>
  );
}

const TH = "sticky top-0 z-[1] h-[44px] whitespace-nowrap bg-[#f3f6fb] px-[8px] text-left text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#4e5864] dark:bg-slate-800 dark:text-slate-400";
const TD = "px-[8px] align-middle text-[12px]";
export const fmtDate = (v: string) => new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(v));
export const fmtTime = (v: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(v)) + " UTC";
const fmtClock = (v: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(v)) + " UTC";

// ── tabs + toolbar ───────────────────────────────────────────────────────────

export function RegisterTabs({ query, tab, counts }: { query: Query; tab: TabKey; counts: Record<TabKey, number> }) {
  return (
    <nav aria-label="Register views" className="flex h-[55px] items-end gap-[24px] overflow-x-auto border-b border-[#edf0f4] px-[14px] dark:border-slate-800">
      {TABS.map((t) => {
        const on = t.key === tab;
        return (
          <Link
            key={t.key}
            href={href({ rows: query.rows }, { tab: t.key })}
            scroll={false}
            aria-current={on ? "page" : undefined}
            data-testid={`sv-tab-${t.key}`}
            className={cn(
              "relative flex h-full shrink-0 items-center whitespace-nowrap px-[10px] text-[12.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1b4b7a]/40",
              on ? "font-semibold text-[#173f6e] dark:text-white" : "font-medium text-[#5b6472] hover:text-[#0d1f3c] dark:text-slate-400 dark:hover:text-slate-100",
            )}
          >
            {t.label} ({counts[t.key].toLocaleString()})
            {on && <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-full bg-[#173f6e] dark:bg-blue-400" />}
          </Link>
        );
      })}
    </nav>
  );
}

export function Toolbar({ query, tab }: { query: Query; tab: TabKey }) {
  const keep = (omit: string[]) =>
    Object.entries({ tab: tab === "all" ? undefined : tab, q: query.q, env: query.env, type: query.type, scope: query.scope, outcome: query.outcome, ev: query.ev, days: query.days, rows: query.rows }).filter(
      ([k, v]) => v && !omit.includes(k),
    ) as [string, string][];
  const extra = filterCount(query);
  const select = "h-[44px] rounded-[8px] border-[#e3e8ef] pl-[14px] pr-[30px] text-[12px] font-normal";
  const envs: [string, string][] = [["", "All environments"], ...ENVIRONMENTS.map((e) => [e.key, e.label] as [string, string]), ["none", "Not named in path"]];
  const types: [string, string][] = [["", "All types"], ...SECRET_CLASSES.map((c) => [c, typeLabel(c)] as [string, string])];
  return (
    <div className="flex flex-col gap-[10px] px-[14px] pb-[14px] pt-[14px] @min-[64rem]:flex-row @min-[64rem]:items-center">
      <Form action={BASE} scroll={false} role="search" className="relative min-w-0 flex-1">
        {keep(["q"]).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <Search aria-hidden className="pointer-events-none absolute left-[15px] top-1/2 h-[14px] w-[14px] -translate-y-1/2 text-[#8a93a0]" />
        <LiveSearchInput
          name="q"
          defaultValue={query.q ?? ""}
          aria-label="Search the register"
          placeholder={
            tab === "requests"
              ? "Search secret path, who asked, lease ID or reason…"
              : tab === "audit"
                ? "Search secret path, who, lease ID or what happened…"
                : "Search path, reference, type, owner or workload…"
          }
          data-testid="sv-search"
          className="h-[44px] w-full rounded-[8px] border border-[#e3e8ef] bg-white pl-[38px] pr-3 text-[12.5px] text-[#0d1f3c] outline-none placeholder:text-[#8a93a0] focus:border-[#1b4b7a] focus:ring-2 focus:ring-[#1b4b7a]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
      </Form>
      <Form action={BASE} scroll={false} key={`${tab}|${query.env}|${query.type}|${query.scope}|${query.outcome}|${query.ev}|${query.days}`} className="flex flex-wrap items-center gap-[10px]">
        {keep(tab === "audit" ? ["env", "type", "ev", "days"] : ["env", "type", "scope", "outcome"]).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        {tab === "audit" ? (
          <>
            <FilterSelect name="ev" aria-label="What happened" defaultValue={query.ev ?? ""} options={[["", "All events"], ...AUDIT_EVENTS.map((e) => [e.key, e.label] as [string, string])]} className="w-[170px]" selectClassName={select} data-testid="sv-audit-event" />
            <FilterSelect name="days" aria-label="Period" defaultValue={String(periodOf(query))} options={AUDIT_PERIODS.map((d) => [String(d), `Last ${d} days`] as [string, string])} className="w-[140px]" selectClassName={select} data-testid="sv-audit-period" />
          </>
        ) : (
          <FilterSelect name="env" aria-label="Environment" defaultValue={query.env ?? ""} options={envs} className="w-[150px]" selectClassName={select} />
        )}
        <FilterSelect name="type" aria-label="Secret type" defaultValue={query.type ?? ""} options={types} className="w-[150px]" selectClassName={select} />
        <details className="relative">
          <summary
            data-testid="sv-filters"
            className="flex h-[44px] min-w-[92px] cursor-pointer list-none items-center justify-center gap-[8px] rounded-[8px] border border-[#e3e8ef] bg-white px-[12px] text-[12px] font-semibold text-[#1d2a40] hover:bg-[#f6f8fb] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 [&::-webkit-details-marker]:hidden"
          >
            <SlidersHorizontal className="h-[14px] w-[14px]" aria-hidden /> Filters
            {extra > 0 && <span className="rounded-full bg-[#1b4b7a] px-[6px] text-[10px] font-semibold leading-[16px] text-white">{extra}</span>}
          </summary>
          <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[260px] space-y-3 rounded-xl border border-slate-200 bg-white p-3 text-[12px] shadow-xl dark:border-slate-700 dark:bg-slate-900">
            {tab === "audit" ? (
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-200">Environment</span>
                <FilterSelect name="env" defaultValue={query.env ?? ""} options={envs} className="w-full" selectClassName="h-[32px] text-[12px] font-normal" />
              </label>
            ) : tab === "requests" ? (
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-200">Outcome</span>
                <FilterSelect name="outcome" defaultValue={query.outcome ?? ""} options={[["", "Granted and refused"], ["granted", "Granted"], ["refused", "Refused"]]} className="w-full" selectClassName="h-[32px] text-[12px] font-normal" />
              </label>
            ) : (
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-200">Applies to</span>
                <FilterSelect
                  name="scope"
                  defaultValue={query.scope ?? ""}
                  options={[["", "Any scope"], ["tenant", SCOPE_LABEL.tenant], ["global", SCOPE_LABEL.global], ["entity", SCOPE_LABEL.entity]]}
                  className="w-full"
                  selectClassName="h-[32px] text-[12px] font-normal"
                />
              </label>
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
          {cols.map((c, i) => (
            <th key={i} scope="col" className={cn(TH, i === 0 && "pl-[10px]")}>
              {c ? c : <span className="sr-only">Actions</span>}
            </th>
          ))}
        </tr>
      </thead>
    </>
  );
}

/** A register row. It opens nothing itself: a secret's details open only from the
 *  row's "…" menu, so clicking around the table never changes the layout. */
function Row({ selected, testId, children }: { selected?: boolean; testId: string; children: ReactNode }) {
  return (
    <tr
      data-testid={testId}
      aria-selected={selected || undefined}
      className={cn("h-[54px] border-b border-[#edf0f4] dark:border-slate-800", selected ? "bg-[#eef5fc] dark:bg-blue-500/10" : "hover:bg-[#f7f9fc] dark:hover:bg-slate-800/50")}
    >
      {children}
    </tr>
  );
}

// ── secrets ──────────────────────────────────────────────────────────────────

export function SecretTable({ rows, query, selected, empty }: { rows: Secret[]; query: Query; selected?: string; empty: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto px-[14px]">
      <table className="w-full min-w-[1040px] table-fixed border-collapse">
        <Head cols={["Secret path / ID", "Type", "Scope / environment", "Set up by", "Who can use it", "Last rotated", "Next due", "Health", ""]} widths={[25, 11, 11.5, 11, 10, 9.5, 9, 8.5, 4.5]} min={1040} />
        <tbody>
          {rows.map((s) => {
            const owner = person(s.owner);
            return (
              <Row key={s.id} selected={s.id === selected} testId="sv-row">
                <td className={cn(TD, "pl-[10px]")}>
                  <span className={cn("block truncate text-[12.5px] font-semibold", INK)} title={s.path}>
                    {s.path}
                  </span>
                  <span className={cn("block truncate text-[11px]", MUTED)}>{s.ref} · value never shown</span>
                </td>
                <td className={cn(TD, "truncate text-[#2b3445] dark:text-slate-200")} title={s.cls}>
                  {s.type}
                </td>
                <td className={TD}>
                  <span className={cn("block truncate font-semibold", INK)}>{SCOPE_LABEL[s.scope]}</span>
                  <span className={cn("block truncate text-[11px]", MUTED)}>{envLabel(s.env)}</span>
                </td>
                <td className={cn(TD, "truncate text-[#2b3445] dark:text-slate-200")} title={owner.known ? `${owner.name} · ${owner.title}` : s.owner}>
                  {principalLabel(s.owner)}
                </td>
                <td className={TD}>
                  {s.workloads.length ? (
                    <Chip tone="blue" title={s.workloads.map(principalLabel).join(", ")}>
                      {s.workloads.length} {s.workloads.length === 1 ? "workload" : "workloads"}
                    </Chip>
                  ) : (
                    <Chip tone="slate" title="The allow list is empty, so every request is refused.">
                      Nobody
                    </Chip>
                  )}
                </td>
                <td className={cn(TD, "whitespace-nowrap text-[#2b3445] dark:text-slate-200")} title={s.lastRotated ? undefined : `No rotation recorded. Counted from when the current rule took effect (${fmtDate(s.activeSince)}).`}>
                  {s.lastRotated ? fmtDate(s.lastRotated) : <span className={MUTED}>Never</span>}
                </td>
                <td
                  className={cn(TD, "whitespace-nowrap", s.status === "overdue" ? "font-semibold text-[#c23b50] dark:text-rose-300" : "text-[#2b3445] dark:text-slate-200")}
                  title={`Rotation target for a ${s.type.toLowerCase()}: every ${s.targetDays} days`}
                >
                  {fmtDate(s.nextDue)}
                </td>
                <td className={TD}>
                  <Chip tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Chip>
                </td>
                <td className={cn(TD, "text-right")}>
                  <RowMenu label={s.path} detailHref={href(query, { id: s.id, pane: undefined })} historyHref={href(query, { id: s.id, pane: "audit" })} copyValue={s.path} />
                </td>
              </Row>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && empty}
    </div>
  );
}

// ── access requests ──────────────────────────────────────────────────────────

export function RequestTable({ rows, query, selected, now, empty }: { rows: Request[]; query: Query; selected?: string; now: number; empty: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto px-[14px]">
      <table className="w-full min-w-[1000px] table-fixed border-collapse">
        <Head cols={["When", "Secret", "Requested by", "Outcome", "Lease", "What the vault said", ""]} widths={[13, 26, 14, 10, 15, 17.5, 4.5]} min={1000} />
        <tbody>
          {rows.map((r) => {
            const who = principalLabel(r.who);
            const env = envOf(r.path);
            const lease = r.lease;
            const live = lease ? isLive(lease, now) : false;
            const cells = (
              <>
                <td className={cn(TD, "whitespace-nowrap pl-[10px] text-[#2b3445] dark:text-slate-200")}>{fmtTime(r.at)}</td>
                <td className={TD}>
                  <span className={cn("flex items-center gap-[6px] truncate text-[12.5px] font-semibold", INK)} title={r.path}>
                    <KeyRound className="h-[13px] w-[13px] shrink-0 opacity-70" aria-hidden />
                    <span className="truncate">{r.path}</span>
                  </span>
                  <span className={cn("block truncate text-[11px]", MUTED)}>
                    {typeLabel(r.cls)} · {envLabel(env)}
                  </span>
                </td>
                <td className={cn(TD, "truncate text-[#2b3445] dark:text-slate-200")} title={r.who}>
                  {who}
                </td>
                <td className={TD}>
                  <Chip tone={r.outcome === "granted" ? "green" : "red"}>{r.outcome === "granted" ? "Granted" : "Refused"}</Chip>
                </td>
                <td className={cn(TD, "whitespace-nowrap")}>
                  {!lease ? (
                    <span className={MUTED}>{r.outcome === "granted" ? "Not in recent leases" : "—"}</span>
                  ) : live ? (
                    <span className="inline-flex items-center gap-[8px]">
                      <span className="text-[#1c8250] dark:text-emerald-300" title={`Ends ${fmtTime(lease.expires_at)}`}>
                        Live · ends {fmtClock(lease.expires_at)}
                      </span>
                      <EndLeaseButton leaseId={lease.lease_id} path={r.path} />
                    </span>
                  ) : (
                    <span className={MUTED}>{lease.status === "REVOKED" ? "Ended early" : "Expired"}</span>
                  )}
                </td>
                <td className={cn(TD, "truncate", MUTED)} title={r.detail}>
                  {r.detail || "—"}
                </td>
                <td className={cn(TD, "text-right")}>
                  {r.secretId && <RowMenu label={r.path} detailHref={href(query, { id: r.secretId, pane: "access" })} historyHref={href(query, { id: r.secretId, pane: "audit" })} copyValue={r.path} />}
                </td>
              </>
            );
            return (
              <Row key={r.key} selected={!!r.secretId && r.secretId === selected} testId="sv-request">
                {cells}
              </Row>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && empty}
    </div>
  );
}

// ── audit log ────────────────────────────────────────────────────────────────

export function AuditTable({ rows, query, selected, empty }: { rows: AuditRow[]; query: Query; selected?: string; empty: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto px-[14px]">
      <table className="w-full min-w-[1000px] table-fixed border-collapse">
        <Head cols={["When", "What happened", "Secret", "Who", "Lease", "Detail", ""]} widths={[13, 12, 26, 16, 11, 17.5, 4.5]} min={1000} />
        <tbody>
          {rows.map((r) => {
            const cells = (
              <>
                <td className={cn(TD, "whitespace-nowrap pl-[10px] text-[#2b3445] dark:text-slate-200")}>{fmtTime(r.at)}</td>
                <td className={TD}>
                  <Chip tone={r.tone}>{r.label}</Chip>
                </td>
                <td className={TD}>
                  <span className={cn("flex items-center gap-[6px] truncate text-[12.5px] font-semibold", INK)} title={r.path}>
                    <KeyRound className="h-[13px] w-[13px] shrink-0 opacity-70" aria-hidden />
                    <span className="truncate">{r.path}</span>
                  </span>
                  <span className={cn("block truncate text-[11px]", MUTED)}>
                    {/* A "Requested" entry is written before the vault knows the secret's type. */}
                    {[r.cls ? typeLabel(r.cls) : null, envLabel(envOf(r.path))].filter(Boolean).join(" · ")}
                  </span>
                </td>
                <td className={TD} title={r.actor ? `${r.who} (done by ${r.actor})` : r.who}>
                  <span className="block truncate text-[#2b3445] dark:text-slate-200">{principalLabel(r.who)}</span>
                  {r.actor && <span className={cn("block truncate text-[11px]", MUTED)}>by {principalLabel(r.actor)}</span>}
                </td>
                <td className={cn(TD, "truncate font-mono text-[11px]", MUTED)} title={r.leaseId ?? undefined}>
                  {r.leaseId ? `${r.leaseId.slice(0, 8)}…` : "—"}
                </td>
                <td className={cn(TD, "truncate", MUTED)} title={r.detail}>
                  {r.detail || "—"}
                </td>
                <td className={cn(TD, "text-right")}>
                  {r.secretId && <RowMenu label={r.path} detailHref={href(query, { id: r.secretId, pane: undefined })} historyHref={href(query, { id: r.secretId, pane: "audit" })} copyValue={r.path} />}
                </td>
              </>
            );
            return (
              <Row key={r.key} selected={!!r.secretId && r.secretId === selected} testId="sv-audit-row">
                {cells}
              </Row>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && empty}
    </div>
  );
}

// ── pager ────────────────────────────────────────────────────────────────────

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

const PAGE_BTN = "inline-flex h-[32px] min-w-[32px] items-center justify-center rounded-[7px] border px-[8px] text-[12px] tabular-nums";

export function Pager({ m }: { m: PagerModel }) {
  const idle = "border-[#e3e8ef] bg-white text-[#3c4655] hover:bg-[#f6f8fb] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300";
  const off = "border-[#eef1f5] text-[#c2c8d0] dark:border-slate-800 dark:text-slate-600";
  return (
    <div className="grid h-[60px] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 px-[16px]">
      <p className={cn("truncate text-[12px]", MUTED)} data-testid="sv-showing">
        Showing {m.from.toLocaleString()}–{m.to.toLocaleString()} of {m.total.toLocaleString()} {m.noun}
      </p>
      <nav aria-label="Pages" className="flex items-center gap-[6px]">
        {m.prevHref ? (
          <Link href={m.prevHref} scroll={false} aria-label="Previous page" className={cn(PAGE_BTN, idle)}>
            <ChevronLeft className="h-3.5 w-3.5" />
          </Link>
        ) : (
          <span aria-hidden className={cn(PAGE_BTN, off)}>
            <ChevronLeft className="h-3.5 w-3.5" />
          </span>
        )}
        {m.pages.map((p, i) =>
          p.n === "gap" ? (
            <span key={`g${i}`} className={cn(PAGE_BTN, idle)}>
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
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        ) : (
          <span aria-hidden className={cn(PAGE_BTN, off)}>
            <ChevronRight className="h-3.5 w-3.5" />
          </span>
        )}
      </nav>
      <div className="flex justify-end">
        <RowsPerPage value={m.size} options={m.sizes} />
      </div>
    </div>
  );
}
