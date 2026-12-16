// Register tables for the Corporate & Legal Registers console. Server components: every control is a link, so the
// view is the URL. Facts a service marks UNVERIFIED or NOT_CHECKED are shown as such, never as confirmed.

import type { ReactNode } from "react";
import type { ApiResult } from "@/lib/api/client";
import Link from "next/link";
import { Badge } from "@/components/ui";
import { TwoLine, type RegisterColumn } from "@/components/admin/console";
import { cn } from "@/lib/utils";
import { SOURCE_LABEL, type LegalCalendar } from "@/lib/legal-calendar";
import type {
  BeneficialOwner,
  BeneficialOwnerReview,
  CalendarClock,
  CapTable,
  IPAsset,
  LeadProfile,
  LeadProfiles,
  LegalMatter,
  OfficerAppointment,
  Permit,
} from "@/lib/api/legal-registers";
import { jurisdictionCheckText } from "@/lib/api/legal-registers";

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

// ── beneficial owners ──────────────────────────────────────────────────────

const BO_TONE: Record<string, Tone> = { DECLARED: "warning", CONFIRMED: "success", CEASED: "neutral" };
const FINDING_LABEL: Record<string, string> = {
  UNDECLARED_OVER_THRESHOLD: "Over the threshold, not declared",
  PERCENTAGE_MISMATCH: "Declared percentage differs from the register",
  DECLARATION_UNCONFIRMED: "Declared, not yet confirmed",
};

export function BeneficialOwnersTable({ owners, hrefFor }: { owners: BeneficialOwner[]; hrefFor?: (id: string) => string }) {
  return (
    <RegisterTable
      columns={[{ label: "Owner" }, { label: "Control" }, { label: "Holder" }, { label: "Status" }, { label: "Checked" }]}
      rows={rows(owners.map((b) => ({
        key: b.ubo_id,
        cells: [
          <span key="o">{open(hrefFor, b.ubo_id, <TwoLine primary={b.owner_name} secondary={words(b.owner_type)} />)}</span>,
          cell("c", `${words(b.control_type)}${b.ownership_percentage != null ? ` · ${b.ownership_percentage}%` : ""}`),
          cell("h", b.source_holder_id ?? "—"),
          <StatusBadge key="s" status={b.status} tones={BO_TONE} />,
          <div key="u" className="flex flex-col gap-1">
            <Unchecked>{b.status === "CONFIRMED" ? "Evidence carried as given" : "No evidence confirmed"}</Unchecked>
            <Unchecked>Sanctions screening {b.sanctions_screening_status}</Unchecked>
          </div>,
        ],
      })))}
      empty="No beneficial owner is declared for this entity."
    />
  );
}

