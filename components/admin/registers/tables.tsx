// Register tables for the Corporate & Legal Registers console. Server components: every control is a link, so the
// view is the URL. Facts a service marks UNVERIFIED or NOT_CHECKED are shown as such, never as confirmed.

import type { ReactNode } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui";
import { TwoLine, type RegisterColumn } from "@/components/admin/console";
import { cn } from "@/lib/utils";
import type {
  CalendarClock,
  CapTable,
  IPAsset,
  LegalMatter,
  OfficerAppointment,
  Permit,
} from "@/lib/api/legal-registers";

type Tone = "success" | "warning" | "danger" | "neutral" | "info";

export const fmtDate = (v: string | null | undefined): string =>
  v ? new Date(v.length === 10 ? `${v}T00:00:00Z` : v).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "—";

const num = (n: number): string => n.toLocaleString("en-GB");

function words(s: string): string {
  return s.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

function StatusBadge({ status, tones }: { status: string; tones: Record<string, Tone> }) {
  return (
    <Badge tone={tones[status] ?? "neutral"} className="w-fit">
      {words(status)}
    </Badge>
  );
}

/** A caveat chip: a fact the service did not check. Amber, so it is not read as a pass. */
function Unchecked({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex w-fit items-center rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30">
      {children}
    </span>
  );
}

/** Wraps a record's name in a link to its drawer, when the page says where the drawer lives. */
function open(href: ((id: string) => string) | undefined, id: string, node: ReactNode): ReactNode {
  if (!href) return node;
  return (
    <Link href={href(id)} className="block rounded hover:underline focus-visible:outline focus-visible:outline-2">
      {node}
    </Link>
  );
}

const cell = (key: string, node: ReactNode) => <span key={key} className="whitespace-nowrap">{node}</span>;

type Row = { key: string; cells: ReactNode[] };
const rows = (items: Row[]): Row[] => items;

/** Same look as the console register table, without the per-row "open" control: these views have no detail drawer yet. */
function RegisterTable({ columns, rows: data, empty }: { columns: RegisterColumn[]; rows: Row[]; empty: ReactNode }) {
  if (data.length === 0) {
    return <div className="px-5 py-14 text-center text-[13px] text-slate-500 dark:text-slate-400">{empty}</div>;
  }
  return (
    <div className="overflow-x-auto scrollbar-thin">
      <table className="min-w-full text-[12.5px]">
        <thead>
          <tr className="border-b border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/30">
            {columns.map((c) => (
              <th key={c.label} scope="col" className={cn("whitespace-nowrap px-4 py-2.5 text-[11.5px] font-semibold text-slate-500 first:pl-5 dark:text-slate-400", c.align === "right" ? "text-right" : "text-left", c.className)}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.map((r) => (
            <tr key={r.key} className="align-middle transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
              {r.cells.map((c, i) => (
                <td key={i} className={cn("px-4 py-3 text-slate-700 first:pl-5 dark:text-slate-300", columns[i]?.align === "right" && "text-right")}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── ownership ───────────────────────────────────────────────────────────────

export function CapTableView({ table }: { table: CapTable }) {
  if (table.classes.length === 0) {
    return <div className="p-5 text-[13px] text-slate-500">No share class is recorded for this entity.</div>;
  }
  return (
    <div className="space-y-5 p-5">
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-600 dark:text-slate-300">
        <span>As of {fmtDate(table.as_of)}</span>
        <Badge tone={table.reconciled ? "success" : "danger"}>{table.reconciled ? "Ledger reconciles" : "Ledger does not reconcile"}</Badge>
        <Unchecked>Holder identity {table.holder_identity}</Unchecked>
      </div>
      {table.classes.map((c) => (
        <div key={c.share_class_id}>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-navy-950 dark:text-slate-100">
              {c.name} <span className="font-normal text-slate-500">({c.class_code}{c.voting_rights ? ", voting" : ", non-voting"})</span>
            </h3>
            <p className="text-[12px] text-slate-500">
              {num(c.issued_quantity)} issued of {num(c.authorized_quantity)} authorised
            </p>
          </div>
          <RegisterTable
            columns={[{ label: "Holder" }, { label: "Shares", align: "right" }, { label: "Share of class", align: "right" }]}
            rows={rows(c.holders.map((h) => ({
              key: `${c.share_class_id}-${h.holder_id}`,
              cells: [cell("h", h.holder_id), cell("q", num(h.quantity)), cell("p", `${h.percent.toFixed(2)}%`)],
            })))}
            empty="No shares are held in this class on this date."
          />
        </div>
      ))}
    </div>
  );
}

// ── officers ────────────────────────────────────────────────────────────────

const OFFICER_TONE: Record<string, Tone> = { ACTIVE: "success", PROPOSED: "info", APPROVED: "info", EXPIRED: "neutral", RESIGNED: "neutral", REMOVED: "danger", ENDED: "neutral" };

export function OfficersTable({ officers, hrefFor }: { officers: OfficerAppointment[]; hrefFor?: (id: string) => string }) {
  return (
    <RegisterTable
      columns={[{ label: "Person / office" }, { label: "Category" }, { label: "Term" }, { label: "Status" }, { label: "Checked" }]}
      rows={rows(officers.map((o) => ({
        key: o.appointment_id,
        cells: [
          <span key="p">{open(hrefFor, o.appointment_id, <TwoLine primary={o.office_title} secondary={o.person_id} />)}</span>,
          cell("c", words(o.office_category)),
          cell("t", `${fmtDate(o.term_start)} → ${o.ended_on ? fmtDate(o.ended_on) : o.term_end ? fmtDate(o.term_end) : "open"}`),
          <StatusBadge key="s" status={o.effective_status} tones={OFFICER_TONE} />,
          <div key="u" className="flex flex-col gap-1">
            <Unchecked>Person {o.person_identity}</Unchecked>
            <Unchecked>Eligibility {o.eligibility}</Unchecked>
          </div>,
        ],
      })))}
      empty="No officer or director is recorded for this entity."
    />
  );
}

// ── matters ─────────────────────────────────────────────────────────────────

const MATTER_TONE: Record<string, Tone> = { OPEN: "info", ACTIVE: "success", SETTLING: "warning", CLOSED: "neutral" };
const PRIV_TONE: Record<string, Tone> = { STANDARD: "neutral", CONFIDENTIAL: "warning", PRIVILEGED: "danger" };

export function MattersTable({ matters, hrefFor }: { matters: LegalMatter[]; hrefFor?: (id: string) => string }) {
  return (
    <RegisterTable
      columns={[{ label: "Matter" }, { label: "Type" }, { label: "Status" }, { label: "Privilege" }, { label: "Opened" }]}
      rows={rows(matters.map((m) => ({
        key: m.matter_id,
        cells: [
          <span key="m">{open(hrefFor, m.matter_id, <TwoLine primary={m.title} secondary={[m.forum, m.jurisdiction].filter(Boolean).join(" · ") || m.matter_id} />)}</span>,
          cell("t", words(m.matter_type)),
          <StatusBadge key="s" status={m.status} tones={MATTER_TONE} />,
          <StatusBadge key="p" status={m.privilege_class} tones={PRIV_TONE} />,
          cell("o", `${fmtDate(m.opened_at)}${m.reopen_count ? ` · reopened ${m.reopen_count}×` : ""}`),
        ],
      })))}
      empty="No legal matter is visible to you for this entity. Restricted matters are shown only to people on their access list."
    />
  );
}

// ── IP ──────────────────────────────────────────────────────────────────────

const IP_TONE: Record<string, Tone> = { REGISTERED: "success", PENDING: "info", UNREGISTERED: "neutral", EXPIRED: "danger", ABANDONED: "neutral", ASSIGNED_OUT: "neutral" };

export function expiryText(expiresOn?: string, days?: number): ReactNode {
  if (!expiresOn) return "—";
  const tail = days === undefined ? "" : days < 0 ? ` · ${-days}d ago` : ` · in ${days}d`;
  return `${fmtDate(expiresOn)}${tail}`;
}

export function IPTable({ assets, hrefFor }: { assets: IPAsset[]; hrefFor?: (id: string) => string }) {
  return (
    <RegisterTable
      columns={[{ label: "Asset" }, { label: "Type" }, { label: "Status" }, { label: "Number" }, { label: "Expires" }, { label: "Registry" }]}
      rows={rows(assets.map((a) => ({
        key: a.asset_id,
        cells: [
          <span key="a">{open(hrefFor, a.asset_id, <TwoLine primary={a.title} secondary={a.jurisdiction ?? a.asset_id} />)}</span>,
          cell("t", words(a.ip_type)),
          <StatusBadge key="s" status={a.effective_status} tones={IP_TONE} />,
          cell("n", a.registration_no ?? a.application_no ?? "—"),
          cell("e", expiryText(a.expires_on, a.days_to_expiry)),
          a.registry_verified ? cell("v", "Verified") : <Unchecked key="v">Not verified</Unchecked>,
        ],
      })))}
      empty="No intellectual property is recorded for this entity."
    />
  );
}

// ── permits ─────────────────────────────────────────────────────────────────

const PERMIT_TONE: Record<string, Tone> = { ACTIVE: "success", RENEWAL_PENDING: "info", APPLIED: "info", SUSPENDED: "warning", EXPIRED: "danger", REVOKED: "danger", SURRENDERED: "neutral" };

export function PermitsTable({ permits, hrefFor }: { permits: Permit[]; hrefFor?: (id: string) => string }) {
  return (
    <RegisterTable
      columns={[{ label: "Permit" }, { label: "Authority" }, { label: "Status" }, { label: "Number" }, { label: "Expires" }, { label: "Authority check" }]}
      rows={rows(permits.map((p) => ({
        key: p.permit_id,
        cells: [
          <span key="p">{open(hrefFor, p.permit_id, <TwoLine primary={p.title} secondary={words(p.permit_type)} />)}</span>,
          <TwoLine key="a" primary={p.authority} secondary={p.jurisdiction_id} />,
          <StatusBadge key="s" status={p.effective_status} tones={PERMIT_TONE} />,
          cell("n", p.permit_no ?? "—"),
          cell("e", expiryText(p.expires_on, p.days_to_expiry)),
          p.authority_verified ? cell("v", "Verified") : <Unchecked key="v">Not verified</Unchecked>,
        ],
      })))}
      empty="No permit or licence is recorded for this entity."
    />
  );
}

// ── calendar ────────────────────────────────────────────────────────────────

const CLOCK_TONE: Record<string, Tone> = { OVERDUE: "danger", DUE_SOON: "warning", RUNNING: "info", PLANNED: "neutral", FULFILLED: "success" };

export function CalendarTable({ clocks, empty }: { clocks: CalendarClock[]; empty: string }) {
  return (
    <RegisterTable
      columns={[{ label: "Obligation" }, { label: "Class" }, { label: "Jurisdiction" }, { label: "Due" }, { label: "State" }]}
      rows={rows(clocks.map((c) => ({
        key: c.clock_id,
        cells: [
          cell("o", c.rule_obligation_code),
          cell("c", words(c.clock_class)),
          cell("j", c.jurisdiction_code),
          cell("d", fmtDate(c.local_due_date)),
          <StatusBadge key="s" status={c.clock_state} tones={CLOCK_TONE} />,
        ],
      })))}
      empty={empty}
    />
  );
}
