import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate, formatMoney } from "@/lib/format";
import { REQUEST_STATUSES, describeRequestStatus, type POState, type PurchaseRequest, type PurchaseRequestSummary } from "@/lib/api/purchase-requests";
import { BASE, hrefFor, PAGE_SIZE, TABS, type WorkspaceParams } from "./params";
import { LiveSearchInput } from "@/components/admin/console/LiveSearchInput";

const HEAD = "px-3 py-2.5 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400";
const CELL = "px-3 py-3 text-sm text-slate-700 dark:text-slate-300";

const TONES = {
  success: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  warning: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  danger: "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  neutral: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  info: "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
} as const;

export function Pill({ tone, children, title }: { tone: keyof typeof TONES; children: React.ReactNode; title?: string }) {
  return <span title={title} className={cn("inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium", TONES[tone])}>{children}</span>;
}

/** The budget axis, as the service recorded it. NOT_CHECKED is not a pass. */
export function budgetPill(decision?: string) {
  switch (decision) {
    case "ALLOWED": return <Pill tone="success">Pass</Pill>;
    case "NOT_REQUIRED": return <Pill tone="neutral" title="No controlled category on this request">Not required</Pill>;
    case "BLOCKED": return <Pill tone="danger">Exception</Pill>;
    case "NOT_CHECKED": return <Pill tone="neutral" title="The budget check runs when the request is submitted">Not checked</Pill>;
    default: return <Pill tone="warning">Unknown</Pill>;
  }
}

/** The approval axis, derived from the request's own status. */
export function approvalPill(status: string) {
  switch (status) {
    case "DRAFT": return <Pill tone="neutral">Draft</Pill>;
    case "PENDING_APPROVAL": return <Pill tone="warning">Pending</Pill>;
    case "APPROVED":
    case "CONVERTED": return <Pill tone="success">Approved</Pill>;
    case "REJECTED": return <Pill tone="danger">Rejected</Pill>;
    default: return <Pill tone="neutral">{describeRequestStatus(status).label}</Pill>;
  }
}

/** The purchase-order axis. Only purchase-order-svc can say a PO exists; when it cannot answer, say so. */
export function poPill(po?: POState) {
  if (!po) return <Pill tone="warning" title="Purchase order position was not requested">Unknown</Pill>;
  switch (po.state) {
    case "NOT_ISSUED": return <Pill tone="neutral">Not issued</Pill>;
    case "UNAVAILABLE": return <Pill tone="warning" title="purchase-order-svc could not be reached">Unavailable</Pill>;
    case "RESTRICTED": return <Pill tone="warning" title="You may not read purchase orders">Restricted</Pill>;
    default: return <Pill tone="info" title={po.po_number}>{po.po_number ? `${po.po_number} · ` : ""}{po.state.replaceAll("_", " ").toLowerCase()}</Pill>;
  }
}

function tabCount(key: string, s: PurchaseRequestSummary): number | null {
  switch (key) {
    case "all": return s.total;
    case "budget-holds": return s.budget_blocked;
    case "ready-for-po": return s.approved_awaiting_conversion;
    case "history": return (s.by_status.CONVERTED ?? 0) + (s.by_status.REJECTED ?? 0) + (s.by_status.CANCELLED ?? 0) + (s.by_status.EXPIRED ?? 0);
    default: return null; // "mine" has no server-side count
  }
}