/** What the register and the declarations say about each other, and what the review did not do. */
export function BeneficialOwnerReviewView({ review }: { review: BeneficialOwnerReview }) {
  return (
    <div className="space-y-3 p-5">
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-600 dark:text-slate-300">
        <span>Review as of {fmtDate(review.as_of)}, threshold {review.threshold_percent}% of voting shares</span>
        <Badge tone={review.findings.length === 0 ? "success" : "warning"}>{review.findings.length === 0 ? "No findings" : `${review.findings.length} finding${review.findings.length === 1 ? "" : "s"}`}</Badge>
        <Unchecked>Ownership through entity holders {review.chain_tracing}</Unchecked>
        <Unchecked>Sanctions screening {review.sanctions_screening}</Unchecked>
      </div>
      {review.findings.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-[12.5px] dark:divide-slate-800 dark:border-slate-800">
          {review.findings.map((f, i) => (
            <li key={`${f.code}-${f.ubo_id ?? f.holder_id ?? i}`} className="flex flex-col gap-0.5 px-4 py-2.5">
              <span className="font-medium text-slate-800 dark:text-slate-200">{FINDING_LABEL[f.code] ?? f.code}</span>
              <span className="text-slate-600 dark:text-slate-400">{f.detail}</span>
            </li>
          ))}
        </ul>
      )}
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

const MATTER_TONE: Record<string, Tone> = { INTAKE: "info", OPEN: "info", ACTIVE: "success", SETTLING: "warning", ON_HOLD: "warning", CLOSED: "neutral", ARCHIVED: "neutral" };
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

const IP_TONE: Record<string, Tone> = { REGISTERED: "success", PENDING: "info", UNREGISTERED: "neutral", EXPIRED: "danger", ABANDONED: "neutral", ASSIGNED_OUT: "neutral", CANCELLED: "neutral" };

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

const PERMIT_TONE: Record<string, Tone> = { ACTIVE: "success", RENEWAL_PENDING: "info", APPLIED: "info", PENDING: "info", SUSPENDED: "warning", EXPIRED: "danger", REVOKED: "danger", SURRENDERED: "neutral", WITHDRAWN: "neutral" };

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

const DEADLINE_TONE: Record<string, Tone> = { OVERDUE: "danger", DUE_SOON: "warning", OPEN: "info", PAUSED: "neutral" };

/** The dated obligations of the matters, IP and permits registers. A source that failed to load is named, so its absence is not read as "nothing due". */
export function LegalDeadlinesView({ calendar, hrefFor }: { calendar: LegalCalendar; hrefFor: (tab: "matters" | "ip" | "permits" | "officers", id: string) => string }) {
  const failed = calendar.sources.filter((s) => !s.ok);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-600 dark:text-slate-300">
        {calendar.sources.map((s) => (
          <Badge key={s.source} tone={s.ok ? "neutral" : "warning"}>
            {s.label}: {s.ok ? s.count : "could not be read"}
          </Badge>
        ))}
      </div>
      {failed.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-[12.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          {failed.map((s) => `${s.label}: ${s.error}`).join(" · ")}. Deadlines from {failed.length === 1 ? "this source are" : "these sources are"} missing from the list below, not absent from the register.
        </div>
      )}
      <RegisterTable
        columns={[{ label: "Deadline" }, { label: "Source" }, { label: "Due" }, { label: "State" }]}
        rows={rows(calendar.items.map((d) => ({
          key: d.key,
          cells: [
            <span key="t">
              <Link href={hrefFor(d.tab, d.recordId)} className="hover:underline">
                <TwoLine primary={d.title} secondary={d.note ? `${d.subject} — ${d.note}` : d.subject} />
              </Link>
            </span>,
            cell("s", SOURCE_LABEL[d.source]),
            cell("d", fmtDate(d.dueDate)),
            <StatusBadge key="st" status={d.state} tones={DEADLINE_TONE} />,
          ],
        })))}
        empty={failed.length > 0 ? "Nothing can be shown for the sources that could not be read. This is not the same as none being due." : "No open matter, IP, permit or officer date is recorded."}
      />
    </div>
  );
}

function leadLine(r: ApiResult<LeadProfiles>, pick: (p: LeadProfile) => number | undefined, none: string): ReactNode {
  if (!r.ok) return <span className="text-amber-800 dark:text-amber-200">Could not be read: {r.error.message}</span>;
  if (r.data.profiles.length === 0) return <span>{none}</span>;
  return (
    <span>
      {r.data.profiles
        .map((p) => `${pick(p)} days${p.jurisdiction_id ? ` for ${p.jurisdiction_id === "*" ? "every jurisdiction" : `${p.jurisdiction_id} (${jurisdictionCheckText(p.jurisdiction_check).toLowerCase()})`}` : ""} (v${p.version}, set by ${p.set_by} on ${fmtDate(p.set_at.slice(0, 10))})`)
        .join("; ")}
    </span>
  );
}

/** How far ahead each register announces a date. A lead is the tenant's preference; an unset one is shown as unset. */
export function LeadTimesView({ permits, ip, officers }: { permits: ApiResult<LeadProfiles>; ip: ApiResult<LeadProfiles>; officers: ApiResult<LeadProfiles> }) {
  const rowsData: [string, ReactNode][] = [
    ["Permit renewal", leadLine(permits, (p) => p.renewal_lead_days, "None set: the service default of 90 days applies, and each notice says so.")],
    ["IP renewal", leadLine(ip, (p) => p.renewal_lead_days, "None set: the service default of 90 days applies, and each notice says so.")],
    ["Officer term ending", leadLine(officers, (p) => p.term_notice_lead_days, "NOT CONFIGURED: no early notice is sent until one is set.")],
  ];
  return (
    <div className="space-y-1.5 rounded-lg border border-slate-200 px-4 py-3 text-[12.5px] text-slate-700 dark:border-slate-800 dark:text-slate-300">
      {rowsData.map(([label, body]) => (
        <div key={label} className="flex flex-wrap gap-x-3">
          <span className="w-40 shrink-0 font-semibold text-navy-950 dark:text-slate-100">{label}</span>
          {body}
        </div>
      ))}
      <p className="pt-1 text-[11.5px] text-slate-500">A notice lead is your own preference. It is not a statutory period and does not change any date or status.</p>
    </div>
  );
}
