// /admin/obligations/[id] — the full record behind the console's "Open Full
// Record": the stored obligation, its deadline clocks, filing requirements,
// applicability decisions, control links (ended ones included), evidence and
// review history, with the commands its state allows.

import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, Clock3 } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime } from "@/lib/format";
import { Breadcrumbs } from "@/components/admin/shared/Breadcrumbs";
import { SignInAgain } from "@/components/admin/authorization/kit";
import { currentSession } from "@/lib/authz-inbox";
import * as O from "@/lib/api/obligations";
import type { ApiResult } from "@/lib/api/client";
import { listPrincipals } from "@/lib/api/identity";
import { getEntity } from "@/lib/api/tenants";
import { getJurisdiction } from "@/lib/api/jurisdictions/registry";
import { listControlTestDefinitions } from "@/lib/api/policies";
import { listWorkflows } from "@/lib/api/workflow";
import { person } from "@/lib/directory";
import { buildModel, SOURCE_LABEL, nextAction, sourceTypeLabel } from "@/components/admin/obligations/console/model";
import { StateChip } from "@/components/admin/obligations/console/overview";
import {
  AddFilingForm,
  EditAttributesForm,
  EndLinkForm,
  LinkControlForm,
  ClockAuthorityForms,
  ClockCommandForm,
  ClockReasonList,
  MoveFilingForm,
  MoveStatusForm,
  RecordApplicabilityForm,
  SatisfyObligationForm,
  StartClockForm,
  WorkflowLinkForm,
} from "@/components/admin/obligations/console/forms";
import { FILING_TYPES, SUBMISSION_CHANNELS } from "../state";

export const metadata: Metadata = { title: "Obligation record | Zoiko Suite" };

const EXTENDED_NEXT: Record<string, string[]> = {
  CANDIDATE: ["VALIDATE", "SUPERSEDED"],
  PLANNED: ["ACTIVE", "SUPERSEDED", "NOT_APPLICABLE"],
  ACTIVE: ["DUE_SOON", "DUE", "OVERDUE", "IN_PROGRESS", "FULFILLED", "WAIVED", "NOT_APPLICABLE", "SUPERSEDED"],
  DUE_SOON: ["DUE", "OVERDUE", "IN_PROGRESS", "FULFILLED", "WAIVED", "NOT_APPLICABLE"],
  DUE: ["OVERDUE", "IN_PROGRESS", "FULFILLED", "WAIVED", "NOT_APPLICABLE"],
  OVERDUE: ["IN_PROGRESS", "FULFILLED", "WAIVED", "BREACHED"],
  IN_PROGRESS: ["FULFILLED", "WAIVED", "BREACHED", "DISPUTED"],
  BREACHED: ["DISPUTED", "FULFILLED", "WAIVED"],
  DISPUTED: ["IN_PROGRESS", "FULFILLED", "WAIVED"],
};

const TABS = [
  ["overview", "Overview"],
  ["clocks", "Deadline clocks"],
  ["filings", "Filing requirements"],
  ["applicability", "Applicability"],
  ["controls", "Controls"],
  ["history", "Evidence & history"],
] as const;

/** The record as the console's row, as of this request. */
function rowOf(input: Omit<Parameters<typeof buildModel>[0], "asOf">) {
  return buildModel({ ...input, asOf: Date.now() }).rows[0];
}

function Section({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <Card className="p-5" id={id}>
      <h2 className="mb-3 text-[15px] font-semibold text-navy-950 dark:text-slate-100">{title}</h2>
      {children}
    </Card>
  );
}

/** Clock states a fulfilment can still close. */
const RUNNING = new Set(["ACTIVE", "DUE_SOON", "DUE", "OVERDUE"]);

const APPLICABILITY_TONE: Record<string, "neutral" | "success" | "warning" | "danger" | "info"> = {
  APPLICABLE: "success",
  NOT_APPLICABLE: "neutral",
  UNCERTAIN: "warning",
  UNASSESSED: "warning",
};

const FILING_TONE: Record<string, "neutral" | "success" | "warning" | "danger" | "info"> = {
  SUBMITTED: "info",
  ACCEPTED: "success",
  CONFIRMED: "success",
  REJECTED: "danger",
  OVERDUE: "danger",
  DRAFT_READY: "warning",
  SCHEDULED: "warning",
};

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-[12.5px] text-slate-500 dark:border-slate-700">{children}</p>;
}

function Unread({ what, message }: { what: string; message: string }) {
  return <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">{what} could not be read: {message}</p>;
}

