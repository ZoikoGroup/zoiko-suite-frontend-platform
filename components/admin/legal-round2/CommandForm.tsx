"use client";

// One command form for every Round 2 Legal command. The form is collapsed by default (native <details>), has a
// review step that previews exactly what will be sent (including evidence references), and shows only what the
// service confirms: there is no optimistic state. A version conflict is shown as a conflict with a reload, never
// as success.

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Clock, GitCompareArrows } from "lucide-react";
import { Button } from "@/components/ui";
import { FIELD, HINT, LABEL, OPTIONAL } from "@/components/admin/shared/form";
import { runRound2Command } from "@/app/admin/legal/round2-governance-actions";
import { IDLE_ROUND2, type Round2State } from "@/lib/legal-round2/state";
import { COMMAND_BY_KEY, buildBody, parseList, type FieldSpec } from "@/lib/legal-round2/commands";
import { RequiresNote } from "./ui";

type Props = {
  commandKey: string;
  /** The record the command acts on: {id} and {sub} of the path. */
  targetId?: string;
  targetSub?: string;
  /** The row_version last read, for a versioned command. */
  version?: number;
  initial?: Record<string, string>;
  /** Text of the opener, when it should differ from the command title. */
  opener?: string;
};

function Field({ f, idPrefix, initial, listText, setListText }: { f: FieldSpec; idPrefix: string; initial?: string; listText: Record<string, string>; setListText: (name: string, v: string) => void }) {
  const id = `${idPrefix}-${f.name}`;
  const hintId = f.hint ? `${id}-hint` : undefined;
  const common = { id, name: f.name, required: f.required, "aria-describedby": hintId, className: FIELD } as const;
  let control;
  if (f.kind === "select") {
    control = (
      <select {...common} defaultValue={initial ?? ""}>
        <option value="" disabled={f.required}>{f.required ? "Select…" : "Not stated"}</option>
        {f.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    );
  } else if (f.kind === "textarea" || f.kind === "scope_items") {
    control = <textarea {...common} rows={f.kind === "scope_items" ? 3 : 2} defaultValue={initial} />;
  } else if (f.kind === "list") {
    control = <textarea {...common} rows={2} value={listText[f.name] ?? initial ?? ""} onChange={(e) => setListText(f.name, e.target.value)} />;
  } else {
    const type = f.kind === "date" ? "date" : f.kind === "datetime" ? "datetime-local" : f.kind === "integer" ? "number" : "text";
    control = <input {...common} type={type} min={f.kind === "integer" ? 0 : undefined} defaultValue={initial} autoComplete="off" />;
  }
  const refs = f.kind === "list" ? parseList(listText[f.name] ?? initial ?? "") : [];
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {f.label} {!f.required && <span className={OPTIONAL}>(optional)</span>}
      </label>
      {control}
      {f.hint && <p id={hintId} className={HINT}>{f.hint}</p>}
      {f.kind === "list" && refs.length > 0 && (
        <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400" aria-live="polite">
          Preview: {refs.length} {refs.length === 1 ? "reference" : "references"} will be recorded as cited, not read:{" "}
          {refs.map((r) => <code key={r} className="mr-1 rounded bg-slate-100 px-1 dark:bg-slate-800">{r}</code>)}
        </p>
      )}
    </div>
  );
}

function Result({ state, onReload }: { state: Round2State; onReload: () => void }) {
  if (state.status === "idle") return null;
  const refused = state.status === "refused";
  const accepted = state.status === "accepted";
  const r = state.refusal;
  const Icon = refused ? AlertCircle : accepted ? Clock : CheckCircle2;
  const tone = refused
    ? "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
    : accepted
      ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
      : "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200";
  return (
    <div role={refused ? "alert" : "status"} className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm ${tone}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1.5">
        <p className="font-semibold">
          {refused ? `Not done${state.httpStatus ? ` (HTTP ${state.httpStatus})` : ""}: ${r?.headline ?? "refused"}` : accepted ? "Accepted, not yet executed" : "Confirmed by the service"}
        </p>
        <p className="leading-relaxed">{refused ? r?.detail ?? state.message : state.message}</p>
        {refused && r?.code && <p className="text-xs">Reason code: <code>{r.code}</code></p>}
        {refused && r?.kind === "version_conflict" && (
          <p className="inline-flex items-center gap-1.5 text-xs font-medium"><GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" /> Your command was not applied.</p>
        )}
        {!!state.facts?.length && (
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
            {state.facts.map(([k, v]) => (
              <div key={k}><dt className="inline font-medium">{k}: </dt><dd className="inline">{v}</dd></div>
            ))}
          </dl>
        )}
        {refused && r?.reload && (
          <Button type="button" variant="secondary" size="sm" onClick={onReload}>Reload the latest record</Button>
        )}
      </div>
    </div>
  );
}