export function Tabs({ p, s }: { p: WorkspaceParams; s: PurchaseRequestSummary }) {
  return (
    <nav aria-label="Purchase request views" className="flex flex-wrap gap-x-5 gap-y-1 border-b border-slate-200 px-4 dark:border-slate-800">
      {TABS.map((t) => {
        const n = tabCount(t.key, s);
        const active = t.key === p.tab;
        return (
          <Link key={t.key} href={hrefFor(p, { tab: t.key, page: 1, request: undefined, validate: undefined, status: undefined })}
            aria-current={active ? "page" : undefined}
            className={cn("-mb-px border-b-2 py-3 text-sm transition-colors",
              active ? "border-amber-500 font-medium text-slate-900 dark:text-slate-100" : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200")}>
            {t.label}
            {n !== null && <span className="ml-1.5 text-xs tabular-nums text-slate-400">{n}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

/** A plain GET form: the filters live in the URL, so a filtered view is a shareable link. */
export function Filters({ p }: { p: WorkspaceParams }) {
  const field = "h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-900";
  const statusFixed = p.tab !== "all" && p.tab !== "mine";
  return (
    <form method="get" action={BASE} className="flex flex-wrap items-center gap-2 px-4 py-3">
      <input type="hidden" name="tab" value={p.tab} />
      <label className="relative min-w-[16rem] flex-1">
        <span className="sr-only">Search requests</span>
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" aria-hidden="true" />
        <LiveSearchInput name="q" defaultValue={p.q ?? ""} placeholder="Find by description, supplier, cost centre, project" className={cn(field, "w-full pl-8")} />
      </label>
      {!statusFixed && (
        <label>
          <span className="sr-only">Status</span>
          <select name="status" defaultValue={p.status ?? ""} className={field}>
            <option value="">All statuses</option>
            {REQUEST_STATUSES.map((st) => <option key={st} value={st}>{describeRequestStatus(st).label}</option>)}
          </select>
        </label>
      )}
      <label>
        <span className="sr-only">Legal entity ID</span>
        <input name="entity" defaultValue={p.entity ?? ""} placeholder="Legal entity ID (UUID)" autoComplete="off" className={cn(field, "w-64")} />
      </label>
      <button type="submit" className="h-9 rounded-md bg-slate-900 px-3.5 text-sm font-medium text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900">Apply</button>
      {(p.q || p.status || p.entity) && (
        <Link href={hrefFor(p, { q: "", status: undefined, entity: undefined, page: 1 })} className="text-sm text-slate-500 underline-offset-4 hover:underline">Clear</Link>
      )}
      {p.entityRejected && <p className="basis-full text-xs text-amber-700 dark:text-amber-400">The entity filter was ignored: it must be a UUID, and this one is not.</p>}
    </form>
  );
}

const shortId = (id: string) => id.slice(0, 8);

export function RequestRows({ requests, p }: { requests: PurchaseRequest[]; p: WorkspaceParams }) {
  if (requests.length === 0) {
    return <p className="px-4 py-10 text-center text-sm text-slate-500">No purchase requests match these filters.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[56rem] border-collapse text-left">
        <thead className="border-y border-slate-200 dark:border-slate-800">
          <tr>
            <th scope="col" className={HEAD}>Request</th>
            <th scope="col" className={HEAD}>Entity</th>
            <th scope="col" className={cn(HEAD, "text-right")}>Amount</th>
            <th scope="col" className={HEAD}>Budget</th>
            <th scope="col" className={HEAD}>Approval</th>
            <th scope="col" className={HEAD}>PO state</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {requests.map((r) => {
            const selected = r.request_id === p.request;
            return (
              <tr key={r.request_id} className={cn("hover:bg-slate-50 dark:hover:bg-slate-800/60", selected && "bg-amber-50/60 dark:bg-amber-500/5")}>
                <td className={CELL}>
                  <Link href={hrefFor(p, { request: r.request_id, itab: "overview", validate: undefined })} className="font-medium text-slate-900 underline-offset-4 hover:underline dark:text-slate-100">
                    {r.description || "(no description)"}
                  </Link>
                  <p className="mt-0.5 text-xs text-slate-400">
                    <span className="font-mono" title={r.request_id}>{shortId(r.request_id)}</span> · raised by <span className="font-mono" title={r.requested_by_principal_id}>{shortId(r.requested_by_principal_id)}</span> · {formatDate(r.created_at)}
                  </p>
                </td>
                <td className={CELL}><span className="block max-w-[10rem] truncate font-mono text-xs" title={r.legal_entity_id}>{r.legal_entity_id}</span></td>
                <td className={cn(CELL, "whitespace-nowrap text-right tabular-nums")}>{formatMoney(r.amount, r.currency_code)}</td>
                <td className={CELL}>{budgetPill(r.budget_decision)}</td>
                <td className={CELL}>{approvalPill(r.status)}</td>
                <td className={CELL}>{poPill(r.po_state)}</td>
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
      <span>Showing {from}–{to} of {total} · amounts in transaction currencies, never summed across them</span>
      <span className="flex items-center gap-2">
        {p.page > 1 ? <Link href={hrefFor(p, { page: p.page - 1 })} className={btn}><ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />Previous</Link> : null}
        <span className="tabular-nums">Page {p.page} of {pages}</span>
        {p.page < pages ? <Link href={hrefFor(p, { page: p.page + 1 })} className={btn}>Next<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></Link> : null}
      </span>
    </div>
  );
}
