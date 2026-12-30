"use client";

// Forms for the work queue, operator repairs, emergency approval and the
// requester's withdrawal. Each posts to a Server Action in
// app/admin/workflows/actions.ts; workflow-svc decides every refusal (four
// eyes, break-glass basis, who may complete a review) and the forms explain it.

import { useActionState, useState } from "react";
import { Check, Hand, LogOut, Siren, Undo2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui";
import { ResultBanner, type BannerTone } from "@/components/admin/shared/ResultBanner";
import { FIELD, HINT, LABEL, OPTIONAL } from "@/components/admin/shared/form";
import {
  decideOperatorActionAction,
  emergencyApproveAction,
  lifecycleAction,
  requestOperatorActionAction,
  workItemAction,
} from "@/app/admin/workflows/actions";
import { IDLE_LIFECYCLE, type LifecycleState } from "@/app/admin/workflows/state";
import { OPERATOR_KINDS, type OperatorActionKind } from "@/lib/api/workflow-ops";

const TONE: Record<string, BannerTone> = { idle: "neutral", done: "success", refused: "warning", error: "error" };

function Banner({ state }: { state: LifecycleState }) {
  return <ResultBanner tone={TONE[state.status] ?? "neutral"} message={"message" in state ? state.message : undefined} />;
}

/** What a command leaves once its workflow has closed: only its result, if it has one. */
function ClosedResult({ state }: { state: LifecycleState }) {
  return "message" in state && state.message ? <Banner state={state} /> : null;
}

/**
 * The requester's way out: withdraw an open request (cancel under WORKFLOW_CANCEL).
 * `closed`: the workflow is no longer open. The drawer keeps this mounted so the
 * result of a withdrawal survives the refresh that closes the workflow.
 */
export function WithdrawRequest({ workflowId, rowVersion, idempotencyKey, closed = false }: { workflowId: string; rowVersion?: number; idempotencyKey: string; closed?: boolean }) {
  const [state, run, pending] = useActionState<LifecycleState, FormData>(lifecycleAction, IDLE_LIFECYCLE);
  const [confirm, setConfirm] = useState(false);
  if (closed) return <ClosedResult state={state} />;
  return (
    <form action={run} className="space-y-2" data-testid="workflow-withdraw">
      <input type="hidden" name="workflow_instance_id" value={workflowId} />
      <input type="hidden" name="command" value="cancel" />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      {rowVersion !== undefined && <input type="hidden" name="row_version" value={rowVersion} />}
      <p className="text-[12px] text-slate-600 dark:text-slate-300">
        You started this request, so you do not decide it. You can withdraw it while it is open; the approvers are told.
      </p>
      {confirm ? (
        <div className="grid grid-cols-2 gap-2">
          <Button type="submit" variant="secondary" loading={pending} className="border-rose-300 text-rose-700 hover:bg-rose-50">
            <LogOut className="h-4 w-4" /> Yes, withdraw
          </Button>
          <Button type="button" variant="secondary" onClick={() => setConfirm(false)} disabled={pending}>
            Keep it
          </Button>
        </div>
      ) : (
        <Button type="button" variant="secondary" className="w-full" onClick={() => setConfirm(true)}>
          <Undo2 className="h-4 w-4" /> Withdraw request
        </Button>
      )}
      <Banner state={state} />
    </form>
  );
}

// ── work queue ───────────────────────────────────────────────────────────────

export function WorkItemCommands({
  itemId,
  rowVersion,
  state,
  mine,
  review,
  idempotencyKey,
}: {
  itemId: string;
  rowVersion: number;
  state: string;
  /** The viewer holds the claim. */
  mine: boolean;
  /** An emergency review: the outcome is UPHELD or REMEDIATION_REQUIRED. */
  review: boolean;
  idempotencyKey: string;
}) {
  const [result, run, pending] = useActionState<LifecycleState, FormData>(workItemAction, IDLE_LIFECYCLE);
  const hidden = (command: string) => (
    <>
      <input type="hidden" name="work_item_id" value={itemId} />
      <input type="hidden" name="row_version" value={rowVersion} />
      <input type="hidden" name="idempotency_key" value={`${idempotencyKey}-${command}`} />
      <input type="hidden" name="command" value={command} />
    </>
  );
  if (state !== "UNASSIGNED" && state !== "CLAIMED") return <Banner state={result} />;
  return (
    <div className="space-y-3">
      {state === "UNASSIGNED" && (
        <form action={run}>
          {hidden("claim")}
          <Button type="submit" variant="accent" className="w-full" loading={pending}>
            <Hand className="h-4 w-4" /> Claim this task
          </Button>
          <p className={HINT}>Claiming makes it yours, so nobody works it twice.</p>
        </form>
      )}
      {state === "CLAIMED" && mine && (
        <form action={run} className="space-y-2">
          {hidden("complete")}
          {review && (
            <div>
              <label htmlFor={`outcome-${itemId}`} className={LABEL}>Review outcome</label>
              <select id={`outcome-${itemId}`} name="review_outcome" defaultValue="UPHELD" className={FIELD}>
                <option value="UPHELD">Upheld: the emergency was justified</option>
                <option value="REMEDIATION_REQUIRED">Remediation required</option>
              </select>
            </div>
          )}
          <div>
            <label htmlFor={`notes-${itemId}`} className={LABEL}>What you found</label>
            <textarea id={`notes-${itemId}`} name="notes" rows={3} maxLength={2000} required className={FIELD} />
          </div>
          <Button type="submit" variant="accent" className="w-full" loading={pending}>
            <Check className="h-4 w-4" /> Complete task
          </Button>
        </form>
      )}
      {state === "CLAIMED" && mine && (
        <form action={run}>
          {hidden("release")}
          <Button type="submit" variant="secondary" size="sm" className="w-full" disabled={pending}>
            Release back to the queue
          </Button>
        </form>
      )}
      {state === "CLAIMED" && !mine && (
        <p className="text-[12px] text-slate-600 dark:text-slate-300">Someone else holds this task. An operator can release it from the Operations tab.</p>
      )}
      <Banner state={result} />
    </div>
  );
}

// ── operator repairs ─────────────────────────────────────────────────────────

export function OperatorRequestForm({
  workflows,
  parked,
  idempotencyKey,
  defaultTarget,
}: {
  /** Open workflows that may be repaired, most likely stuck first. */
  workflows: { id: string; label: string }[];
  /** Parked outbox events that may be re-sent. */
  parked: { id: string; label: string }[];
  idempotencyKey: string;
  defaultTarget?: string;
}) {
  const [state, run, pending] = useActionState<LifecycleState, FormData>(requestOperatorActionAction, IDLE_LIFECYCLE);
  const [kind, setKind] = useState<OperatorActionKind>("RETRY_TIMER");
  const meta = OPERATOR_KINDS.find((k) => k.kind === kind)!;
  const targets = meta.target === "event" ? parked : workflows;
  return (
    <form action={run} className="space-y-3" data-testid="operator-request">
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      <div>
        <label htmlFor="op-kind" className={LABEL}>Repair</label>
        <select id="op-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as OperatorActionKind)} className={FIELD}>
          {OPERATOR_KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.label}
              {k.highRisk ? " (second person)" : ""}
            </option>
          ))}
        </select>
        <p className={HINT}>{meta.help}</p>
      </div>
      <div>
        <label htmlFor="op-target" className={LABEL}>{meta.target === "event" ? "Parked event" : "Workflow"}</label>
        {targets.length ? (
          <select key={meta.target} id="op-target" name="target" required defaultValue={meta.target === "workflow" ? (defaultTarget ?? "") : ""} className={FIELD}>
            <option value="" disabled>
              {meta.target === "event" ? "Choose a parked event…" : "Choose an open workflow…"}
            </option>
            {targets.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        ) : meta.target === "event" ? (
          <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2 text-[12px] text-slate-500 dark:border-slate-700">No event is parked: every delivery went through or is still retrying.</p>
        ) : (
          <input id="op-target" name="target" required placeholder="Workflow ID (UUID)" className={cn(FIELD, "font-mono text-xs")} />
        )}
      </div>
      <div>
        <label htmlFor="op-reason" className={LABEL}>Reason</label>
        <textarea id="op-reason" name="reason" rows={2} maxLength={2000} required placeholder="What is stuck, and how you know" className={FIELD} />
      </div>
      <Button type="submit" variant={meta.highRisk ? "secondary" : "accent"} className="w-full" loading={pending} disabled={meta.target === "event" && !parked.length}>
        {meta.highRisk ? "Ask for approval" : "Run repair"}
      </Button>
      <Banner state={state} />
    </form>
  );
}

