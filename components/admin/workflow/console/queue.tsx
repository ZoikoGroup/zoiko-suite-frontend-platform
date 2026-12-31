// Work Queue tab: the tasks workflows and cases leave for people (WFC-02) —
// emergency reviews, document reviews and the like. Claimed-by-me first, then
// the open queue by due date. A task opens beside the table with Claim,
// Complete and Release.

import Link from "next/link";
import { Building2, CalendarClock, ClipboardCheck, ShieldCheck, Siren, UserRound, Workflow } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime } from "@/lib/format";
import { humanizeCode } from "@/lib/humanize";
import { explainOpsError, type WorkItem } from "@/lib/api/workflow-ops";
import { href, refOf, type Directory, type Query, type QueueData } from "./data";
import { Fact } from "./drawer";
import { WorkItemCommands } from "./ops-commands";

const STATE: Record<string, { label: string; tone: "success" | "warning" | "danger" | "neutral" | "info" }> = {
  UNASSIGNED: { label: "Open", tone: "info" },
  CLAIMED: { label: "Claimed", tone: "warning" },
  COMPLETED: { label: "Completed", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export function taskRef(id: string): string {
  return `WI-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

function taskTitle(w: WorkItem): string {
  if (w.item_type === "EMERGENCY_REVIEW") return "Review an emergency approval";
  return humanizeCode(w.item_type) || w.item_type;
}

function overdue(w: WorkItem, now: number): boolean {
  return !!w.due_at && Date.parse(w.due_at) < now;
}

export function WorkQueueTable({ data, dir, me, query, selectedId }: { data: QueueData; dir: Directory; me: string; query: Query; selectedId?: string }) {
  const rows = data.open.data ?? [];
  const now = data.readAt;
  if (data.open.error && !data.open.data) {
    return <p className="px-5 py-10 text-center text-[13px] text-slate-500">The work queue could not be read. {explainOpsError(data.open.error.message)}</p>;
  }
  if (!rows.length) {
    return <p className="px-5 py-14 text-center text-[13px] text-slate-500 dark:text-slate-400">No open task. Tasks appear here when a workflow or case needs someone to act (an emergency approval files its review here).</p>;
  }
  return (
    <div className="overflow-x-auto scrollbar-thin">
      <table className="min-w-full text-[11.5px]">
        <thead>
          <tr className="border-b border-slate-100 dark:border-slate-800">
            {["Task", "What", "Workflow", "Entity", "Holder", "Due", "State"].map((h) => (
              <th key={h} scope="col" className="px-1.5 py-3 text-left text-[11px] font-semibold text-navy-950 first:pl-4 dark:text-slate-300">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((w) => {
            const selected = selectedId === w.work_item_id;
            const st = STATE[w.state] ?? { label: humanizeCode(w.state), tone: "neutral" as const };
            const mine = w.assignee_principal_id === me;
            return (
              <tr key={w.work_item_id} className={cn("transition-colors", selected ? "bg-navy-50/70 dark:bg-navy-500/10" : "hover:bg-slate-50/70 dark:hover:bg-slate-800/30")}>
                <td className="whitespace-nowrap px-1.5 py-2.5 pl-4">
                  <Link href={href(query, { item: w.work_item_id })} scroll={false} className="font-semibold tabular-nums text-navy-600 hover:underline dark:text-navy-300" title={w.work_item_id}>
                    {taskRef(w.work_item_id)}
                  </Link>
                </td>
                <td className="min-w-40 px-1.5 py-2.5">
                  <span className="flex items-center gap-1.5 font-semibold text-navy-950 dark:text-slate-100">
                    {w.item_type === "EMERGENCY_REVIEW" && <Siren className="h-3.5 w-3.5 text-rose-600" />}
                    {taskTitle(w)}
                  </span>
                  {w.mandatory && <span className="text-[10.5px] text-slate-500">Mandatory</span>}
                </td>
                <td className="whitespace-nowrap px-1.5 py-2.5">
                  {w.workflow_instance_id ? (
                    <Link href={`/admin/workflows/${w.workflow_instance_id}`} className="tabular-nums text-navy-600 hover:underline dark:text-navy-300">
                      {refOf(w.workflow_instance_id)}
                    </Link>
                  ) : (
                    <span className="text-slate-400">{w.case_id ? "Case" : "—"}</span>
                  )}
                </td>
                <td className="max-w-32 truncate px-1.5 py-2.5 text-slate-700 dark:text-slate-300">{dir.entity(w.legal_entity_id)}</td>
                <td className="max-w-28 truncate whitespace-nowrap px-1.5 py-2.5 text-slate-700 dark:text-slate-300">
                  {w.assignee_principal_id ? (mine ? "You" : dir.name(w.assignee_principal_id)) : <span className="text-slate-400">Anyone</span>}
                </td>
                <td className={cn("whitespace-nowrap px-1.5 py-2.5 tabular-nums", overdue(w, now) ? "font-semibold text-rose-600" : "text-slate-700 dark:text-slate-300")} title={w.due_at ? formatDateTime(w.due_at) : undefined}>
                  {w.due_at ? formatDate(w.due_at) : "—"}
                </td>
                <td className="whitespace-nowrap px-1.5 py-2.5 pr-4">
                  <Badge tone={st.tone}>{mine && w.state === "CLAIMED" ? "Yours" : st.label}</Badge>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The task picked in the URL is no longer in the open queue: completed (the
 * usual case, right after Complete task), cancelled, or moved out of the
 * reader's queues. Without this the card vanished with no word of what happened.
 */
export function TaskNoLongerOpen({ id, query }: { id: string; query: Query }) {
  return (
    <aside aria-label="Task details" className="flex min-w-0 flex-col self-start overflow-hidden rounded-xl border border-slate-200/80 bg-white px-4 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between pb-2">
        <h2 className="text-[19px] font-bold tracking-tight text-navy-950 dark:text-slate-100">Task Details</h2>
        <Link href={href(query, { item: undefined })} scroll={false} className="text-[12px] font-medium text-slate-500 hover:text-navy-800">
          Close
        </Link>
      </div>
      <p className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[12.5px] text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200" role="status">
        Task <span className="font-mono">{taskRef(id)}</span> is no longer open. It was completed (its outcome is recorded on the workflow), or it was
        cancelled or moved out of your queues.
      </p>
    </aside>
  );
}

export function WorkItemCard({ item, dir, me, query, idempotencyKey }: { item: WorkItem; dir: Directory; me: string; query: Query; idempotencyKey: string }) {
  const st = STATE[item.state] ?? { label: humanizeCode(item.state), tone: "neutral" as const };
  const mine = item.assignee_principal_id === me;
  return (
    <aside aria-label="Task details" className="flex min-w-0 flex-col self-start overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <h2 className="text-[19px] font-bold tracking-tight text-navy-950 dark:text-slate-100">Task Details</h2>
        <Link href={href(query, { item: undefined })} scroll={false} className="text-[12px] font-medium text-slate-500 hover:text-navy-800">
          Close
        </Link>
      </div>
      <div className="px-4 pb-3">
        <div className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-navy-50 text-navy-700 dark:bg-navy-500/15 dark:text-navy-200">
            {item.item_type === "EMERGENCY_REVIEW" ? <Siren className="h-5 w-5 text-rose-600" /> : <ClipboardCheck className="h-5 w-5" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-[15px] font-bold leading-snug text-navy-950 dark:text-slate-100">{taskTitle(item)}</p>
              <Badge tone={st.tone}>{st.label}</Badge>
            </div>
            <p className="font-mono text-[12px] text-slate-600 dark:text-slate-300" title={item.work_item_id}>{taskRef(item.work_item_id)}</p>
          </div>
        </div>
        <dl className="mt-2.5">
          <Fact icon={<ClipboardCheck className="h-3.5 w-3.5" />} label="Type">{humanizeCode(item.item_type) || item.item_type}</Fact>
          <Fact icon={<Building2 className="h-3.5 w-3.5" />} label="Entity">{dir.entity(item.legal_entity_id)}</Fact>
          <Fact icon={<UserRound className="h-3.5 w-3.5" />} label="Holder">{item.assignee_principal_id ? (mine ? "You" : dir.name(item.assignee_principal_id)) : "Unclaimed"}</Fact>
          <Fact icon={<CalendarClock className="h-3.5 w-3.5" />} label="Due">{item.due_at ? formatDateTime(item.due_at) : "No deadline"}</Fact>
          <Fact icon={<ShieldCheck className="h-3.5 w-3.5" />} label="Mandatory">{item.mandatory ? "Yes: the case or workflow cannot close without it" : "No"}</Fact>
          {item.workflow_instance_id && (
            <Fact icon={<Workflow className="h-3.5 w-3.5" />} label="Workflow">
              <Link href={`/admin/workflows/${item.workflow_instance_id}`} className="text-navy-600 hover:underline dark:text-navy-300">
                {refOf(item.workflow_instance_id)}
              </Link>
            </Fact>
          )}
        </dl>
        {item.item_type === "EMERGENCY_REVIEW" && (
          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[12px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            A stage was approved under break-glass. Check the reason and evidence on the workflow, then record whether it was justified. The person who
            approved it cannot complete this review.
          </p>
        )}
      </div>
      <div className="border-t border-slate-100 px-4 py-4 dark:border-slate-800">
        {/* Keyed by the task only: a claim or release refreshes the row (new
            row_version), and re-keying on it threw away the result message. */}
        <WorkItemCommands
          key={item.work_item_id}
          itemId={item.work_item_id}
          rowVersion={item.row_version}
          state={item.state}
          mine={mine}
          review={item.item_type === "EMERGENCY_REVIEW"}
          idempotencyKey={idempotencyKey}
        />
      </div>
    </aside>
  );
}
