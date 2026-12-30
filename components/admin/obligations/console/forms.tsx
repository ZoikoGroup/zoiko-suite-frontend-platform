"use client";

// The client pieces of the Obligations console: the register's select-all box
// and the forms behind Add Obligation, Request Review and the full record's
// commands. Each form posts to one Server Action and shows what the service
// answered, in place.

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { CheckCircle2, Clock3, MoreHorizontal } from "lucide-react";
import { uiZoom } from "@/lib/ui-zoom";
import { Button } from "@/components/ui";
import { FIELD, HINT, LABEL, OPTIONAL } from "@/components/admin/shared/form";
import {
  addFiling,
  addObligation,
  editAttributes,
  endLinkAction,
  linkControlAction,
  applyClockAuthorityAction,
  clockCommandAction,
  evaluateAction,
  moveFilingAction,
  moveStatus,
  recordApplicabilityAction,
  requestClockApprovalAction,
  requestReview,
  satisfyObligationAction,
  startClockAction,
  workflowLinkAction,
} from "@/app/admin/obligations/console-actions";
import { IDLE, type CommandState } from "@/app/admin/obligations/console-state";
import { Outcome, useDraftKey } from "./outcome";

export { Outcome, useDraftKey } from "./outcome";

/**
 * The register row's "…" menu. Fixed-positioned so the table's scroller never
 * clips it: the old <details> dropdown sat inside the overflow box, and with
 * one or two rows only a sliver showed (Open full record unreachable; live
 * walk, 21 Dec 2026). Same pattern as the Delegated Authority register.
 */
