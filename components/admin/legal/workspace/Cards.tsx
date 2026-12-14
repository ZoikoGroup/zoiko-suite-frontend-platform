import Link from "next/link";
import { AlertTriangle, CalendarClock, FileSignature, FileText, Hourglass, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ContractSummary } from "@/lib/api/contracts";
import { hrefFor, RENEWAL_WINDOW_DAYS, type WorkspaceParams } from "./params";

const CARD = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900";

function Tile({ icon: Icon, label, value, sub, tone, href }: {
  icon: LucideIcon; label: string; value: number; sub: string; tone: string; href: string;
}) {
  return (
    <Link href={href} className={cn(CARD, "block transition-colors hover:border-navy-300 dark:hover:border-navy-500")}>
      <div className="flex items-center gap-2.5">
        <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg", tone)}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="text-sm font-medium text-slate-600 dark:text-slate-300">{label}</span>
      </div>
      <p className="mt-3 text-3xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">{value}</p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{sub}</p>
    </Link>
  );
}

/** Five headline counts. Every one is a link to the tab that lists what it counts. */
export function KpiTiles({ s, p }: { s: ContractSummary; p: WorkspaceParams }) {
  const to = (tab: string) => hrefFor(p, { tab, page: 1, contract: undefined, q: "", status: undefined, jurisdiction: "" });
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <Tile icon={FileText} label="Total contracts" value={s.total} sub="every status, this tenant" tone="bg-indigo-100 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300" href={to("register")} />
      <Tile icon={Hourglass} label="Awaiting legal review" value={s.awaiting_review} sub="submitted, not yet approved" tone="bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300" href={to("draft-review")} />
      <Tile icon={FileSignature} label="Pending signatures" value={s.pending_signatures} sub="sent, not yet executed" tone="bg-sky-100 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300" href={to("signatures")} />
      <Tile icon={CalendarClock} label={`Renewals next ${s.renewal_window_days} days`} value={s.renewals_due} sub={s.expired_not_marked > 0 ? `${s.expired_not_marked} past end date, not marked expired` : "ending in the window"} tone="bg-orange-100 text-orange-600 dark:bg-orange-500/20 dark:text-orange-300" href={to("renewals")} />
      <Tile icon={AlertTriangle} label="Open deviations" value={s.with_open_deviations} sub="contracts blocked from execution" tone="bg-red-100 text-red-600 dark:bg-red-500/20 dark:text-red-300" href={to("clause-risk")} />
    </div>
  );
}

const SEGMENTS = [
  { label: "Effective / executed", color: "#2563eb", statuses: ["EFFECTIVE", "EXECUTED"] },
  { label: "In legal review", color: "#d4a017", statuses: ["REVIEW"] },
  { label: "Approved, awaiting execution", color: "#8fa8c8", statuses: ["APPROVED"] },
  { label: "Draft", color: "#2f9e7e", statuses: ["DRAFT"] },
  { label: "Closed", color: "#d9534f", statuses: ["TERMINATED", "EXPIRED", "ARCHIVED"] },
] as const;

