"use client";

// The buttons that change something on the Delegated Authority page. Each one
// opens the shared ActionDialog (a short form, then a plain result) and sends
// the change to delegated-authority-svc through app/admin/delegations/actions.ts.
// The page refreshes when the reader closes the result.

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { CalendarPlus, CheckCircle2, GitBranch, LockKeyhole, Pause, Play, Plus, Send, XCircle } from "lucide-react";
import { ActionDialog } from "@/components/admin/authorization/kit/ActionDialog";
import { FIELD, HINT, LABEL } from "@/components/admin/shared/form";
import { cn } from "@/lib/utils";
import { changeDelegationAction, explainChainAction, extendDelegationAction, requestApprovalAction, requestDelegationAction } from "@/app/admin/delegations/actions";
import { actionLabel, COMMON_ACTIONS, isApprovalBound, type State } from "@/lib/delegated-authority";
import { DateTimeField } from "./client";
import { GOLD, OUTLINE } from "./palette";

const CURRENCIES = ["USD", "GBP", "EUR", "INR", "CAD", "AUD", "SGD", "AED", "JPY", "CHF"];

function Reason({ placeholder }: { placeholder: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        Reason <span className="text-rose-500">*</span>
      </label>
      <textarea id={id} name="reason" required rows={3} placeholder={placeholder} className={cn(FIELD, "h-auto py-2")} />
      <p className={HINT}>Kept as evidence with the change.</p>
    </div>
  );
}

// ── Request delegation (header) ──────────────────────────────────────────────