export function RowActions({ label, items }: { label: string; items: { label: string; href: string; scroll?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      if (button.current?.contains(t) || menu.current?.contains(t)) return;
      close();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open]);

  const height = 12 + items.length * 32;
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={`Actions for ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          if (!open) {
            // The rect is in screen pixels; top/right are CSS pixels of the zoomed page (lib/ui-zoom.ts).
            const z = uiZoom();
            const r = e.currentTarget.getBoundingClientRect();
            const below = window.innerHeight - r.bottom > (height + 16) * z;
            setPos({ top: below ? (r.bottom + 4) / z : (r.top - 4) / z - height, right: (window.innerWidth - r.right) / z });
          }
          setOpen(!open);
        }}
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-navy-950 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && pos && (
        <div
          ref={menu}
          role="menu"
          style={{ top: pos.top, right: pos.right }}
          className="fixed z-50 w-48 rounded-lg border border-slate-200 bg-white p-1 text-left shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          {items.map((it) => (
            <Link
              key={it.label}
              role="menuitem"
              href={it.href}
              scroll={it.scroll}
              onClick={() => setOpen(false)}
              className="block rounded-md px-2.5 py-1.5 text-[12.5px] text-navy-950 hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {it.label}
            </Link>
          ))}
        </div>
      )}
    </>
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
  const draftKey = useDraftKey(state);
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

/** A review already waiting on this obligation, as the card read it. */
export type OpenReview = { reviewer: string | null; requestedOn: string | null; reference: string };

/**
 * The card's Request Review pane. One review per obligation: once sent, the
 * form gives way to a confirmation (no second send from the same pane), and a
 * pane opened on an obligation whose review is still waiting says so instead
 * of offering the form again.
 */
export function RequestReviewPanel({
  obligationId,
  entityId,
  people,
  viewer,
  closeHref,
  open,
}: {
  obligationId: string;
  entityId: string;
  people: Option[];
  viewer: string;
  closeHref: string;
  open: OpenReview | null;
}) {
  const [state, action, pending] = useActionState<CommandState, FormData>(requestReview, IDLE);
  const draftKey = useDraftKey(state);
  const [reviewer, setReviewer] = useState("");
  const others = people.filter((p) => p.value !== viewer);
  const sentTo = others.find((p) => p.value === reviewer)?.label ?? null;
  const reference = state.details?.find((d) => d.label === "Approval reference")?.value;

  const frame = (title: string, closeLabel: string, body: ReactNode) => (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700" data-testid="ob-review-pane">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[13px] font-semibold text-navy-950 dark:text-slate-100">{title}</p>
        <Link href={closeHref} scroll={false} className="text-[12px] text-slate-500 hover:text-navy-700 dark:hover:text-slate-300">{closeLabel}</Link>
      </div>
      {body}
    </div>
  );

  if (state.status === "done") {
    return frame(
      "Review requested",
      "Close",
      <div className="space-y-3" data-testid="ob-review-sent">
        <div className="flex gap-2.5 rounded-lg bg-emerald-50 p-3 text-[12.5px] text-emerald-900 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-200 dark:ring-emerald-500/30">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div className="min-w-0">
            <p className="font-semibold">Sent{sentTo ? ` to ${sentTo}` : ""}</p>
            <p className="mt-0.5">The obligation shows as Awaiting Review until they decide in Workflows &amp; Approvals.</p>
            {reference && (
              <p className="mt-1.5 text-[11.5px] text-emerald-800/80 dark:text-emerald-300/80">
                Approval reference <span className="break-all font-mono">{reference}</span>
              </p>
            )}
          </div>
        </div>
        <Link
          href={closeHref}
          scroll={false}
          className="inline-flex h-9 w-full items-center justify-center rounded-lg border border-slate-300 bg-white text-[13px] font-medium text-navy-950 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          Done
        </Link>
      </div>,
    );
  }

  if (open) {
    return frame(
      "Review pending",
      "Close",
      <div className="flex gap-2.5 rounded-lg bg-amber-50 p-3 text-[12.5px] text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30" data-testid="ob-review-open">
        <Clock3 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div className="min-w-0">
          <p className="font-semibold">
            Already waiting{open.reviewer ? ` on ${open.reviewer}` : " for a decision"}
            {open.requestedOn ? ` since ${open.requestedOn}` : ""}.
          </p>
          <p className="mt-0.5">A second review cannot be requested until this one is decided.</p>
          <p className="mt-1.5 text-[11.5px] text-amber-800/80 dark:text-amber-300/80">
            Approval reference <span className="break-all font-mono">{open.reference}</span>
          </p>
        </div>
      </div>,
    );
  }

  return frame(
    "Request Review",
    "Cancel",
    <form action={action} className="space-y-3">
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <input type="hidden" name="draft_key" value={draftKey} />
      <div>
        <label htmlFor="rv_reviewer" className={LABEL}>Reviewer</label>
        <select id="rv_reviewer" name="reviewer" required value={reviewer} onChange={(e) => setReviewer(e.target.value)} className={FIELD}>
          <option value="" disabled>Choose someone else…</option>
          {others.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
        <p className={HINT}>Opens an approval in Workflows &amp; Approvals. You cannot review your own request.</p>
      </div>
      <Button type="submit" variant="accent" size="sm" loading={pending} disabled={!reviewer} className="w-full">
        {pending ? "Sending…" : "Send for review"}
      </Button>
      <Outcome state={state} />
    </form>,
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
  const [picked, setPicked] = useState(targets[0] ?? "");
  // After a move the page re-renders with the new status's targets but this
  // form keeps its state, so the last pick (e.g. VALIDATE) may no longer be
  // offered. The select then shows its first option while the extra fields
  // followed the stale pick: after Validate it showed ACTIVE without the
  // trigger and calculation boxes (hand walkthrough 22 Dec 2026). Fall back to
  // what the select shows.
  const target = targets.includes(picked) ? picked : (targets[0] ?? "");
  const moveLabel = target === "VALIDATE" ? "Validate candidate" : `Move to ${target.replace(/_/g, " ")}`;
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
        <select id="mv_target" name="target" value={target} onChange={(e) => setPicked(e.target.value)} className={FIELD}>
          {targets.map((t) => <option key={t} value={t}>{t === "VALIDATE" ? "Validate (CANDIDATE → PLANNED)" : t.replace(/_/g, " ")}</option>)}
        </select>
      </div>
      {/* One box per row: this form sits in the record's side column, where two
          side by side were too narrow to read (hand walkthrough 22 Dec 2026). */}
      {lifecycle === "EXTENDED" && target === "ACTIVE" && (
        <div className="grid grid-cols-1 gap-3">
          <input name="trigger_description" required placeholder="What started the clock (e.g. year end 31 March)" aria-label="Trigger" className={FIELD} />
          <input name="calculation_method" required placeholder="How the due date was derived" aria-label="Calculation method" className={FIELD} />
        </div>
      )}
      {lifecycle === "EXTENDED" && target === "FULFILLED" && (
        <input name="fulfillment_evidence_ref" required placeholder="Evidence reference (filing receipt, document id…)" aria-label="Evidence" className={FIELD} />
      )}
      {lifecycle === "EXTENDED" && target === "WAIVED" && (
        <div className="grid grid-cols-1 gap-3">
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
      {/* Names the move, full width: the gold Request Review link below was
          taken for this form's submit (hand walkthrough 22 Dec 2026). */}
      <Button type="submit" size="sm" loading={pending} disabled={!target} className="w-full">{moveLabel}</Button>
      <Outcome state={state} />
    </form>
  );
}

/**
 * Record an applicability decision for the obligation's own jurisdiction and
 * entity. The person signed in is the decider (the service refuses anyone
 * else); UNCERTAIN asks what makes it uncertain.
 */
export function RecordApplicabilityForm({
  obligationId,
  entityId,
  jurisdictionCode,
  defaultRuleRef,
  today,
}: {
  obligationId: string;
  entityId: string;
  jurisdictionCode: string;
  defaultRuleRef: string;
  today: string;
}) {
  const [state, action, pending] = useActionState<CommandState, FormData>(recordApplicabilityAction, IDLE);
  const draftKey = useDraftKey(state);
  const [decision, setDecision] = useState("APPLICABLE");
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <input type="hidden" name="jurisdiction_code" value={jurisdictionCode} />
      <input type="hidden" name="draft_key" value={draftKey} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="ap_decision" className={LABEL}>Decision</label>
          <select id="ap_decision" name="decision" value={decision} onChange={(e) => setDecision(e.target.value)} className={FIELD}>
            <option value="APPLICABLE">Applicable</option>
            <option value="NOT_APPLICABLE">Not applicable</option>
            <option value="UNCERTAIN">Uncertain</option>
          </select>
        </div>
        <div>
          <label htmlFor="ap_rule" className={LABEL}>Rule it rests on</label>
          <input id="ap_rule" name="source_rule_ref" required maxLength={200} defaultValue={defaultRuleRef} placeholder="e.g. HMRC-VAT-MTD" className={FIELD} />
        </div>
        <div>
          <label htmlFor="ap_version" className={LABEL}>Rule version</label>
          <input id="ap_version" name="source_rule_version" required maxLength={64} placeholder="e.g. 1 or 2026-04" className={FIELD} />
        </div>
        <div>
          <label htmlFor="ap_from" className={LABEL}>In force from</label>
          <input id="ap_from" name="effective_from" type="date" required defaultValue={today} className={FIELD} />
        </div>
        <div>
          <label htmlFor="ap_to" className={LABEL}>Until <span className={OPTIONAL}>(optional)</span></label>
          <input id="ap_to" name="effective_to" type="date" className={FIELD} />
        </div>
        <div>
          <label htmlFor="ap_conf" className={LABEL}>Confidence % <span className={OPTIONAL}>(optional)</span></label>
          <input id="ap_conf" name="confidence" type="number" min={0} max={100} step={1} placeholder="0–100" className={FIELD} />
        </div>
      </div>
      {decision === "UNCERTAIN" && (
        <div>
          <label htmlFor="ap_notes" className={LABEL}>What makes it uncertain</label>
          <input id="ap_notes" name="uncertainty_notes" required maxLength={1000} placeholder="e.g. turnover is close to the registration threshold" className={FIELD} />
        </div>
      )}
      <label className="flex items-center gap-2 text-[13px] text-slate-700 dark:text-slate-300">
        <input type="checkbox" name="review_required" /> Needs a second person&apos;s review
      </label>
      <p className={HINT}>Recorded as your decision. A new decision replaces the one in force from its date; earlier ones stay in the history.</p>
      <Button type="submit" size="sm" loading={pending}>Record decision</Button>
      <Outcome state={state} />
    </form>
  );
}

// ── Deadline clocks ──────────────────────────────────────────────────────────

const CLOCK_CLASS_LABEL: Record<string, string> = {
  HARD_LEGAL: "Hard legal (statutory deadline)",
  REGULATORY: "Regulatory",
  CONTRACTUAL: "Contractual",
  INTERNAL_SLA: "Internal SLA",
  ADVISORY: "Advisory",
};

const EVIDENCE_HINT = "One per line, TYPE:reference — e.g. FILING_RECEIPT:MTD-2026-Q4-001";

function EvidenceBox({ id, label = "Evidence references" }: { id: string; label?: string }) {
  return (
    <div>
      <label htmlFor={id} className={LABEL}>{label}</label>
      <textarea id={id} name="evidence_refs" required rows={2} placeholder={EVIDENCE_HINT} className={FIELD} />
    </div>
  );
}

/** The rule, facts and trigger a clock is calculated from; shared by Start clock and Evaluate. */
function ClockStartFields({ prefix, jurisdictionCode, clockClass, policies = [] }: { prefix: string; jurisdictionCode: string; clockClass?: string; policies?: Option[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div>
        <label htmlFor={`${prefix}_class`} className={LABEL}>Clock class</label>
        <select id={`${prefix}_class`} name="clock_class" defaultValue={clockClass ?? "REGULATORY"} className={FIELD}>
          {Object.entries(CLOCK_CLASS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={`${prefix}_jur`} className={LABEL}>Jurisdiction code</label>
        <input id={`${prefix}_jur`} name="jurisdiction_code" required defaultValue={jurisdictionCode} className={FIELD} />
      </div>
      <div>
        <label htmlFor={`${prefix}_rule`} className={LABEL}>Rule&apos;s obligation code</label>
        <input id={`${prefix}_rule`} name="rule_obligation_code" required placeholder="e.g. VAT_RETURN" className={FIELD} />
      </div>
      <div>
        <label htmlFor={`${prefix}_period`} className={LABEL}>Period end <span className={OPTIONAL}>(or event date)</span></label>
        <input id={`${prefix}_period`} name="period_end" type="date" className={FIELD} />
      </div>
      <div>
        <label htmlFor={`${prefix}_event_date`} className={LABEL}>Event date <span className={OPTIONAL}>(or period end)</span></label>
        <input id={`${prefix}_event_date`} name="event_date" type="date" className={FIELD} />
      </div>
      <div>
        <label htmlFor={`${prefix}_etype`} className={LABEL}>What happened (trigger)</label>
        <input id={`${prefix}_etype`} name="event_type" required defaultValue="accounting.period.closed" className={FIELD} />
      </div>
      <div>
        <label htmlFor={`${prefix}_stype`} className={LABEL}>Source record type</label>
        <input id={`${prefix}_stype`} name="source_object_type" required defaultValue="ACCOUNTING_PERIOD" className={FIELD} />
      </div>
      <div>
        <label htmlFor={`${prefix}_sid`} className={LABEL}>Source record id</label>
        <input id={`${prefix}_sid`} name="source_object_id" required placeholder="e.g. P-2026-12" className={FIELD} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${prefix}_policy`} className={LABEL}>Escalation policy <span className={OPTIONAL}>(optional)</span></label>
        <select id={`${prefix}_policy`} name="escalation_policy_id" defaultValue="" className={FIELD}>
          <option value="">{policies.length ? "None: only the due-soon warning" : "None (the catalogue holds no active policy)"}</option>
          {policies.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
        <p className={HINT}>The warnings and escalations the clock follows, from the <Link href="/admin/obligations/catalogue?tab=policies" className="underline">obligation catalogue</Link>.</p>
      </div>
    </div>
  );
}

