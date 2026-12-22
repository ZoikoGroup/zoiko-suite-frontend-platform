"use client";

// The forms of the communications operations console. Every form is one
// ActionForm: hidden facts, the fields a person fills, one submit, and the
// service's answer under it (kept on screen after the page refreshes).

import { useActionState, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { ResultBanner } from "@/components/admin/shared";
import { FIELD, HINT, LABEL, OPTIONAL } from "@/components/admin/shared/form";
import { cn } from "@/lib/utils";
import { idFrom, purposeDefaults } from "@/lib/ncd-console";
import { ACK_REQUIREMENTS, NCD_CHANNELS, PURPOSE_CLASSES, STREAMS, SUPPRESSION_REASONS } from "@/lib/api/ncd";
import { OPS_IDLE, type OpsState } from "@/app/admin/notifications/deliveries/state";
import {
  bulkDispatchAction,
  bulkPreviewAction,
  channelAction,
  communicationAction,
  decideAction,
  draftMessageTypeAction,
  intentAction,
  noticeAction,
  noticeRecordAction,
  sendGovernedAction,
  suppressionAction,
  templateAction,
} from "@/app/admin/notifications/deliveries/actions";

export type Option = { value: string; label: string };
type Action = (p: OpsState, fd: FormData) => Promise<OpsState>;

const TONE = { done: "success", unchanged: "neutral", refused: "warning", error: "error", idle: "neutral" } as const;

export function OpsOutcome({ state }: { state: OpsState }) {
  if (state.status === "idle") return null;
  return (
    <ResultBanner tone={TONE[state.status]} message={state.message} testId="ops-outcome">
      {(state.details?.length || state.link || state.preview) && (
        <div className="mt-1.5 space-y-1 text-xs">
          {state.details?.map((d) => (
            <p key={d.label}>
              <span className="text-slate-500">{d.label}: </span>
              <span className="font-mono">{d.value}</span>
            </p>
          ))}
          {state.link && (
            <p>
              <Link href={state.link.href} scroll={false} className="font-medium text-navy-700 underline-offset-2 hover:underline dark:text-navy-300">
                {state.link.label} →
              </Link>
            </p>
          )}
          {state.preview && (
            <div className="mt-2 rounded-lg border border-slate-200 bg-white p-3 text-[12.5px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200" data-testid="ops-preview">
              <p className="font-semibold">{state.preview.subject}</p>
              {/* Shown as text: the preview is the wording, not a page to render. */}
              <pre className="mt-1 whitespace-pre-wrap font-sans">{state.preview.body}</pre>
              <p className="mt-1 font-mono text-[10.5px] text-slate-400">content hash {state.preview.hash.slice(0, 16)}…</p>
            </div>
          )}
        </div>
      )}
    </ResultBanner>
  );
}

/** A new key per draft: a double press sends one, the next draft gets its own. */
function useDraftKey(state: OpsState): string {
  const [d, setD] = useState(() => ({ key: crypto.randomUUID(), after: state }));
  if (d.after !== state && (state.status === "done" || state.status === "unchanged")) setD({ key: crypto.randomUUID(), after: state });
  return d.key;
}

/** One form: hidden facts + fields + a submit, and the answer under it. */
export function ActionForm({
  action,
  hidden = {},
  submit,
  variant = "secondary",
  children,
  testId,
  className,
  collapseOnDone = false,
  idleFallback,
}: {
  action: Action;
  hidden?: Record<string, string | number | undefined>;
  submit: string;
  variant?: "secondary" | "accent" | "primary";
  children?: ReactNode;
  testId?: string;
  className?: string;
  /** Show only the answer once done (the record under the form changes). */
  collapseOnDone?: boolean;
  /** Shown instead of the form while nothing was submitted (the record takes no such move now). */
  idleFallback?: ReactNode;
}) {
  const [state, act, pending] = useActionState<OpsState, FormData>(action, OPS_IDLE);
  const key = useDraftKey(state);
  if (collapseOnDone && state.status === "done") return <OpsOutcome state={state} />;
  if (idleFallback !== undefined && state.status === "idle") return <>{idleFallback}</>;
  return (
    <form action={act} className={cn("space-y-2", className)} data-testid={testId}>
      <input type="hidden" name="draft_key" value={key} />
      {Object.entries(hidden).map(([k, v]) => (v === undefined ? null : <input key={k} type="hidden" name={k} value={String(v)} />))}
      {children}
      <Button type="submit" variant={variant} size="sm" loading={pending}>{submit}</Button>
      <OpsOutcome state={state} />
    </form>
  );
}

function Field({ label, optional, children, className }: { label: string; optional?: boolean; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className={LABEL}>
        {label} {optional && <span className={OPTIONAL}>(optional)</span>}
      </span>
      {children}
    </label>
  );
}

function Pick({ name, options, required = true, placeholder = "Choose…", defaultValue }: { name: string; options: Option[]; required?: boolean; placeholder?: string; defaultValue?: string }) {
  return (
    <select name={name} required={required} defaultValue={defaultValue ?? ""} className={FIELD}>
      <option value="">{placeholder}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

const words = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replace(/_/g, " ");

// ── delivery register ───────────────────────────────────────────────────────

/** The one or two moves a delivery offers in its state, behind a choice. */
export function NoticeActions({ id, version, moves }: { id: string; version: number; moves: { cancel: boolean; resend: boolean; resolve: boolean } }) {
  const [move, setMove] = useState(moves.resolve ? "resolve" : moves.resend ? "resend" : "cancel");
  const none = !moves.cancel && !moves.resend && !moves.resolve;
  return (
    <ActionForm
      action={noticeAction}
      hidden={{ notification_id: id, version, move }}
      submit={move === "cancel" ? "Cancel delivery" : move === "resend" ? "Send again" : "Record outcome"}
      testId="ops-notice-actions"
      collapseOnDone
      idleFallback={none ? <p className={HINT}>Nothing to do: this delivery has concluded and nothing about it is unknown.</p> : undefined}
    >
      <div className="flex flex-wrap gap-3 text-[12.5px]">
        {(["resolve", "resend", "cancel"] as const).filter((m) => moves[m]).map((m) => (
          <label key={m} className="flex items-center gap-1.5">
            <input type="radio" name="_move" checked={move === m} onChange={() => setMove(m)} />
            {m === "resolve" ? "Record what happened" : m === "resend" ? "Send again" : "Cancel"}
          </label>
        ))}
      </div>
      {move === "resolve" ? (
        <>
          <Field label="What happened">
            <select name="resolved_status" required defaultValue="" className={FIELD}>
              <option value="">Choose…</option>
              <option value="SENT">It was delivered</option>
              <option value="FAILED">It was not delivered</option>
            </select>
          </Field>
          <Field label="How you know"><input name="note" required maxLength={500} placeholder="e.g. provider support ticket 4411 confirms delivery" className={FIELD} /></Field>
          <Field label="Provider's answer" optional><input name="provider_response" maxLength={500} className={FIELD} /></Field>
        </>
      ) : (
        <Field label={move === "resend" ? "Why it is sent again" : "Why it is cancelled"}><input name="reason" required maxLength={500} className={FIELD} /></Field>
      )}
    </ActionForm>
  );
}

// ── governed sends ──────────────────────────────────────────────────────────

export function SendForm({ people, intent }: { people: Option[]; intent?: string }) {
  return (
    <ActionForm action={sendGovernedAction} submit="Send" variant="accent" testId="ops-send-form">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field label="Message type id"><input name="intent_id" required defaultValue={intent} placeholder="paste the message type's id or link" className={FIELD} /></Field>
        <Field label="Recipient"><Pick name="recipient_principal_id" options={people} /></Field>
        <Field label="Language"><input name="locale" defaultValue="en-GB" className={FIELD} /></Field>
        <Field label="What caused it" optional><input name="source_event_type" placeholder="e.g. invoice.overdue" className={FIELD} /></Field>
      </div>
      <Field label="Values" optional><textarea name="variables" rows={3} placeholder={"name=Priya\namount=£120.00"} className={FIELD} /></Field>
      <details className="rounded-lg border border-slate-200 p-2 text-[12.5px] dark:border-slate-700">
        <summary className="cursor-pointer font-medium">Regulated notice (only for a regulated message type)</summary>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Field label="Legal basis"><input name="legal_basis_ref" placeholder="e.g. Employment Rights Act 1996 s.1" className={FIELD} /></Field>
          <Field label="Recipient's capacity"><input name="recipient_capacity" placeholder="e.g. EMPLOYEE" className={FIELD} /></Field>
          <Field label="Deadline for the answer"><input name="deadline_at" type="date" className={FIELD} /></Field>
        </div>
      </details>
      <label className="flex items-center gap-2 text-[12.5px] text-slate-600 dark:text-slate-300"><input type="checkbox" name="check_only" /> Check only: prepare it, send nothing yet</label>
      <p className={HINT}>Create, prepare (recipient, channel, wording), for a regulated type its notice package, and dispatch, in one press. The message type must be active with a published template.</p>
    </ActionForm>
  );
}

export function BulkForm({ people, intent }: { people: Option[]; intent?: string }) {
  return (
    <ActionForm action={bulkPreviewAction} submit="Preview bulk send" testId="ops-bulk-form">
      <Field label="Message type id"><input name="intent_id" required defaultValue={intent} className={FIELD} /></Field>
      <fieldset>
        <legend className={LABEL}>Recipients</legend>
        <div className="grid max-h-40 grid-cols-1 gap-1 overflow-auto rounded-lg border border-slate-200 p-2 text-[12.5px] sm:grid-cols-2 dark:border-slate-700">
          {people.map((p) => (
            <label key={p.value} className="flex items-center gap-1.5"><input type="checkbox" name="recipients" value={p.value} /> {p.label}</label>
          ))}
        </div>
      </fieldset>
      <Field label="Values" optional><textarea name="variables" rows={2} className={FIELD} /></Field>
      <Field label="Why" optional><input name="reason" maxLength={500} className={FIELD} /></Field>
      <p className={HINT}>Fixes the audience first. Dispatch comes after, and after a second person&apos;s approval when the message type needs one.</p>
    </ActionForm>
  );
}

export function BulkDispatchForm({ id, hash }: { id: string; hash: string }) {
  return <ActionForm action={bulkDispatchAction} hidden={{ bulk_id: id, audience_hash: hash }} submit="Dispatch bulk send" variant="accent" testId="ops-bulk-dispatch" />;
}

type CommMoves = { prepare: boolean; dispatch: boolean; cancel: boolean; resend: boolean; revalidate: boolean; misdelivery: boolean };

/** The communication's commands: buttons for the plain ones, a reason for the rest. */
export function CommunicationActions({ id, moves, unknownAttempts, regulated }: { id: string; moves: CommMoves; unknownAttempts: Option[]; regulated: boolean }) {
  const [move, setMove] = useState<string>("");
  const reasoned = ["cancel", "resend", "misdelivery"];
  const offered = [
    moves.prepare && ["prepare", "Prepare"],
    moves.dispatch && ["dispatch", "Dispatch"],
    moves.revalidate && ["revalidate", "Check again"],
    moves.resend && ["resend", "Send again"],
    moves.cancel && ["cancel", "Cancel"],
    moves.misdelivery && ["misdelivery", "Report misdelivery"],
    unknownAttempts.length > 0 && ["resolve", "Resolve an unknown attempt"],
    regulated && ["notice", "Record as a regulated notice"],
  ].filter(Boolean) as [string, string][];
  // A form already used stays mounted, so its answer survives the state change it caused.
  if (offered.length === 0 && !move) return <p className={HINT}>Nothing to do in this state.</p>;
  return (
    <div className="space-y-2" data-testid="ops-comm-actions">
      <div className="flex flex-wrap gap-1.5">
        {offered.map(([m, label]) => (
          <button
            key={m}
            type="button"
            onClick={() => setMove(move === m ? "" : m)}
            aria-pressed={move === m}
            className={cn("rounded-lg border px-2.5 py-1 text-[12.5px] font-medium", move === m ? "border-navy-400 bg-navy-50 text-navy-900 dark:bg-navy-500/15 dark:text-navy-100" : "border-slate-300 text-navy-950 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200")}
          >
            {label}
          </button>
        ))}
      </div>
      {move && (
        <ActionForm key={move} action={communicationAction} hidden={{ communication_id: id, move }} submit={offered.find(([m]) => m === move)?.[1] ?? "Go"} collapseOnDone>
          {reasoned.includes(move) && <Field label={move === "misdelivery" ? "What went wrong" : "Why"}><input name="reason" required maxLength={500} className={FIELD} /></Field>}
          {move === "resolve" && (
            <>
              <Field label="Attempt"><Pick name="attempt_id" options={unknownAttempts} /></Field>
              <Field label="What happened">
                <select name="resolved_state" required defaultValue="" className={FIELD}>
                  <option value="">Choose…</option>
                  <option value="DELIVERED">Delivered</option>
                  <option value="ACCEPTED">Accepted by the provider only</option>
                  <option value="FAILED">Not delivered</option>
                </select>
              </Field>
              <Field label="Evidence"><input name="evidence_ref" required placeholder="e.g. PROVIDER-TICKET:4411" className={FIELD} /></Field>
              <Field label="How you know"><input name="note" required maxLength={500} className={FIELD} /></Field>
            </>
          )}
          {move === "notice" && (
            <>
              <Field label="Legal basis"><input name="legal_basis_ref" required placeholder="e.g. Companies Act 2006 s.1139" className={FIELD} /></Field>
              <Field label="Recipient's capacity"><input name="recipient_capacity" required placeholder="e.g. DIRECTOR, EMPLOYEE, CUSTOMER" className={FIELD} /></Field>
              <Field label="Acknowledgment" optional>
                <select name="ack_requirement" defaultValue="" className={FIELD}>
                  <option value="">As the message type says</option>
                  {ACK_REQUIREMENTS.map((a) => <option key={a} value={a}>{words(a)}</option>)}
                </select>
              </Field>
              <Field label="Deadline for the answer"><input name="deadline_at" type="date" className={FIELD} /></Field>
            </>
          )}
        </ActionForm>
      )}
    </div>
  );
}

export function DecideForm({ id, closed }: { id: string; closed?: ReactNode }) {
  const [decision, setDecision] = useState("approve");
  return (
    <ActionForm
      action={decideAction}
      hidden={{ approval_id: id, decision }}
      submit={decision === "approve" ? "Approve" : "Turn down"}
      variant={decision === "approve" ? "accent" : "secondary"}
      testId="ops-decide"
      collapseOnDone
      idleFallback={closed}
    >
      <div className="flex gap-3 text-[12.5px]">
        <label className="flex items-center gap-1.5"><input type="radio" checked={decision === "approve"} onChange={() => setDecision("approve")} /> Approve</label>
        <label className="flex items-center gap-1.5"><input type="radio" checked={decision === "reject"} onChange={() => setDecision("reject")} /> Turn down</label>
      </div>
      <Field label="Note" optional><input name="note" maxLength={500} className={FIELD} /></Field>
    </ActionForm>
  );
}

/** A regulated notice's operator moves, and the recipient's own answer. */
export function NoticeForms({
  id,
  version,
  hash,
  state,
  isRecipient,
  canOperate,
  recordDeclared,
}: {
  id: string;
  version: number;
  hash: string;
  state: string;
  isRecipient: boolean;
  canOperate: boolean;
  recordDeclared: boolean;
}) {
  // What hand evidence can still change (notification-svc applyManualEvidence):
  // delivery before the notice is out, receipt while it waits for an answer.
  const kinds = [
    ["PREPARED", "READY", "DELIVERY_IN_PROGRESS", "EXCEPTION"].includes(state) && { value: "DELIVERY_EVIDENCED", label: "Delivery" },
    state === "ACK_PENDING" && { value: "RECEIPT_ACKNOWLEDGED", label: "The recipient's receipt" },
  ].filter(Boolean) as Option[];
  return (
    <div className="space-y-3">
      {isRecipient && (
        <ActionForm action={noticeRecordAction} hidden={{ notice_id: id, move: "ack", notice_version: version, content_hash: hash }} submit="Send my answer" variant="accent" testId="ops-ack" collapseOnDone>
          <p className="text-[12.5px] text-slate-600 dark:text-slate-300">You are the recipient. Your answer is bound to version {version} and the exact wording above.</p>
          <Field label="Your answer">
            <select name="disposition" required defaultValue="ACKNOWLEDGED" className={FIELD}>
              <option value="ACKNOWLEDGED">I acknowledge it</option>
              <option value="DECLINED">I decline it</option>
              <option value="DISPUTED">I dispute it</option>
            </select>
          </Field>
          <Field label="Comment" optional><input name="comment" maxLength={1000} className={FIELD} /></Field>
        </ActionForm>
      )}
      {canOperate && kinds.length > 0 && (
        <details className="rounded-lg border border-slate-200 p-2 text-[12.5px] dark:border-slate-700">
          <summary className="cursor-pointer font-medium">Add evidence by hand (second person approves)</summary>
          <ActionForm action={noticeRecordAction} hidden={{ notice_id: id, move: "evidence" }} submit="Ask for approval" className="mt-2">
            <Field label="It evidences">
              <select name="kind" required className={FIELD}>
                {kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
              </select>
            </Field>
            <Field label="Evidence reference"><input name="artifact_ref" required placeholder="e.g. COURIER:RM123456789GB" className={FIELD} /></Field>
            <Field label="Why"><input name="reason" required maxLength={500} className={FIELD} /></Field>
          </ActionForm>
        </details>
      )}
      {canOperate && !recordDeclared && (
        <details className="rounded-lg border border-slate-200 p-2 text-[12.5px] dark:border-slate-700">
          <summary className="cursor-pointer font-medium">Declare as a record</summary>
          <ActionForm action={noticeRecordAction} hidden={{ notice_id: id, move: "declare" }} submit="Declare record" className="mt-2">
            <Field label="Jurisdiction"><input name="jurisdiction_scope" required placeholder="e.g. GB" className={FIELD} /></Field>
            <Field label="Record reference" optional><input name="drc_record_ref" placeholder="leave blank to declare it in the document vault" className={FIELD} /></Field>
            <Field label="Why" optional><input name="declaration_reason" maxLength={500} className={FIELD} /></Field>
          </ActionForm>
        </details>
      )}
    </div>
  );
}

// ── message types ───────────────────────────────────────────────────────────

function IntentFields({ prefix, defaults }: { prefix: string; defaults?: { code?: string; name?: string; purpose?: string; owner?: string; channels?: string[]; contract?: string; mandatory?: boolean; bulk?: boolean; record?: boolean; ack?: string } }) {
  const [purpose, setPurpose] = useState(defaults?.purpose ?? "OPERATIONAL_WORKFLOW");
  const d = purposeDefaults(purpose);
  return (
    <>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field label="Code"><input name="intent_code" required readOnly={!!defaults?.code} defaultValue={defaults?.code} pattern="[A-Za-z0-9_.\-]{2,64}" placeholder="e.g. INVOICE_OVERDUE" className={cn(FIELD, "uppercase")} /></Field>
        <Field label="Name"><input name="display_name" required defaultValue={defaults?.name} className={FIELD} /></Field>
        <Field label="Purpose">
          <select name="purpose_class" value={purpose} onChange={(e) => setPurpose(e.target.value)} className={FIELD}>
            {PURPOSE_CLASSES.map((p) => <option key={p} value={p}>{words(p)}</option>)}
          </select>
        </Field>
        <Field label="Owning team"><input name="domain_owner" required defaultValue={defaults?.owner ?? "finance"} className={FIELD} /></Field>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-[12.5px]">
        <span className={LABEL}>Channels</span>
        {NCD_CHANNELS.map((c) => (
          <label key={c} className="flex items-center gap-1.5"><input type="checkbox" name="allowed_channels" value={c} defaultChecked={defaults?.channels ? defaults.channels.includes(c) : true} /> {c === "IN_APP" ? "In-app" : "Email"}</label>
        ))}
      </div>
      <Field label="Variables" optional><input name="variables_contract" defaultValue={defaults?.contract} placeholder="name, amount?:money, due:date" className={FIELD} /></Field>
      <details className="text-[12.5px]">
        <summary className="cursor-pointer text-slate-600 dark:text-slate-300">Controls (sensitivity {d.sensitivity}, urgency {d.urgency}, evidence {d.evidence})</summary>
        <div className="mt-2 grid grid-cols-3 gap-2" key={`${prefix}-${purpose}`}>
          <Field label="Sensitivity"><select name="sensitivity" defaultValue={d.sensitivity} className={FIELD}>{["S0", "S1", "S2", "S3"].map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="Urgency"><select name="urgency" defaultValue={d.urgency} className={FIELD}>{["U0", "U1", "U2", "U3"].map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="Evidence"><select name="evidence_class" defaultValue={d.evidence} className={FIELD}>{["E0", "E1", "E2", "E3", "E4"].map((x) => <option key={x}>{x}</option>)}</select></Field>
        </div>
        <div className="mt-2 flex flex-wrap gap-4">
          <label className="flex items-center gap-1.5"><input type="checkbox" name="mandatory" defaultChecked={defaults?.mandatory} /> Mandatory (sent despite preferences where allowed)</label>
          {purpose !== "REGULATED_RIGHTS_AFFECTING" && <label className="flex items-center gap-1.5"><input type="checkbox" name="bulk_allowed" defaultChecked={defaults?.bulk} /> May be bulk-sent</label>}
          <label className="flex items-center gap-1.5"><input type="checkbox" name="record_requirement" defaultChecked={defaults?.record} /> Keep as a record</label>
        </div>
        {purpose === "REGULATED_RIGHTS_AFFECTING" && (
          <Field label="Acknowledgment the recipient gives" className="mt-2">
            <select name="ack_requirement" defaultValue={defaults?.ack ?? "AUTHENTICATED_ACK"} className={FIELD}>
              {ACK_REQUIREMENTS.map((a) => <option key={a} value={a}>{words(a)}</option>)}
            </select>
          </Field>
        )}
      </details>
    </>
  );
}

/** Draft a message type: the intent and one validated template per channel, in one press. */
export function DraftMessageTypeForm() {
  return (
    <ActionForm action={draftMessageTypeAction} submit="Draft message type" variant="accent" testId="ops-draft-type">
      <IntentFields prefix="new" />
      <Field label="Subject"><input name="subject" required maxLength={200} placeholder="e.g. Invoice {{invoice_no}} is overdue" className={FIELD} /></Field>
      <Field label="Wording"><textarea name="body" required rows={4} placeholder={"Hello {{name}},\nInvoice {{invoice_no}} is now overdue."} className={FIELD} /></Field>
      <Field label="Language"><input name="locale" defaultValue="en-GB" className={FIELD} /></Field>
      <p className={HINT}>Use {"{{name}}"} for each variable. Drafted and validated now; someone else then approves and publishes it.</p>
    </ActionForm>
  );
}

export function ApproveAllForm({ id, summary, ready }: { id: string; summary: string; ready: boolean }) {
  const [state, act, pending] = useActionState<OpsState, FormData>(intentAction, OPS_IDLE);
  if (state.status !== "idle") return <OpsOutcome state={state} />;
  if (!ready) return <p className="text-[12.5px] text-slate-600 dark:text-slate-300" data-testid="ops-own-type">{summary}</p>;
  return (
    <form action={act} className="space-y-2" data-testid="ops-approve-all">
      <input type="hidden" name="intent_id" value={id} />
      <input type="hidden" name="move" value="approve_all" />
      <p className="text-[12.5px] text-slate-600 dark:text-slate-300">{summary}</p>
      <Button type="submit" variant="accent" size="sm" loading={pending}>Approve and publish</Button>
    </form>
  );
}

export function RetireIntentForm({ id, retired }: { id: string; retired?: ReactNode }) {
  return <ActionForm action={intentAction} hidden={{ intent_id: id, move: "retire" }} submit="Retire message type" testId="ops-retire-intent" collapseOnDone idleFallback={retired} />;
}

export function NewIntentVersionForm({ id, defaults }: { id: string; defaults: Parameters<typeof IntentFields>[0]["defaults"] }) {
  return (
    <ActionForm action={intentAction} hidden={{ intent_id: id, move: "version" }} submit="Draft next version" collapseOnDone testId="ops-intent-version">
      <IntentFields prefix="ver" defaults={defaults} />
    </ActionForm>
  );
}

export function TemplateMoveForm({ id, move }: { id: string; move: string }) {
  return (
    <ActionForm action={templateAction} hidden={{ template_version_id: id, move }} submit={words(move)} className="inline-block space-y-1" />
  );
}

export function AddTemplateForm({ intentId, channels }: { intentId: string; channels: string[] }) {
  return (
    <ActionForm action={templateAction} hidden={{ intent_id: intentId, move: "add" }} submit="Draft template" testId="ops-add-template">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Channel"><Pick name="channel" options={channels.map((c) => ({ value: c, label: c === "IN_APP" ? "In-app" : words(c) }))} /></Field>
        <Field label="Language"><input name="locale" defaultValue="en-GB" className={FIELD} /></Field>
      </div>
      <Field label="Subject"><input name="subject" required maxLength={200} className={FIELD} /></Field>
      <Field label="Wording"><textarea name="body" required rows={3} className={FIELD} /></Field>
    </ActionForm>
  );
}

export function PreviewForm({ templates, sample }: { templates: Option[]; sample: string }) {
  return (
    <ActionForm action={templateAction} hidden={{ move: "preview" }} submit="Preview" testId="ops-preview-form">
      <Field label="Template"><Pick name="template_version_id" options={templates} defaultValue={templates[0]?.value} /></Field>
      <Field label="Values" optional><textarea name="variables" rows={2} defaultValue={sample} className={FIELD} /></Field>
    </ActionForm>
  );
}

// ── suppressions ────────────────────────────────────────────────────────────

export function AddSuppressionForm({ people }: { people: Option[] }) {
  return (
    <ActionForm action={suppressionAction} hidden={{ move: "add" }} submit="Suppress" variant="accent" testId="ops-add-suppression">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field label="Person" optional><Pick name="subject_principal_id" options={people} required={false} placeholder="—" /></Field>
        <Field label="Or an address" optional><input name="address" placeholder="e.g. old@example.com" className={FIELD} /></Field>
        <Field label="Reason"><select name="reason" required className={FIELD}>{SUPPRESSION_REASONS.map((r) => <option key={r} value={r}>{words(r)}</option>)}</select></Field>
        <Field label="Channel"><select name="channel_scope" defaultValue="ALL" className={FIELD}><option value="ALL">All channels</option>{NCD_CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>
        <Field label="Purpose"><select name="purpose_scope" defaultValue="ALL" className={FIELD}><option value="ALL">All purposes</option>{PURPOSE_CLASSES.map((p) => <option key={p} value={p}>{words(p)}</option>)}</select></Field>
        <Field label="Until" optional><input name="effective_until" type="date" className={FIELD} /></Field>
      </div>
      <Field label="Evidence"><input name="source_evidence_ref" required placeholder="e.g. TICKET:SUP-1042" className={FIELD} /></Field>
    </ActionForm>
  );
}

export function LiftForm({ id }: { id: string }) {
  return (
    <details className="text-[12px]">
      <summary className="cursor-pointer text-blue-600 dark:text-blue-300">Lift</summary>
      <ActionForm action={suppressionAction} hidden={{ suppression_id: id, move: "lift" }} submit="Lift" className="mt-1" collapseOnDone>
        <input name="evidence_ref" required placeholder="evidence" aria-label="Evidence" className={FIELD} />
        <input name="reason" required placeholder="why" aria-label="Why it is lifted" className={FIELD} />
      </ActionForm>
    </details>
  );
}

export function EndpointExceptionForm({ people }: { people: Option[] }) {
  return (
    <ActionForm action={suppressionAction} hidden={{ move: "exception" }} submit="Ask for approval" testId="ops-endpoint-exception">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field label="Person"><Pick name="recipient_principal_id" options={people} /></Field>
        <Field label="Channel"><select name="channel" className={FIELD}><option value="EMAIL">Email</option></select></Field>
        <Field label="Address"><input name="address" required className={FIELD} /></Field>
        <Field label="How it was verified"><input name="verification_ref" required placeholder="e.g. CALLBACK:2026-12-22" className={FIELD} /></Field>
      </div>
      <Field label="Why"><input name="reason" required maxLength={500} className={FIELD} /></Field>
      <p className={HINT}>For one address the identity directory does not hold. Usable once a second person approves.</p>
    </ActionForm>
  );
}

// ── channels ────────────────────────────────────────────────────────────────

export function CircuitForm({ binding, open }: { binding: string; open: boolean }) {
  return (
    <ActionForm action={channelAction} hidden={{ move: "circuit", binding_id: binding, open: String(!open) }} submit={open ? "Close circuit" : "Open circuit"} className="flex items-end gap-2 space-y-0" collapseOnDone>
      <input name="reason" required placeholder="reason" aria-label={`Reason for ${binding}`} className={cn(FIELD, "h-8 w-40")} />
    </ActionForm>
  );
}

export function StreamForm({ stream, state }: { stream: string; state: string }) {
  // notification-svc answers a paused stream as "PAUSED (reason)".
  const next = state.startsWith("PAUSED") ? "ACTIVE" : "PAUSED";
  return (
    <ActionForm action={channelAction} hidden={{ move: "stream", stream, state: next }} submit={next === "PAUSED" ? "Pause" : "Resume"} className="flex items-end gap-2 space-y-0" collapseOnDone>
      <input name="reason" required placeholder="reason" aria-label={`Reason for ${stream}`} className={cn(FIELD, "h-8 w-40")} />
    </ActionForm>
  );
}

export const STREAM_NAMES = STREAMS;

/** Open a communication, approval, notice or message type by its id (or a link that carries one). */
export function OpenById() {
  const router = useRouter();
  const [kind, setKind] = useState("comm");
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const id = idFrom(text);
        if (!id) return setBad(true);
        setBad(false);
        router.push(`/admin/notifications/deliveries?tab=${kind === "intent" ? "types" : "sends"}&${kind}=${id}`, { scroll: false });
      }}
      className="flex flex-wrap items-center gap-2"
      data-testid="ops-open-by-id"
    >
      <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="What to open" className={cn(FIELD, "w-auto")}>
        <option value="comm">Communication</option>
        <option value="approval">Approval</option>
        <option value="notice">Regulated notice</option>
        <option value="intent">Message type</option>
      </select>
      <input value={text} onChange={(e) => setText(e.target.value)} aria-label="Id or link" placeholder="paste an id or a link" className={cn(FIELD, "min-w-[16rem] flex-1")} />
      <Button type="submit" variant="secondary" size="sm">Open</Button>
      {bad && <span className="text-[12px] text-rose-600">That is not an id.</span>}
    </form>
  );
}
