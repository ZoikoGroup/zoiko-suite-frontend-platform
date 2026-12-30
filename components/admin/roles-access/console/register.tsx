// The register card of the mock (650px tall): tabs with counts (46px), the
// toolbar (search + three filters + Filters, with the pager at its right end:
// the mock has no pager row), then one of four views — the role catalog, the
// permission matrix, user assignments (all, or privileged only), or the
// access-review items — ten 52px rows a page.

import Link from "next/link";
import Form from "next/form";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Search, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import {
  ASSIGNMENT_STATE_HINT,
  ASSIGNMENT_STATE_LABEL,
  BASE,
  POSTURE_HINT,
  POSTURE_LABEL,
  RISK_FILTERS,
  RISK_HINT,
  RISK_LABEL,
  ROLE_STATE_HINT,
  ROLE_STATE_LABEL,
  ROLE_TYPE_HINT,
  TABS,
  actionLabel,
  extraFilterCount,
  href,
  roleScopeLabel,
  stateFilters,
  type AssignmentState,
  type AssignmentView,
  type MatrixRow,
  type Names,
  type Posture,
  type Query,
  type ReviewView,
  type Risk,
  type RoleState,
  type RoleType,
  type RoleView,
  type TabKey,
} from "@/lib/roles-access";
import { ClickRow, RowMenu } from "@/components/admin/delegations/console/client";
import { CHIP, LINK, MUTED, type Tone } from "@/components/admin/delegations/console/palette";
import { LiveSearchInput } from "@/components/admin/console/LiveSearchInput";

const fmt = (v: string | null | undefined) =>
  v ? new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(v)) : "—";

export function Chip({ tone, children, title }: { tone: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex h-[22px] max-w-full items-center truncate rounded-[5px] px-[8px] text-[10px] font-semibold", CHIP[tone])}>
      {children}
    </span>
  );
}

export const RISK_TONE: Record<Risk, Tone> = { critical: "red", high: "amber", standard: "blue", none: "slate" };
export const ROLE_STATE_TONE: Record<RoleState, Tone> = { active: "green", review: "amber", sod: "red", empty: "slate", retired: "slate" };
const TYPE_TONE: Record<RoleType, Tone> = { Custom: "green", Protected: "blue", System: "blue", Platform: "slate" };
const ASSIGNMENT_TONE: Record<AssignmentState, Tone> = { active: "green", scheduled: "blue", ending: "amber", pending: "amber", refused: "slate", suspended: "red", inactive: "red" };
const POSTURE_TONE: Record<Posture, Tone> = { aligned: "green", review: "amber", excess: "red" };

const TH = "h-[34px] whitespace-nowrap px-[9px] text-left text-[10px] font-semibold text-[#4e5864] dark:text-slate-400";
const TD = "px-[9px] align-middle";
const CELL = "truncate text-[11px] text-[#2b3445] dark:text-slate-200";

// ── tabs ─────────────────────────────────────────────────────────────────────

