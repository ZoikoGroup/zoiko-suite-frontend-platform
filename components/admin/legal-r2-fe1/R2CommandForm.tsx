"use client";

// A form for one command of lib/legal-r2-fe1-commands.ts. It holds no legal rules and shows no optimistic state:
// the outcome is the service's answer, announced to assistive technology (role=alert for a refusal, role=status for
// an answer), with the stable reason code beside the plain-language reason.

import { useId, useState, useActionState } from "react";
import { Button } from "@/components/ui";
import { FIELD, HINT, LABEL, OPTIONAL } from "@/components/admin/shared/form";
import { runR2Action } from "@/app/admin/legal-r2-fe1/actions";
import { R2_IDLE, type R2State } from "@/app/admin/legal-r2-fe1/state";
import type { R2Command, R2Field } from "@/lib/legal-r2-fe1-commands";

export type SubOption = { value: string; label: string };

function Input({ f, uid, preset }: { f: R2Field; uid: string; preset?: string }) {
  const id = `${uid}-${f.name}`;
  const hintId = f.hint ? `${id}-hint` : undefined;
  return (
    <div>
      <label htmlFor={id} className={LABEL}>{f.label} {!f.required && <span className={OPTIONAL}>(optional)</span>}</label>
      {f.kind === "textarea" || f.kind === "json" ? (
        <textarea id={id} name={f.name} rows={f.kind === "json" ? 5 : 3} required={f.required} aria-describedby={hintId} spellCheck={f.kind === "json" ? false : undefined} defaultValue={preset} className={FIELD} />
      ) : f.kind === "select" ? (
        <select id={id} name={f.name} required={f.required} aria-describedby={hintId} defaultValue={preset ?? ""} className={FIELD}>
          <option value="" disabled={f.required}>{f.required ? "Choose…" : "—"}</option>
          {f.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ) : (
        <input id={id} name={f.name} type={f.kind === "date" ? "date" : f.kind === "number" ? "number" : "text"} min={f.kind === "number" ? 0 : undefined} step={f.kind === "number" ? 1 : undefined} required={f.required} aria-describedby={hintId} defaultValue={preset} className={FIELD} />
      )}
      {f.hint && <p id={hintId} className={HINT}>{f.hint}</p>}
    </div>
  );
}

const TONE: Record<string, string> = {
  ok: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200",
  warn: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200",
  bad: "border-red-200 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200",
};

const LABELS: Record<string, string> = {
  unauthorized: "Signed out", refused: "Not permitted", separation: "Separation of duties", stale: "Version conflict", version_required: "Version missing",
  conflict: "State conflict", unprocessable: "Not accepted", unavailable: "Not available", not_found: "Not found", error: "Failed",
};

function Outcome({ state, reloadHref }: { state: R2State; reloadHref: string }) {
  if (state.status === "idle") return null;
  if (state.status === "ok") {
    return (
      <div role="status" className={`rounded-lg border px-3 py-2 text-[12.5px] ${state.confirmed ? TONE.ok : TONE.warn}`}>
        <span className="font-semibold">{state.confirmed ? "Service confirmed. " : "Not confirmed. "}</span>{state.message}
      </div>
    );
  }
  const warn = state.status === "stale" || state.status === "version_required" || state.status === "conflict";
  return (
    <div role="alert" className={`rounded-lg border px-3 py-2 text-[12.5px] ${warn ? TONE.warn : TONE.bad}`}>
      <span className="font-semibold">{LABELS[state.status] ?? "Failed"}. </span>{state.message}
      {state.code && <span className="ml-1 font-mono text-[11.5px]">Reason code: {state.code}</span>}
      {(state.status === "stale" || state.status === "version_required") && <> <a href={reloadHref} className="font-semibold underline">Reload the record</a></>}
    </div>
  );
}

function Form({ cmd, recordId, entityId, correlationId, rowVersion, subOptions, presets, reloadHref, disabledReason }: Props & { disabledReason?: string }) {
  const [state, action, pending] = useActionState<R2State, FormData>(runR2Action, R2_IDLE);
  const uid = useId();
  const blocked = disabledReason || (cmd.version === "mandatory" && rowVersion === undefined ? "The service did not state this record's version, so this step cannot be taken from here." : "");
  return (
    <form action={action} className="space-y-4" aria-busy={pending}>
      <input type="hidden" name="command" value={cmd.key} />
      <input type="hidden" name="record_id" value={recordId ?? ""} />
      <input type="hidden" name="expected_version" value={rowVersion ?? ""} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <input type="hidden" name="correlation_id" value={`${correlationId}:${cmd.key}`} />
      <p className="text-[12.5px] text-slate-500 dark:text-slate-400">{cmd.description}</p>
      {rowVersion !== undefined && cmd.version !== "none" && <p className="text-[12px] text-slate-500 dark:text-slate-400">Acts on version {rowVersion} of the record, as read just now. If it changes first, the service refuses this step.</p>}
      {cmd.needsSub && (
        <div>
          <label htmlFor={`${uid}-sub`} className={LABEL}>Applies to</label>
          <select id={`${uid}-sub`} name="sub_id" required defaultValue="" className={FIELD}>
            <option value="" disabled>{subOptions?.length ? "Choose…" : "Nothing is open"}</option>
            {subOptions?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {cmd.fields.map((f) => (
          <div key={f.name} className={f.kind === "textarea" || f.kind === "json" ? "sm:col-span-2" : undefined}><Input f={f} uid={uid} preset={presets?.[f.name]} /></div>
        ))}
      </div>
      {cmd.confirm && (
        <label className="flex items-start gap-2 text-[12.5px] text-amber-800 dark:text-amber-300">
          <input type="checkbox" name="confirm" required className="mt-0.5 h-4 w-4 rounded border-slate-300" />
          I understand this is recorded in the legal history. It takes effect only when the service confirms it.
        </label>
      )}
      <Outcome state={state} reloadHref={reloadHref} />
      {blocked && <p role="note" className="text-[12.5px] text-amber-800 dark:text-amber-300">{blocked}</p>}
      <Button type="submit" disabled={pending || !!blocked}>{pending ? "Waiting for the service…" : cmd.title}</Button>
    </form>
  );
}

type Props = {
  cmd: R2Command;
  recordId?: string;
  entityId: string;
  correlationId: string;
  rowVersion?: number;
  subOptions?: SubOption[];
  presets?: Record<string, string>;
  reloadHref: string;
};

/** One form, or a picker when several commands share a panel. `disabledReason` greys the submit and says why. */
export function R2CommandPanel({ commands, disabledReason, ...rest }: Omit<Props, "cmd"> & { commands: readonly R2Command[]; disabledReason?: string }) {
  const pickId = useId();
  const [key, setKey] = useState(commands[0]?.key ?? "");
  const cmd = commands.find((c) => c.key === key) ?? commands[0];
  if (!cmd) return null;
  return (
    <div className="space-y-4">
      {commands.length > 1 && (
        <div>
          <label htmlFor={pickId} className={LABEL}>Action</label>
          <select id={pickId} value={cmd.key} onChange={(e) => setKey(e.target.value)} className={FIELD}>
            {commands.map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}
          </select>
        </div>
      )}
      <Form key={cmd.key} cmd={cmd} disabledReason={disabledReason} {...rest} />
    </div>
  );
}
