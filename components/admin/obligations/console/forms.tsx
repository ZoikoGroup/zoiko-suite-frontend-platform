"use client";

// The client pieces of the Obligations console: the register's select-all box
// and the forms behind Add Obligation, Request Review and the full record's
// commands. Each form posts to one Server Action and shows what the service
// answered, in place.

import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui";
import { ResultBanner } from "@/components/admin/shared";
import { FIELD, HINT, LABEL, OPTIONAL } from "@/components/admin/shared/form";
import {
  addFiling,
  addObligation,
  editAttributes,
  endLinkAction,
  linkControlAction,
  moveStatus,
  requestReview,
} from "@/app/admin/obligations/console-actions";
import { IDLE, type CommandState } from "@/app/admin/obligations/console-state";

const TONE = { done: "success", unchanged: "neutral", refused: "warning", error: "error", idle: "neutral" } as const;

function Outcome({ state, recordHref }: { state: CommandState; recordHref?: (id: string) => string }) {
  if (state.status === "idle") return null;
  return (
    <ResultBanner tone={TONE[state.status]} message={state.message} testId="ob-outcome">
      {(state.details?.length || (state.obligationId && recordHref)) && (
        <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          {state.details?.map((d) => (
            <div key={d.label} className="contents">
              <dt className="text-slate-500">{d.label}</dt>
              <dd className="font-mono">{d.value}</dd>
            </div>
          ))}
          {state.obligationId && recordHref && (
            <div className="contents">
              <dt className="text-slate-500">Record</dt>
              <dd>
                <Link href={recordHref(state.obligationId)} className="font-medium text-navy-700 underline-offset-2 hover:underline dark:text-navy-300">
                  Open full record
                </Link>
              </dd>
            </div>
          )}
        </dl>
      )}
    </ResultBanner>
  );
}