export function OperatorDecision({ actionId, rowVersion, requestedByMe, idempotencyKey }: { actionId: string; rowVersion: number; requestedByMe: boolean; idempotencyKey: string }) {
  const [state, run, pending] = useActionState<LifecycleState, FormData>(decideOperatorActionAction, IDLE_LIFECYCLE);
  const [reason, setReason] = useState("");
  return (
    <form className="space-y-2">
      <input type="hidden" name="operator_action_id" value={actionId} />
      <input type="hidden" name="row_version" value={rowVersion} />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      <input type="hidden" name="reason" value={reason} />
      {requestedByMe ? (
        <p className="text-[12px] text-amber-700 dark:text-amber-300">You asked for this repair, so someone else must approve it. You can withdraw it.</p>
      ) : null}
      <label htmlFor={`op-why-${actionId}`} className={LABEL}>
        Comment <span className={OPTIONAL}>(required to turn it down)</span>
      </label>
      <textarea id={`op-why-${actionId}`} rows={2} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} className={FIELD} />
      <div className="grid grid-cols-2 gap-2">
        {!requestedByMe && (
          <Button
            type="submit"
            variant="accent"
            loading={pending}
            formAction={(fd) => {
              fd.set("decision", "approve");
              run(fd);
            }}
          >
            <Check className="h-4 w-4" /> Approve & run
          </Button>
        )}
        <Button
          type="submit"
          variant="secondary"
          disabled={pending}
          className={requestedByMe ? "col-span-2" : undefined}
          formAction={(fd) => {
            fd.set("decision", "reject");
            run(fd);
          }}
        >
          <X className="h-4 w-4" /> {requestedByMe ? "Withdraw" : "Turn down"}
        </Button>
      </div>
      <Banner state={state} />
    </form>
  );
}

