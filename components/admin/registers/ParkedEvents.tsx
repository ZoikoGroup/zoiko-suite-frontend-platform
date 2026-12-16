// Events corporate-actions-svc could not deliver. After ten failed attempts the relay parks an event so the ones behind
// it keep flowing; here it is listed with its last error, and an operator who has fixed the cause requeues it. A list
// that could not be read says so: it is never drawn as empty.

import { CommandPanel } from "./CommandPanel";
import { commandsFor } from "@/lib/register-commands";
import type { ApiResult } from "@/lib/api/client";
import { ageText, parkedText, requeueText, type ParkedEvents } from "@/lib/api/outbox";

const AMBER = "rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200";
const PLAIN = "rounded-lg border border-slate-200 px-4 py-3 text-[12.5px] text-slate-600 dark:border-slate-800 dark:text-slate-300";

export function ParkedEventsView({ parked, entityId, correlationId }: { parked: ApiResult<ParkedEvents>; entityId: string; correlationId: string }) {
  if (!parked.ok) {
    return (
      <div className={AMBER}>
        The parked events could not be read: {parked.error.message}. Listing them needs the permission to read parked outbox events on this legal entity; it is held by the event delivery operator role.
      </div>
    );
  }
  const list = parked.data.parked ?? [];
  const requeue = commandsFor("outbox");
  return (
    <div className="space-y-2">
      <p className="text-[12px] text-slate-600 dark:text-slate-300">
        These events were committed but could not be delivered after ten attempts. Nothing behind them is held up. Fix the cause first, then requeue: the event is sent again as it was committed, and a consumer may see it twice.
      </p>
      {list.length === 0 ? (
        <p className={PLAIN}>No event is parked for this legal entity.</p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-[12.5px] dark:divide-slate-800 dark:border-slate-800">
          {list.map((e) => (
            <li key={e.outbox_event_id} className="space-y-1 px-4 py-2.5">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-semibold text-navy-950 dark:text-slate-100">{e.event_type}</span>
                <span className="text-[11.5px] text-slate-500">{e.aggregate_type} {e.aggregate_id}</span>
              </div>
              <div className="text-slate-700 dark:text-slate-300">
                {e.publish_attempts} failed attempts, event is {ageText(e.age_seconds)} old, {parkedText(e)}; {requeueText(e.requeues)}.
              </div>
              <div className="break-words text-[11.5px] text-slate-500">Last error: {e.last_error ?? "none recorded"}</div>
              {requeue.length > 0 && (
                <details className="pt-1">
                  <summary className="cursor-pointer text-[12px] font-semibold text-navy-950 dark:text-slate-100">Requeue this event</summary>
                  <div className="pt-3">
                    <CommandPanel commands={requeue} recordId={e.outbox_event_id} entityId={entityId} correlationId={correlationId} />
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