/** Ticks or clears every row box that belongs to the export form. */
export function SelectAll({ form }: { form: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label="Select all rows on this page"
      className="h-4 w-4 rounded border-slate-300 accent-blue-600 dark:border-slate-600"
      onChange={(e) => {
        const on = e.currentTarget.checked;
        document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][name="ids"][form="${form}"]`).forEach((b) => {
          b.checked = on;
        });
      }}
    />
  );
}

type Option = { value: string; label: string };

export type AddObligationOptions = {
  entities: Option[];
  jurisdictions: Option[];
  people: Option[];
  controls: Option[];
  defaultEntity?: string;
  minDate: string;
  sourceTypes: Option[];
  types: Option[];
  severities: string[];
  functions: string[];
};

export function AddObligationForm({ o }: { o: AddObligationOptions }) {
  const [state, action, pending] = useActionState<CommandState, FormData>(addObligation, IDLE);
  // One key per draft: a double submit of the same form collapses to one obligation.
  const [draftKey] = useState(() => crypto.randomUUID());
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="draft_key" value={draftKey} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="ob_code" className={LABEL}>Obligation ID</label>
          <input id="ob_code" name="obligation_code" required maxLength={128} placeholder="OBL-2026-031" className={FIELD} autoComplete="off" />
          <p className={HINT}>Unique in your organisation; it cannot change later.</p>
        </div>
        <div className="sm:col-span-1 lg:col-span-3">
          <label htmlFor="ob_title" className={LABEL}>Title</label>
          <input id="ob_title" name="title" required maxLength={200} placeholder="Vendor security assessment" className={FIELD} autoComplete="off" />
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <label htmlFor="ob_desc" className={LABEL}>Description <span className={OPTIONAL}>(optional)</span></label>
          <textarea id="ob_desc" name="description" maxLength={4000} rows={2} placeholder="What is owed, to whom, and what discharges it." className={FIELD} />
        </div>
        <div>
          <label htmlFor="ob_entity" className={LABEL}>Legal entity</label>
          <select id="ob_entity" name="legal_entity_id" required defaultValue={o.defaultEntity ?? ""} className={FIELD}>
            <option value="" disabled>Choose…</option>
            {o.entities.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ob_jur" className={LABEL}>Jurisdiction</label>
          <select id="ob_jur" name="jurisdiction_id" required defaultValue="" className={FIELD}>
            <option value="" disabled>Choose…</option>
            {o.jurisdictions.map((j) => <option key={j.value} value={j.value}>{j.label}</option>)}
          </select>
          <p className={HINT}>Validated against jurisdiction-rules-svc.</p>
        </div>
        <div>
          <label htmlFor="ob_due" className={LABEL}>Due date</label>
          <input id="ob_due" name="due_date" type="date" required min={o.minDate} className={FIELD} />
        </div>
        <div>
          <label htmlFor="ob_owner" className={LABEL}>Owner <span className={OPTIONAL}>(optional)</span></label>
          <select id="ob_owner" name="owner_principal_id" defaultValue="" className={FIELD}>
            <option value="">No named owner</option>
            {o.people.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ob_type" className={LABEL}>Obligation type</label>
          <select id="ob_type" name="obligation_type" required defaultValue="FILING" className={FIELD}>
            {o.types.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ob_src" className={LABEL}>Source</label>
          <select id="ob_src" name="obligation_source_type" required defaultValue="JURISDICTION_RULE" className={FIELD}>
            {o.sourceTypes.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ob_srcid" className={LABEL}>Source document id</label>
          <input id="ob_srcid" name="obligation_source_id" required maxLength={200} placeholder="IT-SEC-001" className={FIELD} autoComplete="off" />
        </div>
        <div>
          <label htmlFor="ob_srcref" className={LABEL}>Source document</label>
          <input id="ob_srcref" name="source_reference" required maxLength={500} placeholder="IT-SEC-001 – Vendor Security Standard (v3.0)" className={FIELD} autoComplete="off" />
        </div>
        <div>
          <label htmlFor="ob_sev" className={LABEL}>Severity</label>
          <select id="ob_sev" name="severity_level" required defaultValue="HIGH" className={FIELD}>
            {o.severities.map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ob_fn" className={LABEL}>Responsible function</label>
          <select id="ob_fn" name="responsible_function" required defaultValue="Compliance" className={FIELD}>
            {o.functions.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="ob_ctl" className={LABEL}>Linked controls <span className={OPTIONAL}>(optional; hold Ctrl to pick several)</span></label>
          <select id="ob_ctl" name="control_ref" multiple size={Math.min(4, Math.max(2, o.controls.length))} className={FIELD}>
            {o.controls.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
          <p className={HINT}>Each is confirmed in policy-svc before it is linked.</p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="accent" loading={pending}>Add Obligation</Button>
        <p className="text-xs text-slate-500">Recorded as you; you need OBLIGATION_CREATE on the legal entity.</p>
      </div>
      <Outcome state={state} recordHref={(id) => `/admin/obligations/${id}`} />
    </form>
  );
}

export function RequestReviewForm({ obligationId, entityId, people, viewer }: { obligationId: string; entityId: string; people: Option[]; viewer: string }) {
  const [state, action, pending] = useActionState<CommandState, FormData>(requestReview, IDLE);
  const [draftKey] = useState(() => crypto.randomUUID());
  const others = people.filter((p) => p.value !== viewer);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <input type="hidden" name="draft_key" value={draftKey} />
      <div>
        <label htmlFor="rv_reviewer" className={LABEL}>Reviewer</label>
        <select id="rv_reviewer" name="reviewer" required defaultValue="" className={FIELD}>
          <option value="" disabled>Choose someone else…</option>
          {others.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
        <p className={HINT}>Opens an approval in Workflows &amp; Approvals. You cannot review your own request.</p>
      </div>
      <Button type="submit" variant="accent" size="sm" loading={pending} className="w-full">Send for review</Button>
      <Outcome state={state} />
    </form>
  );
}

export function EditAttributesForm({
  obligation,
  people,
  severities,
}: {
  obligation: { id: string; entityId: string; version: number; title: string; description: string; owner: string; due: string; severity: string };
  people: Option[];
  severities: string[];
}) {
  const [state, action, pending] = useActionState<CommandState, FormData>(editAttributes, IDLE);
  const ob = obligation;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="obligation_id" value={ob.id} />
      <input type="hidden" name="legal_entity_id" value={ob.entityId} />
      <input type="hidden" name="version" value={ob.version} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="ed_title" className={LABEL}>Title</label>
          <input id="ed_title" name="title" maxLength={200} defaultValue={ob.title} className={FIELD} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="ed_desc" className={LABEL}>Description</label>
          <textarea id="ed_desc" name="description" rows={2} maxLength={4000} defaultValue={ob.description} className={FIELD} />
        </div>
        <div>
          <label htmlFor="ed_owner" className={LABEL}>Owner</label>
          <select id="ed_owner" name="owner_principal_id" defaultValue={ob.owner} className={FIELD}>
            <option value="" disabled={!!ob.owner}>No named owner</option>
            {people.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ed_due" className={LABEL}>Due date</label>
          <input id="ed_due" name="due_date" type="date" defaultValue={ob.due} className={FIELD} />
        </div>
        <div>
          <label htmlFor="ed_sev" className={LABEL}>Severity</label>
          <select id="ed_sev" name="severity_level" defaultValue={ob.severity} className={FIELD}>
            {severities.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>
      <Button type="submit" size="sm" loading={pending}>Save changes</Button>
      <p className={HINT}>Saved against version {ob.version}: if someone changed it since, the save is refused and nothing is overwritten.</p>
      <Outcome state={state} />
    </form>
  );
}

export function LinkControlForm({ obligationId, entityId, controls }: { obligationId: string; entityId: string; controls: Option[] }) {
  const [state, action, pending] = useActionState<CommandState, FormData>(linkControlAction, IDLE);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <div className="flex gap-2">
        <select name="control_ref" required defaultValue="" aria-label="Control" className={FIELD}>
          <option value="" disabled>Choose a control…</option>
          {controls.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <Button type="submit" size="sm" loading={pending}>Link</Button>
      </div>
      <Outcome state={state} />
    </form>
  );
}

export function EndLinkForm({ obligationId, entityId, linkId, controlRef }: { obligationId: string; entityId: string; linkId: string; controlRef: string }) {
  const [state, action, pending] = useActionState<CommandState, FormData>(endLinkAction, IDLE);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <input type="hidden" name="link_id" value={linkId} />
      <div className="flex gap-2">
        <input name="reason" required maxLength={1000} placeholder={`Why ${controlRef} no longer evidences this`} aria-label="Reason" className={FIELD} />
        <Button type="submit" size="sm" variant="secondary" loading={pending}>End link</Button>
      </div>
      <Outcome state={state} />
    </form>
  );
}

export function MoveStatusForm({
  obligationId,
  entityId,
  lifecycle,
  current,
  targets,
}: {
  obligationId: string;
  entityId: string;
  lifecycle: string;
  current: string;
  targets: string[];
}) {
  const [state, action, pending] = useActionState<CommandState, FormData>(moveStatus, IDLE);
  const [target, setTarget] = useState(targets[0] ?? "");
  // A final status still renders this form, so the answer to the move that
  // made it final stays on screen after the page re-renders.
  if (targets.length === 0) {
    return (
      <div className="space-y-3">
        <p className="text-[13px] text-slate-500">{current.replace(/_/g, " ")} is final: no further move.</p>
        <Outcome state={state} />
      </div>
    );
  }
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <input type="hidden" name="lifecycle" value={lifecycle} />
      <input type="hidden" name="current" value={current} />
      <div>
        <label htmlFor="mv_target" className={LABEL}>Move to</label>
        <select id="mv_target" name="target" value={target} onChange={(e) => setTarget(e.target.value)} className={FIELD}>
          {targets.map((t) => <option key={t} value={t}>{t === "VALIDATE" ? "Validate (CANDIDATE → PLANNED)" : t.replace(/_/g, " ")}</option>)}
        </select>
      </div>
      {lifecycle === "EXTENDED" && target === "ACTIVE" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input name="trigger_description" required placeholder="What started the clock (e.g. year end 31 March)" aria-label="Trigger" className={FIELD} />
          <input name="calculation_method" required placeholder="How the due date was derived" aria-label="Calculation method" className={FIELD} />
        </div>
      )}
      {lifecycle === "EXTENDED" && target === "FULFILLED" && (
        <input name="fulfillment_evidence_ref" required placeholder="Evidence reference (filing receipt, document id…)" aria-label="Evidence" className={FIELD} />
      )}
      {lifecycle === "EXTENDED" && target === "WAIVED" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input name="waiver_authority_reference" required placeholder="Approval reference" aria-label="Authority" className={FIELD} />
          <input name="waiver_reason_code" required placeholder="Reason code" aria-label="Reason code" className={FIELD} />
        </div>
      )}
      {lifecycle === "EXTENDED" && target === "NOT_APPLICABLE" && (
        <input name="not_applicable_reason" required placeholder="Why it does not apply" aria-label="Reason" className={FIELD} />
      )}
      {lifecycle === "EXTENDED" && target === "BREACHED" && (
        <input name="breach_note" required placeholder="What was breached (e.g. return not filed by the statutory date)" aria-label="Breach note" className={FIELD} />
      )}
      {lifecycle === "EXTENDED" && target === "DISPUTED" && (
        <input name="dispute_reason" required placeholder="Why the breach is disputed" aria-label="Dispute reason" className={FIELD} />
      )}
      {lifecycle === "EXTENDED" && target === "SUPERSEDED" && (
        <input name="superseded_by_obligation_id" required placeholder="Obligation id of the successor that replaces this one" aria-label="Successor obligation" className={FIELD} />
      )}
      <Button type="submit" size="sm" loading={pending} disabled={!target}>Move status</Button>
      <Outcome state={state} />
    </form>
  );
}

export function AddFilingForm({ obligationId, entityId, types, channels }: { obligationId: string; entityId: string; types: string[]; channels: string[] }) {
  const [state, action, pending] = useActionState<CommandState, FormData>(addFiling, IDLE);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <select name="filing_type" required defaultValue={types[0]} aria-label="Filing type" className={FIELD}>
          {types.map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
        </select>
        <input name="filing_authority" required maxLength={200} placeholder="Filing authority (e.g. HMRC)" aria-label="Filing authority" className={FIELD} />
        <select name="submission_channel" required defaultValue={channels[0]} aria-label="Submission channel" className={FIELD}>
          {channels.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <Button type="submit" size="sm" loading={pending}>Record filing requirement</Button>
      <Outcome state={state} />
    </form>
  );
}
