// Action details: the selected action beside the queue (mock). Read-only: it
// says, in plain words, what the action is, where it stands and what to do
// next, and links to the place where that is done — the obligation record, the
// review approval, or Exceptions. Nothing is changed from this page, so it
// never becomes a second copy of the obligation or case.

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, X } from "lucide-react";
import { href, nextStepText, relativeDue, utcDate, type ActionRow, type Query, type TabKey } from "@/lib/my-work-actions";
import { DeadlineMark, StateMark } from "./register";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-start gap-3 border-b border-slate-100 py-2.5 last:border-0 dark:border-slate-800">
      <dt className="text-[12.5px] text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 wrap-break-word text-[13px] font-semibold text-navy-950 dark:text-slate-100">{children}</dd>
    </div>
  );
}

const PRIMARY =
  "inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 text-[14px] font-semibold text-white shadow-sm hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:bg-blue-600 dark:hover:bg-blue-500";
const SECONDARY =
  "inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-blue-300 bg-white px-3 text-[14px] font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-blue-500/50 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-blue-500/10";

/** The source record: where the work is actually done and recorded. */
export function recordHref(r: Pick<ActionRow, "kind" | "id">): string {
  return r.kind === "obligation" ? `/admin/obligations/${r.id}?from=actions` : `/admin/my-work/exceptions?id=${encodeURIComponent(`case:${r.id}`)}`;
}

export function ActionDrawer({ row, tab, query, me, now }: { row: ActionRow; tab: TabKey; query: Query; me: string; now: number }) {
  const closeHref = href({ ...query, id: undefined }, { drawer: "closed" });
  const ownedByMe = row.ownerId === me;
  const recordLabel = row.kind === "obligation" ? "Open full record" : "Open in Exceptions";
  const due = row.due ? `${utcDate(row.due)} · ${relativeDue(row.due, now)}` : null;
  const review = row.lifecycle === "in_review" && row.reviewId ? `/admin/workflows/${row.reviewId}` : null;

  return (
    <aside
      aria-labelledby="aa-drawer-title"
      data-testid="aa-drawer"
      className="flex min-w-0 flex-col self-start overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between px-5 pb-3 pt-5">
        <h2 id="aa-drawer-title" className="text-[21px] font-bold tracking-tight text-navy-950 dark:text-slate-100">
          Action details
        </h2>
        <Link href={closeHref} scroll={false} aria-label="Close details" className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-navy-900 dark:hover:bg-slate-800">
          <X className="h-5 w-5" />
        </Link>
      </div>

      <div className="px-5">
        <div className="rounded-lg bg-slate-50 px-4 py-3.5 dark:bg-slate-800/50">
          <p className="text-[17px] font-bold leading-snug text-navy-950 dark:text-slate-100">{row.title}</p>
          <p className="mt-1 text-[12.5px] text-slate-500 dark:text-slate-400">
            <span className="font-mono" title={row.id}>
              {row.ref}
            </span>
            <span aria-hidden> · </span>
            {row.entity}
            {row.due && (
              <>
                <span aria-hidden> · </span>Due {utcDate(row.due)}
              </>
            )}
          </p>
        </div>

        <dl className="mt-2">
          <Fact label="Origin">{row.origin}</Fact>
          <Fact label="Owner">{row.owner}</Fact>
          <Fact label="Status">
            <StateMark row={row} />
          </Fact>
          {row.lifecycle !== "done" && (
            <Fact label="Deadline">
              {due ? (
                <>
                  <DeadlineMark deadline={row.deadline} />
                  <span className="block text-[12px] font-normal text-slate-600 dark:text-slate-300">{due} (UTC date)</span>
                </>
              ) : (
                <span className="font-normal text-slate-500">No due date on the record</span>
              )}
            </Fact>
          )}
          {row.kind === "obligation" && (
            <Fact label="Evidence">
              {row.evidence.length ? (
                <span className="font-mono text-[12px]">{row.evidence.join(", ")}</span>
              ) : (
                <span className="font-normal text-slate-500">None recorded yet</span>
              )}
            </Fact>
          )}
          <Fact label="Blocker">{row.blocker ?? <span className="font-normal text-slate-500">None recorded</span>}</Fact>
        </dl>
      </div>

      <div className="px-5 pt-2">
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 dark:border-amber-500/30 dark:bg-amber-500/10">
          <p className="text-[14px] font-bold text-amber-800 dark:text-amber-200">Closure requirement</p>
          <p className="mt-1 text-[12.5px] leading-snug text-slate-700 dark:text-slate-300">
            {row.kind === "obligation"
              ? "Closed on the obligation record by someone allowed to change its status. Finishing it is not an approval, a signature or a payment."
              : "Resolved on the exception case by someone allowed to update it. Resolving it is not an approval or a payment."}
          </p>
        </div>
      </div>

      <section aria-label="Next step" className="px-5 pb-5 pt-4">
        <p className="text-[15px] font-bold text-navy-950 dark:text-slate-100">Next step</p>
        <p className="mb-3 mt-1 text-[12.5px] leading-snug text-slate-600 dark:text-slate-300" data-testid="aa-next-text">
          {nextStepText(row, ownedByMe)}
        </p>
        <div className="space-y-2">
          {review && (
            <Link href={review} className={PRIMARY} data-testid="aa-open-review">
              Open review <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
          )}
          <Link href={recordHref(row)} className={review ? SECONDARY : PRIMARY} data-testid="aa-open-record">
            {recordLabel}
            {!review && <ArrowRight aria-hidden className="h-4 w-4" />}
          </Link>
        </div>
        {tab === "team" && <p className="mt-2 text-center text-[11.5px] text-slate-500 dark:text-slate-400">Seeing an action does not let you reassign or decide it.</p>}
      </section>
    </aside>
  );
}