/** Start a deadline clock on this obligation. */
export function StartClockForm({ obligationId, entityId, jurisdictionCode, clockClass, policies }: { obligationId: string; entityId: string; jurisdictionCode: string; clockClass?: string; policies?: Option[] }) {
  const [state, action, pending] = useActionState<CommandState, FormData>(startClockAction, IDLE);
  const draftKey = useDraftKey(state);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <input type="hidden" name="draft_key" value={draftKey} />
      <ClockStartFields prefix="sc" jurisdictionCode={jurisdictionCode} clockClass={clockClass} policies={policies} />
      <div className="flex flex-wrap items-center gap-4 text-[13px] text-slate-700 dark:text-slate-300">
        <label className="flex items-center gap-2"><input type="checkbox" name="planned" /> Start as planned (activate later)</label>
        <label className="flex items-center gap-2">Warn <input name="due_soon_days" type="number" min={0} max={366} placeholder="—" className={`${FIELD} w-20`} /> days before</label>
      </div>
      <p className={HINT}>The due date is calculated by jurisdiction-rules-svc from the rule and the date; it is never typed in.</p>
      <Button type="submit" size="sm" loading={pending}>Start clock</Button>
      <Outcome state={state} />
    </form>
  );
}

/** Activate, fulfil with evidence, or recalculate one clock. */
export function ClockCommandForm({
  obligationId,
  entityId,
  clockId,
  version,
  command,
  available,
}: {
  obligationId: string;
  entityId: string;
  clockId: string;
  version: number;
  command: "activate" | "satisfy" | "recalculate";
  /** The clock takes this command now and the caller may run it. Rendered
   *  either way, so the answer to the command that ended it stays shown. */
  available: boolean;
}) {
  const [state, action, pending] = useActionState<CommandState, FormData>(clockCommandAction, IDLE);
  const draftKey = useDraftKey(state);
  if (!available) return state.status === "idle" ? null : <Outcome state={state} />;
  const form = (
    <form action={action} className="space-y-2">
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <input type="hidden" name="clock_id" value={clockId} />
      <input type="hidden" name="row_version" value={version} />
      <input type="hidden" name="command" value={command} />
      <input type="hidden" name="draft_key" value={draftKey} />
      {command === "satisfy" && (
        <>
          <EvidenceBox id={`cs_ev_${clockId}`} />
          <input name="domain_confirmation_ref" maxLength={200} placeholder="Authority's confirmation reference (optional)" aria-label="Confirmation reference" className={FIELD} />
        </>
      )}
      {command === "recalculate" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input name="reason_code" required list="clock-reasons" placeholder="Reason code, e.g. CALENDAR_CORRECTED" aria-label="Reason code" className={FIELD} />
          <input name="reason_text" maxLength={500} placeholder="What changed (optional)" aria-label="Reason" className={FIELD} />
        </div>
      )}
      <Button type="submit" size="sm" variant={command === "activate" ? "primary" : "secondary"} loading={pending}>
        {command === "activate" ? "Activate clock" : command === "satisfy" ? "Fulfil with this evidence" : "Recalculate"}
      </Button>
      <Outcome state={state} />
    </form>
  );
  if (command === "activate") return form;
  return (
    <details>
      <summary className="cursor-pointer text-[12.5px] font-medium">{command === "satisfy" ? "Fulfil this clock" : "Recalculate"}</summary>
      <div className="mt-2">{form}</div>
    </details>
  );
}