/** The form body. Mounted only while the dialog is open, so "now" is the reader's own clock. */
function RequestFields({
  me,
  people,
  entities,
  defaultEntity,
  actions,
  approvalBound,
}: {
  me: string;
  people: [string, string][];
  entities: [string, string][];
  defaultEntity?: string;
  actions: string[];
  approvalBound: string[];
}) {
  const [action, setAction] = useState("");
  const bound = isApprovalBound(action, approvalBound);
  const [start] = useState(() => {
    const d = new Date();
    d.setSeconds(0, 0);
    return d.toISOString();
  });
  const [end] = useState(() => new Date(new Date(start).getTime() + 30 * 86_400_000).toISOString());
  const listId = useId();
  const others = people.filter(([id]) => id !== me);
  return (
    <>
      <div>
        <label htmlFor="da-delegate" className={LABEL}>
          Who receives the authority <span className="text-rose-500">*</span>
        </label>
        {others.length > 0 ? (
          <select id="da-delegate" name="delegate_principal_id" required defaultValue="" className={FIELD}>
            <option value="" disabled>
              Choose a person
            </option>
            {others.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <input id="da-delegate" name="delegate_principal_id" required placeholder="Principal ID" autoComplete="off" className={FIELD} />
        )}
      </div>

      <div>
        <label htmlFor="da-action" className={LABEL}>
          What they may do <span className="text-rose-500">*</span>
        </label>
        <input
          id="da-action"
          name="action_type"
          list={listId}
          required
          placeholder="e.g. INVOICE_APPROVE"
          autoComplete="off"
          value={action}
          onChange={(e) => setAction(e.target.value)}
          className={cn(FIELD, "font-mono")}
        />
        <datalist id={listId}>
          {actions.map((a) => (
            <option key={a} value={a}>
              {actionLabel(a)}
            </option>
          ))}
        </datalist>
        <p className={HINT}>One action per delegation. You can only delegate an action you hold yourself.</p>
      </div>

      {bound && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10" data-testid="da-bound-note">
          <p className="text-[12.5px] font-semibold text-amber-900 dark:text-amber-200">This action needs a workflow approval</p>
          <p className="mt-1 text-[11.5px] leading-[16px] text-amber-900/80 dark:text-amber-200/80">
            The delegation stays a proposal until a second person approves it in the workflow. Choose someone who holds this action and is not you, the
            delegator or the delegate.
          </p>
          <label htmlFor="da-approver" className={cn(LABEL, "mt-3")}>
            Approver <span className="text-rose-500">*</span>
          </label>
          {others.length > 0 ? (
            <select id="da-approver" name="workflow_approver_principal_id" required defaultValue="" className={FIELD}>
              <option value="" disabled>
                Choose a person
              </option>
              {others.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          ) : (
            <input id="da-approver" name="workflow_approver_principal_id" required placeholder="Principal ID" autoComplete="off" className={FIELD} />
          )}
        </div>
      )}

      <div>
        <label htmlFor="da-entity" className={LABEL}>
          Legal entity <span className="text-rose-500">*</span>
        </label>
        {entities.length > 0 ? (
          <select id="da-entity" name="legal_entity_id" required defaultValue={defaultEntity ?? ""} className={FIELD}>
            <option value="" disabled>
              Choose an entity
            </option>
            {entities.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <input id="da-entity" name="legal_entity_id" required defaultValue={defaultEntity} placeholder="Legal entity ID" className={FIELD} />
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <DateTimeField id="da-from" name="effective_from" label="Starts" defaultValue={start} required />
        <DateTimeField id="da-to" name="effective_to" label="Ends" defaultValue={end} required />
      </div>

      <fieldset className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
        <legend className="px-1 text-[13px] font-medium text-slate-700 dark:text-slate-200">Limit (optional)</legend>
        <div className="grid grid-cols-[1fr_6.5rem] gap-2">
          <input name="limit_amount" inputMode="decimal" placeholder="Up to amount, e.g. 25000" aria-label="Limit amount" className={FIELD} />
          <select name="limit_currency" defaultValue="USD" aria-label="Limit currency" className={FIELD}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <input name="limit_quantity" inputMode="numeric" placeholder="Max number of uses" aria-label="Maximum number of uses" className={cn(FIELD, "mt-2")} />
        <p className={HINT}>Must be within your own limit for this action. Leave blank to keep your own limit.</p>
      </fieldset>

      <Reason placeholder="e.g. Cover for Priya's leave, 20 Oct – 30 Nov" />

      <details className="rounded-xl border border-slate-200 p-4 text-[13px] dark:border-slate-700">
        <summary className="cursor-pointer font-medium text-slate-700 dark:text-slate-200">On someone else&apos;s behalf (administrators)</summary>
        <div className="mt-3 space-y-3">
          <div>
            <label htmlFor="da-delegator" className={LABEL}>
              Whose authority
            </label>
            {people.length > 0 ? (
              <select id="da-delegator" name="delegator_principal_id" defaultValue={me} className={FIELD}>
                {people.map(([id, name]) => (
                  <option key={id} value={id}>
                    {id === me ? `${name} (me)` : name}
                  </option>
                ))}
              </select>
            ) : (
              <input id="da-delegator" name="delegator_principal_id" defaultValue={me} className={FIELD} />
            )}
            <p className={HINT}>Needs DELEGATION_ADMINISTER. It is then a proposal the delegator (or another administrator) must approve.</p>
          </div>
          <label className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
            <input type="checkbox" name="propose" className="h-4 w-4 rounded border-slate-300" />
            Send my own grant for approval first
          </label>
        </div>
      </details>
    </>
  );
}

export function RequestDelegation(props: {
  me: string;
  people: [string, string][];
  entities: [string, string][];
  defaultEntity?: string;
  actions: string[];
  /** Action types whose delegation needs a workflow approval. */
  approvalBound?: string[];
  /** Minted per page render; a resubmitted form replays instead of granting twice. */
  correlationId: string;
}) {
  const actions = [...new Set([...COMMON_ACTIONS, ...props.actions])].sort();
  return (
    <ActionDialog
      label="Request delegation"
      title="Request delegation"
      description="Hand one of your authorities to someone for a fixed period. It never goes beyond what you hold, and it ends on its own."
      action={requestDelegationAction}
      hidden={{ correlation_id: props.correlationId }}
      submitLabel="Request delegation"
      tone="accent"
      variant="drawer"
      refreshOnClose
      renderTrigger={(open) => (
        <button
          type="button"
          onClick={open}
          data-testid="da-request"
          className={cn("inline-flex h-[38px] items-center gap-[9px] rounded-[8px] px-[18px] text-[12.5px] font-semibold transition-[filter]", GOLD)}
        >
          <Plus className="h-[16px] w-[16px]" strokeWidth={2.2} aria-hidden />
          Request delegation
        </button>
      )}
    >
      <RequestFields
        me={props.me}
        people={props.people}
        entities={props.entities}
        defaultEntity={props.defaultEntity}
        actions={actions}
        approvalBound={props.approvalBound ?? []}
      />
    </ActionDialog>
  );
}

// ── Explain a chain (header) ─────────────────────────────────────────────────

function ExplainFields({ people, entities, defaultEntity, actions }: { people: [string, string][]; entities: [string, string][]; defaultEntity?: string; actions: string[] }) {
  const [mode, setMode] = useState<"now" | "date">("now");
  const [at] = useState(() => {
    const d = new Date(Date.now() - 86_400_000);
    d.setSeconds(0, 0);
    return d.toISOString();
  });
  const listId = useId();
  const personSelect = (id: string, name: string, label: string, required: boolean) => (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      {people.length > 0 ? (
        <select id={id} name={name} required={required} defaultValue="" className={FIELD}>
          <option value="" disabled>
            Choose a person
          </option>
          {people.map(([pid, pname]) => (
            <option key={pid} value={pid}>
              {pname}
            </option>
          ))}
        </select>
      ) : (
        <input id={id} name={name} required={required} placeholder="Principal ID" autoComplete="off" className={FIELD} />
      )}
    </div>
  );
  return (
    <>
      <fieldset>
        <legend className={LABEL}>Question</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(
            [
              ["now", "Does authority pass now?", "Through which delegations one person's authority reaches another today."],
              ["date", "Who held it on a date?", "The delegations a person held at a past moment, as recorded then."],
            ] as const
          ).map(([v, title, hint]) => (
            <label
              key={v}
              className={cn(
                "cursor-pointer rounded-xl border p-3 text-[12.5px]",
                mode === v ? "border-[#1b4b7a] bg-[#eef4fb] dark:border-blue-400 dark:bg-blue-500/10" : "border-slate-200 dark:border-slate-700",
              )}
            >
              <input type="radio" name="mode" value={v} checked={mode === v} onChange={() => setMode(v)} className="sr-only" />
              <span className="block font-semibold text-slate-800 dark:text-slate-100">{title}</span>
              <span className="mt-0.5 block text-[11.5px] text-slate-500 dark:text-slate-400">{hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="da-x-entity" className={LABEL}>
          Legal entity <span className="text-rose-500">*</span>
        </label>
        {entities.length > 0 ? (
          <select id="da-x-entity" name="legal_entity_id" required defaultValue={defaultEntity ?? ""} className={FIELD}>
            <option value="" disabled>
              Choose an entity
            </option>
            {entities.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <input id="da-x-entity" name="legal_entity_id" required defaultValue={defaultEntity} placeholder="Legal entity ID" className={FIELD} />
        )}
      </div>
      {mode === "now" && personSelect("da-x-from", "from_principal_id", "Whose authority (delegator)", true)}
      {personSelect("da-x-to", "to_principal_id", mode === "now" ? "Who may be acting on it (delegate)" : "Whose delegations", true)}
      <div>
        <label htmlFor="da-x-action" className={LABEL}>
          Action {mode === "now" && <span className="text-rose-500">*</span>}
        </label>
        <input id="da-x-action" name="action_type" list={listId} required={mode === "now"} placeholder={mode === "now" ? "e.g. INVOICE_APPROVE" : "Any action"} autoComplete="off" className={cn(FIELD, "font-mono")} />
        <datalist id={listId}>
          {actions.map((a) => (
            <option key={a} value={a}>
              {actionLabel(a)}
            </option>
          ))}
        </datalist>
      </div>
      {mode === "date" && <DateTimeField id="da-x-at" name="as_of" label="At" defaultValue={at} required />}
      <p className={HINT}>Read-only. Needs the delegation viewer right (DELEGATION_VIEW) on the entity.</p>
    </>
  );
}

export function ExplainChain(props: { people: [string, string][]; entities: [string, string][]; defaultEntity?: string; actions: string[] }) {
  const actions = [...new Set([...COMMON_ACTIONS, ...props.actions])].sort();
  return (
    <ActionDialog
      label="Explain a chain"
      title="Explain a chain"
      description="Ask the register how a person comes to hold delegated authority — now, or at a moment in the past."
      action={explainChainAction}
      submitLabel="Look up"
      tone="primary"
      variant="drawer"
      renderTrigger={(open) => (
        <button
          type="button"
          onClick={open}
          data-testid="da-explain"
          className={cn("inline-flex h-[38px] items-center gap-[9px] rounded-[8px] px-[16px] text-[12.5px] font-semibold", OUTLINE)}
        >
          <GitBranch className="h-[15px] w-[15px]" aria-hidden /> Explain a chain
        </button>
      )}
    >
      <ExplainFields people={props.people} entities={props.entities} defaultEntity={props.defaultEntity} actions={actions} />
    </ActionDialog>
  );
}

// ── Drawer actions ───────────────────────────────────────────────────────────

type Grant = {
  id: string;
  entity: string;
  version: number;
  ref: string;
  to: string;
  state: State;
  extendKey: string;
  /** Approval-bound and awaiting approval: "request" (none asked for) or "awaiting" (open in the workflow). */
  workflow?: "request" | "awaiting" | null;
  /** The grant's three parties, who may not approve it. */
  parties?: string[];
  /** Approval-bound: not extended (a longer window is a new delegation, approved again). */
  bound?: boolean;
};

function Change({
  g,
  step,
  label,
  title,
  description,
  submit,
  tone,
  reason,
  trigger,
}: {
  g: Grant;
  step: "approve" | "record" | "reject" | "suspend" | "resume" | "revoke";
  label: string;
  title: string;
  description: string;
  submit: string;
  tone: "approve" | "danger" | "accent" | "primary";
  reason?: string;
  trigger: (open: () => void) => ReactNode;
}) {
  return (
    <ActionDialog
      label={label}
      title={title}
      description={description}
      action={changeDelegationAction}
      hidden={{ step, delegation_id: g.id, legal_entity_id: g.entity, version: g.version }}
      submitLabel={submit}
      tone={tone}
      refreshOnClose
      renderTrigger={trigger}
    >
      {reason ? <Reason placeholder={reason} /> : null}
    </ActionDialog>
  );
}

const FOOT = "inline-flex h-[32px] flex-1 items-center justify-center gap-[8px] rounded-[7px] text-[11.5px] font-semibold";
const SMALL = "inline-flex h-[26px] items-center gap-1.5 rounded-[6px] px-2 text-[11.5px] font-medium text-[#1b4b7a] hover:bg-[#eef3f9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4b7a]/40 dark:text-blue-300 dark:hover:bg-slate-800";

/** Send an approval-bound grant to an approver in the workflow. */
function RequestApproval({ g, people, again, trigger }: { g: Grant; people: [string, string][]; again: boolean; trigger: (open: () => void) => ReactNode }) {
  const eligible = people.filter(([id]) => !(g.parties ?? []).includes(id));
  return (
    <ActionDialog
      label={again ? "Ask again" : "Request approval"}
      title={`${again ? "Ask again for" : "Request"} approval of ${g.ref}`}
      description="This action is approval-bound: a second person approves the delegation in the workflow. They must hold the action themselves and not be its maker, delegator or delegate. A request that is still open cannot be replaced."
      action={requestApprovalAction}
      hidden={{ delegation_id: g.id, legal_entity_id: g.entity, version: g.version }}
      submitLabel="Send for approval"
      tone="accent"
      refreshOnClose
      renderTrigger={trigger}
    >
      <div>
        <label htmlFor={`da-ra-${g.id}`} className={LABEL}>
          Approver <span className="text-rose-500">*</span>
        </label>
        {eligible.length > 0 ? (
          <select id={`da-ra-${g.id}`} name="approver_principal_id" required defaultValue="" className={FIELD}>
            <option value="" disabled>
              Choose a person
            </option>
            {eligible.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <input id={`da-ra-${g.id}`} name="approver_principal_id" required placeholder="Principal ID" autoComplete="off" className={FIELD} />
        )}
      </div>
      <Reason placeholder="e.g. Contract activation cover while Priya is on leave" />
    </ActionDialog>
  );
}

/** The primary command for the grant's state (gold, in the footer), with its secondary ones. */
export function GrantActions({
  g,
  auditHref,
  canApprove,
  people = [],
}: {
  g: Grant;
  auditHref: string;
  canApprove: boolean;
  /** People who may be asked to approve an approval-bound grant. */
  people?: [string, string][];
}) {
  const s = g.state;
  const live = s === "active" || s === "expiring" || s === "scheduled";

  const audit = (
    <Link href={auditHref} scroll={false} className={cn(FOOT, OUTLINE)} data-testid="da-audit-trail">
      <HistoryIcon /> Audit trail
    </Link>
  );

  let primary: ReactNode = null;
  const secondary: ReactNode[] = [];
  const reject = (
    <Change
      key="reject"
      g={g}
      step="reject"
      label="Reject"
      title={`Reject ${g.ref}`}
      description="The proposal is closed and never confers anything. This is final."
      submit="Reject proposal"
      tone="danger"
      reason="e.g. Not needed — the approver is back"
      trigger={(open) => (
        <button type="button" onClick={open} className={SMALL}>
          <XCircle className="h-3.5 w-3.5" aria-hidden /> Reject
        </button>
      )}
    />
  );
  if (s === "pending" && g.workflow === "request") {
    primary = (
      <RequestApproval
        g={g}
        people={people}
        again={false}
        trigger={(open) => (
          <button type="button" onClick={open} className={cn(FOOT, GOLD)} data-testid="da-request-approval">
            <Send className="h-[14px] w-[14px]" aria-hidden /> Request approval
          </button>
        )}
      />
    );
    secondary.push(reject);
  } else if (s === "pending" && g.workflow === "awaiting") {
    primary = (
      <Change
        g={g}
        step="record"
        label="Record approval"
        title={`Record the approval of ${g.ref}`}
        description="Brings the delegation into force once its workflow approval is given. The service checks that the workflow approved this delegation, by a person independent of it who holds the action, and re-checks the delegator's authority."
        submit="Record approval"
        tone="approve"
        trigger={(open) => (
          <button type="button" onClick={open} className={cn(FOOT, GOLD)} data-testid="da-record-approval">
            <CheckCircle2 className="h-[14px] w-[14px]" aria-hidden /> Record approval
          </button>
        )}
      />
    );
    secondary.push(
      <RequestApproval
        key="again"
        g={g}
        people={people}
        again
        trigger={(open) => (
          <button type="button" onClick={open} className={SMALL} data-testid="da-ask-again">
            <Send className="h-3.5 w-3.5" aria-hidden /> Ask again
          </button>
        )}
      />,
      reject,
    );
  } else if (s === "pending") {
    primary = (
      <Change
        g={g}
        step="approve"
        label="Approve"
        title={`Approve ${g.ref}`}
        description={
          canApprove
            ? "The delegation comes into force for its period. The service re-checks the delegator's authority, limit and duty conflicts first."
            : "Only the delegator, or an administrator who is neither the maker nor the delegate, may approve. The service checks this."
        }
        submit="Approve"
        tone="approve"
        trigger={(open) => (
          <button type="button" onClick={open} className={cn(FOOT, GOLD)} data-testid="da-approve">
            <CheckCircle2 className="h-[14px] w-[14px]" aria-hidden /> Approve
          </button>
        )}
      />
    );
    secondary.push(reject);
  } else if (live) {
    primary = (
      <Change
        g={g}
        step="revoke"
        label="Revoke delegation"
        title={`Revoke ${g.ref}`}
        description="The authority ends now and the delegate's sessions using it are ended. This is final — a new grant is needed to restore it."
        submit="Revoke delegation"
        tone="danger"
        reason="e.g. Leave ended early"
        trigger={(open) => (
          <button type="button" onClick={open} className={cn(FOOT, GOLD)} data-testid="da-revoke">
            <LockKeyhole className="h-[14px] w-[14px]" aria-hidden /> Revoke delegation
          </button>
        )}
      />
    );
    secondary.push(
      <Change
        key="suspend"
        g={g}
        step="suspend"
        label="Suspend"
        title={`Suspend ${g.ref}`}
        description="Puts the delegation on hold: it confers nothing until resumed. Its end date does not change."
        submit="Suspend"
        tone="primary"
        reason="e.g. Under review after an audit finding"
        trigger={(open) => (
          <button type="button" onClick={open} className={SMALL}>
            <Pause className="h-3.5 w-3.5" aria-hidden /> Suspend
          </button>
        )}
      />,
    );
    if (!g.bound) secondary.push(
      <ActionDialog
        key="extend"
        label="Extend"
        title={`Extend ${g.ref}`}
        description="Move the end date later. The service re-checks the delegator's authority, limit and duty conflicts."
        action={extendDelegationAction}
        hidden={{ delegation_id: g.id, legal_entity_id: g.entity, version: g.version, current_to: g.to, correlation_id: g.extendKey }}
        submitLabel="Extend"
        tone="primary"
        refreshOnClose
        renderTrigger={(open) => (
          <button type="button" onClick={open} className={SMALL}>
            <CalendarPlus className="h-3.5 w-3.5" aria-hidden /> Extend
          </button>
        )}
      >
        <DateTimeField id={`da-ext-${g.id}`} name="new_effective_to" label="New end" defaultValue={new Date(new Date(g.to).getTime() + 30 * 86_400_000).toISOString()} min={g.to} required />
        <Reason placeholder="e.g. Leave extended by two weeks" />
      </ActionDialog>,
    );
  } else if (s === "suspended") {
    primary = (
      <Change
        g={g}
        step="resume"
        label="Resume"
        title={`Resume ${g.ref}`}
        description="The delegation comes back into force for the rest of its period, after the same checks as an approval."
        submit="Resume"
        tone="primary"
        trigger={(open) => (
          <button type="button" onClick={open} className={cn(FOOT, GOLD)} data-testid="da-resume">
            <Play className="h-[14px] w-[14px]" aria-hidden /> Resume
          </button>
        )}
      />
    );
    secondary.push(
      <Change
        key="revoke"
        g={g}
        step="revoke"
        label="Revoke"
        title={`Revoke ${g.ref}`}
        description="Ends the delegation for good. A new grant is needed to restore it."
        submit="Revoke delegation"
        tone="danger"
        reason="e.g. No longer needed"
        trigger={(open) => (
          <button type="button" onClick={open} className={SMALL}>
            <LockKeyhole className="h-3.5 w-3.5" aria-hidden /> Revoke
          </button>
        )}
      />,
    );
  }

  return (
    <div className="border-t border-[#edf0f4] px-[12px] pb-[10px] pt-[8px] dark:border-slate-800">
      {secondary.length > 0 && <div className="mb-[6px] flex flex-wrap items-center gap-1">{secondary}</div>}
      <div className="flex gap-[8px]">
        {audit}
        {primary ?? (
          <span className={cn(FOOT, "cursor-default bg-[#f1f4f8] text-[#727b87] dark:bg-slate-800 dark:text-slate-400")} title="Revoked and expired grants are final.">
            Closed — no actions
          </span>
        )}
      </div>
    </div>
  );
}

function HistoryIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[14px] w-[14px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l4 2" />
    </svg>
  );
}
