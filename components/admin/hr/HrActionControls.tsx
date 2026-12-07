"use client";

import { useEffect, useState, useTransition } from "react";
import { Badge } from "@/components/ui";
import {
  assignWorkforceActionAction,
  loadWorkforceDetailAction,
  transitionWorkforceActionAction,
  type WorkforceActionResult,
} from "@/app/admin/hr/workforce-actions";
import type { WorkforcePermitted, WorkforceReceipt } from "@/lib/api/workforce";
import {
  ACTION_STATE_LABEL,
  transitionNeedsReason,
  transitionTakesEvidence,
  type ActionState,
  type RegisterRow,
} from "@/lib/hr-console";
import { formatDateTime } from "@/lib/format";
import { canOfferHandoff } from "@/lib/hr-handoff";
import type { WorkforceHandoff } from "@/lib/api/workforce";
import { HrHandoffPanel } from "./HrHandoffPanel";

const MOVE_LABEL: Record<ActionState, string> = {
  OPEN: "Reopen",
  IN_PROGRESS: "Start / resume",
  WAITING_REVIEW: "Submit for review",
  BLOCKED: "Mark blocked",
  COMPLETED: "Verify and complete",
  CANCELLED: "Cancel",
};

type Detail =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      permitted: WorkforcePermitted[];
      receipts: WorkforceReceipt[];
    };

/**
 * Register controls for one registered action: the next steps this person is
 * authorised for, the guarded form that sends them, and the receipt trail.
 * Buttons only offer what the service reports as authorised; the service still
 * re-checks authorization, version and every guard when the command arrives.
 */
