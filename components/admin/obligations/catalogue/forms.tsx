"use client";

// The forms of the Obligation Catalogue: a definition (new, or its next
// version), binding it to legal entities, an escalation policy's schedule,
// and the two retirements. Each posts to one Server Action and shows what
// obligations-svc answered, in place; the form stays mounted so the answer
// stays on screen after the page refreshes under it.

import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui";
import { FIELD, HINT, LABEL, OPTIONAL } from "@/components/admin/shared/form";
import { Outcome, useDraftKey } from "@/components/admin/obligations/console/outcome";
import { IDLE, type CommandState } from "@/app/admin/obligations/console-state";
import {
  mappingAction,
  retireDefinitionAction,
  retirePolicyAction,
  saveDefinitionAction,
  savePolicyAction,
} from "@/app/admin/obligations/catalogue/actions";
import { MILESTONE_ACTIONS, type DefinitionContent, type MilestoneSpec } from "@/lib/api/obligations";
import { rowFromMilestone, type MilestoneRow } from "@/lib/obligation-catalogue";

export type Option = { value: string; label: string };

export type DefinitionChoices = {
  jurisdictions: Option[];
  types: Option[];
  sourceTypes: Option[];
  severities: string[];
  functions: string[];
};

function Select({ id, name, label, options, defaultValue, required = true }: { id: string; name: string; label: string; options: Option[]; defaultValue?: string; required?: boolean }) {
  return (
    <div>
      <label htmlFor={id} className={LABEL}>{label}</label>
      <select id={id} name={name} required={required} defaultValue={defaultValue ?? ""} className={FIELD}>
        <option value="" disabled>Choose…</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

/**
 * A catalogue definition. With `existing` it writes the next version (the
 * fields start from the version in force, a change reason is required and the
 * version read travels as If-Match); without, it adds the definition at v1.
 */
export function DefinitionForm({
  choices,
  existing,
}: {
  choices: DefinitionChoices;
  existing?: { id: string; code: string; version: number; content: DefinitionContent };
}) {
  const [state, action, pending] = useActionState<CommandState, FormData>(saveDefinitionAction, IDLE);
  const c = existing?.content;
  const p = existing ? "dv" : "dn";
  const fn = choices.functions.includes(c?.responsible_function ?? "") || !c ? choices.functions : [...choices.functions, c.responsible_function];
  // A saved version re-renders the card under the form; show the answer alone.
  if (existing && state.status === "done") return <Outcome state={state} />;
  return (
    <form action={action} className="space-y-3" data-testid={existing ? "cat-version-form" : "cat-new-definition-form"}>
      {existing && (
        <>
          <input type="hidden" name="definition_id" value={existing.id} />
          <input type="hidden" name="version" value={existing.version} />
        </>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {!existing && (
          <div>
            <label htmlFor={`${p}_code`} className={LABEL}>Definition code</label>
            <input id={`${p}_code`} name="definition_code" required maxLength={64} pattern="[A-Za-z0-9_]{2,64}" placeholder="e.g. UK_VAT_RETURN" className={`${FIELD} uppercase`} />
          </div>
        )}
        <Select id={`${p}_jur`} name="jurisdiction_id" label="Jurisdiction" options={choices.jurisdictions} defaultValue={c?.jurisdiction_id} />
        <Select id={`${p}_type`} name="obligation_type" label="Obligation type" options={choices.types} defaultValue={c?.obligation_type} />
        <Select id={`${p}_stype`} name="obligation_source_type" label="Where it comes from" options={choices.sourceTypes} defaultValue={c?.obligation_source_type} />
        <div>
          <label htmlFor={`${p}_sid`} className={LABEL}>Source id</label>
          <input id={`${p}_sid`} name="obligation_source_id" required maxLength={128} defaultValue={c?.obligation_source_id} placeholder="e.g. HMRC-VAT-MTD" className={FIELD} />
        </div>
        <div>
          <label htmlFor={`${p}_sref`} className={LABEL}>Source document</label>
          <input id={`${p}_sref`} name="source_reference" required maxLength={512} defaultValue={c?.source_reference} placeholder="e.g. VAT Notice 700/22 §3" className={FIELD} />
        </div>
        <Select id={`${p}_sev`} name="severity_level" label="Severity" options={choices.severities.map((s) => ({ value: s, label: s.charAt(0) + s.slice(1).toLowerCase() }))} defaultValue={c?.severity_level} />
        <Select id={`${p}_fn`} name="responsible_function" label="Responsible function" options={fn.map((f) => ({ value: f, label: f }))} defaultValue={c?.responsible_function} />
        <div className="sm:col-span-2">
          <label htmlFor={`${p}_desc`} className={LABEL}>Description <span className={OPTIONAL}>(optional)</span></label>
          <input id={`${p}_desc`} name="description" maxLength={2000} defaultValue={c?.description} className={FIELD} />
        </div>
        {existing && (
          <div className="sm:col-span-2">
            <label htmlFor={`${p}_why`} className={LABEL}>Why it changed</label>
            <input id={`${p}_why`} name="change_reason" required maxLength={500} placeholder="e.g. Penalty regime tightened from April 2027" className={FIELD} />
          </div>
        )}
      </div>
      <p className={HINT}>
        {existing
          ? `Writes version ${existing.version + 1} of ${existing.code}. Obligations already raised keep the version they were raised from.`
          : "jurisdiction-rules-svc confirms the jurisdiction before anything is recorded. The code cannot be changed later."}
      </p>
      <Button type="submit" variant="accent" loading={pending}>{existing ? `Save version ${existing.version + 1}` : "Add definition"}</Button>
      <Outcome state={state} />
    </form>
  );
}

/** Retire a definition after an explicit tick. */
export function RetireDefinitionForm({ id, version, code }: { id: string; version: number; code: string }) {
  const [state, action, pending] = useActionState<CommandState, FormData>(retireDefinitionAction, IDLE);
  return (
    <form action={action} className="space-y-2" data-testid="cat-retire-definition">
      <input type="hidden" name="definition_id" value={id} />
      <input type="hidden" name="version" value={version} />
      <label className="flex items-start gap-2 text-[12.5px] text-slate-600 dark:text-slate-300">
        <input type="checkbox" name="confirm" className="mt-0.5" />
        Retire {code}: no new obligation can be raised from it. Its versions, bindings and the obligations already raised stay on record.
      </label>
      <Button type="submit" variant="secondary" size="sm" loading={pending}>Retire definition</Button>
      <Outcome state={state} />
    </form>
  );
}

/** Bind the definition to one more legal entity, from a date (today if blank). */
export function BindEntityForm({ id, entities, today }: { id: string; entities: Option[]; today: string }) {
  const [state, action, pending] = useActionState<CommandState, FormData>(mappingAction, IDLE);
  return (
    <form action={action} className="space-y-2" data-testid="cat-bind-form">
      <input type="hidden" name="definition_id" value={id} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_9.5rem]">
        <Select id="bind_entity" name="legal_entity_id" label="Legal entity" options={entities} />
        <div>
          <label htmlFor="bind_from" className={LABEL}>From</label>
          <input id="bind_from" name="effective_from" type="date" defaultValue={today} className={FIELD} />
        </div>
      </div>
      <Button type="submit" variant="secondary" size="sm" loading={pending}>Bind entity</Button>
      <Outcome state={state} />
    </form>
  );
}

/** End one binding (kept on record with its end date). */
export function EndMappingForm({ id, mappingId, entityId, label }: { id: string; mappingId: string; entityId: string; label: string }) {
  const [state, action, pending] = useActionState<CommandState, FormData>(mappingAction, IDLE);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="definition_id" value={id} />
      <input type="hidden" name="mapping_id" value={mappingId} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <button
        type="submit"
        disabled={pending}
        aria-label={`End the binding to ${label}`}
        className="rounded-md border border-slate-300 px-2 py-0.5 text-[11.5px] font-medium text-navy-950 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        {pending ? "Ending…" : "End"}
      </button>
      {state.status !== "idle" && state.status !== "done" && <span className="ml-2 text-[11.5px] text-rose-600 dark:text-rose-300">{state.message}</span>}
    </form>
  );
}

const ACTION_LABEL: Record<string, string> = {
  MARK_DUE_SOON: "Mark due soon",
  RAISE_PRIORITY: "Raise priority",
  ADD_OWNER: "Add an owner",
  OPEN_CASE: "Open an exception case",
  NOTIFY: "Notify the owners",
  REQUIRE_APPROVAL: "Require an approval",
};

const BLANK: MilestoneRow = { kind: "ESCALATION", amount: "1", unit: "days", side: "after", action: "OPEN_CASE", param: "" };

/**
 * An escalation policy: its code and its schedule of steps, each "N days or
 * hours before/after the due time, do X". Saving a code that exists writes
 * its next version. obligations-svc keeps the earlier version active, so the
 * form offers to retire it in the same step (ticked by default).
 */
export function PolicyForm({
  people,
  existing,
}: {
  people: Option[];
  existing?: { id: string; rowVersion: number; code: string; version: number; milestones: MilestoneSpec[]; retired?: boolean };
}) {
  const [state, action, pending] = useActionState<CommandState, FormData>(savePolicyAction, IDLE);
  const draftKey = useDraftKey(state);
  const [rows, setRows] = useState<MilestoneRow[]>(() =>
    existing?.milestones.length ? existing.milestones.map(rowFromMilestone) : [{ kind: "WARNING", amount: "3", unit: "days", side: "before", action: "MARK_DUE_SOON", param: "" }, BLANK],
  );
  const set = (i: number, patch: Partial<MilestoneRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const p = existing ? "pv" : "pn";
  // Saving retires the version this card shows; keep the answer on screen.
  if (existing && state.status === "done") return <Outcome state={state} />;
  if (existing?.retired) return <p className={HINT}>v{existing.version} is retired; open the active version of {existing.code} to change it.</p>;
  return (
    <form action={action} className="space-y-3" data-testid={existing ? "cat-policy-version-form" : "cat-new-policy-form"}>
      <input type="hidden" name="draft_key" value={draftKey} />
      {existing ? (
        <>
          <input type="hidden" name="policy_code" value={existing.code} />
          <input type="hidden" name="previous_id" value={existing.id} />
          <input type="hidden" name="previous_row_version" value={existing.rowVersion} />
        </>
      ) : (
        <div className="max-w-sm">
          <label htmlFor={`${p}_code`} className={LABEL}>Policy code</label>
          <input id={`${p}_code`} name="policy_code" required maxLength={64} pattern="[A-Za-z0-9_]{2,64}" placeholder="e.g. STANDARD_FILING" className={`${FIELD} uppercase`} />
        </div>
      )}
      <fieldset className="space-y-2">
        <legend className={LABEL}>Steps</legend>
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 p-2 text-[12.5px] dark:border-slate-700" data-testid="cat-step">
            <select name="m_kind" aria-label={`Step ${i + 1} kind`} value={r.kind} onChange={(e) => set(i, { kind: e.target.value })} className={`${FIELD} w-auto`}>
              <option value="WARNING">Warning</option>
              <option value="ESCALATION">Escalation</option>
            </select>
            <input name="m_amount" aria-label={`Step ${i + 1} time`} type="number" min={0} max={366} value={r.amount} onChange={(e) => set(i, { amount: e.target.value })} className={`${FIELD} w-16`} />
            <select name="m_unit" aria-label={`Step ${i + 1} unit`} value={r.unit} onChange={(e) => set(i, { unit: e.target.value })} className={`${FIELD} w-auto`}>
              <option value="days">days</option>
              <option value="hours">hours</option>
            </select>
            <select name="m_side" aria-label={`Step ${i + 1} before or after`} value={r.side} onChange={(e) => set(i, { side: e.target.value })} className={`${FIELD} w-auto`}>
              <option value="before">before due</option>
              <option value="after">after due</option>
            </select>
            <span className="text-slate-500">→</span>
            <select name="m_action" aria-label={`Step ${i + 1} action`} value={r.action} onChange={(e) => set(i, { action: e.target.value, param: "" })} className={`${FIELD} w-auto`}>
              {MILESTONE_ACTIONS.map((a) => <option key={a} value={a}>{ACTION_LABEL[a]}</option>)}
            </select>
            {r.action === "RAISE_PRIORITY" ? (
              <select name="m_param" aria-label={`Step ${i + 1} priority`} value={r.param} onChange={(e) => set(i, { param: e.target.value })} className={`${FIELD} w-auto`}>
                <option value="">to…</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            ) : r.action === "ADD_OWNER" ? (
              <select name="m_param" aria-label={`Step ${i + 1} person`} value={r.param} onChange={(e) => set(i, { param: e.target.value })} className={`${FIELD} w-auto max-w-[12rem]`}>
                <option value="">who…</option>
                {people.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : (
              <input type="hidden" name="m_param" value="" />
            )}
            <button
              type="button"
              onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
              disabled={rows.length === 1}
              aria-label={`Remove step ${i + 1}`}
              className="ml-auto rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        {rows.length < 20 && (
          <button type="button" onClick={() => setRows((rs) => [...rs, BLANK])} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-blue-600 hover:underline dark:text-blue-300">
            <Plus className="h-3.5 w-3.5" /> Add a step
          </button>
        )}
      </fieldset>
      {existing && (
        <label className="flex items-start gap-2 text-[12.5px] text-slate-600 dark:text-slate-300">
          <input type="checkbox" name="retire_previous" defaultChecked className="mt-0.5" />
          Retire v{existing.version} once v{existing.version + 1} is saved, so new clocks can only pick the new schedule.
        </label>
      )}
      <p className={HINT}>
        {existing
          ? "Clocks already running keep the schedule they started with."
          : "“Mark due soon” is a warning before the due time; the other steps may come before or after it. At most 20 steps, within a year of the due time."}
      </p>
      <Button type="submit" variant="accent" loading={pending}>{existing ? `Save version ${existing.version + 1}` : "Add policy"}</Button>
      <Outcome state={state} />
    </form>
  );
}

/** Retire one policy version after an explicit tick. */
export function RetirePolicyForm({ id, rowVersion, label }: { id: string; rowVersion: number; label: string }) {
  const [state, action, pending] = useActionState<CommandState, FormData>(retirePolicyAction, IDLE);
  const draftKey = useDraftKey(state);
  return (
    <form action={action} className="space-y-2" data-testid="cat-retire-policy">
      <input type="hidden" name="policy_id" value={id} />
      <input type="hidden" name="row_version" value={rowVersion} />
      <input type="hidden" name="draft_key" value={draftKey} />
      <label className="flex items-start gap-2 text-[12.5px] text-slate-600 dark:text-slate-300">
        <input type="checkbox" name="confirm" className="mt-0.5" />
        Retire {label}: new clocks can no longer use it. Clocks already using it keep their schedule.
      </label>
      <Button type="submit" variant="secondary" size="sm" loading={pending}>Retire policy</Button>
      <Outcome state={state} />
    </form>
  );
}
