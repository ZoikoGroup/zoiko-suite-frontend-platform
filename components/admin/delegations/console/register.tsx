// The register card of the mock (758px tall): tabs with counts (45px), the
// toolbar (search + three filters + Filters), then one of five views — the
// grant table (register / queue / expiring), the authority matrix, the
// control (SoD) exceptions, the audit events (the service's lifecycle history)
// or the refused attempts — with the pager at the foot.

import Link from "next/link";
import Form from "next/form";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Search, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import type { DelegationGrant, RefusedEscalation } from "@/lib/api/delegations";
import type { SoDException } from "@/lib/api/authorization";
import {
  BASE,
  PARTY_FILTERS,
  REFUSAL_FILTERS,
  STATE_HINT,
  STATE_LABEL,
  STATUS_FILTERS,
  TABS,
  actionLabel,
  decisionOf,
  filterCount,
  grantRef,
  href,
  limitText,
  refusalLabel,
  stateOf,
  type AuditEvent,
  type AuditKind,
  type MatrixRow,
  type Names,
  type Query,
  type TabKey,
} from "@/lib/delegated-authority";
import { ClickRow, RowMenu, RowsPerPage } from "./client";
import { CHIP, INK, LINK, MUTED, STATE_TONE, type Tone } from "./palette";
import { LiveSearchInput } from "@/components/admin/console/LiveSearchInput";

const fmt = (v: string) => new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(v));
const fmtTime = (v: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(v));

export function Chip({ tone, children, title }: { tone: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex h-[22px] max-w-full items-center truncate rounded-[5px] px-[8px] text-[10.5px] font-semibold", CHIP[tone])}>
      {children}
    </span>
  );
}

const TH = "h-[37px] whitespace-nowrap px-[8px] text-left text-[10.5px] font-semibold text-[#4e5864] dark:text-slate-400";
const TD = "px-[8px] align-middle";

// ── tabs + toolbar ───────────────────────────────────────────────────────────

