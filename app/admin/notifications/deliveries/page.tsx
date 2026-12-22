import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AlertTriangle, ChevronLeft, CircleHelp, Inbox, MailX, Send } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/format";
import { Breadcrumbs } from "@/components/admin/shared/Breadcrumbs";
import { ControlsFooter, KpiCard } from "@/components/admin/console";
import { SignInAgain } from "@/components/admin/authorization/kit";
import { NotificationTable, SendNotificationForm } from "@/components/admin/notifications";
import { currentSession } from "@/lib/authz-inbox";
import { listPrincipals } from "@/lib/api/identity";
import { person } from "@/lib/directory";
import { getNotification, listAttempts, listNotifications, listNotificationTemplates, readNotification, storedStatusOf, type Notification } from "@/lib/api/notifications";
import * as N from "@/lib/api/ncd";
import { approvalPlan, communicationMoves, contractText, noticeMoves, placeholders, sampleValues, templateMoves, toneOf, words } from "@/lib/ncd-console";
import {
  AddSuppressionForm,
  AddTemplateForm,
  ApproveAllForm,
  BulkDispatchForm,
  BulkForm,
  CircuitForm,
  CommunicationActions,
  DecideForm,
  DraftMessageTypeForm,
  EndpointExceptionForm,
  LiftForm,
  NewIntentVersionForm,
  NoticeActions,
  NoticeForms,
  OpenById,
  PreviewForm,
  RetireIntentForm,
  SendForm,
  StreamForm,
  TemplateMoveForm,
} from "@/components/admin/notifications/ops/forms";

// Notifications › Communications operations: the operator side of
// notification-svc. Deliveries (the legacy register, with each notice's
// status, evidence and moves), governed sends (communications, approvals,
// bulk sends, regulated notices), message types (intents and their templates),
// suppressions, and channels. Everything is read live as the signed-in
// person; a refused read says so.

export const metadata: Metadata = { title: "Communications operations | Zoiko Suite" };

const BASE = "/admin/notifications/deliveries";
const KEYS = ["tab", "id", "comm", "approval", "notice", "intent", "bulk", "hash", "all", "pane"] as const;
type Query = Partial<Record<(typeof KEYS)[number], string>>;
const TABS = [
  { key: "deliveries", label: "Deliveries" },
  { key: "sends", label: "Governed sends" },
  { key: "types", label: "Message types" },
  { key: "suppressions", label: "Suppressions" },
  { key: "channels", label: "Channels" },
] as const;

function queryOf(p: Record<string, string | string[] | undefined>): Query {
  const out: Query = {};
  for (const k of KEYS) {
    const v = Array.isArray(p[k]) ? p[k]?.[0] : p[k];
    if (v) out[k] = v;
  }
  return out;
}

function href(q: Query): string {
  const sp = new URLSearchParams();
  for (const k of KEYS) if (q[k]) sp.set(k, q[k]!);
  const s = sp.toString();
  return s ? `${BASE}?${s}` : BASE;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_minmax(0,1fr)] gap-2 py-0.5 text-[12.5px]">
      <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 break-words text-navy-950 dark:text-slate-200">{children}</dd>
    </div>
  );
}

function Section({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <section className="border-t border-slate-200 px-4 py-3 dark:border-slate-800" data-testid={testId}>
      <h3 className="mb-2 text-[13px] font-semibold text-navy-950 dark:text-slate-100">{title}</h3>
      {children}
    </section>
  );
}

function CardHead({ kicker, title, state, close }: { kicker: string; title: string; state?: string; close: string }) {
  return (
    <div className="flex items-start justify-between gap-2 px-4 pt-4">
      <div className="min-w-0">
        <p className="text-[11.5px] font-medium uppercase tracking-wide text-slate-500">{kicker}</p>
        <h2 className="break-words text-[16px] font-bold text-navy-950 dark:text-slate-100">{title}</h2>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {state && <Badge tone={toneOf(state)}>{words(state)}</Badge>}
        <Link href={close} scroll={false} aria-label="Close" className="rounded px-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
          ×
        </Link>
      </div>
    </div>
  );
}

function Unread({ what, error }: { what: string; error: { message: string; status?: number } }) {
  return (
    <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" data-testid="ops-unread">
      {what} could not be read{error.status === 403 ? ": your grants do not allow it on this legal entity" : error.status === 404 ? ": nothing has that id in this tenant" : `: ${error.message}`}.
    </p>
  );
}

function Panel({ title, subtitle, children, testId }: { title: string; subtitle?: string; children: ReactNode; testId?: string }) {
  return (
    <Card className="p-4" data-testid={testId}>
      <h2 className="text-[15px] font-bold text-navy-950 dark:text-slate-100">{title}</h2>
      {subtitle && <p className="mb-3 mt-0.5 text-[12.5px] text-slate-500 dark:text-slate-400">{subtitle}</p>}
      {children}
    </Card>
  );
}

