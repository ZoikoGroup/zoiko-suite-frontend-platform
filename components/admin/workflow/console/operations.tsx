// Operations tab: repairs for stuck workflows (WF-S24) and the outbox events
// whose delivery gave up. Low-risk repairs run when asked; high-risk ones wait
// for a second person, who approves them here. Every repair goes through the
// workflow's own transition, so it is in the trail and the governance log.

import Link from "next/link";
import { CircleAlert, Wrench } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/format";
import { explainOpsError, operatorKindLabel, type OperatorAction, type ParkedOutboxEvent } from "@/lib/api/workflow-ops";
import { href, refOf, type Directory, type OpsData, type Query, type Row } from "./data";
import { OperatorDecision, OperatorRequestForm } from "./ops-commands";

const STATUS: Record<string, { label: string; tone: "success" | "warning" | "danger" | "neutral" | "info" }> = {
  PENDING: { label: "Awaiting approval", tone: "warning" },
  APPROVED: { label: "Approved", tone: "info" },
  EXECUTED: { label: "Done", tone: "success" },
  REJECTED: { label: "Turned down", tone: "neutral" },
  EXPIRED: { label: "Expired", tone: "neutral" },
};

function opRef(id: string): string {
  return `OP-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

function target(a: OperatorAction): string {
  if (a.outbox_event_id) return `Event ${a.outbox_event_id.slice(0, 8)}…`;
  return a.workflow_instance_id ? refOf(a.workflow_instance_id) : "—";
}

export function OperationsTable({ data, dir, me, query, selectedId }: { data: OpsData; dir: Directory; me: string; query: Query; selectedId?: string }) {
  const rows = data.actions.data ?? [];
  return (
    <div>
      {data.actions.error ? (
        <p className="px-5 py-10 text-center text-[13px] text-slate-500">Repairs could not be read. {explainOpsError(data.actions.error.message)}</p>
      ) : rows.length === 0 ? (
        <p className="px-5 py-12 text-center text-[13px] text-slate-500 dark:text-slate-400">No repair has been asked for. Use &ldquo;Ask for a repair&rdquo; when a workflow is stuck.</p>
      ) : (
        <div className="overflow-x-auto scrollbar-thin">
          <table className="min-w-full text-[11.5px]">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800">
                {["Repair", "What", "Target", "Asked by", "When", "Outcome", "State"].map((h) => (
                  <th key={h} scope="col" className="px-1.5 py-3 text-left text-[11px] font-semibold text-navy-950 first:pl-4 dark:text-slate-300">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((a) => {
                const st = STATUS[a.status] ?? { label: a.status, tone: "neutral" as const };
                const selected = selectedId === a.operator_action_id;
                return (
                  <tr key={a.operator_action_id} className={cn("transition-colors", selected ? "bg-navy-50/70 dark:bg-navy-500/10" : "hover:bg-slate-50/70 dark:hover:bg-slate-800/30")}>
                    <td className="whitespace-nowrap px-1.5 py-2.5 pl-4">
                      <Link href={href(query, { op: a.operator_action_id })} scroll={false} className="font-semibold tabular-nums text-navy-600 hover:underline dark:text-navy-300" title={a.operator_action_id}>
                        {opRef(a.operator_action_id)}
                      </Link>
                    </td>
                    <td className="min-w-36 px-1.5 py-2.5">
                      <span className="block font-semibold text-navy-950 dark:text-slate-100">{operatorKindLabel(a.kind)}</span>
                      <span className="block max-w-56 truncate text-[11px] text-slate-500" title={a.reason}>{a.reason}</span>
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-2.5">
                      {a.workflow_instance_id ? (
                        <Link href={`/admin/workflows/${a.workflow_instance_id}`} className="tabular-nums text-navy-600 hover:underline dark:text-navy-300">
                          {target(a)}
                        </Link>
                      ) : (
                        target(a)
                      )}
                    </td>
                    <td className="max-w-28 truncate whitespace-nowrap px-1.5 py-2.5 text-slate-700 dark:text-slate-300">{a.requested_by === me ? "You" : dir.name(a.requested_by)}</td>
                    <td className="whitespace-nowrap px-1.5 py-2.5 tabular-nums text-slate-700 dark:text-slate-300">{formatDateTime(a.requested_at)}</td>
                    <td className="max-w-56 truncate px-1.5 py-2.5 text-slate-600 dark:text-slate-400" title={a.execution_result ?? a.rejection_reason ?? undefined}>
                      {a.execution_result ?? (a.rejection_reason ? `Turned down: ${a.rejection_reason}` : a.requires_approval && a.status === "PENDING" ? "Waits for a second person" : "—")}
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-2.5 pr-4">
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <ParkedEvents parked={data.parked} />
    </div>
  );
}

function ParkedEvents({ parked }: { parked: OpsData["parked"] }) {
  return (
    <section className="border-t border-slate-100 px-4 py-4 dark:border-slate-800">
      <h3 className="flex items-center gap-2 text-[13.5px] font-bold text-navy-950 dark:text-slate-100">
        <CircleAlert className="h-4 w-4 text-amber-600" /> Parked events
        <span className="font-medium text-slate-500">— delivery gave up after 200 attempts</span>
      </h3>
      {parked.error ? (
        <p className="mt-2 text-[12px] text-slate-500">Parked events could not be read. {explainOpsError(parked.error.message)}</p>
      ) : !parked.data?.length ? (
        <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">None: every event was delivered or is still retrying on its own.</p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
          {parked.data.map((e: ParkedOutboxEvent) => (
            <li key={e.outbox_event_id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 px-3 py-2 text-[12px]">
              <span className="min-w-0">
                <span className="font-semibold text-navy-950 dark:text-slate-100">{e.event_type}</span>
                <span className="text-slate-500"> → {e.destination} · {e.aggregate_type} {e.aggregate_id.slice(0, 8)}…</span>
                {e.last_error && <span className="block truncate text-[11px] text-rose-700 dark:text-rose-300" title={e.last_error}>{e.last_error}</span>}
              </span>
              <span className="whitespace-nowrap text-[11px] tabular-nums text-slate-500">{formatDateTime(e.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function OperationsCard({
  data,
  rows,
  dir,
  me,
  query,
  idempotencyKey,
}: {
  data: OpsData;
  rows: Row[];
  dir: Directory;
  me: string;
  query: Query;
  idempotencyKey: string;
}) {
  const selected = query.op ? data.actions.data?.find((a) => a.operator_action_id === query.op) : undefined;
  const workflows = rows.slice(0, 100).map((r) => ({
    id: r.wf.workflow_instance_id,
    label: `${r.ref} · ${r.title}${r.deadline === "overdue" ? " · overdue" : r.wf.workflow_status === "ESCALATED" ? " · escalated" : ""}`,
  }));
  const parked = (data.parked.data ?? []).map((e) => ({ id: e.outbox_event_id, label: `${e.event_type} → ${e.destination} (${formatDateTime(e.created_at)})` }));
  return (
    <aside aria-label="Operations" className="flex min-w-0 flex-col self-start overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-slate-800 dark:bg-slate-900">
      {selected && (
        <div className="border-b border-slate-100 px-4 py-4 dark:border-slate-800">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-bold text-navy-950 dark:text-slate-100">{operatorKindLabel(selected.kind)}</h2>
            <Link href={href(query, { op: undefined })} scroll={false} className="text-[12px] font-medium text-slate-500 hover:text-navy-800">Close</Link>
          </div>
          <p className="font-mono text-[12px] text-slate-600 dark:text-slate-300">{opRef(selected.operator_action_id)} · {target(selected)}</p>
          <p className="mt-2 text-[12.5px] text-navy-950 dark:text-slate-200">{selected.reason}</p>
          <p className="mt-1 text-[11.5px] text-slate-500">
            Asked by {selected.requested_by === me ? "you" : dir.name(selected.requested_by)} on {formatDateTime(selected.requested_at)}
            {selected.approved_by ? ` · approved by ${dir.name(selected.approved_by)}` : ""}
          </p>
          {selected.execution_result && <p className="mt-2 rounded-md bg-emerald-50 px-2 py-1.5 text-[12px] text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">{selected.execution_result}</p>}
          {selected.status === "PENDING" && (
            <div className="mt-3">
              <OperatorDecision
                key={`${selected.operator_action_id}-${selected.row_version}`}
                actionId={selected.operator_action_id}
                rowVersion={selected.row_version}
                requestedByMe={selected.requested_by === me}
                idempotencyKey={`${idempotencyKey}-${selected.operator_action_id}`}
              />
            </div>
          )}
        </div>
      )}
      <div className="px-4 py-4">
        <h2 className="mb-1 flex items-center gap-2 text-[16px] font-bold text-navy-950 dark:text-slate-100">
          <Wrench className="h-4 w-4" /> Ask for a repair
        </h2>
        <p className="mb-3 text-[12px] text-slate-600 dark:text-slate-400">For a workflow that stopped moving: a missed timer, a lost escalation, a task held by someone who left.</p>
        <OperatorRequestForm workflows={workflows} parked={parked} idempotencyKey={idempotencyKey} defaultTarget={query.target} />
      </div>
    </aside>
  );
}