function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-2 border-b border-slate-100 py-1.5 dark:border-slate-800">
          <dt className="text-slate-500">{k}</dt>
          <dd className="min-w-0 break-words font-medium text-navy-950 dark:text-slate-100">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function ObligationRecordPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = (Array.isArray(sp.tab) ? sp.tab[0] : sp.tab) ?? "overview";
  // Opened from My Work → Assigned Actions: the way back leads there.
  const fromActions = (Array.isArray(sp.from) ? sp.from[0] : sp.from) === "actions";
  const current = await currentSession();
  if (!current) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <SignInAgain returnTo={`/admin/obligations/${id}`} />
      </div>
    );
  }
  const identity = current.identity;
  const read = await O.getObligation(id, identity);
  if (!read.ok) {
    return (
      <div className="space-y-4">
        <Breadcrumbs />
        <Link href="/admin/obligations" className="inline-flex items-center gap-1 text-[13px] text-navy-600 hover:underline"><ArrowLeft className="h-4 w-4" /> Obligations</Link>
        <Card className="p-6 text-[13px] text-slate-600 dark:text-slate-300">
          {read.error.status === 404 ? "No obligation with that id is visible to you." : `obligations-svc did not return the obligation: ${read.error.message}`}
        </Card>
      </div>
    );
  }
  const o = read.data;
  const caller = { ...identity, legalEntityId: o.legal_entity_id };
  const jurRead = getJurisdiction(o.jurisdiction_id, identity);
  // Decisions are kept per (jurisdiction code, entity): the obligation's own pair.
  const applicabilityRead = jurRead.then((j): Promise<ApiResult<O.ApplicabilityRecord[]>> | ApiResult<O.ApplicabilityRecord[]> =>
    j.ok
      ? O.listApplicability(id, caller, { jurisdictionCode: j.data.jurisdiction_code, entityRef: o.legal_entity_id })
      : { ok: false, error: { kind: "malformed", message: "the obligation's jurisdiction is not in jurisdiction-rules-svc, so its decisions cannot be looked up" } },
  );
  const [clocks, filings, applicability, links, entity, jur, principals, controls, workflows] = await Promise.all([
    O.listObligationClocks(id, caller),
    O.listFilingRequirements(id, caller),
    applicabilityRead,
    O.listControlLinks(id, caller),
    getEntity(o.legal_entity_id, identity),
    jurRead,
    listPrincipals(identity, { pageSize: 200 }),
    listControlTestDefinitions(identity, undefined, 200),
    // This obligation's own reviews, asked of workflow-svc by subject: the
    // tenant's first 200 reviews filtered here could leave them out.
    listWorkflows(identity, { workflowType: "OBLIGATION_REVIEW", subjectType: "obligation", subjectId: id, limit: 200 }),
  ]);
  // The decision in force for the obligation's own pair, read only on its tab.
  const currentApplicability =
    tab === "applicability" && jur.ok
      ? await O.getCurrentApplicability(id, caller, { jurisdictionCode: jur.data.jurisdiction_code, entityRef: o.legal_entity_id })
      : null;
  // Each clock's commands (checked against the caller's grants), history,
  // milestones, escalations and the approvals asked about it: its tab only.
  const clockExtras = new Map<
    string,
    {
      actions: ApiResult<O.ClockActions>;
      history: ApiResult<O.ClockTransition[]>;
      milestones: ApiResult<O.ClockMilestone[]>;
      escalations: ApiResult<O.ClockEscalation[]>;
      approvals: Awaited<ReturnType<typeof listWorkflows>>;
    }
  >();
  if (tab === "clocks" && clocks.ok) {
    const reads = await Promise.all(
      clocks.data.map((c) =>
        Promise.all([
          O.getClockActions(id, c.clock_id, caller),
          O.listClockTransitions(id, c.clock_id, caller),
          O.listClockMilestones(id, c.clock_id, caller),
          O.listClockEscalations(id, c.clock_id, caller),
          listWorkflows(identity, { subjectType: "OBLIGATION_CLOCK", subjectId: c.clock_id, limit: 50 }),
        ]),
      ),
    );
    clocks.data.forEach((c, i) => {
      const [actions, history, milestones, escalations, approvals] = reads[i];
      clockExtras.set(c.clock_id, { actions, history, milestones, escalations, approvals });
    });
  }
  // Escalation policies a new clock may follow: the clocks tab only.
  const policyOptions =
    tab === "clocks"
      ? await O.listEscalationPolicies(caller).then((r) =>
          r.ok ? r.data.items.filter((p) => p.status === "ACTIVE").sort((a, b) => a.policy_code.localeCompare(b.policy_code)).map((p) => ({ value: p.escalation_policy_id, label: `${p.policy_code} v${p.version} (${p.milestones?.length ?? 0} steps)` })) : [],
        )
      : [];
  // What the caller may do to the obligation now: its overview only.
  const obligationActions = tab === "overview" ? await O.getObligationActions(id, caller) : null;
  // Each filing's recorded moves, read only when its tab is open.
  const filingHistory = new Map<string, ApiResult<O.FilingTransition[]>>();
  if (tab === "filings" && filings.ok) {
    const reads = await Promise.all(filings.data.map((f) => O.listFilingTransitions(id, f.filing_requirement_id, caller)));
    filings.data.forEach((f, i) => filingHistory.set(f.filing_requirement_id, reads[i]));
  }
  const names = new Map<string, string>();
  const people: { value: string; label: string }[] = [];
  if (principals.ok) {
    for (const p of principals.data.items ?? []) {
      names.set(p.principal_id, p.display_name || p.email);
      if (p.principal_type === "HUMAN") people.push({ value: p.principal_id, label: p.display_name || p.email });
    }
  }
  people.sort((a, b) => a.label.localeCompare(b.label));
  const nameOf = (pid: string | null | undefined) => (pid ? names.get(pid) ?? person(pid).name : "—");
  const reviews = workflows.ok ? workflows.data.records.filter((w) => w.subject_id === id) : [];
  const entities = new Map(entity.ok ? [[entity.data.legal_entity_id, entity.data]] : []);
  const jurisdictions = new Map(jur.ok ? [[jur.data.jurisdiction_id, jur.data]] : []);
  const row = rowOf({ obligations: [o], clocks: clocks.ok ? clocks.data : [], reviews, entities, jurisdictions, nameOf });
  const lifecycle = o.lifecycle_model ?? "LEGACY";
  const targets: string[] = [...(lifecycle === "EXTENDED" ? EXTENDED_NEXT[o.obligation_status] ?? [] : O.LEGAL_TRANSITIONS[o.obligation_status] ?? [])];
  const live = links.ok ? links.data.filter((l) => !l.ended_at) : [];
  const linkable = controls.ok ? controls.data.items.filter((c) => !live.some((l) => l.control_ref === c.control_ref)) : [];
  const tabHref = (t: string) => `/admin/obligations/${id}?tab=${t}${fromActions ? "&from=actions" : ""}`;
  const fmt = (iso: string) => formatDate(iso.slice(0, 10));
  const pendingReview = row.reviews.find((w) => w.workflow_type === "OBLIGATION_REVIEW");

  return (
    <div className="space-y-4">
      <header>
        <Breadcrumbs />
        <Link
          href={fromActions ? `/admin/my-work/assigned-actions?id=${id}` : `/admin/obligations?id=${id}`}
          className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-navy-600 hover:underline dark:text-navy-300"
        >
          <ArrowLeft className="h-4 w-4" /> {fromActions ? "Assigned Actions" : "Obligations Console"}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-[28px] font-bold tracking-tight text-navy-950 dark:text-white">{o.obligation_code}</h1>
          <StateChip state={row.state} />
          <Badge tone="neutral" title="Stored status and lifecycle model">{o.obligation_status.replace(/_/g, " ")} · {lifecycle}</Badge>
        </div>
        <p className={cn("mt-1 text-[17px] font-semibold", row.untitled ? "italic text-slate-500" : "text-navy-950 dark:text-slate-100")}>{row.title}</p>
        {row.description && <p className="mt-1 max-w-3xl text-[13.5px] text-slate-600 dark:text-slate-400">{row.description}</p>}
      </header>

      <Card className="grid grid-cols-2 gap-4 p-4 text-[13px] sm:grid-cols-3 xl:grid-cols-6">
        {[
          ["Entity", row.entityName],
          ["Jurisdiction", row.jurisdictionCode === "—" ? row.jurisdictionName : `${row.jurisdictionCode} · ${row.jurisdictionName}`],
          ["Due date", fmt(row.dueDate)],
          ["Owner", row.owner ? row.ownerName : `— (${row.func})`],
          ["Severity", o.severity_level],
          ["Source", SOURCE_LABEL[row.group]],
        ].map(([k, v]) => (
          <div key={k}>
            <p className="text-[11.5px] uppercase tracking-wide text-slate-500">{k}</p>
            <p className="mt-0.5 font-semibold text-navy-950 dark:text-slate-100">{v}</p>
          </div>
        ))}
      </Card>

      <nav aria-label="Record sections" className="flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {TABS.map(([k, label]) => (
          <Link key={k} href={tabHref(k)} aria-current={tab === k ? "page" : undefined}
            className={cn("-mb-px whitespace-nowrap border-b-2 px-3.5 py-2.5 text-[14px]", tab === k ? "border-navy-900 font-semibold text-navy-950 dark:border-navy-400 dark:text-white" : "border-transparent text-slate-600 hover:text-navy-950 dark:text-slate-400")}>
            {label}
          </Link>
        ))}
      </nav>

      {/* Right column 28rem (was 22rem): the Status form's trigger and
          calculation boxes were too narrow to read (hand walkthrough 22 Dec 2026). */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_28rem]">
        <div className="min-w-0 space-y-4">
          {tab === "overview" && (
            <Section title="Stored record">
              <Facts
                items={[
                  ["Next action", nextAction(row, null, fmt)],
                  ["Obligation type", o.obligation_type.replace(/_/g, " ")],
                  ["Source", `${sourceTypeLabel(o.obligation_source_type)} · ${o.obligation_source_id}`],
                  ["Source document", o.source_reference],
                  ["Responsible function", o.responsible_function],
                  ["Clock class", o.clock_class ?? "—"],
                  ["Created", `${formatDateTime(o.created_at)} by ${nameOf(o.created_by_principal_id)}`],
                  ["Updated", formatDateTime(o.updated_at)],
                  ["Version", String(o.version ?? "—")],
                  ["Obligation UUID", <span key="id" className="font-mono text-[12px]">{o.obligation_id}</span>],
                ]}
              />
              {obligationActions && (
                <div className="mt-4 text-[13px]" data-testid="ob-allowed-actions">
                  <p className="mb-1.5 text-[11.5px] uppercase tracking-wide text-slate-500">What you can do now</p>
                  {!obligationActions.ok ? (
                    <Unread what="Your allowed actions" message={obligationActions.error.message} />
                  ) : obligationActions.data.actions.length === 0 ? (
                    <p className="text-slate-500">Nothing: the obligation takes no further change.</p>
                  ) : (
                    <ul className="flex flex-wrap gap-1.5">
                      {obligationActions.data.actions.map((a) => (
                        <li key={a.command}>
                          <Badge tone={a.allowed ? "success" : "neutral"} title={a.allowed ? a.requires ?? "" : a.reason ?? "not allowed"}>
                            {a.command.replace(/[:_-]/g, " ").toLowerCase()}{a.allowed ? "" : " (not granted)"}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </Section>
          )}

          {tab === "clocks" && (
            <Section title="Deadline clocks">
              {!clocks.ok ? (
                <Unread what="The clocks" message={clocks.error.message} />
              ) : clocks.data.length === 0 ? (
                <Empty>No deadline clock is running. A clock&apos;s due instant is calculated by jurisdiction-rules-svc from a trigger; it is never typed in.</Empty>
              ) : (
                <>
                  <ClockReasonList />
                  {!row.archived && o.version && clocks.data.some((c) => RUNNING.has(c.clock_state)) && (
                    <details className="mb-3 rounded-lg border border-slate-200 p-3 text-[13px] dark:border-slate-700">
                      <summary className="cursor-pointer font-medium text-navy-950 dark:text-slate-100">Fulfil the whole obligation (every running clock)</summary>
                      <div className="mt-2"><SatisfyObligationForm obligationId={id} entityId={o.legal_entity_id} version={o.version} /></div>
                    </details>
                  )}
                  <ul className="space-y-3 text-[13px]">
                    {clocks.data.map((c) => {
                      const x = clockExtras.get(c.clock_id);
                      const allowed = x?.actions.ok ? x.actions.data.actions : [];
                      const can = (cmd: string) => allowed.find((a) => a.command === cmd);
                      const version = x?.actions.ok ? x.actions.data.row_version : c.row_version;
                      const approvedOf = (type: string) =>
                        x?.approvals.ok
                          ? x.approvals.data.records
                              .filter((w) => w.workflow_type === type && w.workflow_status === "APPROVED")
                              .map((w) => ({ value: w.workflow_instance_id, label: `${w.workflow_instance_id.slice(0, 8)}… requested by ${nameOf(w.initiated_by)}${w.completed_at ? `, approved ${formatDateTime(w.completed_at)}` : ""}` }))
                          : [];
                      const naDecisions = applicability.ok
                        ? applicability.data.filter((d) => d.decision === "NOT_APPLICABLE").map((d) => ({ value: d.applicability_decision_id, label: `NOT APPLICABLE · rule ${d.source_rule_ref} · ${formatDateTime(d.created_at)}` }))
                        : [];
                      return (
                        <li key={c.clock_id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-navy-950 dark:text-slate-100">{c.clock_class.replace(/_/g, " ")} · {c.rule_obligation_code ?? "—"}{c.jurisdiction_code ? ` · ${c.jurisdiction_code}` : ""}</span>
                            <Badge tone={O.CLOCK_STATE_LABEL[c.clock_state]?.tone ?? "neutral"}>{O.CLOCK_STATE_LABEL[c.clock_state]?.label ?? c.clock_state}</Badge>
                          </div>
                          <dl className="mt-1.5 grid grid-cols-[9rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[12.5px]">
                            <dt className="text-slate-500">Due</dt>
                            <dd className="tabular-nums">{c.local_due_date ? fmt(c.local_due_date) : ""} · {formatDateTime(c.due_at, c.timezone ?? undefined)} {c.timezone ? `(${c.timezone})` : ""}{c.due_soon_at ? ` · warns ${formatDateTime(c.due_soon_at)}` : ""}</dd>
                            <dt className="text-slate-500">Calculated from</dt>
                            <dd>
                              rule {c.rule_obligation_code}{c.rule_version ? ` v${c.rule_version}` : ""}
                              {c.calendar_code ? ` · calendar ${c.calendar_code}${c.calendar_version ? ` v${c.calendar_version}` : ""}` : ""}
                              {c.anchor_date ? ` · from ${fmt(c.anchor_date)}` : ""}
                              {c.business_day_adjustment ? ` · ${c.business_day_adjustment.replace(/_/g, " ").toLowerCase()}` : ""}
                            </dd>
                            {c.trigger && (
                              <>
                                <dt className="text-slate-500">Trigger</dt>
                                <dd>{c.trigger.event_type} · {c.trigger.source_object_type} {c.trigger.source_object_id} · {formatDateTime(c.trigger.event_time)}</dd>
                              </>
                            )}
                            {(c.evidence_refs?.length ?? 0) > 0 && (
                              <>
                                <dt className="text-slate-500">Evidence</dt>
                                <dd className="font-mono text-[12px]">{c.evidence_refs?.join(", ")}{c.evidence_outcome ? ` (${c.evidence_outcome.replace(/_/g, " ").toLowerCase()})` : ""}</dd>
                              </>
                            )}
                            {c.satisfied_at && (
                              <>
                                <dt className="text-slate-500">Fulfilled</dt>
                                <dd>{formatDateTime(c.satisfied_at)}{c.satisfied_by ? ` by ${nameOf(c.satisfied_by)}` : ""}{c.domain_confirmation_ref ? ` · confirmation ${c.domain_confirmation_ref}` : ""}</dd>
                              </>
                            )}
                            {c.overdue_since && (
                              <>
                                <dt className="text-slate-500">Overdue since</dt>
                                <dd>{formatDateTime(c.overdue_since)}</dd>
                              </>
                            )}
                            {c.superseded_by_clock_id && (
                              <>
                                <dt className="text-slate-500">Superseded</dt>
                                <dd>{c.superseded_at ? formatDateTime(c.superseded_at) : ""} by clock {c.superseded_by_clock_id.slice(0, 8)}…{c.supersession_reason ? `: ${c.supersession_reason}` : ""}</dd>
                              </>
                            )}
                          </dl>

                          {/* Every command form stays mounted while the record is
                              open (each shows nothing when unavailable), so the
                              answer to the command that ended the clock stays shown. */}
                          {!row.archived && version && x?.actions.ok && (
                            <div className={allowed.length > 0 ? "mt-2 space-y-2 border-t border-slate-100 pt-2 dark:border-slate-800" : "mt-2 space-y-2"}>
                              {allowed.filter((a) => !a.allowed).map((a) => (
                                <p key={a.command} className="text-[12px] text-slate-500">{a.command.replace(/-/g, " ")}: {a.reason ?? "not allowed"}</p>
                              ))}
                              <ClockCommandForm obligationId={id} entityId={o.legal_entity_id} clockId={c.clock_id} version={version} command="activate" available={!!can("activate")?.allowed} />
                              <ClockCommandForm obligationId={id} entityId={o.legal_entity_id} clockId={c.clock_id} version={version} command="satisfy" available={!!can("satisfy")?.allowed} />
                              <ClockAuthorityForms obligationId={id} entityId={o.legal_entity_id} clockId={c.clock_id} version={version} kind="waive" people={people} approvals={approvedOf("OBLIGATION_WAIVER")} decisions={[]} available={!!can("waive")?.allowed} />
                              <ClockAuthorityForms obligationId={id} entityId={o.legal_entity_id} clockId={c.clock_id} version={version} kind="not-applicable" people={people} approvals={approvedOf("OBLIGATION_NOT_APPLICABLE")} decisions={naDecisions} available={!!can("not-applicable")?.allowed} />
                              <ClockCommandForm obligationId={id} entityId={o.legal_entity_id} clockId={c.clock_id} version={version} command="recalculate" available={!!can("recalculate")?.allowed} />
                            </div>
                          )}
                          {x && !x.actions.ok && <Unread what="The clock's commands" message={x.actions.error.message} />}

                          {x && (
                            <div className="mt-2 space-y-1 text-[12.5px]">
                              <details>
                                <summary className="cursor-pointer text-slate-600 dark:text-slate-300">Milestones{x.milestones.ok ? ` (${x.milestones.data.length})` : ""}</summary>
                                {!x.milestones.ok ? <Unread what="The milestones" message={x.milestones.error.message} /> : x.milestones.data.length === 0 ? <p className="mt-1 text-slate-500">No milestone is scheduled.</p> : (
                                  <ol className="mt-1 space-y-0.5">
                                    {x.milestones.data.map((m) => (
                                      <li key={m.milestone_id}>{m.kind.replace(/_/g, " ").toLowerCase()} · {m.action.replace(/_/g, " ").toLowerCase()} at {formatDateTime(m.fire_at)}{m.fired_at ? ` · fired ${formatDateTime(m.fired_at)}` : " · not fired yet"}</li>
                                    ))}
                                  </ol>
                                )}
                              </details>
                              <details>
                                <summary className="cursor-pointer text-slate-600 dark:text-slate-300">Escalations{x.escalations.ok ? ` (${x.escalations.data.length})` : ""}</summary>
                                {!x.escalations.ok ? <Unread what="The escalations" message={x.escalations.error.message} /> : x.escalations.data.length === 0 ? <p className="mt-1 text-slate-500">Nothing has escalated.</p> : (
                                  <ol className="mt-1 space-y-0.5">
                                    {x.escalations.data.map((e) => (
                                      <li key={e.escalation_event_id}>{e.action.replace(/_/g, " ").toLowerCase()} · {e.outcome.toLowerCase()}{e.result_ref ? ` · ${e.result_ref}` : ""} · {formatDateTime(e.occurred_at)}</li>
                                    ))}
                                  </ol>
                                )}
                              </details>
                              <details>
                                <summary className="cursor-pointer text-slate-600 dark:text-slate-300">History{x.history.ok ? ` (${x.history.data.length})` : ""}</summary>
                                {!x.history.ok ? <Unread what="The history" message={x.history.error.message} /> : (
                                  <ol className="mt-1 space-y-0.5">
                                    {x.history.data.map((t) => (
                                      <li key={t.transition_id}>
                                        {t.from_state ? `${t.from_state.replace(/_/g, " ")} → ` : ""}<span className="font-medium">{t.to_state.replace(/_/g, " ")}</span> · {t.command} · {formatDateTime(t.recorded_at)} by {nameOf(t.actor)}
                                        {t.reason_code && <span className="text-slate-500"> · {t.reason_code}{t.reason_text ? `: ${t.reason_text}` : ""}</span>}
                                      </li>
                                    ))}
                                  </ol>
                                )}
                              </details>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
              {!row.archived && jur.ok && (
                <details className="mt-4 border-t border-slate-100 pt-4 text-[13px] dark:border-slate-800">
                  <summary className="cursor-pointer font-medium text-navy-950 dark:text-slate-100">Start a deadline clock</summary>
                  <div className="mt-3"><StartClockForm obligationId={id} entityId={o.legal_entity_id} jurisdictionCode={jur.data.jurisdiction_code} clockClass={o.clock_class ?? undefined} policies={policyOptions} /></div>
                </details>
              )}
            </Section>
          )}

          {tab === "filings" && (
            <Section title="Filing requirements">
              {!filings.ok ? (
                <Unread what="The filing requirements" message={filings.error.message} />
              ) : filings.data.length === 0 ? (
                <Empty>No filing requirement is recorded under this obligation.</Empty>
              ) : (
                <ul className="space-y-3 text-[13px]">
                  {filings.data.map((f) => {
                    const targets = O.FILING_NEXT[f.filing_status] ?? [];
                    const history = filingHistory.get(f.filing_requirement_id);
                    return (
                      <li key={f.filing_requirement_id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-navy-950 dark:text-slate-100">{f.filing_type.replace(/_/g, " ")} · {f.filing_authority} · {f.submission_channel}</span>
                          <Badge tone={FILING_TONE[f.filing_status] ?? "neutral"}>{f.filing_status.replace(/_/g, " ")}</Badge>
                        </div>
                        <p className="mt-1 text-[12px] text-slate-500">
                          Recorded {formatDateTime(f.created_at)}
                          {f.period_key && ` · period ${f.period_key}`}
                          {f.due_date && ` · due ${fmt(f.due_date)}`}
                        </p>
                        {(f.submission_reference || f.confirmation_reference || f.rejection_reason) && (
                          <dl className="mt-1.5 grid grid-cols-[9rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[12.5px]">
                            {f.submission_reference && (
                              <>
                                <dt className="text-slate-500">Submitted</dt>
                                <dd className="break-words"><span className="font-mono">{f.submission_reference}</span>{f.submitted_at && ` · ${formatDateTime(f.submitted_at)}`}{f.submitted_by && ` by ${nameOf(f.submitted_by)}`}</dd>
                              </>
                            )}
                            {f.confirmation_reference && (
                              <>
                                <dt className="text-slate-500">Confirmed</dt>
                                <dd className="break-words"><span className="font-mono">{f.confirmation_reference}</span>{f.confirmed_at && ` · ${formatDateTime(f.confirmed_at)}`}</dd>
                              </>
                            )}
                            {f.rejection_reason && (
                              <>
                                <dt className="text-slate-500">Rejected because</dt>
                                <dd className="break-words">{f.rejection_reason}</dd>
                              </>
                            )}
                          </dl>
                        )}
                        {targets.length === 0 && <p className="mt-1 text-[12px] text-slate-500">{f.filing_status.replace(/_/g, " ")} is final: no further move.</p>}
                        {/* Mounted at a final status too (it then shows only its
                            answer), so the move that made it final stays confirmed. */}
                        {!row.archived && f.row_version ? (
                          <div className={targets.length > 0 ? "mt-2 border-t border-slate-100 pt-2 dark:border-slate-800" : "mt-1"}>
                            <MoveFilingForm obligationId={id} entityId={o.legal_entity_id} filingId={f.filing_requirement_id} version={f.row_version} targets={[...targets]} />
                          </div>
                        ) : null}
                        <details className="mt-2 text-[12.5px]">
                          <summary className="cursor-pointer text-slate-600 dark:text-slate-300">
                            History{history?.ok ? ` (${history.data.length} ${history.data.length === 1 ? "move" : "moves"})` : ""}
                          </summary>
                          {!history ? null : !history.ok ? (
                            <Unread what="The history" message={history.error.message} />
                          ) : history.data.length === 0 ? (
                            <p className="mt-1 text-slate-500">No move recorded yet: created {f.filing_status.replace(/_/g, " ")}.</p>
                          ) : (
                            <ol className="mt-1 space-y-1">
                              {history.data.map((t) => (
                                <li key={t.transition_id}>
                                  {t.from_status.replace(/_/g, " ")} → <span className="font-medium">{t.to_status.replace(/_/g, " ")}</span>
                                  {" · "}{formatDateTime(t.created_at)} by {nameOf(t.actor_principal_id)}
                                  {t.reason && <span className="text-slate-500">: {t.reason}</span>}
                                </li>
                              ))}
                            </ol>
                          )}
                        </details>
                      </li>
                    );
                  })}
                </ul>
              )}
              {!row.archived && (
                <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <AddFilingForm obligationId={id} entityId={o.legal_entity_id} types={[...FILING_TYPES]} channels={[...SUBMISSION_CHANNELS]} />
                </div>
              )}
            </Section>
          )}

          {tab === "applicability" && (
            <Section title="Applicability decisions">
              {currentApplicability && (
                <div className="mb-4 rounded-lg border border-slate-200 p-3 text-[13px] dark:border-slate-700" data-testid="ob-applicability-current">
                  {!currentApplicability.ok ? (
                    <Unread what="The decision in force" message={currentApplicability.error.message} />
                  ) : (
                    <>
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="text-slate-500">In force now for {currentApplicability.data.jurisdiction_code} · {row.entityName}:</span>
                        <Badge tone={APPLICABILITY_TONE[currentApplicability.data.status] ?? "neutral"}>
                          {currentApplicability.data.status === "UNASSESSED" ? "Not yet decided" : currentApplicability.data.status.replace(/_/g, " ")}
                        </Badge>
                      </p>
                      {currentApplicability.data.decision ? (
                        <p className="mt-1 text-[12.5px] text-slate-600 dark:text-slate-400">
                          Rule {currentApplicability.data.decision.source_rule_ref}
                          {currentApplicability.data.decision.source_rule_version && ` v${currentApplicability.data.decision.source_rule_version}`}
                          {currentApplicability.data.decision.effective_from && ` · from ${fmt(currentApplicability.data.decision.effective_from)}`}
                          {currentApplicability.data.decision.effective_to && ` until ${fmt(currentApplicability.data.decision.effective_to)}`}
                          {" · decided by "}
                          {currentApplicability.data.decision.decided_by_principal_id ? nameOf(currentApplicability.data.decision.decided_by_principal_id) : currentApplicability.data.decision.decided_by_system}
                          {currentApplicability.data.decision.confidence != null && ` · confidence ${Math.round(currentApplicability.data.decision.confidence * 100)}%`}
                          {currentApplicability.data.decision.review_required && " · needs review"}
                          {currentApplicability.data.decision.uncertainty_notes && ` · ${currentApplicability.data.decision.uncertainty_notes}`}
                        </p>
                      ) : (
                        <p className="mt-1 text-[12.5px] text-slate-500">No decision has been recorded for this jurisdiction and entity, so applicability has not been assessed.</p>
                      )}
                    </>
                  )}
                </div>
              )}
              {!applicability.ok ? (
                <Unread what="The decisions" message={applicability.error.message} />
              ) : applicability.data.length === 0 ? (
                <Empty>No applicability decision is recorded yet.</Empty>
              ) : (
                <ul className="divide-y divide-slate-100 text-[13px] dark:divide-slate-800">
                  {applicability.data.map((d) => (
                    <li key={d.applicability_decision_id} className="py-2">
                      <Badge tone={APPLICABILITY_TONE[d.decision] ?? "neutral"}>{d.decision.replace(/_/g, " ")}</Badge>{" "}
                      {d.jurisdiction_code} · {d.entity_ref === o.legal_entity_id ? row.entityName : d.entity_ref}
                      {d.source_rule_ref && ` · rule ${d.source_rule_ref}${d.source_rule_version ? ` v${d.source_rule_version}` : ""}`}
                      {d.effective_from && ` · from ${fmt(d.effective_from)}`}
                      {" · "}{d.decided_by_principal_id ? nameOf(d.decided_by_principal_id) : d.decided_by_system} · recorded {formatDateTime(d.created_at)}
                    </li>
                  ))}
                </ul>
              )}
              {!row.archived && jur.ok && (
                <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <RecordApplicabilityForm
                    obligationId={id}
                    entityId={o.legal_entity_id}
                    jurisdictionCode={jur.data.jurisdiction_code}
                    defaultRuleRef={o.obligation_source_id}
                    today={new Date().toISOString().slice(0, 10)}
                  />
                </div>
              )}
            </Section>
          )}

          {tab === "controls" && (
            <Section title="Linked controls">
              {!links.ok ? (
                <Unread what="The control links" message={links.error.message} />
              ) : links.data.length === 0 ? (
                <Empty>No control is linked. Link the policy-svc controls that evidence this obligation.</Empty>
              ) : (
                <ul className="space-y-3 text-[13px]">
                  {links.data.map((l) => (
                    <li key={l.link_id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                      <div className="flex items-center justify-between gap-2">
                        <Link href={`/admin/policies?q=${encodeURIComponent(l.control_ref)}`} className="font-semibold text-blue-600 hover:underline dark:text-blue-300">{l.control_ref}</Link>
                        <Badge tone={l.ended_at ? "neutral" : "success"}>{l.ended_at ? "Ended" : "Live"}</Badge>
                      </div>
                      {l.control_title && <p className="text-slate-600 dark:text-slate-400">{l.control_title}</p>}
                      <p className="mt-1 text-[12px] text-slate-500">
                        Linked {formatDateTime(l.linked_at)} by {nameOf(l.linked_by)}
                        {l.ended_at && ` · ended ${formatDateTime(l.ended_at)} by ${nameOf(l.ended_by)}: ${l.end_reason}`}
                      </p>
                      {!l.ended_at && !row.archived && (
                        <div className="mt-2"><EndLinkForm obligationId={id} entityId={o.legal_entity_id} linkId={l.link_id} controlRef={l.control_ref} /></div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {!row.archived && linkable.length > 0 && (
                <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <LinkControlForm obligationId={id} entityId={o.legal_entity_id} controls={linkable.map((c) => ({ value: c.control_ref, label: `${c.control_ref} — ${c.title}` }))} />
                </div>
              )}
            </Section>
          )}

          {tab === "history" && (
            <>
              <Section title="Evidence" id="evidence">
                {row.evidence.length === 0 ? (
                  <Empty>No evidence reference is recorded on the obligation or its clocks.</Empty>
                ) : (
                  <ul className="list-disc space-y-1 pl-5 font-mono text-[12px]">{row.evidence.map((e) => <li key={e}>{e}</li>)}</ul>
                )}
              </Section>
              <Section title="Reviews">
                {!workflows.ok ? (
                  <Unread what="Reviews" message={workflows.error.message} />
                ) : reviews.length === 0 ? (
                  <Empty>No review has been requested.</Empty>
                ) : (
                  <ul className="divide-y divide-slate-100 text-[13px] dark:divide-slate-800">
                    {reviews.map((w) => (
                      <li key={w.workflow_instance_id} className="flex items-center justify-between py-2">
                        <Link href={`/admin/workflows/${w.workflow_instance_id}`} className="text-blue-600 hover:underline dark:text-blue-300">
                          {w.workflow_type.replace(/_/g, " ")} · requested by {nameOf(w.initiated_by)} · {w.started_at ? formatDateTime(w.started_at) : ""}
                        </Link>
                        <Badge tone={w.workflow_status === "APPROVED" ? "success" : w.workflow_status === "REJECTED" ? "danger" : "info"}>{w.workflow_status}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
            </>
          )}
        </div>

        <div className="space-y-4">
          {!row.archived && (
            <Section title="Edit">
              <EditAttributesForm
                obligation={{ id, entityId: o.legal_entity_id, version: o.version ?? 1, title: o.title ?? "", description: o.description ?? "", owner: o.owner_principal_id ?? "", due: o.due_date.slice(0, 10), severity: o.severity_level }}
                people={people}
                severities={[...O.SEVERITY_LEVELS]}
              />
            </Section>
          )}
          {(!row.archived || o.workflow_id) && (
            <Section title="Linked workflow">
              {row.archived ? (
                <Link href={`/admin/workflows/${o.workflow_id}`} className="font-mono text-[13px] text-blue-600 hover:underline dark:text-blue-300">{o.workflow_id?.slice(0, 8)}…</Link>
              ) : (
                <WorkflowLinkForm obligationId={id} entityId={o.legal_entity_id} linked={o.workflow_id ?? null} />
              )}
            </Section>
          )}
          <Section title="Status">
            <MoveStatusForm obligationId={id} entityId={o.legal_entity_id} lifecycle={lifecycle} current={o.obligation_status} targets={targets} />
          </Section>
          {/* Its own section: right under Status, the bare gold link was
              taken for the status form's submit (hand walkthrough 22 Dec 2026). */}
          {!row.archived && (
            <Section title="Review">
              {pendingReview ? (
                // One review at a time, as on the console's card.
                <span
                  className="flex h-11 items-center justify-center gap-1.5 rounded-lg bg-amber-50 text-[14px] font-medium text-amber-800 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30"
                  title={`Requested ${pendingReview.started_at ? fmt(pendingReview.started_at) : ""} · ${pendingReview.workflow_instance_id}`}
                  data-testid="ob-review-pending"
                >
                  <Clock3 className="h-4 w-4" aria-hidden />
                  Review pending
                </span>
              ) : (
                <>
                  <p className="mb-3 text-[13px] text-slate-500">Ask someone else to review this obligation. The request opens in the Obligations Console.</p>
                  <Link href={`/admin/obligations?id=${id}&pane=review`} className="flex h-11 items-center justify-center rounded-lg bg-gold-500 text-[14px] font-medium text-white shadow-sm hover:bg-gold-600">
                    Request Review
                  </Link>
                </>
              )}
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}