export function CommandForm({ commandKey, targetId, targetSub, version, initial, opener }: Props) {
  const cmd = COMMAND_BY_KEY.get(commandKey);
  const [state, action, pending] = useActionState<Round2State, FormData>(runRound2Command, IDLE_ROUND2);
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const idemRef = useRef<HTMLInputElement>(null);
  const [review, setReview] = useState<{ body: Record<string, unknown> } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [listText, setListTextState] = useState<Record<string, string>>({});
  const setListText = (name: string, v: string) => setListTextState((p) => ({ ...p, [name]: v }));
  const idPrefix = `r2-${commandKey.replace(/[^a-z0-9]/gi, "-")}-${targetSub ?? targetId ?? "x"}`;

  // A definitive answer ends this attempt: the next one is a new command and needs a new idempotency key. An
  // unknown outcome (timeout) keeps the key so a retry is collapsed by the service rather than doubled.
  useEffect(() => {
    if (state.rotateKey && idemRef.current) idemRef.current.value = "";
  }, [state]);

  if (!cmd) return null;

  const values = (): Record<string, string> => {
    const fd = new FormData(formRef.current!);
    return Object.fromEntries(cmd.fields.map((f) => [f.name, String(fd.get(f.name) ?? "")]));
  };

  const startReview = () => {
    const built = buildBody(cmd, values(), { legalEntityId: "(your session's legal entity)", version });
    if (!built.ok) {
      setProblem(built.message);
      return;
    }
    setProblem(null);
    if (idemRef.current && !idemRef.current.value) idemRef.current.value = crypto.randomUUID();
    setReview({ body: built.body });
  };

  const reviewing = review !== null;
  const shown = state.status === "confirmed" || state.status === "accepted";

  return (
    <details className="group rounded-lg border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/40">
      <summary className={`cursor-pointer select-none px-4 py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-navy-500 ${cmd.danger ? "text-rose-800 dark:text-rose-300" : "text-slate-800 dark:text-slate-200"}`}>
        {opener ?? cmd.title}
      </summary>
      <div className="space-y-3 border-t border-slate-200 p-4 dark:border-slate-800">
        <p className="text-sm text-slate-600 dark:text-slate-400">{cmd.description}</p>
        {cmd.independence && <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Separation of duties: {cmd.independence}</p>}
        <RequiresNote action={cmd.action} />
        {cmd.versioned && <p className="text-xs text-slate-500 dark:text-slate-400">Acts on version <strong>{version ?? "unknown"}</strong> of this record, as last read. If it has changed, the service refuses and nothing is applied.</p>}

        <form
          ref={formRef}
          action={action}
          onSubmit={(e) => { if (!reviewing) e.preventDefault(); }}
          className="space-y-3"
          aria-busy={pending}
        >
          <input type="hidden" name="command" value={cmd.key} />
          <input type="hidden" name="target_id" value={targetId ?? ""} />
          <input type="hidden" name="target_sub" value={targetSub ?? ""} />
          <input type="hidden" name="version" value={version ?? ""} />
          <input type="hidden" name="idem" ref={idemRef} defaultValue="" />

          <div className={reviewing ? "hidden" : "grid grid-cols-1 gap-3 sm:grid-cols-2"}>
            {cmd.fields.map((f) => (
              <div key={f.name} className={f.kind === "textarea" || f.kind === "list" || f.kind === "scope_items" ? "sm:col-span-2" : undefined}>
                <Field f={f} idPrefix={idPrefix} initial={initial?.[f.name]} listText={listText} setListText={setListText} />
              </div>
            ))}
          </div>

          {problem && !reviewing && <p role="alert" className="text-sm font-medium text-rose-700 dark:text-rose-300">{problem}</p>}

          {reviewing && (
            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-500/30 dark:bg-amber-500/10" aria-label="Review before sending">
              <p className="font-semibold text-amber-900 dark:text-amber-200">Review what will be sent to the service</p>
              <dl className="space-y-1">
                {Object.entries(review.body).map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[10rem_1fr] gap-2">
                    <dt className="text-xs font-medium text-slate-600 dark:text-slate-400">{k.replace(/_/g, " ")}</dt>
                    <dd className="break-words font-mono text-xs text-slate-900 dark:text-slate-100">{typeof v === "string" ? v : JSON.stringify(v)}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs text-amber-900 dark:text-amber-200">Sending is not certifying: the record changes only if the service confirms it.</p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {shown ? null : !reviewing ? (
              <Button type="button" size="sm" variant={cmd.danger ? "secondary" : "primary"} onClick={startReview}>Review before sending</Button>
            ) : (
              <>
                <Button type="submit" size="sm" loading={pending} disabled={pending}>{pending ? "Waiting for the service…" : "Send to the service"}</Button>
                <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setReview(null)}>Back and edit</Button>
              </>
            )}
          </div>
        </form>

        <Result state={state} onReload={() => router.refresh()} />
      </div>
    </details>
  );
}