const short = (id?: string) => (id ? `${id.slice(0, 8)}…` : "—");

export default async function OperationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = queryOf(await searchParams);
  const current = await currentSession();
  if (!current) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <SignInAgain returnTo={BASE} />
      </div>
    );
  }
  const identity = current.identity;
  const me = identity.principalId;
  const tab = TABS.some((t) => t.key === query.tab) ? query.tab! : "deliveries";
  const closeHref = href({ tab });

  const principals = await listPrincipals(identity, { pageSize: 200 });
  const names = new Map<string, string>();
  const people: { value: string; label: string }[] = [];
  if (principals.ok) {
    for (const p of principals.data.items ?? []) {
      const n = p.display_name || p.email || p.principal_id;
      names.set(p.principal_id, n);
      if (p.principal_type === "HUMAN" && (p.status === "ACTIVE" || !p.status)) people.push({ value: p.principal_id, label: n });
    }
  }
  people.sort((a, b) => a.label.localeCompare(b.label));
  const nameOf = (id?: string | null) => (!id ? "—" : names.get(id) ?? (id.startsWith("svc-") ? id : person(id).name));

  let main: ReactNode = null;
  let card: ReactNode = null;

  // ── Deliveries ────────────────────────────────────────────────────────────
  if (tab === "deliveries") {
    const [register, exceptions] = await Promise.all([
      listNotifications({ identity, legalEntityId: identity.legalEntityId, limit: 500 }),
      N.listExceptions(true, identity),
    ]);
    const rows: Notification[] = register.ok ? register.data : [];
    const failed = rows.filter((n) => readNotification(n) === "failed").length;
    const unknown = rows.filter((n) => storedStatusOf(n) === "PENDING_UNKNOWN").length;
    main = (
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Deliveries on record" value={register.ok ? rows.length : "—"} icon={Inbox} tone={register.ok ? "navy" : "neutral"} helper={register.ok ? "newest 500, this entity" : "Could not be read"} />
          <KpiCard label="Failed" value={register.ok ? failed : "—"} icon={MailX} tone={failed ? "red" : "green"} helper="recorded proof it did not go out" />
          <KpiCard label="Outcome unknown" value={register.ok ? unknown : "—"} icon={CircleHelp} tone={unknown ? "amber" : "green"} helper="record what happened before a resend" />
          <KpiCard label="Open exceptions" value={exceptions.ok ? exceptions.data.length : "—"} icon={AlertTriangle} tone={exceptions.ok ? (exceptions.data.length ? "amber" : "green") : "neutral"} helper={exceptions.ok ? "governed sends needing a person" : "Could not be read"} />
        </div>
        {exceptions.ok && exceptions.data.length > 0 && (
          <Panel title="Open exceptions" subtitle="Governed sends that stopped and need someone: open the communication to act." testId="ops-exceptions">
            <ul className="divide-y divide-slate-100 text-[12.5px] dark:divide-slate-800">
              {exceptions.data.slice(0, 20).map((x) => (
                <li key={x.exception_id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span>
                    <Badge tone="warning">{words(x.kind)}</Badge> <span className="ml-1">{x.detail}</span>
                  </span>
                  <span className="text-slate-500">
                    {formatDateTime(x.created_at)}
                    {x.communication_id && (
                      <Link href={href({ tab: "sends", comm: x.communication_id })} className="ml-2 font-medium text-blue-600 hover:underline dark:text-blue-300">
                        Open
                      </Link>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <Panel title="Delivery register" subtitle="This legal entity's deliveries, newest first. Open one to see its status, attempts and evidence, and what can be done.">
          {!register.ok ? <Unread what="The register" error={register.error} /> : <NotificationTable notifications={rows} openHref={(id) => href({ tab: "deliveries", id })} selectedId={query.id} />}
        </Panel>
      </div>
    );
    if (query.id) {
      const [n, status, attempts, evidence] = await Promise.all([
        getNotification(query.id, identity as typeof identity & { tenantId: string }),
        N.getDeliveryStatus(query.id, identity),
        listAttempts(query.id, identity as typeof identity & { tenantId: string }),
        N.getNoticeEvidence(query.id, identity),
      ]);
      if (!n.ok) card = <Card className="p-4"><Unread what="The delivery" error={n.error} /></Card>;
      else {
        const d = n.data;
        const ncdOwned = d.source_event_type === "ncd.communication";
        const version = (d as Notification & { record_version?: number }).record_version ?? 1;
        card = (
          <Card className="overflow-hidden p-0" data-testid="ops-notice-card">
            <CardHead kicker={`Delivery · ${d.channel}`} title={d.subject} state={d.status} close={closeHref} />
            <dl className="px-4 py-2">
              <Fact label="Recipient">{nameOf(d.recipient_principal_id)}{d.recipient_address ? ` · ${d.recipient_address}` : ""}</Fact>
              <Fact label="What it proves">{d.evidence_claim ?? "—"}</Fact>
              <Fact label="Source">{d.source_event_type ?? "—"}{d.source_reference ? ` · ${short(d.source_reference)}` : ""}</Fact>
              <Fact label="Recorded">{formatDateTime(d.created_at)} by {nameOf(d.created_by_principal_id)}</Fact>
              {status.ok && (status.data.failure_reason || status.data.error_code) && <Fact label="Why">{status.data.error_code ?? ""} {status.data.failure_reason ?? ""}</Fact>}
            </dl>
            {ncdOwned && d.source_reference && (
              <p className="px-4 pb-2 text-[12.5px]">
                Sent by a governed communication:{" "}
                <Link href={href({ tab: "sends", comm: d.source_reference })} className="font-medium text-blue-600 hover:underline dark:text-blue-300" data-testid="ops-open-comm">
                  open the communication
                </Link>{" "}
                to act on it.
              </p>
            )}
            <Section title={`Attempts${attempts.ok ? ` (${attempts.data.length})` : ""}`}>
              {!attempts.ok ? (
                <Unread what="The attempts" error={attempts.error} />
              ) : attempts.data.length === 0 ? (
                <p className="text-[12.5px] text-slate-500">No attempt recorded.</p>
              ) : (
                <ol className="space-y-1 text-[12.5px]">
                  {attempts.data.map((a) => (
                    <li key={a.attempt_number}>
                      #{a.attempt_number} · {a.origin ? `${a.origin} · ` : ""}{words(a.outcome)} · {formatDateTime(a.attempted_at)}
                      {a.failure_reason ? <span className="block text-slate-500">{a.failure_reason}</span> : null}
                    </li>
                  ))}
                </ol>
              )}
            </Section>
            <Section title="Evidence" testId="ops-notice-evidence">
              {!evidence.ok ? (
                <Unread what="The evidence" error={evidence.error} />
              ) : (
                <>
                  {(evidence.data.evidence ?? []).length === 0 ? (
                    <p className="text-[12.5px] text-slate-500">No provider telemetry recorded for it.</p>
                  ) : (
                    <ul className="space-y-1 text-[12.5px]">
                      {(evidence.data.evidence ?? []).map((f, i) => (
                        <li key={f.evidence_id ?? i}>{words(String(f.fact_type ?? f.kind ?? "fact"))} · {f.occurred_at ? formatDateTime(f.occurred_at) : ""} {f.provider_message_id ? `· ${f.provider_message_id}` : ""}</li>
                      ))}
                    </ul>
                  )}
                  {evidence.data.notice && <p className="mt-1 text-[11.5px] text-slate-500">{evidence.data.notice}</p>}
                </>
              )}
            </Section>
            <Section title="What you can do">
              <NoticeActions key={d.notification_id} id={d.notification_id} version={version} moves={noticeMoves(d.status, d.stored_status, ncdOwned)} />
            </Section>
          </Card>
        );
      }
    }
  }

  // ── Governed sends ────────────────────────────────────────────────────────
  if (tab === "sends") {
    const templates = await listNotificationTemplates(identity);
    main = (
      <div className="space-y-3">
        <Panel title="Open by id" subtitle="notification-svc keeps no list of communications, approvals or notices: open one from its id or the link you were sent.">
          <OpenById />
        </Panel>
        <Panel title="Send a governed communication" subtitle="From an active message type: notification-svc checks the recipient, preferences, suppressions and channel, renders the published wording and records every attempt.">
          <SendForm people={people} intent={query.intent} />
        </Panel>
        <Panel title="Bulk send" subtitle="One message type to many people. The audience is fixed at preview; a bulk send of a governed type is approved by a second person.">
          <BulkForm people={people} intent={query.intent} />
        </Panel>
        <details className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <summary className="cursor-pointer text-[14px] font-semibold text-navy-950 dark:text-slate-100">Quick notice (no message type)</summary>
          <div className="mt-3">
            <SendNotificationForm templates={templates.ok ? templates.data : []} templatesError={templates.ok ? undefined : templates.error.message} />
          </div>
        </details>
      </div>
    );
    if (query.comm) {
      const [view, bundle] = await Promise.all([N.getCommunication(query.comm, identity), N.getEvidenceBundle(query.comm, identity)]);
      if (!view.ok) card = <Card className="p-4"><Unread what="The communication" error={view.error} /></Card>;
      else {
        const { communication: c, claims, attempts } = view.data;
        const unknown = (attempts ?? []).filter((a) => a.state === "UNKNOWN").map((a) => ({ value: a.attempt_id, label: `${a.channel} · ${formatDateTime(a.created_at)}` }));
        card = (
          <Card className="overflow-hidden p-0" data-testid="ops-comm-card">
            <CardHead kicker={`Communication · ${words(c.purpose_class)}`} title={claims?.statement ?? words(c.lifecycle_state)} state={c.lifecycle_state} close={href({ tab: "sends" })} />
            <dl className="px-4 py-2">
              <Fact label="Recipient">{nameOf(c.recipient_principal_id)}</Fact>
              <Fact label="Message type">
                <Link href={href({ tab: "types", intent: c.intent_id })} className="text-blue-600 hover:underline dark:text-blue-300">{short(c.intent_id)}</Link> v{c.intent_version ?? "—"}
              </Fact>
              {claims && <Fact label="Delivery">{words(claims.delivery_state)} · acknowledgment {words(claims.acknowledgment_state).toLowerCase()} · legally served: {words(claims.legally_served).toLowerCase()}</Fact>}
              {c.blocked_reason_code && <Fact label="Blocked">{c.blocked_reason_code} {c.blocked_detail}</Fact>}
              <Fact label="Created">{formatDateTime(c.created_at)} by {nameOf(c.created_by_principal_id)}</Fact>
              {c.concluded_at && <Fact label="Concluded">{formatDateTime(c.concluded_at)}</Fact>}
              <Fact label="Id"><span className="font-mono text-[11.5px]">{c.communication_id}</span></Fact>
            </dl>
            <Section title={`Attempts (${(attempts ?? []).length})`} testId="ops-comm-attempts">
              <ol className="space-y-1 text-[12.5px]">
                {(attempts ?? []).map((a) => (
                  <li key={a.attempt_id}>
                    <Badge tone={toneOf(a.state)}>{words(a.state)}</Badge> {a.channel} via {a.binding_id} · {a.recipient_snapshot?.endpoint_masked ?? ""} · {formatDateTime(a.created_at)}
                    {a.failure_detail && <span className="block text-slate-500">{a.failure_code} {a.failure_detail}</span>}
                  </li>
                ))}
              </ol>
            </Section>
            <Section title="Evidence bundle">
              {!bundle.ok ? (
                <Unread what="The evidence bundle" error={bundle.error} />
              ) : (
                <details className="text-[12px]">
                  <summary className="cursor-pointer text-slate-600 dark:text-slate-300">
                    {(bundle.data.attempts ?? []).length} attempts, {(bundle.data.exceptions ?? []).length} exceptions — show the full record
                  </summary>
                  <pre className="mt-2 max-h-64 overflow-auto rounded bg-slate-50 p-2 text-[10.5px] dark:bg-slate-800">{JSON.stringify(bundle.data, null, 1)}</pre>
                </details>
              )}
            </Section>
            <Section title="What you can do">
              <CommunicationActions id={c.communication_id} moves={communicationMoves(c)} unknownAttempts={unknown} regulated={c.purpose_class === "REGULATED_RIGHTS_AFFECTING" && c.lifecycle_state === "PREPARED"} />
            </Section>
          </Card>
        );
      }
    } else if (query.approval) {
      const a = await N.getApproval(query.approval, identity);
      card = !a.ok ? (
        <Card className="p-4"><Unread what="The approval" error={a.error} /></Card>
      ) : (
        <Card className="overflow-hidden p-0" data-testid="ops-approval-card">
          <CardHead kicker="Approval" title={words(a.data.kind)} state={a.data.status} close={href({ tab: "sends" })} />
          <dl className="px-4 py-2">
            <Fact label="Asked by">{nameOf(a.data.requested_by_principal_id)} · {formatDateTime(a.data.requested_at)}</Fact>
            <Fact label="Why">{a.data.reason || "—"}</Fact>
            <Fact label="For">
              {a.data.kind === "RESEND" || a.data.kind === "MANUAL_EVIDENCE" ? (
                <Link href={href({ tab: "sends", comm: a.data.target_id })} className="text-blue-600 hover:underline dark:text-blue-300">communication {short(a.data.target_id)}</Link>
              ) : (
                short(a.data.target_id)
              )}
              {typeof a.data.payload?.notice_id === "string" && (
                <>
                  {" · "}
                  <Link href={href({ tab: "sends", notice: a.data.payload.notice_id })} className="text-blue-600 hover:underline dark:text-blue-300">notice {short(a.data.payload.notice_id)}</Link>
                </>
              )}
            </Fact>
            {Object.entries(a.data.payload ?? {}).slice(0, 8).map(([k, v]) => (
              <Fact key={k} label={words(k)}>{typeof v === "object" ? JSON.stringify(v) : String(v)}</Fact>
            ))}
            {a.data.decided_by_principal_id && <Fact label="Decided">{nameOf(a.data.decided_by_principal_id)} · {a.data.decided_at ? formatDateTime(a.data.decided_at) : ""} {a.data.decision_note ? `· ${a.data.decision_note}` : ""}</Fact>}
          </dl>
          <Section title="Decision">
            {a.data.requested_by_principal_id === me && a.data.status === "PENDING" ? (
              <p className="text-[12.5px] text-slate-600 dark:text-slate-300" data-testid="ops-own-approval">You asked for this, so someone else decides it. Share this page&apos;s link with them.</p>
            ) : (
              <DecideForm id={a.data.approval_id} closed={a.data.status !== "PENDING" ? <p className="text-[12.5px] text-slate-500">Already decided.</p> : undefined} />
            )}
            {a.data.status === "APPROVED" && a.data.kind === "BULK_SEND" && (
              <p className="mt-2 text-[12.5px]">Approved: the requester dispatches it from the bulk send link they were given.</p>
            )}
          </Section>
        </Card>
      );
    } else if (query.notice) {
      const v = await N.getNotice(query.notice, identity);
      if (!v.ok) card = <Card className="p-4"><Unread what="The regulated notice" error={v.error} /></Card>;
      else {
        const n = v.data.notice;
        const isRecipient = !!v.data.content;
        card = (
          <Card className="overflow-hidden p-0" data-testid="ops-notice-reg-card">
            <CardHead kicker={`Regulated notice · v${n.notice_version}`} title={n.legal_basis_ref} state={n.state} close={href({ tab: "sends" })} />
            <dl className="px-4 py-2">
              <Fact label="Capacity">{n.recipient_capacity}</Fact>
              <Fact label="Acknowledgment">{words(n.ack_requirement)}</Fact>
              {n.deadline_at && <Fact label="Deadline">{formatDateTime(n.deadline_at)}</Fact>}
              <Fact label="Record">{words(n.record_status)}{n.drc_record_ref ? ` · ${n.drc_record_ref}` : ""}</Fact>
              <Fact label="Legal sufficiency">{words(n.legal_sufficiency)}</Fact>
              <Fact label="Communication"><Link href={href({ tab: "sends", comm: n.communication_id })} className="text-blue-600 hover:underline dark:text-blue-300">{short(n.communication_id)}</Link></Fact>
            </dl>
            {v.data.content && (
              <Section title="What you were sent">
                <p className="text-[13px] font-semibold">{v.data.content.subject}</p>
                <pre className="whitespace-pre-wrap font-sans text-[12.5px]">{v.data.content.body}</pre>
              </Section>
            )}
            <Section title={`Answers (${(v.data.acknowledgments ?? []).length})`}>
              {(v.data.acknowledgments ?? []).length === 0 ? (
                <p className="text-[12.5px] text-slate-500">No answer from the recipient yet.</p>
              ) : (
                <ul className="space-y-1 text-[12.5px]">
                  {(v.data.acknowledgments ?? []).map((k) => (
                    <li key={k.ack_id}>{words(k.disposition)} v{k.notice_version} by {nameOf(k.actor_principal_id)} · {formatDateTime(k.acknowledged_at)}{k.comment ? ` · “${k.comment}”` : ""}</li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title="What you can do">
              <NoticeForms id={n.notice_id} version={n.notice_version} hash={n.content_hash} state={n.state} isRecipient={isRecipient && n.state === "ACK_PENDING"} canOperate={!isRecipient} recordDeclared={n.record_status === "DECLARED"} />
            </Section>
          </Card>
        );
      }
    } else if (query.bulk && query.hash) {
      card = (
        <Card className="overflow-hidden p-0" data-testid="ops-bulk-card">
          <CardHead kicker="Bulk send" title={short(query.bulk)} close={href({ tab: "sends" })} />
          <p className="px-4 py-2 text-[12.5px] text-slate-600 dark:text-slate-300">Dispatch sends the audience fixed at preview. If it needed approval, it goes only once the approval is granted.</p>
          <div className="px-4 pb-4"><BulkDispatchForm id={query.bulk} hash={query.hash} /></div>
        </Card>
      );
    }
  }

  // ── Message types ─────────────────────────────────────────────────────────
  if (tab === "types") {
    main = (
      <div className="space-y-3">
        <Panel title="Open a message type" subtitle="By its id or link: notification-svc keeps no list of message types.">
          <OpenById />
        </Panel>
        <Panel title="Draft a message type" subtitle="What it is for, who may receive it and on which channels, and its wording. A second person approves and publishes it before anything can be sent with it." testId="ops-draft-panel">
          <DraftMessageTypeForm />
        </Panel>
      </div>
    );
    if (query.intent) {
      const [iv, tpl, eff] = await Promise.all([N.getIntent(query.intent, identity), N.listIntentTemplates(query.intent, identity), N.getEffective(query.intent, identity)]);
      if (!iv.ok) card = <Card className="p-4"><Unread what="The message type" error={iv.error} /></Card>;
      else {
        const versions = [...(iv.data.versions ?? [])].sort((a, b) => b.version - a.version);
        const latest = versions[0] ?? iv.data.intent;
        const i = iv.data.intent;
        const templates = tpl.ok ? tpl.data : [];
        const plan = approvalPlan(latest, templates, me);
        const sample = sampleValues(i.variable_contract);
        card = (
          <Card className="overflow-hidden p-0" data-testid="ops-intent-card">
            <CardHead kicker={`Message type · v${i.version}`} title={`${i.display_name} (${i.intent_code})`} state={i.status} close={href({ tab: "types" })} />
            <dl className="px-4 py-2">
              <Fact label="Purpose">{words(i.purpose_class)}</Fact>
              <Fact label="Channels">{i.allowed_channels.join(", ")}</Fact>
              <Fact label="Variables">{contractText(i.variable_contract) || "none"}</Fact>
              <Fact label="In force now">
                {!eff.ok
                  ? eff.error.message.includes("NCD-001") || eff.error.status === 422
                    ? "nothing: no version is active"
                    : "could not be read"
                  : eff.data.intent
                    ? `v${eff.data.intent.version} with ${(eff.data.templates ?? []).length} published template${(eff.data.templates ?? []).length === 1 ? "" : "s"}`
                    : "nothing: no version is active"}
              </Fact>
              <Fact label="Controls">{i.sensitivity} · {i.urgency} · {i.evidence_class}{i.mandatory ? " · mandatory" : ""}{i.bulk_allowed ? " · bulk" : ""}{i.ack_requirement && i.ack_requirement !== "NONE" ? ` · ${words(i.ack_requirement).toLowerCase()}` : ""}</Fact>
              <Fact label="Written">{nameOf(i.created_by_principal_id)} · {formatDateTime(i.created_at)}</Fact>
              {i.approved_by_principal_id && <Fact label="Approved">{nameOf(i.approved_by_principal_id)}{i.activated_at ? ` · ${formatDateTime(i.activated_at)}` : ""}</Fact>}
              <Fact label="Id"><span className="font-mono text-[11.5px]">{i.intent_id}</span></Fact>
            </dl>
            {versions.length > 1 && (
              <Section title="Versions">
                <ul className="space-y-0.5 text-[12.5px]">{versions.map((v) => <li key={v.version}>v{v.version} · {words(v.status)} · {nameOf(v.created_by_principal_id)}</li>)}</ul>
              </Section>
            )}
            <Section title={`Templates (${templates.length})`} testId="ops-templates">
              {!tpl.ok ? (
                <Unread what="The templates" error={tpl.error} />
              ) : templates.length === 0 ? (
                <p className="text-[12.5px] text-slate-500">No template yet.</p>
              ) : (
                <ul className="space-y-2 text-[12.5px]">
                  {templates.map((t) => (
                    <li key={t.template_version_id} className="rounded-lg border border-slate-200 p-2 dark:border-slate-700">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={toneOf(t.status)}>{words(t.status)}</Badge>
                        <span className="font-medium">{t.channel} · {t.locale} · v{t.version}</span>
                        <span className="text-slate-500">by {nameOf(t.created_by_principal_id)}</span>
                      </div>
                      <p className="mt-1 text-slate-700 dark:text-slate-300">{t.subject}</p>
                      {placeholders(`${t.subject} ${t.body}`).length > 0 && <p className="text-[11.5px] text-slate-500">uses {placeholders(`${t.subject} ${t.body}`).join(", ")}</p>}
                      {t.validation_report && !t.validation_report.passed && (
                        <p className="text-[11.5px] text-rose-600">Validation: {t.validation_report.findings.map((f) => f.message ?? f.code).join("; ")}</p>
                      )}
                      <div className="mt-1 flex flex-wrap gap-2">
                        {templateMoves(t, me).map((m) => <TemplateMoveForm key={m} id={t.template_version_id} move={m} />)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            {latest.status !== "RETIRED" && (
              <Section title="Approval">
                {/* Always mounted, so the answer of an approval stays on screen after the card changes under it. */}
                <ApproveAllForm
                  id={i.intent_id}
                  summary={
                    plan.anything
                      ? `One press: ${[plan.activate && `activate v${latest.version}`, plan.approve.length && `approve ${plan.approve.length} template${plan.approve.length === 1 ? "" : "s"}`, plan.publish.length && `publish ${plan.publish.length}`].filter(Boolean).join(", ")}.`
                      : plan.blockedOwn > 0
                        ? "You wrote what is waiting here, so someone else approves it. Share this page's link."
                        : "Nothing is waiting for approval."
                  }
                  ready={plan.anything}
                />
              </Section>
            )}
            {i.status !== "RETIRED" && (
              <>
                <Section title="Try it">
                  {templates.length > 0 && <PreviewForm templates={templates.map((t) => ({ value: t.template_version_id, label: `${t.channel} ${t.locale} v${t.version} (${t.status.toLowerCase()})` }))} sample={sample} />}
                  {i.status === "ACTIVE" && (
                    <p className="mt-2 text-[12.5px]">
                      <Link href={href({ tab: "sends", intent: i.intent_id })} className="font-medium text-blue-600 hover:underline dark:text-blue-300">Send with this message type →</Link>
                    </p>
                  )}
                </Section>
                <Section title="Change it">
                  <details className="text-[12.5px]">
                    <summary className="cursor-pointer font-medium">Add a template (another channel or language)</summary>
                    <div className="mt-2"><AddTemplateForm intentId={i.intent_id} channels={i.allowed_channels} /></div>
                  </details>
                  <details className="mt-2 text-[12.5px]">
                    <summary className="cursor-pointer font-medium">Draft the next version</summary>
                    <div className="mt-2">
                      <NewIntentVersionForm
                        id={i.intent_id}
                        defaults={{ code: i.intent_code, name: i.display_name, purpose: i.purpose_class, owner: i.domain_owner, channels: i.allowed_channels, contract: contractText(i.variable_contract), mandatory: i.mandatory, bulk: i.bulk_allowed, record: i.record_requirement, ack: i.ack_requirement }}
                      />
                    </div>
                  </details>
                </Section>
              </>
            )}
            <Section title={i.status === "RETIRED" ? "Retired" : "Retire"}>
              {/* One instance in one place, so its answer stays on screen after the card turns to Retired. */}
              <RetireIntentForm id={i.intent_id} retired={i.status === "RETIRED" ? <p className="text-[12.5px] text-slate-500">Nothing new can be sent with it; what was sent stays on record.</p> : undefined} />
            </Section>
          </Card>
        );
      }
    }
  }

  // ── Suppressions ──────────────────────────────────────────────────────────
  if (tab === "suppressions") {
    const list = await N.listSuppressions({ activeOnly: query.all !== "1" }, identity);
    main = (
      <div className="space-y-3">
        <Panel title="Suppressions" subtitle="People or addresses no message may reach, by channel and purpose. Lifted on evidence, never deleted." testId="ops-suppressions">
          <div className="mb-2 flex gap-3 text-[12.5px]">
            <Link href={href({ tab: "suppressions" })} aria-current={query.all !== "1" ? "true" : undefined} className={cn(query.all !== "1" ? "font-semibold text-navy-950 dark:text-white" : "text-blue-600")}>In force</Link>
            <Link href={href({ tab: "suppressions", all: "1" })} aria-current={query.all === "1" ? "true" : undefined} className={cn(query.all === "1" ? "font-semibold text-navy-950 dark:text-white" : "text-blue-600")}>Including lifted</Link>
          </div>
          {!list.ok ? (
            <Unread what="The suppressions" error={list.error} />
          ) : list.data.length === 0 ? (
            <p className="py-6 text-center text-[12.5px] text-slate-500">No suppression {query.all === "1" ? "on record" : "in force"}.</p>
          ) : (
            <div className="max-h-[28rem] overflow-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead className="sticky top-0 bg-slate-50 text-slate-500 dark:bg-slate-800">
                  <tr><th className="px-2 py-1.5">Who</th><th className="px-2 py-1.5">Reason</th><th className="px-2 py-1.5">Scope</th><th className="px-2 py-1.5">Since</th><th className="px-2 py-1.5"></th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {list.data.map((s) => (
                    <tr key={s.suppression_id} className="align-top" data-testid="ops-suppression-row">
                      <td className="px-2 py-1.5">{s.subject_principal_id ? nameOf(s.subject_principal_id) : s.endpoint_masked}<span className="block text-[11px] text-slate-500">{s.source_evidence_ref}</span></td>
                      <td className="px-2 py-1.5">{words(s.reason)}</td>
                      <td className="px-2 py-1.5">{s.channel_scope === "ALL" ? "all channels" : s.channel_scope} · {s.purpose_scope === "ALL" ? "all purposes" : words(s.purpose_scope)}</td>
                      <td className="px-2 py-1.5">{formatDateTime(s.effective_from)}{s.lifted_at ? <span className="block text-slate-500">lifted {formatDateTime(s.lifted_at)}</span> : null}</td>
                      <td className="px-2 py-1.5">{!s.lifted_at && <LiftForm id={s.suppression_id} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    );
    card = (
      <div className="space-y-3">
        <Panel title="Suppress" subtitle="Stops sends to a person or address from now on.">
          <AddSuppressionForm people={people} />
        </Panel>
        <Panel title="Use an address once (exception)" subtitle="When a person's address must be one the directory does not hold.">
          <EndpointExceptionForm people={people} />
        </Panel>
      </div>
    );
  }

  // ── Channels ──────────────────────────────────────────────────────────────
  if (tab === "channels") {
    const [bindings, rep] = await Promise.all([N.listBindings(identity), N.getReputation(identity)]);
    const streamStates = rep.ok ? rep.data.stream_states ?? {} : {};
    main = (
      <div className="space-y-3">
        <Panel title="Providers" subtitle="Where each channel is delivered. Opening a circuit stops a provider being used; sends fail over where another provider can take them." testId="ops-bindings">
          {!bindings.ok ? (
            <Unread what="The providers" error={bindings.error} />
          ) : (
            <table className="w-full text-left text-[12.5px]">
              <thead className="text-slate-500"><tr><th className="py-1.5">Provider</th><th>Channel</th><th>Evidence</th><th>Health</th><th></th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bindings.data.map((b) => {
                  const open = b.circuit_open === true || b.health === "CIRCUIT_OPEN" || b.status === "CIRCUIT_OPEN";
                  return (
                    <tr key={b.binding_id} className="align-top">
                      <td className="py-1.5">{b.binding_id}<span className="block text-[11px] text-slate-500">{b.provider_name} · {b.sender_identity}</span></td>
                      <td>{b.channel}</td>
                      <td>{b.evidence_capability}{b.supports_receipts ? " · receipts" : ""}</td>
                      <td>
                        <Badge tone={toneOf(b.health)}>{words(b.health)}</Badge>
                        {typeof b.health_reason === "string" && b.health !== "HEALTHY" && <span className="block text-[11px] text-slate-500">{b.health_reason}</span>}
                      </td>
                      <td><CircuitForm binding={b.binding_id} open={open} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Panel>
        <Panel title="Sender streams" subtitle="Each purpose family sends on its own stream, so a marketing problem cannot hold up security mail. Pausing holds a stream's sends until it is resumed." testId="ops-streams">
          <ul className="divide-y divide-slate-100 text-[12.5px] dark:divide-slate-800">
            {N.STREAMS.map((s) => (
              <li key={s} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span>
                  <span className="font-medium">{words(s)}</span>{" "}
                  <Badge tone={toneOf((streamStates[s] ?? "ACTIVE").split(" ")[0])}>{(streamStates[s] ?? "ACTIVE").startsWith("PAUSED") ? "Paused" : "Active"}</Badge>
                  {(streamStates[s] ?? "").startsWith("PAUSED (") && <span className="ml-1 text-slate-500">{(streamStates[s] ?? "").slice(7, -1)}</span>}
                </span>
                <StreamForm stream={s} state={streamStates[s] ?? "ACTIVE"} />
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    );
    card = (
      <Panel title={`Reputation (${rep.ok ? rep.data.window : "24h"})`} subtitle="Bounces and complaints per stream and provider: what keeps sending trusted." testId="ops-reputation">
        {!rep.ok ? (
          <Unread what="The reputation figures" error={rep.error} />
        ) : (rep.data.rows ?? []).length === 0 ? (
          <p className="text-[12.5px] text-slate-500">Nothing sent in the window.</p>
        ) : (
          <table className="w-full text-left text-[12px]">
            <thead className="text-slate-500"><tr><th>Stream</th><th>Provider</th><th>Sent</th><th>Bounce</th><th>Complaint</th></tr></thead>
            <tbody>
              {(rep.data.rows ?? []).map((r) => (
                <tr key={`${r.stream}-${r.binding_id}`}><td>{words(r.stream)}</td><td>{r.binding_id}</td><td>{r.attempts}</td><td>{(r.hard_bounce_rate * 100).toFixed(1)}%</td><td>{(r.complaint_rate * 100).toFixed(2)}%</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    );
  }

  return (
    <div className="space-y-3">
      <Link href="/admin/notifications" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#245b92] hover:underline dark:text-blue-300" data-testid="nt-back-inbox">
        <ChevronLeft className="h-4 w-4" aria-hidden /> Back to Notifications &amp; Communications
      </Link>
      <header>
        <Breadcrumbs />
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[28px] font-bold leading-tight tracking-tight text-navy-950 sm:text-[32px] dark:text-white">Communications operations</h1>
          <Link href={href({ tab: "sends" })} className="inline-flex h-11 items-center gap-2 rounded-lg bg-gold-500 px-5 text-[15px] font-semibold text-white shadow-sm hover:bg-gold-600">
            <Send className="h-4 w-4" /> Send
          </Link>
        </div>
        <p className="mt-1 text-[15px] text-navy-950/80 dark:text-slate-400">Every delivery and what it proves, governed sends and their approvals, message types, suppressions and channels.</p>
      </header>
      <nav aria-label="Operations" className="flex gap-6 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={href({ tab: t.key === "deliveries" ? undefined : t.key })}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn("-mb-px whitespace-nowrap border-b-2 px-1 pb-2.5 text-[14px] font-medium", tab === t.key ? "border-gold-500 text-navy-950 dark:text-white" : "border-transparent text-slate-500 hover:text-navy-900")}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <div className={cn("grid min-w-0 grid-cols-1 items-start gap-3", card && "xl:grid-cols-[minmax(0,1fr)_27rem]")}>
        <div className="min-w-0">{main}</div>
        {card && <div className="min-w-0">{card}</div>}
      </div>
      <ControlsFooter right="notification-svc · live data">
        Required controls: every send names its message type and is authorized on the record&apos;s legal entity · the author of a version never approves it, and
        nobody decides their own approval · a delivery says only what its evidence proves · suppressions and records are lifted or ended on evidence, never deleted
      </ControlsFooter>
    </div>
  );
}
