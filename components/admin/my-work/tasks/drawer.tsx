// Approval details: the selected item beside the queue (mock). It is a
// preview — the decision is taken on the workflow page, where Approve,
// Request Changes, Reject and Escalate live, and "Review & decide" goes
// there. The item is read fresh when it opens (spec §8.3), and the checks box
// states only what the workflow record shows; authorization-svc rules on
// entity scope and authority when the decision is submitted.

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, CircleAlert, ExternalLink, Info, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import { humanizeKey } from "@/lib/humanize";
import type { MyWorkItem, WorkflowWithStages } from "@/lib/api/workflow";
import { sodFindings, stageLabel, type Directory, type WorkflowDetail } from "@/components/admin/workflow/console/data";
import { transitionText } from "@/components/admin/workflow/console/drawer";
import {
  buildRow,
  href,
  myDecisionOf,
  myPart,
  outcomeOf,
  utcDateTime,
  waitingOn,
  type Names,
  type Query,
  type TabKey,
  type TaskRow,
} from "@/lib/my-work-tasks";
import { DeadlineMark } from "./register";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-start gap-3 border-b border-slate-100 py-2.5 last:border-0 dark:border-slate-800">
      <dt className="text-[12.5px] text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 wrap-break-word text-[13px] font-semibold text-navy-950 dark:text-slate-100">{children}</dd>
    </div>
  );
}

type Check = { ok: boolean | null; label: string; text: string };

/** What the record shows about the caller's part in the current stage. */
function checksFor(row: TaskRow, wf: WorkflowWithStages, dir: Directory, me: string): Check[] {
  const stages = [...(wf.stages ?? [])].sort((a, b) => a.stage_order - b.stage_order);
  const part = myPart(row, me);
  const sod = sodFindings(wf, stages, dir).map((f) => f.text);
  if (wf.initiated_by === me) sod.unshift("You started this request, so you cannot decide it.");
  const other = stages.filter((s) => s.acted_by === me && s.stage_order !== row.current?.stage_order);
  if (other.length) sod.push(`You decided stage ${other.map((s) => s.stage_order).join(", ")}; nobody decides two stages.`);
  return [
    {
      ok: part ? true : false,
      label: "Assignment",
      text: part ?? (row.open ? "The current stage does not name you." : "The workflow is finished."),
    },
    { ok: sod.length === 0, label: "Separation of duties", text: sod.length ? [...new Set(sod)].join(" ") : "You did not start it and have not decided another stage." },
    { ok: null, label: "Entity & authority", text: "authorization-svc checks your entity scope and approval authority when you decide." },
  ];
}

