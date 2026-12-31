"use client";

// A form for the register commands in lib/register-commands.ts. The fields come from the command table, so a
// command has one definition for what it asks and what it sends. The panel holds no rules of its own: the service
// decides, and its refusal is shown as given.

import { useId, useState, useActionState } from "react";
import { Button } from "@/components/ui";
import { ResultBanner } from "@/components/admin/shared";
import { FIELD, HINT, LABEL, OPTIONAL } from "@/components/admin/shared/form";
import { runCommandAction } from "@/app/admin/registers/actions";
import { IDLE, type CommandState } from "@/app/admin/registers/state";
import type { Command, Field } from "@/lib/register-commands";

const TONE = { ok: "success", refused: "warning", conflict: "warning", unauthorized: "error", error: "error", idle: "neutral" } as const;

export type SubOption = { value: string; label: string; version?: number };

function FieldInput({ f }: { f: Field }) {
  const id = `f-${f.name}`;
  if (f.kind === "checkbox") {
    return (
      <label className="flex items-center gap-2 text-[13px] text-slate-700 dark:text-slate-300">
        <input type="checkbox" name={f.name} className="h-4 w-4 rounded border-slate-300" /> {f.label}
      </label>
    );
  }
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {f.label} {!f.required && <span className={OPTIONAL}>(optional)</span>}
      </label>
      {(f.kind === "textarea" || f.kind === "json") ? (
        <textarea id={id} name={f.name} rows={f.kind === "json" ? 6 : 3} spellCheck={f.kind === "json" ? false : undefined} required={f.required} placeholder={f.placeholder} className={FIELD} />
      ) : f.kind === "select" ? (
        <select id={id} name={f.name} required={f.required} defaultValue="" className={FIELD}>
          <option value="" disabled={f.required}>{f.required ? "Choose…" : "—"}</option>
          {f.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ) : (
        <input id={id} name={f.name} type={f.kind === "date" ? "date" : f.kind === "number" ? "number" : "text"} step={f.kind === "number" ? "any" : undefined} required={f.required} placeholder={f.placeholder} className={FIELD} />
      )}
      {f.hint && <p className={HINT}>{f.hint}</p>}
    </div>
  );
}

function CommandForm({ cmd, recordId, entityId, correlationId, subOptions, rowVersion, chainVersion }: { cmd: Command; recordId: string; entityId: string; correlationId: string; subOptions: SubOption[]; rowVersion?: number; chainVersion?: number }) {
  const [state, action, pending] = useActionState<CommandState, FormData>(runCommandAction, IDLE);
  const [picked, setPicked] = useState("");
  // A command on a child item that is checked against the item's own version sends that, not the open record's.
  const version = cmd.subVersioned ? subOptions.find((o) => o.value === picked)?.version : cmd.versionFrom === "chain" ? chainVersion : rowVersion;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="command" value={cmd.key} />
      <input type="hidden" name="record_id" value={recordId} />
      <input type="hidden" name="expected_version" value={version ?? ""} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <input type="hidden" name="correlation_id" value={`${correlationId}:${cmd.key}`} />
      <p className="text-[12.5px] text-slate-500 dark:text-slate-400">{cmd.description}</p>
      {cmd.needsSub && (
        <div>
          <label htmlFor="sub_id" className={LABEL}>Applies to</label>
          <select id="sub_id" name="sub_id" required value={picked} onChange={(e) => setPicked(e.target.value)} className={FIELD}>
            <option value="" disabled>{subOptions.length ? "Choose…" : "Nothing is open"}</option>
            {subOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {cmd.fields.map((f) => (
          <div key={f.name} className={(f.kind === "textarea" || f.kind === "json") ? "sm:col-span-2" : undefined}>
            <FieldInput f={f} />
          </div>
        ))}
      </div>
      {cmd.danger && (
        <label className="flex items-start gap-2 text-[12.5px] text-amber-800 dark:text-amber-300">
          <input type="checkbox" name="confirm" className="mt-0.5 h-4 w-4 rounded border-slate-300" />
          I understand this is recorded in the history and may be final.
        </label>
      )}
      {state.status !== "idle" && <ResultBanner tone={TONE[state.status]} message={state.message} />}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : cmd.title}</Button>
    </form>
  );
}

export function CommandPanel({ commands, recordId = "", entityId, correlationId, subOptions = {}, rowVersion, chainVersion }: { commands: readonly Command[]; recordId?: string; entityId: string; correlationId: string; subOptions?: Record<string, SubOption[]>; rowVersion?: number; chainVersion?: number }) {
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
      <CommandForm key={cmd.key} cmd={cmd} recordId={recordId} entityId={entityId} correlationId={correlationId} subOptions={subOptions[cmd.key] ?? []} rowVersion={rowVersion} chainVersion={chainVersion} />
    </div>
  );
}