/**
 * Waive a clock, or mark it not applicable: step 1 asks a second person to
 * approve exactly this reason and evidence; step 2 applies the approved
 * workflow, with the same reason code and evidence (the service checks they
 * match what was approved).
 */
export function ClockAuthorityForms({
  obligationId,
  entityId,
  clockId,
  version,
  kind,
  people,
  approvals,
  decisions,
  available,
}: {
  obligationId: string;
  entityId: string;
  clockId: string;
  version: number;
  kind: "waive" | "not-applicable";
  people: Option[];
  /** APPROVED workflows of this kind about this clock. */
  approvals: Option[];
  /** NOT_APPLICABLE applicability decisions (not-applicable only). */
  decisions: Option[];
  /** As on ClockCommandForm: rendered either way, so the final answer stays. */
  available: boolean;
}) {
  const [askState, ask, asking] = useActionState<CommandState, FormData>(requestClockApprovalAction, IDLE);
  const [applyState, apply, applying] = useActionState<CommandState, FormData>(applyClockAuthorityAction, IDLE);
  const askKey = useDraftKey(askState);
  const applyKey = useDraftKey(applyState);
  const noun = kind === "waive" ? "waiver" : "not-applicable decision";
  if (!available) return applyState.status === "idle" ? null : <Outcome state={applyState} />;
  const hidden = (
    <>
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <input type="hidden" name="clock_id" value={clockId} />
      <input type="hidden" name="kind" value={kind} />
    </>
  );
  return (
    <details>
    <summary className="cursor-pointer text-[12.5px] font-medium">{kind === "waive" ? "Waive this clock" : "Mark not applicable"}</summary>
    <div className="mt-2 space-y-3">
      <form action={ask} className="space-y-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
        {hidden}
        <input type="hidden" name="draft_key" value={askKey} />
        <p className="text-[12.5px] font-semibold text-navy-950 dark:text-slate-100">1. Ask for approval of the {noun}</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input name="reason_code" required list="clock-reasons" placeholder={kind === "waive" ? "Reason code, e.g. REGULATOR_EXEMPTION" : "Reason code, e.g. NOT_IN_SCOPE"} aria-label="Reason code" className={FIELD} />
          <select name="approver" required defaultValue="" aria-label="Approver" className={FIELD}>
            <option value="" disabled>Who approves…</option>
            {people.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
        <EvidenceBox id={`ca_ev_${kind}_${clockId}`} />
        <Button type="submit" size="sm" variant="secondary" loading={asking}>Ask for approval</Button>
        <Outcome state={askState} />
      </form>
      <form action={apply} className="space-y-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
        {hidden}
        <input type="hidden" name="row_version" value={version} />
        <input type="hidden" name="draft_key" value={applyKey} />
        <p className="text-[12.5px] font-semibold text-navy-950 dark:text-slate-100">2. Apply the approved {noun}</p>
        {approvals.length === 0 ? (
          <p className={HINT}>No approved request for this clock yet. Once the approver approves it on Workflows &amp; Approvals, it appears here.</p>
        ) : (
          <>
            <select name="approval_reference" required defaultValue={approvals[0]?.value} aria-label="Approved workflow" className={FIELD}>
              {approvals.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
            {kind === "not-applicable" && (
              decisions.length === 0 ? (
                <p className={HINT}>A not-applicable call rests on a NOT APPLICABLE applicability decision: record one on the Applicability tab first.</p>
              ) : (
                <select name="applicability_decision_id" required defaultValue={decisions[0]?.value} aria-label="Applicability decision" className={FIELD}>
                  {decisions.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                </select>
              )
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input name="reason_code" required list="clock-reasons" placeholder="The same reason code as asked" aria-label="Reason code" className={FIELD} />
              <input name="reason_text" maxLength={500} placeholder="Note (optional)" aria-label="Note" className={FIELD} />
            </div>
            <EvidenceBox id={`cp_ev_${kind}_${clockId}`} label="The same evidence references as asked" />
            <Button type="submit" size="sm" loading={applying}>{kind === "waive" ? "Waive the clock" : "Mark not applicable"}</Button>
          </>
        )}
        <Outcome state={applyState} />
      </form>
    </div>
    </details>
  );
}

/** Suggested reason codes for clock commands (any code is accepted). */
export function ClockReasonList() {
  return (
    <datalist id="clock-reasons">
      {["REGULATOR_EXEMPTION", "NOT_IN_SCOPE", "BELOW_THRESHOLD", "CALENDAR_CORRECTED", "FACTS_CORRECTED", "DUPLICATE", "OTHER"].map((c) => <option key={c} value={c} />)}
    </datalist>
  );
}

/** Fulfil every running clock of the obligation with one set of evidence. */
export function SatisfyObligationForm({ obligationId, entityId, version }: { obligationId: string; entityId: string; version: number }) {
  const [state, action, pending] = useActionState<CommandState, FormData>(satisfyObligationAction, IDLE);
  const draftKey = useDraftKey(state);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="draft_key" value={draftKey} />
      <EvidenceBox id="so_ev" />
      <input name="domain_confirmation_ref" maxLength={200} placeholder="Authority's confirmation reference (optional)" aria-label="Confirmation reference" className={FIELD} />
      <Button type="submit" size="sm" loading={pending}>Fulfil all running clocks</Button>
      <Outcome state={state} />
    </form>
  );
}

/** Link a workflow instance to the obligation, or remove the link. */
export function WorkflowLinkForm({ obligationId, entityId, linked }: { obligationId: string; entityId: string; linked: string | null }) {
  const [state, action, pending] = useActionState<CommandState, FormData>(workflowLinkAction, IDLE);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      {linked ? (
        <>
          <input type="hidden" name="op" value="unlink" />
          <p className="text-[13px]">
            Linked to <Link href={`/admin/workflows/${linked}`} className="font-mono text-blue-600 hover:underline dark:text-blue-300">{linked.slice(0, 8)}…</Link>
          </p>
          <Button type="submit" size="sm" variant="secondary" loading={pending}>Remove link</Button>
        </>
      ) : (
        <>
          <input name="workflow_id" required placeholder="Workflow id (UUID)" aria-label="Workflow id" className={FIELD} />
          <Button type="submit" size="sm" variant="secondary" loading={pending}>Link workflow</Button>
        </>
      )}
      <Outcome state={state} />
    </form>
  );
}

/** Raise an obligation from a catalogue definition and start its clock (POST /v1/obligations/evaluate). */
export function EvaluateForm({
  definitions,
  entities,
  people,
  defaultEntity,
  defaultDefinition,
  policies,
}: {
  definitions: Option[];
  entities: Option[];
  people: Option[];
  defaultEntity?: string;
  defaultDefinition?: string;
  policies?: Option[];
}) {
  const [state, action, pending] = useActionState<CommandState, FormData>(evaluateAction, IDLE);
  const draftKey = useDraftKey(state);
  if (definitions.length === 0) {
    return <p className={HINT}>The catalogue holds no active definition, so there is nothing to evaluate from. Add definitions to the obligation catalogue first.</p>;
  }
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="draft_key" value={draftKey} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="ev_def" className={LABEL}>Catalogue definition</label>
          <select id="ev_def" name="obligation_definition_id" required defaultValue={definitions.some((d) => d.value === defaultDefinition) ? defaultDefinition : ""} className={FIELD}>
            <option value="" disabled>Choose a definition…</option>
            {definitions.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ev_entity" className={LABEL}>Legal entity</label>
          <select id="ev_entity" name="legal_entity_id" required defaultValue={defaultEntity ?? ""} className={FIELD}>
            <option value="" disabled>Choose…</option>
            {entities.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ev_code" className={LABEL}>Obligation ID</label>
          <input id="ev_code" name="obligation_code" required maxLength={128} placeholder="e.g. OBL-2026-101" className={FIELD} />
        </div>
        <div>
          <label htmlFor="ev_title" className={LABEL}>Title <span className={OPTIONAL}>(optional)</span></label>
          <input id="ev_title" name="title" maxLength={200} className={FIELD} />
        </div>
        <div>
          <label htmlFor="ev_owner" className={LABEL}>Owner <span className={OPTIONAL}>(optional)</span></label>
          <select id="ev_owner" name="owner_principal_id" defaultValue="" className={FIELD}>
            <option value="">No named owner</option>
            {people.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
      </div>
      <ClockStartFields prefix="ev" jurisdictionCode="" policies={policies} />
      <p className={HINT}>
        The definition must be bound to the entity (in the <Link href="/admin/obligations/catalogue" className="underline">obligation catalogue</Link>), and the rule must exist in jurisdiction-rules-svc; the due date is calculated, never typed in.
      </p>
      <Button type="submit" variant="accent" loading={pending}>Evaluate</Button>
      <Outcome state={state} recordHref={(id) => `/admin/obligations/${id}`} />
    </form>
  );
}

/** What the one text box of a filing move asks for, by target status (none: no box). */
const FILING_TEXT: Record<string, { label: string; placeholder: string }> = {
  SUBMITTED: { label: "Submission reference", placeholder: "Reference the authority gave on submission (e.g. MTD receipt id)" },
  CONFIRMED: { label: "Confirmation reference", placeholder: "The authority's confirmation reference" },
  REJECTED: { label: "Why it was rejected", placeholder: "What the authority rejected and why" },
  WITHDRAWN: { label: "Why it is withdrawn", placeholder: "Why this filing is no longer made" },
};

/**
 * Move one filing requirement: the next statuses obligations-svc allows from
 * the current one, with the reference or reason that move must record. The
 * row_version travels with it, so a stale page is refused, not applied.
 */
export function MoveFilingForm({
  obligationId,
  entityId,
  filingId,
  version,
  targets,
}: {
  obligationId: string;
  entityId: string;
  filingId: string;
  version: number;
  targets: string[];
}) {
  const [state, action, pending] = useActionState<CommandState, FormData>(moveFilingAction, IDLE);
  const [picked, setPicked] = useState(targets[0] ?? "");
  // After a move the page re-renders with the new status's targets: fall back
  // to what the select shows (the same rule as the obligation's Status form).
  const target = targets.includes(picked) ? picked : (targets[0] ?? "");
  const ask = FILING_TEXT[target];
  if (targets.length === 0) return <Outcome state={state} />;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="legal_entity_id" value={entityId} />
      <input type="hidden" name="filing_requirement_id" value={filingId} />
      <input type="hidden" name="row_version" value={version} />
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[11rem]">
          <label htmlFor={`fm_${filingId}`} className={LABEL}>Move to</label>
          <select id={`fm_${filingId}`} name="target" value={target} onChange={(e) => setPicked(e.target.value)} className={FIELD}>
            {targets.map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
          </select>
        </div>
        {ask && (
          <div className="min-w-[16rem] flex-1">
            <label htmlFor={`ft_${filingId}`} className={LABEL}>{ask.label}</label>
            <input id={`ft_${filingId}`} name="text" required maxLength={500} placeholder={ask.placeholder} className={FIELD} />
          </div>
        )}
        <Button type="submit" size="sm" loading={pending} disabled={!target}>{`Move to ${target.replace(/_/g, " ")}`}</Button>
      </div>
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