export function TaskDrawer({
  detail,
  listed,
  tab,
  query,
  dir,
  names,
  me,
  now,
  horizon,
}: {
  detail: WorkflowDetail;
  /** The row as the list read it, when the item is in the open tab. */
  listed?: TaskRow;
  tab: TabKey;
  query: Query;
  dir: Directory;
  names: Names;
  me: string;
  now: number;
  horizon: number;
}) {
  const closeHref = href({ ...query, id: undefined }, { drawer: "closed" });
  const frame = (body: ReactNode, footer?: ReactNode) => (
    <aside
      aria-labelledby="ta-drawer-title"
      data-testid="ta-drawer"
      className="flex min-w-0 flex-col self-start overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between px-5 pb-3 pt-5">
        <h2 id="ta-drawer-title" className="text-[21px] font-bold tracking-tight text-navy-950 dark:text-slate-100">
          Approval details
        </h2>
        <Link href={closeHref} scroll={false} aria-label="Close details" className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-navy-900 dark:hover:bg-slate-800">
          <X className="h-5 w-5" />
        </Link>
      </div>
      {body}
      {footer && <div className="border-t border-slate-100 px-5 py-4 dark:border-slate-800">{footer}</div>}
    </aside>
  );

  const wf = detail.workflow.data;
  if (!wf) {
    const status = detail.workflow.error?.status;
    return frame(
      <p className="px-5 pb-6 text-[13px] text-slate-600 dark:text-slate-300">
        {status === 404
          ? "No workflow with that ID is visible to you."
          : status === 403
            ? "You cannot open this workflow: you are not on it and hold no read grant for its entity."
            : `The workflow could not be read. ${detail.workflow.error?.message ?? ""}`}
      </p>,
    );
  }

  // The fresh read is the truth; the listed row adds only what the list knows
  // (the caller's own last decision).
  const item: MyWorkItem = { ...(listed?.item ?? {}), ...wf, stages: wf.stages ?? [] } as MyWorkItem;
  const row = buildRow(item, names, now, horizon);
  const stages = [...item.stages].sort((a, b) => a.stage_order - b.stage_order);
  const outcome = outcomeOf(item, tab === "decide" && !!myPart(row, me));
  const trail = [...(detail.trail.data ?? [])].sort((a, b) => Date.parse(b.acted_at) - Date.parse(a.acted_at));
  const def = dir.definition(wf.workflow_definition_id);
  const full = `/admin/workflows/${wf.workflow_instance_id}?from=tasks`;
  const checks = tab === "decide" ? checksFor(row, wf, dir, me) : [];
  const allClear = checks.length > 0 && checks.every((c) => c.ok !== false);

  const body = (
    <>
      <div className="px-5">
        <div className="rounded-lg bg-slate-50 px-4 py-3.5 dark:bg-slate-800/50">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="min-w-0 text-[17px] font-bold leading-snug text-navy-950 dark:text-slate-100">{row.title}</p>
            <Badge tone={outcome.tone}>{outcome.label}</Badge>
          </div>
          <p className="mt-1 text-[12.5px] text-slate-500 dark:text-slate-400">
            <span className="font-mono" title={wf.workflow_instance_id}>
              {row.ref}
            </span>
            <span aria-hidden> · </span>
            {row.entity}
            {row.due && (
              <>
                <span aria-hidden> · </span>Due {utcDateTime(row.due)}
              </>
            )}
          </p>
        </div>

        <dl className="mt-2">
          <Fact label="Requester">{row.requester}</Fact>
          <Fact label="Decision type">{row.typeLabel}</Fact>
          <Fact label="Policy context">
            {def ? `${def.name?.trim() || row.typeLabel} v${wf.workflow_definition_version ?? def.version}` : wf.workflow_definition_id ? `Route v${wf.workflow_definition_version ?? "?"}` : `Ad-hoc route (${stages.length} stage${stages.length === 1 ? "" : "s"})`}
            {wf.causation_decision_id && (
              <Link href={`/admin/governance/decisions/${wf.causation_decision_id}`} className="block text-[12px] font-medium text-blue-700 hover:underline dark:text-blue-300">
                Resolves governance decision {wf.causation_decision_id.slice(0, 8)}…
              </Link>
            )}
          </Fact>
          <Fact label="Subject">
            {wf.subject_id ? (
              <span title={wf.subject_id}>
                {humanizeKey(wf.subject_type ?? "") || "Subject"} {wf.subject_id.length > 14 ? `${wf.subject_id.slice(0, 8)}…` : wf.subject_id}
                {wf.subject_version ? ` · v${wf.subject_version}` : ""}
              </span>
            ) : (
              <span className="font-normal text-slate-500">No record bound</span>
            )}
          </Fact>
          <Fact label="Stage">
            {row.open && row.current ? (
              <>
                Stage {row.current.stage_order} of {stages.length} · {stageLabel(row.current, dir)}
                {row.due && (
                  <span className="mt-0.5 block text-[12px]">
                    <DeadlineMark deadline={row.deadline} due={row.due} />
                  </span>
                )}
              </>
            ) : row.open ? (
              `Waiting on stage ${wf.current_stage}`
            ) : (
              `Finished${wf.completed_at ? ` ${utcDateTime(wf.completed_at)}` : ""}`
            )}
          </Fact>
          {tab === "requested" && <Fact label="Waiting on">{waitingOn(row, names.person)}</Fact>}
          <Fact label="Evidence">
            {detail.trail.error ? (
              <span className="font-normal text-amber-700 dark:text-amber-300">The audit trail could not be read</span>
            ) : (
              <Link href={`/admin/workflows/${wf.workflow_instance_id}?tab=audit&from=tasks`} className="text-blue-700 hover:underline dark:text-blue-300">
                {trail.length} audit entr{trail.length === 1 ? "y" : "ies"}
              </Link>
            )}
          </Fact>
        </dl>
      </div>

      {checks.length > 0 && (
        <div className="px-5 pt-1">
          <div
            data-testid="ta-checks"
            className={cn(
              "rounded-lg border px-4 py-3",
              allClear
                ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10"
                : "border-amber-200 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-500/10",
            )}
          >
            <p className={cn("flex items-center gap-2 text-[14.5px] font-bold", allClear ? "text-emerald-800 dark:text-emerald-300" : "text-amber-800 dark:text-amber-200")}>
              {allClear ? <ShieldCheck aria-hidden className="h-4.5 w-4.5" /> : <ShieldAlert aria-hidden className="h-4.5 w-4.5" />}
              Checks before you decide
            </p>
            <ul className="mt-1.5 space-y-1">
              {checks.map((c) => (
                <li key={c.label} className="text-[12.5px] leading-snug text-slate-700 dark:text-slate-300">
                  <span className={cn("font-semibold", c.ok === true && "text-emerald-700 dark:text-emerald-300", c.ok === false && "text-amber-800 dark:text-amber-200")}>
                    {c.ok === true ? "PASS" : c.ok === false ? "CHECK" : "AT DECISION"} · {c.label}:
                  </span>{" "}
                  {c.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {tab === "history" && item.my_last_action && (
        <div className="px-5 pt-1">
          <div className="rounded-lg border border-slate-200 px-4 py-3 dark:border-slate-700">
            <p className="text-[14px] font-bold text-navy-950 dark:text-slate-100">Your decision</p>
            <p className="mt-1 text-[12.5px] text-slate-700 dark:text-slate-300">
              <Badge tone={myDecisionOf(item.my_last_action).tone}>{myDecisionOf(item.my_last_action).label}</Badge>{" "}
              <span className="ml-1">{utcDateTime(item.my_last_action.acted_at)}</span>
            </p>
            {item.my_last_action.rationale && <p className="mt-1.5 text-[12.5px] italic text-slate-600 dark:text-slate-300">“{item.my_last_action.rationale}”</p>}
            {item.my_last_action.decision_id && (
              <Link
                href={`/admin/governance/decisions/${item.my_last_action.decision_id}`}
                className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-medium text-blue-700 hover:underline dark:text-blue-300"
              >
                Governance log record {item.my_last_action.decision_id.slice(0, 8)}… <ExternalLink aria-hidden className="h-3 w-3" />
              </Link>
            )}
          </div>
        </div>
      )}

      <section className="px-5 pb-1 pt-3.5" aria-label="Recent activity">
        <p className="mb-1.5 text-[13px] font-bold text-navy-950 dark:text-slate-100">Recent activity</p>
        {detail.trail.error ? (
          <p className="flex items-center gap-1.5 text-[12px] text-amber-700 dark:text-amber-300">
            <CircleAlert aria-hidden className="h-3.5 w-3.5" /> The trail could not be read.
          </p>
        ) : trail.length === 0 ? (
          <p className="text-[12px] text-slate-500">Nothing recorded yet.</p>
        ) : (
          <ol className="space-y-1">
            {trail.slice(0, 3).map((t, i) => (
              <li key={`${t.acted_at}-${i}`} className="text-[12px] leading-snug text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-navy-950 dark:text-slate-100">{utcDateTime(t.acted_at)}</span> – {transitionText(t, dir)}
              </li>
            ))}
          </ol>
        )}
      </section>

      {wf.workflow_status === "APPROVED" && (
        <p className="mx-5 mt-3 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-[12px] leading-relaxed text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
          <Info aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          The approval is recorded. The owning service carries out the outcome; this page does not track execution.
        </p>
      )}
      <div className="h-4" />
    </>
  );

  const footer =
    tab === "decide" && row.open ? (
      <div className="space-y-2">
        <Link
          href={full}
          data-testid="ta-review-decide"
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 text-[14px] font-semibold text-white shadow-sm hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:bg-blue-600 dark:hover:bg-blue-500"
        >
          Review &amp; decide
          <ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
        <p className="text-center text-[11.5px] text-slate-500 dark:text-slate-400">Approve, request changes, reject or escalate on the workflow page.</p>
      </div>
    ) : (
      <Link
        href={full}
        data-testid="ta-open-workflow"
        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white text-[13.5px] font-semibold text-navy-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <ExternalLink aria-hidden className="h-4 w-4" />
        Open workflow
      </Link>
    );

  return frame(body, footer);
}