// ── emergency approval ───────────────────────────────────────────────────────

const EMERGENCY_REASONS = [
  ["SUPPLIER_OUTAGE", "Supplier or service outage"],
  ["SAFETY_RISK", "Safety or security risk"],
  ["REGULATORY_DEADLINE", "Regulatory deadline today"],
  ["APPROVER_UNREACHABLE", "Every approver is unreachable"],
] as const;

export function EmergencyApprovalForm({
  workflowId,
  rowVersion,
  idempotencyKey,
  quorumStage,
  overdue,
  closed = false,
}: {
  workflowId: string;
  rowVersion?: number;
  idempotencyKey: string;
  /** The current stage is a quorum: QUORUM is what an emergency bypasses. */
  quorumStage: boolean;
  /** The current stage is past its deadline or escalated: TIMING applies. */
  overdue: boolean;
  /**
   * The workflow is no longer open. An emergency approval of its last stage
   * closes it, and the drawer keeps this mounted so the result (which points
   * to the review task) is still shown after the refresh.
   */
  closed?: boolean;
}) {
  const [state, run, pending] = useActionState<LifecycleState, FormData>(emergencyApproveAction, IDLE_LIFECYCLE);
  if (closed) return <ClosedResult state={state} />;
  return (
    <details className="group rounded-lg border border-rose-200 dark:border-rose-500/30" data-testid="emergency-approve">
      <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 text-[13px] font-semibold text-rose-800 dark:text-rose-200 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          <Siren className="h-4 w-4" /> Emergency approval
        </span>
        <span className="text-rose-400 transition-transform group-open:rotate-90">›</span>
      </summary>
      <form action={run} className="space-y-2 border-t border-rose-100 p-3 dark:border-rose-500/20">
        <input type="hidden" name="workflow_instance_id" value={workflowId} />
        <input type="hidden" name="idempotency_key" value={idempotencyKey} />
        {rowVersion !== undefined && <input type="hidden" name="row_version" value={rowVersion} />}
        <p className="text-[12px] leading-snug text-slate-600 dark:text-slate-300">
          Only under a live break-glass session that covers WORKFLOW_APPROVE (Authorization → Break-glass). It decides the current stage; later
          stages still run. A review task is filed that you cannot complete.
        </p>
        <div>
          <label htmlFor={`bg-${workflowId}`} className={LABEL}>Break-glass session ID</label>
          <input id={`bg-${workflowId}`} name="break_glass_session_id" required autoComplete="off" placeholder="UUID of your live session" className={cn(FIELD, "font-mono text-xs")} />
        </div>
        <fieldset>
          <legend className={LABEL}>What it bypasses</legend>
          <div className="flex flex-wrap gap-3 text-[12.5px] text-navy-950 dark:text-slate-200">
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" name="conditions" value="TIMING" defaultChecked={overdue} /> The deadline (stage overdue)
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" name="conditions" value="QUORUM" defaultChecked={quorumStage} /> The quorum
            </label>
          </div>
          {!overdue && !quorumStage && (
            <p className={cn(HINT, "text-amber-700 dark:text-amber-300")}>This stage is neither overdue nor a quorum, so workflow-svc will refuse an emergency: decide it the normal way.</p>
          )}
        </fieldset>
        <div>
          <label htmlFor={`bg-reason-${workflowId}`} className={LABEL}>Why it is an emergency</label>
          <select id={`bg-reason-${workflowId}`} name="reason_code" defaultValue={EMERGENCY_REASONS[0][0]} className={FIELD}>
            {EMERGENCY_REASONS.map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`bg-text-${workflowId}`} className={LABEL}>Explanation</label>
          <textarea id={`bg-text-${workflowId}`} name="rationale" rows={2} maxLength={1000} required className={FIELD} />
        </div>
        <div>
          <label htmlFor={`bg-inc-${workflowId}`} className={LABEL}>
            Incident reference <span className={OPTIONAL}>(optional; the session&rsquo;s incident if empty)</span>
          </label>
          <input id={`bg-inc-${workflowId}`} name="incident_ref" maxLength={120} className={FIELD} />
        </div>
        <Button type="submit" variant="secondary" className="w-full border-rose-300 text-rose-700 hover:bg-rose-50" loading={pending}>
          <Siren className="h-4 w-4" /> Approve under break-glass
        </Button>
        <Banner state={state} />
      </form>
    </details>
  );
}