export function HrActionControls({
  row,
  principalId,
  onHandoffRead,
}: {
  row: RegisterRow;
  principalId: string;
  onHandoffRead?: (actionId: string, handoff: WorkforceHandoff | null) => void;
}) {
  const info = row.registered!;
  // The result is stored with the key it was read for, so a result for an older
  // version or action is never shown as current and no state is set in the effect.
  const [loaded, setLoaded] = useState<{ key: string; detail: Detail } | null>(
    null,
  );
  const [target, setTarget] = useState<ActionState | null>(null);
  const [reason, setReason] = useState("");
  const [evidence, setEvidence] = useState("");
  // One key per decision attempt: a double click or a retry after a lost
  // response replays the same command rather than recording it twice.
  const [attemptKey, setAttemptKey] = useState(() => crypto.randomUUID());
  const [notice, setNotice] = useState<WorkforceActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  // Bumped after a successful command so the receipt trail is read again.
  const [reload, setReload] = useState(0);

  const key = `${info.actionId}:${info.version}:${reload}`;
  useEffect(() => {
    let cancelled = false;
    loadWorkforceDetailAction(info.actionId).then((res) => {
      if (cancelled) return;
      setLoaded({
        key,
        detail: res.ok
          ? {
              status: "ready",
              permitted: res.permitted,
              receipts: res.receipts,
            }
          : { status: "error", message: res.message },
      });
    });
    return () => {
      cancelled = true;
    };
  }, [info.actionId, key]);
  const detail: Detail =
    loaded && loaded.key === key ? loaded.detail : { status: "loading" };

  const send = (fn: () => Promise<WorkforceActionResult>) =>
    startTransition(async () => {
      const res = await fn();
      setNotice(res);
      if (res.ok) {
        setTarget(null);
        setReason("");
        setEvidence("");
        setAttemptKey(crypto.randomUUID());
        setReload((n) => n + 1);
      }
    });

  const final = row.state === "COMPLETED" || row.state === "CANCELLED";
  const needsReason = target ? transitionNeedsReason(row.state, target) : false;
  const takesEvidence = target
    ? transitionTakesEvidence(row.state, target)
    : false;
  const assignedToMe = info.assignedTo === principalId;

  return (
    <div className="mt-5 space-y-4">
      <h4 className="text-sm font-bold">Register</h4>
      <dl className="space-y-1.5 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-slate-500">Version</dt>
          <dd className="font-semibold tabular-nums">{info.version}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-slate-500">Assigned to</dt>
          <dd className="font-semibold">
            {info.assignedTo
              ? assignedToMe
                ? "You"
                : info.assignedTo.slice(0, 8)
              : "Nobody yet"}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-slate-500">Evidence</dt>
          <dd className="font-semibold">
            {info.redacted
              ? "Restricted"
              : `${info.evidenceRefs.length} reference${info.evidenceRefs.length === 1 ? "" : "s"}`}
          </dd>
        </div>
      </dl>

      {notice && (
        <p
          role={notice.ok ? "status" : "alert"}
          className={`rounded-lg px-3 py-2 text-xs ${
            notice.ok
              ? "bg-emerald-50 text-emerald-800"
              : "bg-rose-50 text-rose-800"
          }`}
        >
          {notice.message}
        </p>
      )}

      {final ? (
        <p className="text-xs text-slate-500">
          This action is {ACTION_STATE_LABEL[row.state].toLowerCase()} and is
          final. Its receipts below cannot be changed; a correction is a new
          receipt.
        </p>
      ) : detail.status === "ready" ? (
        <div className="space-y-2">
          {!info.assignedTo && (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                send(() =>
                  assignWorkforceActionAction({
                    actionId: info.actionId,
                    assignTo: "me",
                    expectedVersion: info.version,
                    reason: "",
                    attemptKey,
                  }),
                )
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-slate-600"
            >
              Assign to me
            </button>
          )}
          <div className="flex flex-wrap gap-2">
            {detail.permitted.map((p) => (
              <button
                key={p.next_state}
                type="button"
                disabled={pending || !p.authorized}
                aria-pressed={target === p.next_state}
                title={
                  p.authorized
                    ? undefined
                    : `You do not hold ${p.required_action} on this entity`
                }
                onClick={() => {
                  setTarget(p.next_state as ActionState);
                  setNotice(null);
                }}
                className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40 ${
                  target === p.next_state
                    ? "border-navy-600 bg-navy-700 text-white"
                    : "border-slate-300 dark:border-slate-600"
                }`}
              >
                {MOVE_LABEL[p.next_state as ActionState] ?? p.next_state}
                {!p.authorized && " (not permitted)"}
              </button>
            ))}
          </div>

          {target && (
            <form
              className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700"
              onSubmit={(e) => {
                e.preventDefault();
                send(() =>
                  transitionWorkforceActionAction({
                    actionId: info.actionId,
                    nextState: target,
                    fromState: row.state,
                    expectedVersion: info.version,
                    reason,
                    evidenceRef: evidence,
                    attemptKey,
                  }),
                );
              }}
            >
              <p className="text-xs font-semibold">
                {ACTION_STATE_LABEL[row.state]} → {ACTION_STATE_LABEL[target]}
              </p>
              <label className="block text-xs">
                Reason{needsReason ? " (required)" : " (optional)"}
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required={needsReason}
                  maxLength={2000}
                  rows={2}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-transparent px-2 py-1.5 text-sm dark:border-slate-600"
                />
              </label>
              {(takesEvidence || target === "COMPLETED") && (
                <label className="block text-xs">
                  Evidence reference
                  {takesEvidence && info.evidenceRefs.length === 0
                    ? " (required)"
                    : " (optional)"}
                  <input
                    value={evidence}
                    onChange={(e) => setEvidence(e.target.value)}
                    maxLength={2000}
                    placeholder="e.g. a document id in the vault"
                    className="mt-1 w-full rounded-md border border-slate-300 bg-transparent px-2 py-1.5 text-sm dark:border-slate-600"
                  />
                </label>
              )}
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={pending}
                  className="rounded-md bg-navy-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {pending ? "Sending…" : "Confirm"}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setTarget(null)}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-600"
                >
                  Back
                </button>
              </div>
              <p className="text-xs text-slate-500">
                The service re-checks your authorisation, the version and every
                rule before it records anything.
              </p>
            </form>
          )}
        </div>
      ) : detail.status === "error" ? (
        <p role="alert" className="text-xs text-rose-700">
          {detail.message}
        </p>
      ) : (
        <p className="text-xs text-slate-500">Loading register details…</p>
      )}

      <div>
        <h4 className="text-sm font-bold">Receipts</h4>
        {detail.status === "ready" ? (
          detail.receipts.length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">No receipt yet.</p>
          ) : (
            <ol className="mt-2 space-y-2 border-l border-slate-200 pl-3 text-xs dark:border-slate-700">
              {detail.receipts.map((r) => (
                <li key={r.receipt_id}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="neutral">{r.kind.toLowerCase()}</Badge>
                    <span className="font-semibold">
                      {r.from_state
                        ? `${ACTION_STATE_LABEL[r.from_state]} → `
                        : ""}
                      {ACTION_STATE_LABEL[r.to_state]}
                    </span>
                  </div>
                  <div className="text-slate-500">
                    {formatDateTime(r.occurred_at)} · {r.actor_id.slice(0, 8)} ·
                    v{r.resulting_version} · {r.receipt_id.slice(0, 8)}
                  </div>
                  {r.redacted ? (
                    <div className="text-slate-500">Details restricted</div>
                  ) : (
                    r.reason && <div className="mt-0.5">{r.reason}</div>
                  )}
                </li>
              ))}
            </ol>
          )
        ) : (
          <p className="mt-1 text-xs text-slate-500">
            {detail.status === "error" ? "Unavailable." : "Loading…"}
          </p>
        )}
      </div>

      {canOfferHandoff(row) && (
        <HrHandoffPanel row={row} onRead={onHandoffRead} />
      )}
    </div>
  );
}
