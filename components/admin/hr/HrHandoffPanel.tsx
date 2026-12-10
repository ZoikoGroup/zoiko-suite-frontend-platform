"use client";

import { useEffect, useState, useTransition } from "react";
import { Badge } from "@/components/ui";
import {
  loadHandoffAction,
  requestHandoffAction,
  retryHandoffAction,
  type WorkforceActionResult,
  type WorkforceHandoffRead,
} from "@/app/admin/hr/workforce-actions";
import type { WorkforceHandoff } from "@/lib/api/workforce";
import type { RegisterRow } from "@/lib/hr-console";
import { describeHandoff, nextHandoffStep, reasonText } from "@/lib/hr-handoff";
import { formatDateTime } from "@/lib/format";

const POLL_MS = 4000;

/**
 * The HR to Payroll handoff of one completed action (journey J06, AT-14).
 *
 * HR completion and Payroll's answer are shown as two separate facts: the action
 * stays "Completed" whatever Payroll says, and the handoff has its own status.
 * The buttons only offer what the handoff's state allows; the service still
 * re-checks authorisation, the version and every rule when a command arrives.
 */
export function HrHandoffPanel({
  row,
  onRead,
}: {
  row: RegisterRow;
  /** Told what the service holds, so the checklist line can show the same fact. */
  onRead?: (actionId: string, handoff: WorkforceHandoff | null) => void;
}) {
  const info = row.registered!;
  // Stored with the key it was read for, so a result for an older version or a
  // previous send is never shown as current and no state is set in the effect.
  const [loaded, setLoaded] = useState<{
    key: string;
    actionId: string;
    read: WorkforceHandoffRead;
  } | null>(null);
  const [reload, setReload] = useState(0);
  // One key per attempt: a double click or a retry after a lost response
  // replays the same request rather than sending twice.
  const [attemptKey, setAttemptKey] = useState(() => crypto.randomUUID());
  const [notice, setNotice] = useState<WorkforceActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  const key = `${info.actionId}:${reload}`;
  useEffect(() => {
    let cancelled = false;
    loadHandoffAction(info.actionId).then((read) => {
      if (cancelled) return;
      setLoaded({ key, actionId: info.actionId, read });
      if (read.ok) onRead?.(info.actionId, read.handoff);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info.actionId, key]);
  // The last result for THIS action stays on screen while a newer one loads, so
  // polling does not flash "Loading"; the buttons are off until it arrives.
  const read: WorkforceHandoffRead | null =
    loaded && loaded.actionId === info.actionId ? loaded.read : null;
  const refreshing = !loaded || loaded.key !== key;

  // While Payroll has not answered, look again every few seconds so the answer
  // appears without a manual reload. It stops as soon as the state is final or
  // the drawer closes; the timer, not the effect body, sets the state.
  const waiting =
    read?.ok === true && read.handoff?.handoff_state === "PENDING";
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => setReload((n) => n + 1), POLL_MS);
    return () => clearTimeout(t);
  }, [waiting, reload]);

  const send = (fn: () => Promise<WorkforceActionResult>) =>
    startTransition(async () => {
      const res = await fn();
      setNotice(res);
      if (res.ok) {
        setAttemptKey(crypto.randomUUID());
        setReload((n) => n + 1);
      }
    });

  return (
    <div className="mt-5 space-y-3">
      <h4 className="text-sm font-bold">Payroll handoff</h4>
      <p className="text-xs text-slate-500">
        HR completion and Payroll&apos;s answer are separate. This action stays
        completed whatever Payroll says.
      </p>

      {!read ? (
        <p className="text-xs text-slate-500">Loading handoff…</p>
      ) : !read.ok ? (
        <p role="alert" className="text-xs text-rose-700">
          {read.message}
        </p>
      ) : (
        <Body
          read={read}
          pending={pending}
          busy={pending || refreshing}
          onRequest={() =>
            send(() =>
              requestHandoffAction({
                actionId: info.actionId,
                version: info.version,
                attemptKey,
              }),
            )
          }
          onRetry={(handoffId, version) =>
            send(() =>
              retryHandoffAction({
                handoffId,
                expectedVersion: version,
                attemptKey,
              }),
            )
          }
        />
      )}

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
    </div>
  );
}

function Body({
  read,
  pending,
  busy,
  onRequest,
  onRetry,
}: {
  read: Extract<WorkforceHandoffRead, { ok: true }>;
  pending: boolean;
  busy: boolean;
  onRequest: () => void;
  onRetry: (handoffId: string, version: number) => void;
}) {
  const { handoff, receipts } = read;
  const view = describeHandoff(handoff);
  const step = nextHandoffStep(handoff);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={view.tone}>{view.label}</Badge>
        {handoff && (
          <span className="text-xs text-slate-500">
            to Payroll · attempt {handoff.attempts}
          </span>
        )}
      </div>
      <p className="text-xs">{view.detail}</p>

      {step === "request" && (
        <button
          type="button"
          disabled={busy}
          onClick={onRequest}
          className="w-full rounded-md bg-navy-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Sending…" : "Hand off to Payroll"}
        </button>
      )}
      {step === "retry" && handoff && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onRetry(handoff.handoff_id, handoff.row_version)}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-slate-600"
        >
          {pending ? "Sending…" : "Send to Payroll again"}
        </button>
      )}

      {receipts.length > 0 && (
        <ol className="space-y-2 border-l border-slate-200 pl-3 text-xs dark:border-slate-700">
          {receipts.map((r) => (
            <li key={r.receipt_id}>
              <div className="font-semibold">
                {r.kind === "REQUESTED"
                  ? "Sent to Payroll"
                  : r.kind === "RETRIED"
                    ? "Sent again"
                    : r.kind === "ACKNOWLEDGED"
                      ? "Payroll acknowledged"
                      : "Payroll rejected"}
                {r.kind === "REJECTED" && ` — ${reasonText(r.reason_code)}`}
              </div>
              <div className="text-slate-500">
                {formatDateTime(r.occurred_at)} · {r.actor_id.slice(0, 8)} · v
                {r.resulting_version} · {r.receipt_id.slice(0, 8)}
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