export function RegisterTabs({ query, tab, counts }: { query: Query; tab: TabKey; counts: Partial<Record<TabKey, number>> }) {
  return (
    <nav aria-label="Register views" className="flex h-[45px] items-end gap-[20px] overflow-x-auto border-b border-[#edf0f4] px-[17px] dark:border-slate-800">
      {TABS.map((t) => {
        const on = t.key === tab;
        const n = counts[t.key];
        return (
          <Link
            key={t.key}
            href={href({ q: query.q, entity: query.entity, status: query.status, action: query.action, party: query.party, rows: query.rows }, { tab: t.key })}
            scroll={false}
            aria-current={on ? "page" : undefined}
            data-testid={`da-tab-${t.key}`}
            className={cn(
              "relative flex h-[45px] shrink-0 items-center whitespace-nowrap text-[11.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1b4b7a]/40",
              on ? "font-semibold text-[#0d1f3c] dark:text-white" : "font-medium text-[#7d8591] hover:text-[#0d1f3c] dark:text-slate-400 dark:hover:text-slate-100",
            )}
          >
            {t.label}
            {n !== undefined ? ` (${n.toLocaleString()})` : ""}
            {on && <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#c69751]" />}
          </Link>
        );
      })}
    </nav>
  );
}

export function Toolbar({
  query,
  tab,
  entities,
  actions,
}: {
  query: Query;
  tab: TabKey;
  entities: [string, string][];
  actions: string[];
}) {
  const hidden = (omit: string[]) =>
    Object.entries({ tab: tab === "register" ? undefined : tab, q: query.q, entity: query.entity, status: query.status, action: query.action, party: query.party, reason: query.reason, rows: query.rows }).filter(
      ([k, v]) => v && !omit.includes(k),
    ) as [string, string][];
  const extra = filterCount(query);
  const clear = href({ tab: query.tab, rows: query.rows });
  return (
    <div className="flex flex-col gap-[8px] px-[14px] py-[10px] @min-[64rem]:h-[53px] @min-[64rem]:flex-row @min-[64rem]:items-center @min-[64rem]:py-0">
      <Form action={BASE} scroll={false} role="search" className="relative min-w-0 flex-1">
        {hidden(["q"]).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <Search aria-hidden className="pointer-events-none absolute left-[12px] top-1/2 h-[14px] w-[14px] -translate-y-1/2 text-[#8a93a0]" />
        <LiveSearchInput
          name="q"
          defaultValue={query.q ?? ""}
          aria-label="Search the register"
          placeholder={tab === "refusals" ? "Find person, action or reason" : tab === "audit" ? "Find event, person, authority or ID" : "Find delegate, delegator, authority or ID"}
          data-testid="da-search"
          className="h-[33px] w-full rounded-[7px] border border-[#e3e8ef] bg-[#f8fafc] pl-[33px] pr-3 text-[11.5px] text-[#0d1f3c] outline-none placeholder:text-[#8a93a0] focus:border-[#1b4b7a] focus:bg-white focus:ring-2 focus:ring-[#1b4b7a]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
      </Form>
      <Form
        action={BASE}
        scroll={false}
        key={`${query.entity}|${query.status}|${query.action}|${query.party}|${query.reason}`}
        className="flex flex-wrap items-center gap-[8px]"
      >
        {hidden(["entity", "status", "action", "party", "reason"]).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <FilterSelect name="entity" aria-label="Legal entity" defaultValue={query.entity ?? ""} options={[["", "All entities"], ...entities]} className="w-[132px]" selectClassName="h-[33px] rounded-[7px] text-[11px] font-normal" />
        {tab === "refusals" ? (
          <FilterSelect name="reason" aria-label="Refusal reason" defaultValue={query.reason ?? ""} options={REFUSAL_FILTERS} className="w-[132px]" selectClassName="h-[33px] rounded-[7px] text-[11px] font-normal" />
        ) : tab === "audit" ? null : (
          <FilterSelect name="status" aria-label="Status" defaultValue={query.status ?? ""} options={STATUS_FILTERS} className="w-[112px]" selectClassName="h-[33px] rounded-[7px] text-[11px] font-normal" />
        )}
        <FilterSelect
          name="action"
          aria-label="Action"
          defaultValue={query.action ?? ""}
          options={[["", "All actions"], ...actions.map((a) => [a, actionLabel(a)] as [string, string])]}
          className="w-[118px]"
          selectClassName="h-[33px] rounded-[7px] text-[11px] font-normal"
        />
        {tab === "refusals" || tab === "audit" ? (
          <button type="submit" className="h-[33px] rounded-[7px] border border-[#e3e8ef] bg-white px-[11px] text-[11px] text-[#1d2a40] hover:bg-[#f6f8fb] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200" data-testid="da-apply">
            Apply
          </button>
        ) : (
        <details className="relative">
          <summary
            data-testid="da-filters"
            className="flex h-[33px] cursor-pointer list-none items-center gap-[7px] rounded-[7px] border border-[#e3e8ef] bg-white px-[11px] text-[11px] text-[#1d2a40] hover:bg-[#f6f8fb] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 [&::-webkit-details-marker]:hidden"
          >
            <SlidersHorizontal className="h-[13px] w-[13px]" aria-hidden /> Filters
            {extra > 0 && <span className="rounded-full bg-[#1b4b7a] px-[6px] text-[10px] font-semibold leading-[16px] text-white">{extra}</span>}
          </summary>
          <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[240px] space-y-3 rounded-xl border border-slate-200 bg-white p-3 text-[12px] shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <label className="block">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-200">Who is involved</span>
              <FilterSelect name="party" defaultValue={query.party ?? ""} options={PARTY_FILTERS} className="w-full" selectClassName="h-[32px] text-[12px] font-normal" />
            </label>
            <div className="flex items-center justify-between">
              <Link href={clear} scroll={false} className={cn("text-[12px] font-medium", LINK)}>
                Clear all
              </Link>
              <button type="submit" className="h-[30px] rounded-[6px] bg-[#0d1f3c] px-3 text-[12px] font-medium text-white hover:bg-[#1b2f52] dark:bg-blue-600">
                Apply
              </button>
            </div>
          </div>
        </details>
        )}
      </Form>
    </div>
  );
}

// ── grant table ──────────────────────────────────────────────────────────────

export function GrantTable({
  rows,
  names,
  query,
  now,
  selectedId,
  empty,
}: {
  rows: DelegationGrant[];
  names: Names;
  query: Query;
  now: number;
  selectedId?: string;
  empty: ReactNode;
}) {
  return (
    <div className="min-h-0 flex-1 overflow-x-auto">
      <table className="w-full min-w-[900px] table-fixed border-collapse">
        <colgroup>
          <col className="w-[17.5%]" />
          <col className="w-[16.4%]" />
          <col className="w-[19.6%]" />
          <col className="w-[11.2%]" />
          <col className="w-[9.9%]" />
          <col className="w-[11.7%]" />
          <col className="w-[9.4%]" />
          <col className="w-[4.3%]" />
        </colgroup>
        <thead className="bg-[#f6f8fb] dark:bg-slate-800/50">
          <tr className="border-b border-[#edf0f4] dark:border-slate-800">
            <th scope="col" className={TH}>Delegate / Grant ID</th>
            <th scope="col" className={TH}>Tenant / Entity</th>
            <th scope="col" className={TH}>Authorized action / Limit</th>
            <th scope="col" className={TH}>Effective from</th>
            <th scope="col" className={TH}>Valid until</th>
            <th scope="col" className={TH}>Policy decision</th>
            <th scope="col" className={TH}>Status</th>
            <th scope="col" className={TH}><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => {
            const s = stateOf(g, now);
            const d = decisionOf(g);
            const ref = grantRef(g.delegation_id);
            const detail = href(query, { id: g.delegation_id, pane: undefined });
            return (
              <ClickRow key={g.delegation_id} href={detail} selected={g.delegation_id === selectedId} testId="da-row">
                <td className={TD}>
                  <Link href={detail} scroll={false} className={cn("block truncate text-[11.5px] font-semibold leading-[15px]", LINK)}>
                    {names.person(g.delegate_principal_id)}
                  </Link>
                  <span className={cn("mt-[2px] block truncate text-[10px] leading-[13px]", MUTED)} title={g.delegation_id}>
                    {ref} · from {names.person(g.delegator_principal_id)}
                  </span>
                </td>
                <td className={cn(TD, "truncate text-[11px] text-[#2b3445] dark:text-slate-200")}>{names.entity(g.legal_entity_id)}</td>
                <td className={TD}>
                  <span className="block truncate text-[11px] font-semibold leading-[15px] text-[#1b4b7a] dark:text-blue-300" title={g.action_type}>
                    {actionLabel(g.action_type)}
                  </span>
                  <span className={cn("mt-[2px] block truncate text-[10px] leading-[13px]", MUTED)}>{limitText(g)}</span>
                </td>
                <td className={cn(TD, "whitespace-nowrap text-[11px] tabular-nums text-[#3c4655] dark:text-slate-300")}>{fmt(g.effective_from)}</td>
                <td className={cn(TD, "whitespace-nowrap text-[11px] tabular-nums text-[#3c4655] dark:text-slate-300")}>{fmt(g.effective_to)}</td>
                <td className={TD}>
                  <Chip tone={d.tone} title={d.hint}>
                    {d.label}
                  </Chip>
                </td>
                <td className={TD}>
                  <Chip tone={STATE_TONE[s]} title={STATE_HINT[s]}>
                    {STATE_LABEL[s]}
                  </Chip>
                </td>
                <td className={cn(TD, "text-right")}>
                  <RowMenu label={ref} detailHref={detail} historyHref={href(query, { id: g.delegation_id, pane: "history" })} copyValue={g.delegation_id} />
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

// ── authority matrix ─────────────────────────────────────────────────────────

export function MatrixTable({ rows, query, empty }: { rows: MatrixRow[]; query: Query; empty: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-x-auto">
      <table className="w-full min-w-[820px] border-collapse">
        <thead className="bg-[#f6f8fb] dark:bg-slate-800/50">
          <tr className="border-b border-[#edf0f4] dark:border-slate-800">
            <th scope="col" className={TH}>Authority (action)</th>
            <th scope="col" className={TH}>In force</th>
            <th scope="col" className={TH}>Delegates</th>
            <th scope="col" className={TH}>Entities</th>
            <th scope="col" className={TH}>Highest limit</th>
            <th scope="col" className={TH}>Pending</th>
            <th scope="col" className={TH}>Suspended</th>
            <th scope="col" className={TH}>Next end</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <ClickRow key={r.action} href={href({ rows: query.rows }, { tab: "register", action: r.action })} testId="da-matrix-row">
              <td className={TD}>
                <Link href={href({ rows: query.rows }, { tab: "register", action: r.action })} scroll={false} className={cn("block text-[11.5px] font-semibold", LINK)}>
                  {r.label}
                </Link>
                <span className={cn("block font-mono text-[10px]", MUTED)}>{r.action}</span>
              </td>
              <td className={cn(TD, "text-[12px] font-semibold tabular-nums", INK)}>{r.inForce}</td>
              <td className={cn(TD, "text-[11px] tabular-nums")}>{r.delegates}</td>
              <td className={cn(TD, "text-[11px] tabular-nums")}>{r.entities}</td>
              <td className={cn(TD, "text-[11px]")}>{r.ceilings.length ? r.ceilings.join(", ") : <span className={MUTED}>Delegator&apos;s limit</span>}</td>
              <td className={TD}>{r.pending ? <Chip tone="blue">{r.pending}</Chip> : <span className={MUTED}>—</span>}</td>
              <td className={TD}>{r.suspended ? <Chip tone="red">{r.suspended}</Chip> : <span className={MUTED}>—</span>}</td>
              <td className={cn(TD, "whitespace-nowrap text-[11px] tabular-nums")}>{r.nextEnd ? fmt(r.nextEnd) : "—"}</td>
            </ClickRow>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && empty}
    </div>
  );
}

// ── control (SoD) exceptions ─────────────────────────────────────────────────

const SOD_TONE: Record<string, Tone> = { REQUESTED: "amber", APPROVED: "green", REJECTED: "slate", REVOKED: "slate", EXPIRED: "slate" };

export function ExceptionsTable({ rows, names, rules, empty }: { rows: SoDException[]; names: Names; rules: Record<string, string>; empty: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-x-auto">
      <table className="w-full min-w-[880px] table-fixed border-collapse">
        <colgroup>
          <col className="w-[18%]" />
          <col className="w-[20%]" />
          <col className="w-[22%]" />
          <col className="w-[11%]" />
          <col className="w-[11%]" />
          <col className="w-[11%]" />
          <col className="w-[7%]" />
        </colgroup>
        <thead className="bg-[#f6f8fb] dark:bg-slate-800/50">
          <tr className="border-b border-[#edf0f4] dark:border-slate-800">
            <th scope="col" className={TH}>Person / Exception ID</th>
            <th scope="col" className={TH}>Conflicting duties</th>
            <th scope="col" className={TH}>Compensating control</th>
            <th scope="col" className={TH}>Effective from</th>
            <th scope="col" className={TH}>Expires</th>
            <th scope="col" className={TH}>Status</th>
            <th scope="col" className={TH}><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => {
            const open = `/admin/my-work/exceptions?id=sod:${e.sod_exception_id}`;
            return (
              <ClickRow key={e.sod_exception_id} href={open} testId="da-exc-row">
                <td className={TD}>
                  <Link href={open} className={cn("block truncate text-[11.5px] font-semibold", LINK)}>
                    {names.person(e.principal_id)}
                  </Link>
                  <span className={cn("block truncate text-[10px]", MUTED)} title={e.sod_exception_id}>
                    SOD-{e.sod_exception_id.replace(/-/g, "").slice(0, 6).toUpperCase()} · by {names.person(e.requested_by)}
                  </span>
                </td>
                <td className={cn(TD, "truncate font-mono text-[10.5px] text-[#2b3445] dark:text-slate-200")} title={rules[e.sod_rule_id] ?? e.sod_rule_id}>
                  {rules[e.sod_rule_id] ?? `${e.sod_rule_id.slice(0, 8)}…`}
                </td>
                <td className={cn(TD, "truncate text-[11px]")} title={e.reason}>
                  {e.compensating_control || "—"}
                </td>
                <td className={cn(TD, "whitespace-nowrap text-[11px] tabular-nums")}>{fmt(e.effective_from)}</td>
                <td className={cn(TD, "whitespace-nowrap text-[11px] tabular-nums")}>{fmt(e.expires_at)}</td>
                <td className={TD}>
                  <Chip tone={SOD_TONE[e.status] ?? "slate"}>{e.status === "REQUESTED" ? "To decide" : e.status[0] + e.status.slice(1).toLowerCase()}</Chip>
                </td>
                <td className={cn(TD, "text-right")}>
                  <Link href={open} aria-label="Open in Exceptions" className="inline-flex h-[26px] w-[30px] items-center justify-center rounded-md text-[#3b4660] hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
                    <ExternalLink className="h-[14px] w-[14px]" />
                  </Link>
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

// ── audit events ─────────────────────────────────────────────────────────────

const EVENT_TONE: Record<AuditKind, Tone> = {
  granted: "green",
  proposed: "blue",
  approval_requested: "amber",
  approved: "green",
  suspended: "red",
  resumed: "green",
  extended: "blue",
  revoked: "slate",
  expired: "slate",
};

export function AuditTable({ rows, names, query, empty }: { rows: AuditEvent[]; names: Names; query: Query; empty: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-x-auto">
      <table className="w-full min-w-[860px] table-fixed border-collapse">
        <colgroup>
          <col className="w-[16%]" />
          <col className="w-[15%]" />
          <col className="w-[22%]" />
          <col className="w-[15%]" />
          <col className="w-[32%]" />
        </colgroup>
        <thead className="bg-[#f6f8fb] dark:bg-slate-800/50">
          <tr className="border-b border-[#edf0f4] dark:border-slate-800">
            <th scope="col" className={TH}>When</th>
            <th scope="col" className={TH}>Event</th>
            <th scope="col" className={TH}>Delegation</th>
            <th scope="col" className={TH}>By</th>
            <th scope="col" className={TH}>Detail</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => {
            const open = href(query, { id: e.delegationId, pane: "history" });
            return (
              <ClickRow key={e.key} href={open} testId="da-audit-row">
                <td className={cn(TD, "whitespace-nowrap text-[11px] tabular-nums text-[#3c4655] dark:text-slate-300")}>{fmtTime(e.at)}</td>
                <td className={TD}>
                  <Chip tone={EVENT_TONE[e.kind]}>{e.label}</Chip>
                </td>
                <td className={TD}>
                  <Link href={open} scroll={false} className={cn("block truncate text-[11.5px] font-semibold", LINK)}>
                    {actionLabel(e.actionType)}
                  </Link>
                  <span className={cn("block truncate text-[10px]", MUTED)}>
                    {grantRef(e.delegationId)}
                    {e.version ? ` v${e.version}` : ""} · to {names.person(e.delegateId)}
                  </span>
                </td>
                <td className={cn(TD, "truncate text-[11px]")}>{e.actor ? names.person(e.actor) : "System"}</td>
                <td className={cn(TD, "truncate text-[11px] text-[#3c4655] dark:text-slate-300")} title={e.detail}>
                  {e.detail || "—"}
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

// ── refused attempts ─────────────────────────────────────────────────────────

/** A date the request may have left unset (the zero time) shows as a dash. */
const day = (v: string) => (!v || v.startsWith("0001-") ? "—" : fmt(v));

export function RefusalsTable({ rows, names, empty }: { rows: RefusedEscalation[]; names: Names; empty: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-x-auto">
      <table className="w-full min-w-[880px] table-fixed border-collapse" data-testid="da-refusals">
        <colgroup>
          <col className="w-[15%]" />
          <col className="w-[16%]" />
          <col className="w-[16%]" />
          <col className="w-[27%]" />
          <col className="w-[14%]" />
          <col className="w-[12%]" />
        </colgroup>
        <thead className="bg-[#f6f8fb] dark:bg-slate-800/50">
          <tr className="border-b border-[#edf0f4] dark:border-slate-800">
            <th scope="col" className={TH}>When</th>
            <th scope="col" className={TH}>Refused because</th>
            <th scope="col" className={TH}>Who tried</th>
            <th scope="col" className={TH}>What was asked</th>
            <th scope="col" className={TH}>Entity</th>
            <th scope="col" className={TH}>Period asked</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const why = refusalLabel(r.refusal_reason);
            return (
              <tr key={r.refused_id} className="h-[52px] border-b border-[#edf0f4] dark:border-slate-800" data-testid="da-refusal-row">
                <td className={cn(TD, "whitespace-nowrap text-[11px] tabular-nums text-[#3c4655] dark:text-slate-300")}>{fmtTime(r.refused_at)}</td>
                <td className={TD}>
                  <Chip tone="amber" title={why.hint}>
                    {why.label}
                  </Chip>
                </td>
                <td className={cn(TD, "truncate text-[11.5px] font-semibold", INK)} title={r.caller_principal_id}>
                  {names.person(r.caller_principal_id)}
                </td>
                <td className={TD}>
                  <span className="block truncate text-[11px] font-semibold leading-[15px] text-[#1b4b7a] dark:text-blue-300" title={r.action_type}>
                    {actionLabel(r.action_type)}
                  </span>
                  <span className={cn("mt-[2px] block truncate text-[10px] leading-[13px]", MUTED)}>
                    {names.person(r.delegator_principal_id)} → {names.person(r.delegate_principal_id)}
                  </span>
                </td>
                <td className={cn(TD, "truncate text-[11px] text-[#2b3445] dark:text-slate-200")}>{names.entity(r.legal_entity_id)}</td>
                <td className={cn(TD, "whitespace-nowrap text-[10.5px] tabular-nums text-[#3c4655] dark:text-slate-300")}>
                  {day(r.effective_from)} → {day(r.effective_to)}
                </td>
              </tr>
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

const PAGE_BTN = "inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-[5px] border px-[6px] text-[10.5px] tabular-nums";

export function Pager({ m }: { m: PagerModel }) {
  return (
    <div className="flex h-[46px] shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#edf0f4] px-[14px] dark:border-slate-800">
      <p className={cn("text-[11px]", MUTED)} data-testid="da-showing">
        Showing {m.from.toLocaleString()}–{m.to.toLocaleString()} of {m.total.toLocaleString()} {m.noun}
      </p>
      <nav aria-label="Pages" className="flex items-center gap-[5px]">
        {m.prevHref ? (
          <Link href={m.prevHref} scroll={false} aria-label="Previous page" className={cn(PAGE_BTN, "border-[#e3e8ef] text-[#3c4655] hover:bg-[#f6f8fb] dark:border-slate-700 dark:text-slate-300")}>
            <ChevronLeft className="h-3 w-3" />
          </Link>
        ) : (
          <span aria-hidden className={cn(PAGE_BTN, "border-[#eef1f5] text-[#c2c8d0] dark:border-slate-800 dark:text-slate-600")}>
            <ChevronLeft className="h-3 w-3" />
          </span>
        )}
        {m.pages.map((p, i) =>
          p.n === "gap" ? (
            <span key={`g${i}`} className={cn(PAGE_BTN, "border-[#e3e8ef] text-[#727b87] dark:border-slate-700")}>…</span>
          ) : p.n === m.page ? (
            <span key={p.n} aria-current="page" className={cn(PAGE_BTN, "border-[#173f6e] bg-[#173f6e] font-semibold text-white dark:border-blue-500 dark:bg-blue-600")}>
              {p.n}
            </span>
          ) : (
            <Link key={p.n} href={p.href!} scroll={false} className={cn(PAGE_BTN, "border-[#e3e8ef] text-[#3c4655] hover:bg-[#f6f8fb] dark:border-slate-700 dark:text-slate-300")}>
              {p.n}
            </Link>
          ),
        )}
        {m.nextHref ? (
          <Link href={m.nextHref} scroll={false} aria-label="Next page" className={cn(PAGE_BTN, "border-[#e3e8ef] text-[#3c4655] hover:bg-[#f6f8fb] dark:border-slate-700 dark:text-slate-300")}>
            <ChevronRight className="h-3 w-3" />
          </Link>
        ) : (
          <span aria-hidden className={cn(PAGE_BTN, "border-[#eef1f5] text-[#c2c8d0] dark:border-slate-800 dark:text-slate-600")}>
            <ChevronRight className="h-3 w-3" />
          </span>
        )}
      </nav>
      <RowsPerPage value={m.size} options={m.sizes} />
    </div>
  );
}

export function pageList(page: number, pages: number): (number | "gap")[] {
  const want = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  if (pages <= 7) for (let p = 1; p <= pages; p++) want.add(p);
  else if (page <= 4) for (let p = 1; p <= 5; p++) want.add(p);
  const sorted = [...want].sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push("gap");
    out.push(p);
  });
  return out;
}