export function RegisterTabs({ query, tab, counts }: { query: Query; tab: TabKey; counts: Partial<Record<TabKey, number>> }) {
  return (
    <nav aria-label="Register views" className="flex h-[46px] items-end gap-[24px] overflow-x-auto border-b border-[#edf0f4] px-[17px] dark:border-slate-800">
      {TABS.map((t) => {
        const on = t.key === tab;
        const n = counts[t.key];
        return (
          <Link
            key={t.key}
            href={href({ q: query.q, entity: query.entity, risk: query.risk }, { tab: t.key, id: query.id })}
            scroll={false}
            aria-current={on ? "page" : undefined}
            data-testid={`ra-tab-${t.key}`}
            className={cn(
              "relative flex h-[46px] shrink-0 items-center whitespace-nowrap text-[11.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1b4b7a]/40",
              on ? "font-semibold text-[#173f6e] dark:text-white" : "font-medium text-[#7d8591] hover:text-[#0d1f3c] dark:text-slate-400 dark:hover:text-slate-100",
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

// ── toolbar (search, filters, pager) ─────────────────────────────────────────

export type PagerModel = { from: number; to: number; total: number; noun: string; prevHref: string | null; nextHref: string | null };

const PAGE_BTN = "inline-flex h-[26px] w-[26px] items-center justify-center rounded-[6px] border";

export function Toolbar({
  query,
  tab,
  entities,
  roles,
  pager,
  extra,
}: {
  query: Query;
  tab: TabKey;
  entities: [string, string][];
  roles: [string, string][];
  pager: PagerModel | null;
  extra?: ReactNode;
}) {
  const keep = (omit: string[]) =>
    Object.entries({ tab: tab === "roles" ? undefined : tab, q: query.q, entity: query.entity, risk: query.risk, state: query.state, type: query.type, posture: query.posture, role: query.role, id: query.id }).filter(
      ([k, v]) => v && !omit.includes(k),
    ) as [string, string][];
  const more = extraFilterCount(query);
  const placeholder =
    tab === "roles"
      ? "Search role, capability, owner, or scope"
      : tab === "matrix"
        ? "Search permission, code, or role"
        : tab === "reviews"
          ? "Search person, role, campaign, or reviewer"
          : "Search person, role, or entity";
  return (
    <div className="flex flex-col gap-[8px] px-[14px] py-[9px] @min-[64rem]:h-[51px] @min-[64rem]:flex-row @min-[64rem]:items-center @min-[64rem]:py-0">
      <Form action={BASE} scroll={false} role="search" className="relative min-w-0 @min-[64rem]:w-[419px] @min-[64rem]:shrink">
        {keep(["q"]).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <Search aria-hidden className="pointer-events-none absolute left-[12px] top-1/2 h-[14px] w-[14px] -translate-y-1/2 text-[#8a93a0]" />
        <LiveSearchInput
          name="q"
          defaultValue={query.q ?? ""}
          aria-label="Search the register"
          placeholder={placeholder}
          data-testid="ra-search"
          className="h-[33px] w-full rounded-[7px] border border-[#e3e8ef] bg-[#f8fafc] pl-[33px] pr-3 text-[11.5px] text-[#0d1f3c] outline-none placeholder:text-[#8a93a0] focus:border-[#1b4b7a] focus:bg-white focus:ring-2 focus:ring-[#1b4b7a]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
      </Form>
      <Form action={BASE} scroll={false} key={`${tab}|${query.entity}|${query.risk}|${query.state}|${query.type}|${query.posture}|${query.role}`} className="flex flex-wrap items-center gap-[8px]">
        {keep(["entity", "risk", "state", "type", "posture", "role"]).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <FilterSelect name="entity" aria-label="Legal entity" defaultValue={query.entity ?? ""} options={[["", "All entities"], ...entities]} className="w-[92px]" selectClassName="h-[33px] rounded-[7px] text-[11px] font-normal pl-[10px] pr-[24px]" />
        <FilterSelect name="risk" aria-label="Risk level" defaultValue={query.risk ?? ""} options={RISK_FILTERS} className="w-[108px]" selectClassName="h-[33px] rounded-[7px] text-[11px] font-normal pl-[10px] pr-[24px]" />
        <FilterSelect name="state" aria-label="State" defaultValue={query.state ?? ""} options={stateFilters(tab)} className="w-[100px]" selectClassName="h-[33px] rounded-[7px] text-[11px] font-normal pl-[10px] pr-[24px]" />
        <details className="relative">
          <summary
            data-testid="ra-filters"
            className="flex h-[33px] cursor-pointer list-none items-center gap-[7px] rounded-[7px] border border-[#e3e8ef] bg-white px-[11px] text-[11px] text-[#1d2a40] hover:bg-[#f6f8fb] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 [&::-webkit-details-marker]:hidden"
          >
            <SlidersHorizontal className="h-[13px] w-[13px]" aria-hidden /> Filters
            {more > 0 && <span className="rounded-full bg-[#1b4b7a] px-[6px] text-[10px] font-semibold leading-[16px] text-white">{more}</span>}
          </summary>
          <div className="absolute left-0 top-[calc(100%+6px)] z-40 w-[250px] space-y-3 rounded-xl border border-slate-200 bg-white p-3 text-[12px] shadow-xl dark:border-slate-700 dark:bg-slate-900">
            {tab === "roles" && (
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-200">Role type</span>
                <FilterSelect
                  name="type"
                  defaultValue={query.type ?? ""}
                  options={[["", "All types"], ...(["Custom", "System", "Protected", "Platform"] as RoleType[]).map((t) => [t, t] as [string, string])]}
                  className="w-full"
                  selectClassName="h-[32px] text-[12px] font-normal"
                />
              </label>
            )}
            {(tab === "assignments" || tab === "privileged") && (
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-200">Posture</span>
                <FilterSelect
                  name="posture"
                  defaultValue={query.posture ?? ""}
                  options={[["", "Any posture"], ...(Object.keys(POSTURE_LABEL) as Posture[]).map((p) => [p, POSTURE_LABEL[p]] as [string, string])]}
                  className="w-full"
                  selectClassName="h-[32px] text-[12px] font-normal"
                />
              </label>
            )}
            {tab !== "roles" && (
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-200">Role</span>
                <FilterSelect name="role" defaultValue={query.role ?? ""} options={[["", "Every role"], ...roles]} className="w-full" selectClassName="h-[32px] text-[12px] font-normal" />
              </label>
            )}
            <div className="flex items-center justify-between">
              <Link href={href({ tab: query.tab, id: query.id })} scroll={false} className={cn("text-[12px] font-medium", LINK)}>
                Clear all
              </Link>
              <button type="submit" className="h-[30px] rounded-[6px] bg-[#0d1f3c] px-3 text-[12px] font-medium text-white hover:bg-[#1b2f52] dark:bg-blue-600">
                Apply
              </button>
            </div>
          </div>
        </details>
      </Form>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-[10px]">
        {extra}
        {pager && (
          <div className="flex shrink-0 items-center gap-[6px]" data-testid="ra-pager">
            <span className={cn("whitespace-nowrap text-[11px] tabular-nums", MUTED)} data-testid="ra-showing">
              {pager.from.toLocaleString()}–{pager.to.toLocaleString()} of {pager.total.toLocaleString()} {pager.noun}
            </span>
            {pager.prevHref ? (
              <Link href={pager.prevHref} scroll={false} aria-label="Previous page" className={cn(PAGE_BTN, "border-[#e3e8ef] text-[#3c4655] hover:bg-[#f6f8fb] dark:border-slate-700 dark:text-slate-300")}>
                <ChevronLeft className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <span aria-hidden className={cn(PAGE_BTN, "border-[#eef1f5] text-[#c2c8d0] dark:border-slate-800 dark:text-slate-600")}>
                <ChevronLeft className="h-3.5 w-3.5" />
              </span>
            )}
            {pager.nextHref ? (
              <Link href={pager.nextHref} scroll={false} aria-label="Next page" className={cn(PAGE_BTN, "border-[#e3e8ef] text-[#3c4655] hover:bg-[#f6f8fb] dark:border-slate-700 dark:text-slate-300")}>
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <span aria-hidden className={cn(PAGE_BTN, "border-[#eef1f5] text-[#c2c8d0] dark:border-slate-800 dark:text-slate-600")}>
                <ChevronRight className="h-3.5 w-3.5" />
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Head({ cols }: { cols: [string, string][] }) {
  return (
    <>
      <colgroup>
        {cols.map(([, w], i) => (
          <col key={i} style={{ width: w }} />
        ))}
      </colgroup>
      <thead className="bg-[#f6f8fb] dark:bg-slate-800/50">
        <tr className="border-b border-[#edf0f4] dark:border-slate-800">
          {cols.map(([label], i) => (
            <th key={i} scope="col" className={TH}>
              {label || <span className="sr-only">Actions</span>}
            </th>
          ))}
        </tr>
      </thead>
    </>
  );
}

function Two({ top, sub, link, title }: { top: ReactNode; sub: ReactNode; link?: string; title?: string }) {
  return (
    <>
      {link ? (
        <Link href={link} scroll={false} title={title} className={cn("block truncate text-[11.5px] font-semibold leading-[15px]", LINK)}>
          {top}
        </Link>
      ) : (
        <span title={title} className="block truncate text-[11.5px] font-semibold leading-[15px] text-[#0d1f3c] dark:text-slate-100">
          {top}
        </span>
      )}
      <span className={cn("mt-[2px] block truncate text-[9.5px] leading-[13px]", MUTED)}>{sub}</span>
    </>
  );
}

// ── role catalog ─────────────────────────────────────────────────────────────

export function RoleTable({ rows, names, query, selectedId, empty }: { rows: RoleView[]; names: Names; query: Query; selectedId?: string; empty: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-x-auto">
      <table className="w-full min-w-[900px] table-fixed border-collapse">
        <Head
          cols={[
            ["Role / Category", "19.1%"],
            ["Entity / Tenant", "13.4%"],
            ["Role type", "16.5%"],
            ["Assigned", "11%"],
            ["Risk level", "11.5%"],
            ["Review state", "12%"],
            ["Last updated", "13.2%"],
            ["", "3.3%"],
          ]}
        />
        <tbody>
          {rows.map((r) => {
            const detail = href(query, { id: r.id, pane: undefined });
            return (
              <ClickRow key={r.id} href={detail} selected={r.id === selectedId} testId="ra-row">
                <td className={TD}>
                  <Two top={r.name} sub={`${r.code} · ${r.category}`} link={detail} title={r.id} />
                </td>
                <td className={cn(TD, CELL)}>{roleScopeLabel(r, names)}</td>
                <td className={TD}>
                  <Chip tone={TYPE_TONE[r.type]} title={ROLE_TYPE_HINT[r.type]}>
                    {r.type}
                  </Chip>
                </td>
                <td className={cn(TD, CELL, "tabular-nums")}>
                  {r.holders} {r.holders === 1 ? "subject" : "subjects"}
                </td>
                <td className={TD}>
                  {r.risk === "none" ? <span className={cn("text-[11px]", MUTED)} title={r.bundlesRead === false ? "Not read yet: open the role to load its permissions." : RISK_HINT.none}>—</span> : <Chip tone={RISK_TONE[r.risk]} title={RISK_HINT[r.risk]}>{RISK_LABEL[r.risk]}</Chip>}
                </td>
                <td className={TD}>
                  <Chip tone={ROLE_STATE_TONE[r.state]} title={ROLE_STATE_HINT[r.state]}>
                    {ROLE_STATE_LABEL[r.state]}
                  </Chip>
                </td>
                <td className={cn(TD, CELL, "whitespace-nowrap tabular-nums text-[#3c4655]")}>{fmt(r.lastUpdated)}</td>
                <td className={cn(TD, "pl-0 pr-[6px] text-right")}>
                  <RowMenu label={r.name} detailHref={detail} historyHref={href(query, { id: r.id, pane: "audit" })} copyValue={r.id} />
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

// ── permission matrix ────────────────────────────────────────────────────────

const MATRIX_STATE: Record<MatrixRow["state"], [string, Tone, string]> = {
  conflict: ["In a conflict", "red", "Somebody holds this together with a duty it must not be combined with."],
  conditional: ["Conditional", "amber", "A condition can take this away (for example: only within business hours)."],
  unused: ["Not held", "slate", "Granted by a role, but nobody holds that role now."],
  ok: ["No issues", "green", "Held, with no condition and no duty conflict."],
};

export function MatrixTable({ rows, query, selectedId, empty }: { rows: MatrixRow[]; query: Query; selectedId?: string; empty: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-x-auto">
      <table className="w-full min-w-[900px] table-fixed border-collapse">
        <Head
          cols={[
            ["Permission / Code", "25%"],
            ["Risk level", "10.5%"],
            ["Granted by roles", "27%"],
            ["People", "9%"],
            ["Cannot combine with", "16%"],
            ["State", "12.5%"],
          ]}
        />
        <tbody>
          {rows.map((r) => {
            const first = r.roles[0];
            const open = first ? href(query, { id: first.id, pane: "permissions" }) : undefined;
            const [label, tone, hint] = MATRIX_STATE[r.state];
            return (
              <ClickRow key={r.action} href={open ?? href(query)} selected={!!first && first.id === selectedId} testId="ra-matrix-row">
                <td className={TD}>
                  <Two top={r.label} sub={<span className="font-mono">{r.action}</span>} title={r.description || r.action} />
                </td>
                <td className={TD}>
                  <Chip tone={RISK_TONE[r.risk]}>{RISK_LABEL[r.risk]}</Chip>
                </td>
                <td className={TD}>
                  <span className="flex min-w-0 items-center gap-[5px] overflow-hidden">
                    {r.roles.slice(0, 2).map((x) => (
                      <Link
                        key={x.id}
                        href={href(query, { id: x.id, pane: "permissions" })}
                        scroll={false}
                        title={x.name}
                        className="inline-flex h-[22px] max-w-[48%] shrink items-center truncate rounded-[5px] bg-[#eef4fb] px-[7px] text-[10px] font-medium text-[#2b5a8a] hover:bg-[#e2edf9] dark:bg-blue-500/10 dark:text-blue-300"
                      >
                        {x.name}
                      </Link>
                    ))}
                    {r.roles.length > 2 && <span className={cn("shrink-0 text-[10px]", MUTED)}>+{r.roles.length - 2}</span>}
                  </span>
                </td>
                <td className={cn(TD, CELL, "tabular-nums")}>{r.people}</td>
                <td className={cn(TD, CELL)} title={r.partners.join(", ")}>
                  {r.partners.length ? r.partners.map(actionLabel).join(", ") : <span className={MUTED}>—</span>}
                </td>
                <td className={TD}>
                  <Chip tone={tone} title={hint}>
                    {label}
                  </Chip>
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

// ── user assignments / privileged access ─────────────────────────────────────

export function AssignmentTable({ rows, names, query, selectedId, empty }: { rows: AssignmentView[]; names: Names; query: Query; selectedId?: string; empty: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-x-auto">
      <table className="w-full min-w-[900px] table-fixed border-collapse">
        <Head
          cols={[
            ["Person / Assignment", "19%"],
            ["Role", "19%"],
            ["Entity / Tenant", "13.5%"],
            ["Until", "11%"],
            ["Risk level", "10%"],
            ["State", "12.5%"],
            ["Posture", "12%"],
            ["", "3%"],
          ]}
        />
        <tbody>
          {rows.map((a) => {
            const open = href(query, { id: a.roleId, pane: "assignments" });
            return (
              <ClickRow key={a.id} href={open} selected={a.roleId === selectedId} testId="ra-assignment-row">
                <td className={TD}>
                  <Two top={names.person(a.principal)} sub={`since ${fmt(a.from)}`} title={a.principal} />
                </td>
                <td className={TD}>
                  <Two top={a.role?.name ?? "Unknown role"} sub={a.role?.code ?? a.roleId} link={open} />
                </td>
                <td className={cn(TD, CELL)}>{names.entity(a.entity)}</td>
                <td className={cn(TD, CELL, "whitespace-nowrap tabular-nums")}>{a.to ? fmt(a.to) : <span className={MUTED}>No end date</span>}</td>
                <td className={TD}>{a.role && a.role.risk !== "none" ? <Chip tone={RISK_TONE[a.role.risk]}>{RISK_LABEL[a.role.risk]}</Chip> : <span className={MUTED}>—</span>}</td>
                <td className={TD}>
                  <Chip tone={ASSIGNMENT_TONE[a.state]} title={ASSIGNMENT_STATE_HINT[a.state]}>
                    {ASSIGNMENT_STATE_LABEL[a.state]}
                  </Chip>
                </td>
                <td className={TD}>
                  {a.posture ? (
                    <Chip tone={POSTURE_TONE[a.posture]} title={a.why || POSTURE_HINT[a.posture]}>
                      {a.posture === "aligned" ? "Aligned" : POSTURE_LABEL[a.posture]}
                    </Chip>
                  ) : (
                    <span className={cn("text-[11px]", MUTED)} title="Not in force, so not counted.">
                      —
                    </span>
                  )}
                </td>
                <td className={cn(TD, "pl-0 pr-[6px] text-right")}>
                  <RowMenu label={names.person(a.principal)} detailHref={open} copyValue={a.id} />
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

// ── access reviews ───────────────────────────────────────────────────────────

const FLAG_LABEL: Record<string, string> = {
  SOD_CONFLICT: "Duty conflict",
  ORPHANED_ROLE: "Retired role",
  DORMANT: "Unused",
  SUBJECT_INACTIVE: "Holder inactive",
  SELF_REVIEW_REASSIGNED: "Reassigned",
};

export function ReviewTable({
  rows,
  names,
  query,
  me,
  selectedId,
  empty,
  decide,
}: {
  rows: ReviewView[];
  names: Names;
  query: Query;
  me: string;
  selectedId?: string;
  empty: ReactNode;
  decide: (r: ReviewView) => ReactNode;
}) {
  return (
    <div className="min-h-0 flex-1 overflow-x-auto">
      <table className="w-full min-w-[900px] table-fixed border-collapse">
        <Head
          cols={[
            ["Person / Campaign", "21%"],
            ["Role", "18%"],
            ["Due", "10.5%"],
            ["Reviewer", "14%"],
            ["Flags", "13%"],
            ["Status", "12%"],
            ["", "11.5%"],
          ]}
        />
        <tbody>
          {rows.map((r) => {
            const open = href(query, { id: r.roleId, pane: "assignments" });
            const status: [string, Tone] =
              r.status === "DECIDED"
                ? [r.decision === "REVOKE" ? "Removed" : r.decision === "KEEP" ? "Kept" : "Decided", r.decision === "REVOKE" ? "slate" : "green"]
                : r.overdue
                  ? ["Overdue", "red"]
                  : r.status === "ESCALATED"
                    ? ["Escalated", "amber"]
                    : ["Awaiting owner", "amber"];
            return (
              <ClickRow key={r.id} href={open} selected={r.roleId === selectedId} testId="ra-review-row">
                <td className={TD}>
                  <Two top={names.person(r.principal)} sub={r.campaign.name} title={r.principal} />
                </td>
                <td className={TD}>
                  <Two top={r.role?.name ?? r.roleCode} sub={`${r.roleCode} · ${r.risk ? r.risk[0] + r.risk.slice(1).toLowerCase() : ""}`} link={open} />
                </td>
                <td className={cn(TD, CELL, "whitespace-nowrap tabular-nums", r.overdue && "font-semibold text-[#c23b50] dark:text-rose-300")}>{fmt(r.campaign.dueAt)}</td>
                <td className={cn(TD, CELL)}>{r.reviewer === me ? "You" : names.person(r.reviewer)}</td>
                <td className={TD}>
                  <span className="flex min-w-0 gap-[4px] overflow-hidden">
                    {r.flags.length === 0 ? (
                      <span className={cn("text-[11px]", MUTED)}>—</span>
                    ) : (
                      r.flags.slice(0, 2).map((f) => (
                        <Chip key={f} tone={f === "SOD_CONFLICT" || f === "SUBJECT_INACTIVE" ? "red" : "amber"}>
                          {FLAG_LABEL[f] ?? f}
                        </Chip>
                      ))
                    )}
                  </span>
                </td>
                <td className={TD}>
                  <Chip tone={status[1]} title={r.reason ?? undefined}>
                    {status[0]}
                  </Chip>
                </td>
                <td className={cn(TD, "pl-0 pr-[6px] text-right")}>{decide(r)}</td>
              </ClickRow>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && empty}
    </div>
  );
}
