import Link from "next/link";
import { AlertTriangle, CheckCircle2, ClipboardList, Hourglass, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PurchaseRequestSummary } from "@/lib/api/purchase-requests";
import { hrefFor, type TabKey, type WorkspaceParams } from "./params";

const CARD = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900";

/** The control rule this screen exists to enforce, stated where it cannot be missed. */
export function ControlGate() {
  return (
    <div role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
      <span className="mr-3 text-xs font-bold uppercase tracking-wide">Control gate</span>
      Approval is not a purchase order. Supplier, budget and authority checks must pass before release.
    </div>
  );
}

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

/** Four headline counts, each a link to the tab that lists what it counts. */
export function KpiTiles({ s, p }: { s: PurchaseRequestSummary; p: WorkspaceParams }) {
  const to = (tab: TabKey) => hrefFor(p, { tab, page: 1, request: undefined, validate: undefined, q: "", status: undefined });
  const open = s.draft + s.pending_approval + s.approved_awaiting_conversion;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Tile icon={ClipboardList} label="Open requests" value={open} sub="draft, awaiting a decision, or approved and not ordered" tone="bg-indigo-100 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300" href={to("all")} />
      <Tile icon={Hourglass} label="Awaiting approval" value={s.pending_approval}
        sub={s.pending_above_threshold > 0 ? `${s.pending_above_threshold} need an independent approver` : "submitted, not yet decided"}
        tone="bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300" href={hrefFor(p, { tab: "all", status: "PENDING_APPROVAL", page: 1, request: undefined, validate: undefined, q: "" })} />
      <Tile icon={AlertTriangle} label="Budget exceptions" value={s.budget_blocked} sub="budget check refused the spend" tone="bg-red-100 text-red-600 dark:bg-red-500/20 dark:text-red-300" href={to("budget-holds")} />
      <Tile icon={CheckCircle2} label="Ready for PO" value={s.approved_awaiting_conversion} sub="approved; no purchase order raised" tone="bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300" href={to("ready-for-po")} />
    </div>
  );
}