/** Lifecycle distribution as a donut. Segment counts come straight from by_status. */
export function PortfolioCard({ s }: { s: ContractSummary }) {
  const rows = SEGMENTS.map((seg) => ({
    ...seg,
    n: seg.statuses.reduce((a, st) => a + (s.by_status[st] ?? 0), 0),
  }));
  const total = rows.reduce((a, r) => a + r.n, 0);
  let at = 0;
  const stops = rows.filter((r) => r.n > 0).map((r) => {
    const from = (at / total) * 100;
    at += r.n;
    return `${r.color} ${from}% ${(at / total) * 100}%`;
  });
  const background = total > 0 ? `conic-gradient(${stops.join(", ")})` : "#e2e8f0";
  return (
    <section className={CARD} aria-label="Contract portfolio">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Contract portfolio</h3>
        <span className="text-xs text-slate-400">Lifecycle distribution</span>
      </div>
      <div className="mt-4 flex items-center gap-5">
        <div className="relative h-28 w-28 shrink-0 rounded-full" style={{ background }} role="img" aria-label={`${total} contracts by lifecycle status`}>
          <div className="absolute inset-3 flex flex-col items-center justify-center rounded-full bg-white dark:bg-slate-900">
            <span className="text-xl font-semibold tabular-nums">{total}</span>
            <span className="text-[10px] text-slate-500">contracts</span>
          </div>
        </div>
        <ul className="flex-1 space-y-1.5 text-xs">
          {rows.map((r) => (
            <li key={r.label} className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <span className="h-2 w-2 rounded-full" style={{ background: r.color }} aria-hidden="true" />
                {r.label}
              </span>
              <span className="font-medium tabular-nums text-slate-800 dark:text-slate-100">{r.n}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Where contracts sit between drafting and execution. */
export function PipelineCard({ s }: { s: ContractSummary }) {
  const stages = [
    { label: "Draft", n: s.by_status.DRAFT ?? 0, note: "owner drafting" },
    { label: "Legal review", n: s.by_status.REVIEW ?? 0, note: "awaiting approver" },
    { label: "Approved", n: s.by_status.APPROVED ?? 0, note: "awaiting execution" },
    { label: "Effective", n: s.by_status.EFFECTIVE ?? 0, note: "executed, in force" },
  ];
  return (
    <section className={CARD} aria-label="Approval and execution pipeline">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Approval &amp; execution pipeline</h3>
        <span className="text-xs text-slate-400">Independent decision gates</span>
      </div>
      <div className="mt-4 grid grid-cols-4 gap-2">
        {stages.map((st) => (
          <div key={st.label} className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-700">
            <p className="text-[11px] text-slate-500">{st.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{st.n}</p>
            <p className="text-[10px] text-slate-400">{st.note}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-[11px] text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
        Execution is gated on an approved contract, a sent signature request, cleared deviations and a signatory
        within their authority limit.
      </p>
    </section>
  );
}

/** What needs someone's attention, worst first. Only non-zero items appear. */
export function AttentionQueue({ s, p }: { s: ContractSummary; p: WorkspaceParams }) {
  const to = (tab: string) => hrefFor(p, { tab, page: 1, contract: undefined, q: "", status: undefined, jurisdiction: "" });
  const items = [
    { n: s.with_open_deviations, title: "Contracts with open deviations", note: "Cleared by someone other than the person who raised them", tone: "text-red-600 bg-red-50 dark:bg-red-500/10", href: to("clause-risk") },
    { n: s.expired_not_marked, title: "Past end date, not marked expired", note: "Nothing marks these expired automatically yet", tone: "text-orange-600", href: to("renewals") },
    { n: s.renewals_due, title: `Ending within ${RENEWAL_WINDOW_DAYS} days`, note: "Renewal or termination decision needed", tone: "text-amber-600", href: to("renewals") },
    { n: s.pending_signatures, title: "Signature requests outstanding", note: "Sent, execution not yet recorded", tone: "text-sky-600", href: to("signatures") },
    { n: s.awaiting_review, title: "Awaiting legal review", note: "Needs an approver other than the submitter", tone: "text-amber-600", href: to("draft-review") },
  ].filter((i) => i.n > 0);
  return (
    <section className={CARD} aria-label="Contract attention queue">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Contract attention queue</h3>
        <span className="text-xs text-slate-400">Prioritised for action</span>
      </div>
      {items.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">Nothing needs attention right now.</p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {items.map((i) => (
            <li key={i.title}>
              <Link href={i.href} className={cn("flex items-center justify-between gap-3 rounded-lg px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60", i.tone.includes("bg-") && i.tone.split(" ").filter((c) => c.startsWith("bg-") || c.startsWith("dark:bg-")).join(" "))}>
                <span>
                  <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{i.title}</span>
                  <span className="block text-[11px] text-slate-500">{i.note}</span>
                </span>
                <span className={cn("text-sm font-semibold tabular-nums", i.tone.split(" ")[0])}>{i.n}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
