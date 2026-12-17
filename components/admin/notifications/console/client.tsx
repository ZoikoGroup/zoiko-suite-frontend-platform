"use client";

// The inbox's two writes, both on the reader's own data: marking notices read
// and the Preferences dialog. The service decides; these show what it said.

import { useActionState, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Check, Settings, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { NotificationPreferences } from "@/lib/api/notifications";
import { markReadAction, savePreferencesAction } from "@/app/admin/notifications/inbox-actions";
import { IDLE_INBOX_STATE, IDLE_PREFERENCES_STATE, type InboxActionState } from "@/app/admin/notifications/state";
import { NOTIFICATIONS_CHANGED } from "@/lib/notification-events";
import { INK, MUTED, NAVY, OUTLINE } from "./palette";

// ── mark read ───────────────────────────────────────────────────────────────

function Submit({ className, children, pendingLabel, disabled, testId }: { className: string; children: ReactNode; pendingLabel: string; disabled?: boolean; testId?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={disabled || pending} aria-busy={pending} data-testid={testId} className={cn(className, "disabled:cursor-not-allowed disabled:opacity-60")}>
      {pending ? pendingLabel : children}
    </button>
  );
}

/**
 * Mark, then tell the top-bar bell to re-read now rather than at its next
 * 60 s poll. Signalled here, when the server answers, not from an effect: the
 * same answer refreshes the page, which usually unmounts this button (the
 * details card swaps it for "Read"), so an effect would never run.
 */
async function markAndSignal(prev: InboxActionState, fd: FormData): Promise<InboxActionState> {
  const result = await markReadAction(prev, fd);
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
  return result;
}

/** One form that marks every id given; shows the service's answer under it. */
export function MarkReadButton({
  ids,
  className,
  children,
  testId,
  align = "right",
}: {
  ids: string[];
  className: string;
  children: ReactNode;
  testId?: string;
  align?: "left" | "right";
}) {
  const [state, action] = useActionState(markAndSignal, IDLE_INBOX_STATE);
  return (
    <form action={action} className="relative">
      {ids.map((id) => (
        <input key={id} type="hidden" name="id" value={id} />
      ))}
      <Submit className={className} pendingLabel="Marking…" disabled={ids.length === 0} testId={testId}>
        {children}
      </Submit>
      {state.status === "error" && (
        <p
          role="alert"
          className={cn(
            "absolute top-[calc(100%+6px)] z-20 w-[260px] rounded-[8px] border border-rose-200 bg-white px-3 py-2 text-[12px] leading-snug text-rose-700 shadow-lg dark:border-rose-500/30 dark:bg-slate-900 dark:text-rose-300",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}

// ── preferences ─────────────────────────────────────────────────────────────

const FALLBACK_ZONES = ["UTC", "Europe/London", "Europe/Dublin", "Europe/Paris", "Europe/Berlin", "Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "America/New_York", "America/Chicago", "America/Los_Angeles", "Australia/Sydney"];

function zones(): string[] {
  try {
    const all = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone");
    if (all && all.length) return ["UTC", ...all.filter((z) => z !== "UTC")];
  } catch {
    // fall through
  }
  return FALLBACK_ZONES;
}

const LABEL = "block text-[12.5px] font-semibold text-[#14223d] dark:text-slate-200";
const INPUT =
  "h-[38px] w-full rounded-[8px] border border-[#dfe4ec] bg-white px-3 text-[13px] text-[#0b1b3a] outline-none focus:border-[#245b92] focus:ring-2 focus:ring-[#245b92]/15 disabled:bg-slate-50 disabled:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

export function PreferencesDialog({ prefs, error }: { prefs: NotificationPreferences | null; error?: string }) {
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => {
          setRound((r) => r + 1);
          setOpen(true);
        }}
        data-testid="nt-preferences"
        className={cn("inline-flex h-[44px] items-center gap-[10px] rounded-[9px] px-[18px] text-[15px] font-semibold", OUTLINE)}
      >
        <Settings className="h-[16px] w-[16px]" aria-hidden /> Preferences
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/40 p-4 pt-[10vh]" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="nt-pref-title" className="w-full max-w-[520px] rounded-[14px] bg-white shadow-2xl dark:bg-slate-900" data-testid="nt-preferences-dialog">
            <div className="flex items-start justify-between gap-4 border-b border-[#edf0f4] px-6 py-4 dark:border-slate-800">
              <div>
                <h2 id="nt-pref-title" className={cn("text-[18px] font-bold", INK)}>
                  Notification preferences
                </h2>
                <p className={cn("mt-1 text-[13px] leading-snug", MUTED)}>How routine notices reach you. Only you can change these.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800">
                <X className="h-5 w-5" />
              </button>
            </div>
            {prefs ? (
              <PreferencesForm key={round} prefs={prefs} onClose={() => setOpen(false)} />
            ) : (
              <div className="px-6 py-6">
                <p className="rounded-[8px] border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                  Your preferences could not be read{error ? `: ${error}` : ""}. Nothing can be changed until they can.
                </p>
                <div className="mt-5 flex justify-end">
                  <button type="button" onClick={() => setOpen(false)} className={cn("h-[38px] rounded-[8px] px-4 text-[13px] font-semibold", OUTLINE)}>
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function PreferencesForm({ prefs, onClose }: { prefs: NotificationPreferences; onClose: () => void }) {
  const [state, action] = useActionState(savePreferencesAction, IDLE_PREFERENCES_STATE);
  const [quiet, setQuiet] = useState(!!prefs.quiet_hours_start);
  const zoneList = useMemo(() => zones(), []);
  const browserZone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  }, []);
  const zone = prefs.time_zone || browserZone;
  const options = zoneList.includes(zone) ? zoneList : [zone, ...zoneList];
  const muted = new Set(prefs.muted_channels ?? []);

  return (
    <form action={action} className="space-y-5 px-6 py-5">
      <input type="hidden" name="version" value={prefs.version ?? 0} />
      <input type="hidden" name="channel_order" value={JSON.stringify(prefs.channel_order ?? [])} />
      {prefs.locale && <input type="hidden" name="locale" value={prefs.locale} />}

      <fieldset>
        <legend className={LABEL}>Channels</legend>
        <p className={cn("mt-1 text-[12.5px]", MUTED)}>Tick a channel to stop routine (operational) notices arriving there. A muted notice is kept on record as not delivered.</p>
        <div className="mt-3 space-y-2">
          {(
            [
              ["IN_APP", "Mute in-app notices", "The bell and this inbox."],
              ["EMAIL", "Mute email", "Messages to the address on your identity record."],
            ] as const
          ).map(([c, label, hint]) => (
            <label key={c} className="flex cursor-pointer items-start gap-3 rounded-[8px] border border-[#e4e9f0] px-3 py-2.5 hover:bg-[#f8fafc] dark:border-slate-700 dark:hover:bg-slate-800">
              <input type="checkbox" name={`mute_${c}`} defaultChecked={muted.has(c)} className="mt-0.5 h-4 w-4 accent-[#0b315e]" data-testid={`nt-mute-${c}`} />
              <span>
                <span className={cn("block text-[13px] font-semibold", INK)}>{label}</span>
                <span className={cn("block text-[12px]", MUTED)}>{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <label className="flex cursor-pointer items-center gap-3">
          <input type="checkbox" name="quiet" checked={quiet} onChange={(e) => setQuiet(e.target.checked)} className="h-4 w-4 accent-[#0b315e]" data-testid="nt-quiet" />
          <span className={LABEL}>Quiet hours</span>
        </label>
        <p className={cn("mt-1 pl-7 text-[12.5px]", MUTED)}>Routine emails wait until quiet hours end. In-app notices still land in your inbox, since they never interrupt you.</p>
        <div className="mt-3 grid grid-cols-2 gap-3 pl-7">
          <label className="block">
            <span className={cn("mb-1 block text-[12px]", MUTED)}>From</span>
            <input type="time" name="quiet_start" defaultValue={prefs.quiet_hours_start ?? "20:00"} disabled={!quiet} className={INPUT} />
          </label>
          <label className="block">
            <span className={cn("mb-1 block text-[12px]", MUTED)}>Until</span>
            <input type="time" name="quiet_end" defaultValue={prefs.quiet_hours_end ?? "07:00"} disabled={!quiet} className={INPUT} />
          </label>
          <label className="col-span-2 block">
            <span className={cn("mb-1 block text-[12px]", MUTED)}>Time zone</span>
            <select name="time_zone" defaultValue={zone} className={INPUT}>
              {options.map((z) => (
                <option key={z} value={z}>
                  {z.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </label>
        </div>
      </fieldset>

      <p className="rounded-[8px] border border-[#f3e3c3] bg-[#fffaf0] px-3 py-2 text-[12.5px] leading-snug text-[#8a6a35] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        Security and other mandatory notices always reach you, whatever you choose here.
      </p>

      {state.status !== "idle" && (
        <p
          role={state.status === "error" ? "alert" : "status"}
          data-testid="nt-preferences-result"
          className={cn(
            "flex items-start gap-2 rounded-[8px] px-3 py-2 text-[12.5px]",
            state.status === "saved"
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200"
              : "bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200",
          )}
        >
          {state.status === "saved" && <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
          {state.message}
        </p>
      )}

      <div className="flex justify-end gap-2 border-t border-[#edf0f4] pt-4 dark:border-slate-800">
        <button type="button" onClick={onClose} className={cn("h-[38px] rounded-[8px] px-4 text-[13px] font-semibold", OUTLINE)}>
          {state.status === "saved" ? "Close" : "Cancel"}
        </button>
        {state.status !== "saved" && (
          <Submit className={cn("h-[38px] rounded-[8px] px-5 text-[13px] font-semibold", NAVY)} pendingLabel="Saving…" testId="nt-preferences-save">
            Save preferences
          </Submit>
        )}
      </div>
    </form>
  );
}
