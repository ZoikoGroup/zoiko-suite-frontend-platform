"use server";

// Server Actions of the communications operations console. Each is a governed
// write to notification-svc as the signed-in person; the service authorizes it
// on the record's legal entity and refuses what the person may not do (an
// author approving their own version, a requester deciding their own
// approval). Several presses here run a short chain of commands on purpose —
// send = create + prepare + dispatch; draft = intent + templates + validation;
// approve and publish = activate + approve + publish — and the answer says how
// far the chain got.

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { SESSION_COOKIE, decodeSession, toIdentity, type SessionIdentity } from "@/lib/auth";
import type { ApiError } from "@/lib/api/client";
import * as N from "@/lib/api/ncd";
import { approvalPlan, idFrom, parseVariableContract, parseVariables, purposeDefaults } from "@/lib/ncd-console";
import type { OpsState } from "./state";

const PATH = "/admin/notifications/deliveries";

class FormProblem extends Error {}

async function me(): Promise<SessionIdentity | null> {
  const session = decodeSession((await cookies()).get(SESSION_COOKIE)?.value);
  return session?.principalId && session.tenantId ? toIdentity(session) : null;
}

function need(fd: FormData, key: string, label: string): string {
  const v = String(fd.get(key) ?? "").trim();
  if (!v) throw new FormProblem(`${label} is required.`);
  return v;
}

function opt(fd: FormData, key: string): string | undefined {
  const v = String(fd.get(key) ?? "").trim();
  return v || undefined;
}

function needId(fd: FormData, key: string, label: string): string {
  const v = idFrom(need(fd, key, label));
  if (!v) throw new FormProblem(`${label} must be an id (or a console link that carries one).`);
  return v;
}

const href = (q: Record<string, string>) => `${PATH}?${new URLSearchParams(q).toString()}`;

/** The service's own words, with the cases a person can act on spelled out. */
function explain(e: ApiError): string {
  const m = e.message;
  if (m.includes("self_approval_forbidden")) return "You wrote this version, so you cannot approve it: someone else must.";
  if (m.includes("own_request") || m.includes("requester_cannot_decide") || m.includes("same_principal"))
    return "You asked for this approval, so you cannot decide it: someone else must.";
  if (e.status === 403) return `Refused: your grants do not allow this on the record's legal entity. (${m})`;
  if (e.status === 412 || m.includes("stale_version")) return "Someone changed this since you opened it, so nothing was changed. Reload and try again.";
  if (e.status === 428) return "The service needs the version you read; reload and try again.";
  if (m.includes("DELIVERY_OUTCOME_UNKNOWN")) return "The last attempt's outcome is unknown: record what happened (Record outcome) before resending.";
  if (m.includes("delivery_in_progress")) return "It is still being delivered; resend once it has concluded.";
  if (m.includes("ledger_communication_not_resendable")) return "This delivery belongs to a governed communication: resend it from the communication.";
  if (m.includes("not_cancellable")) return "It has already concluded, so there is nothing to cancel.";
  if (m.includes("not_pending_unknown")) return "Its outcome is already known; only an unknown outcome is recorded by hand.";
  if (m.includes("intent_not_found")) return "No message type has that id in this tenant.";
  if (m.includes("intent_not_active") || m.includes("NCD-001") || m.includes("NCD-002")) return `The message type is not active, or has no published template for this channel and language. (${m})`;
  if (m.includes("not_draft")) return "Only a draft is validated; this version has moved on.";
  if (m.includes("not_review")) return "Only a version in review is approved or rejected; validate it first.";
  if (m.includes("not_approved")) return "Only an approved version is published.";
  if (m.includes("audience_mismatch") || m.includes("audience_hash")) return "The audience changed since the preview, so nothing was sent. Preview again.";
  if (m.includes("deadline_required")) return "This notice needs the recipient's answer, so it needs a deadline: give one and press again.";
  if (m.includes("notice_state")) return `The notice is not in a state this evidence can change. (${m})`;
  if (m.includes("already_dispatched")) return "It was already dispatched; nothing was sent twice.";
  if (m.includes("approval_pending") || m.includes("approval_required")) return "A second person must approve this first; share the approval link.";
  return m;
}

function fail(e: ApiError, what: string): OpsState {
  const refusal = e.kind === "http" && e.status !== undefined && e.status >= 400 && e.status < 500 && e.status !== 503;
  return { status: refusal ? "refused" : "error", message: `${what}: ${explain(e)}` };
}

async function run(fn: (id: SessionIdentity) => Promise<OpsState>): Promise<OpsState> {
  const identity = await me();
  if (!identity) return { status: "error", message: "Your session has expired — sign in again." };
  try {
    const out = await fn(identity);
    if (out.status === "done") revalidatePath(PATH);
    return out;
  } catch (e) {
    if (e instanceof FormProblem) return { status: "refused", message: e.message };
    throw e;
  }
}

function vars(fd: FormData, key = "variables"): Record<string, string> {
  const r = parseVariables(String(fd.get(key) ?? ""));
  if (!r.ok) throw new FormProblem(r.error);
  return r.variables;
}

// ── delivery register: one notice ───────────────────────────────────────────

/** Cancel, resend or record the outcome of one delivery in the register. */
export async function noticeAction(_p: OpsState, fd: FormData): Promise<OpsState> {
  return run(async (identity) => {
    const id = needId(fd, "notification_id", "The notice");
    const version = Number(need(fd, "version", "The version"));
    const move = need(fd, "move", "The action");
    if (move === "cancel") {
      const r = await N.cancelNotice({ id, version, reason: need(fd, "reason", "Why it is cancelled"), identity });
      return r.ok ? { status: "done", message: "Cancelled. The notice stays in the register as CANCELLED, with your reason." } : fail(r.error, "notification-svc did not cancel it");
    }
    if (move === "resend") {
      const r = await N.resendNotice({ id, version, reason: need(fd, "reason", "Why it is sent again"), identity });
      return r.ok ? { status: "done", message: "Sent again. The first attempt stays on record; the register shows the new outcome." } : fail(r.error, "notification-svc did not resend it");
    }
    if (move === "resolve") {
      const status = need(fd, "resolved_status", "What happened") as "SENT" | "FAILED";
      if (status !== "SENT" && status !== "FAILED") throw new FormProblem("Choose whether it was delivered or not.");
      const r = await N.resolveNoticeOutcome({ id, version, status, note: need(fd, "note", "How you know"), providerResponse: opt(fd, "provider_response"), identity });
      return r.ok ? { status: "done", message: `Recorded as ${status === "SENT" ? "delivered" : "failed"}, with your note as the evidence.` } : fail(r.error, "notification-svc did not record the outcome");
    }
    throw new FormProblem("Unknown action.");
  });
}

// ── governed sends ──────────────────────────────────────────────────────────

/**
 * Send a governed communication in one press: create (idempotent on the
 * source event), prepare (recipient, channel decision, render), for a
 * regulated message type the notice package (legal basis, capacity), then
 * dispatch. "Check only" stops before dispatch. Pressed again after a
 * refusal, the same draft picks the chain up where it stopped.
 */
export async function sendGovernedAction(_p: OpsState, fd: FormData): Promise<OpsState> {
  return run(async (identity) => {
    const intentId = needId(fd, "intent_id", "The message type");
    const recipient = need(fd, "recipient_principal_id", "The recipient");
    const entity = identity.legalEntityId;
    if (!entity) throw new FormProblem("Your session names no legal entity to send for.");
    const created = await N.createCommunication(
      {
        intent_id: intentId,
        legal_entity_id: entity,
        recipient_principal_id: recipient,
        locale: opt(fd, "locale") ?? "en-GB",
        variables: vars(fd),
        source_event_id: opt(fd, "draft_key") ?? crypto.randomUUID(),
        source_event_type: opt(fd, "source_event_type") ?? "console.manual",
        privacy_permission: { decision: "PERMIT", decision_id: `console:${identity.principalId}` },
        marketing_permission: { decision: "DENY" },
      },
      identity,
    );
    if (!created.ok) return fail(created.error, "notification-svc did not create the communication");
    let c = created.data.communication;
    const id = c.communication_id;
    const link = { href: href({ tab: "sends", comm: id }), label: "Open the communication" };
    if (["DISPATCHED", "COMPLETED", "EXCEPTION", "CANCELLED", "EXPIRED"].includes(c.lifecycle_state))
      return { status: "unchanged", link, message: "This form already sent that communication; nothing new was sent." };
    if (c.lifecycle_state !== "PREPARED") {
      const p = await N.prepareCommunication(id, identity);
      if (!p.ok) return { ...fail(p.error, "Created, but notification-svc did not prepare it"), link };
      c = p.data.communication;
      if (p.data.refusal || c.lifecycle_state === "BLOCKED") {
        const r = p.data.refusal;
        return { status: "refused", link, message: `Created, but blocked when prepared: ${c.blocked_detail ?? r?.detail ?? r?.reason ?? c.blocked_reason_code ?? "see the communication"}. Nothing was sent.` };
      }
    }
    const regulated = c.purpose_class === "REGULATED_RIGHTS_AFFECTING";
    let noticeLink: OpsState["link"];
    if (regulated) {
      const basis = opt(fd, "legal_basis_ref");
      const capacity = opt(fd, "recipient_capacity");
      if (!basis || !capacity)
        return { status: "refused", link, message: "Prepared. This is a regulated message type: give the legal basis and the recipient's capacity under “Regulated notice”, then press Send again to finish." };
      const deadline = opt(fd, "deadline_at");
      const n = await N.createNotice({ communication_id: id, legal_basis_ref: basis, recipient_capacity: capacity, ...(deadline ? { deadline_at: new Date(`${deadline}T23:59:59Z`).toISOString() } : {}) }, identity);
      if (!n.ok && !n.error.message.includes("notice_exists") && !n.error.message.includes("already")) return { ...fail(n.error, "Prepared, but notification-svc did not record the notice package"), link };
      if (n.ok) noticeLink = { href: href({ tab: "sends", notice: n.data.notice_id }), label: "Open the regulated notice" };
    }
    if (fd.get("check_only") === "on")
      return { status: "done", link: noticeLink ?? link, message: `Prepared${regulated ? " with its notice package" : ""}: recipient, channel and wording are checked. Nothing is sent until you dispatch it from the communication.` };
    const d = await N.dispatchCommunication(id, identity);
    if (!d.ok) return { ...fail(d.error, "Prepared, but notification-svc did not dispatch it"), link };
    return {
      status: "done",
      link: noticeLink ?? link,
      message: `Dispatched${regulated ? " as a regulated notice" : ""}. ${regulated ? "The notice shows the recipient's answer when they give it." : "The communication shows each attempt and what it proves."}`,
    };
  });
}

/** One command on a communication. */
export async function communicationAction(_p: OpsState, fd: FormData): Promise<OpsState> {
  return run(async (identity) => {
    const id = needId(fd, "communication_id", "The communication");
    const move = need(fd, "move", "The action");
    switch (move) {
      case "prepare": {
        const r = await N.prepareCommunication(id, identity);
        if (!r.ok) return fail(r.error, "notification-svc did not prepare it");
        return r.data.refusal ? { status: "refused", message: `Blocked: ${r.data.communication.blocked_detail ?? r.data.refusal.detail ?? r.data.refusal.reason ?? r.data.refusal.reason_code}.` } : { status: "done", message: "Prepared. Dispatch it to send." };
      }
      case "dispatch": {
        const r = await N.dispatchCommunication(id, identity);
        return r.ok ? { status: "done", message: "Dispatched." } : fail(r.error, "notification-svc did not dispatch it");
      }
      case "cancel": {
        const r = await N.cancelCommunication(id, need(fd, "reason", "Why it is cancelled"), identity);
        return r.ok ? { status: "done", message: `Cancelled${r.data.jobs_cancelled ? `; ${r.data.jobs_cancelled} queued delivery stopped` : ""}.` } : fail(r.error, "notification-svc did not cancel it");
      }
      case "resend": {
        const r = await N.resendCommunication(id, need(fd, "reason", "Why it is sent again"), identity);
        if (!r.ok) return fail(r.error, "notification-svc did not resend it");
        if (r.data.approval)
          return {
            status: "done",
            message: "This communication needs a second person to agree to a resend. Share the approval link; it goes out once approved.",
            link: { href: href({ tab: "sends", approval: r.data.approval.approval_id }), label: "Open the approval" },
          };
        return { status: "done", message: "Sent again as a new delivery job; the first stays on record." };
      }
      case "revalidate": {
        const r = await N.revalidateCommunication(id, identity);
        return r.ok ? { status: "done", message: `Checked again against today's recipient and channel facts: ${r.data.communication.lifecycle_state.replace(/_/g, " ").toLowerCase()}.` } : fail(r.error, "notification-svc did not revalidate it");
      }
      case "misdelivery": {
        const r = await N.reportMisdelivery(id, need(fd, "reason", "What went wrong"), identity);
        return r.ok ? { status: "done", message: "Recorded as misdelivered; an exception is open for it." } : fail(r.error, "notification-svc did not record the misdelivery");
      }
      case "resolve": {
        const state = need(fd, "resolved_state", "What happened") as "ACCEPTED" | "DELIVERED" | "FAILED";
        const r = await N.resolveAttempt(id, needId(fd, "attempt_id", "The attempt"), { resolved_state: state, evidence_ref: need(fd, "evidence_ref", "The evidence"), note: need(fd, "note", "How you know") }, identity);
        return r.ok ? { status: "done", message: `The attempt is recorded as ${state.toLowerCase()}, citing your evidence.` } : fail(r.error, "notification-svc did not resolve the attempt");
      }
      case "notice": {
        const deadline = opt(fd, "deadline_at");
        const r = await N.createNotice(
          {
            communication_id: id,
            legal_basis_ref: need(fd, "legal_basis_ref", "The legal basis"),
            recipient_capacity: need(fd, "recipient_capacity", "The recipient's capacity"),
            ...(opt(fd, "ack_requirement") ? { ack_requirement: opt(fd, "ack_requirement") } : {}),
            ...(deadline ? { deadline_at: new Date(`${deadline}T23:59:59Z`).toISOString() } : {}),
          },
          identity,
        );
        if (!r.ok) return fail(r.error, "notification-svc did not record the regulated notice");
        return { status: "done", message: `Regulated notice v${r.data.notice_version} is ${r.data.state.replace(/_/g, " ").toLowerCase()}.`, link: { href: href({ tab: "sends", notice: r.data.notice_id }), label: "Open the notice" } };
      }
    }
    throw new FormProblem("Unknown action.");
  });
}

/** Approve or turn down an approval someone else asked for. */
export async function decideAction(_p: OpsState, fd: FormData): Promise<OpsState> {
  return run(async (identity) => {
    const id = needId(fd, "approval_id", "The approval");
    const approve = need(fd, "decision", "The decision") === "approve";
    const r = await N.decideApproval(id, approve, opt(fd, "note") ?? "", identity);
    if (!r.ok) return fail(r.error, "notification-svc did not record the decision");
    return { status: "done", message: approve ? "Approved: what it held back now goes ahead." : "Turned down: nothing it asked for happens." };
  });
}

/** Preview a bulk send: the audience is fixed and, when the message type requires it, an approval is opened. */
export async function bulkPreviewAction(_p: OpsState, fd: FormData): Promise<OpsState> {
  return run(async (identity) => {
    const recipients = fd.getAll("recipients").map(String).filter(Boolean);
    if (recipients.length < 2) throw new FormProblem("Pick at least two recipients for a bulk send.");
    const entity = identity.legalEntityId;
    if (!entity) throw new FormProblem("Your session names no legal entity to send for.");
    const r = await N.previewBulk(
      { intent_id: needId(fd, "intent_id", "The message type"), legal_entity_id: entity, source_event_id: opt(fd, "draft_key") ?? crypto.randomUUID(), recipients, variables: vars(fd), locale: opt(fd, "locale") ?? "en-GB", reason: opt(fd, "reason") },
      identity,
    );
    if (!r.ok) return fail(r.error, "notification-svc did not preview the bulk send");
    const b = r.data.bulk_send;
    const dispatch = { href: href({ tab: "sends", bulk: b.bulk_id, hash: b.audience_hash }), label: "Open the bulk send" };
    if (r.data.approval)
      return {
        status: "done",
        message: `Previewed for ${b.audience_count} recipients. A second person must approve it before it is dispatched; share the approval link, then dispatch from the bulk send.`,
        link: { href: href({ tab: "sends", approval: r.data.approval.approval_id }), label: "Open the approval" },
        details: [{ label: "Bulk send", value: b.bulk_id }],
      };
    return { status: "done", message: `Previewed for ${b.audience_count} recipients. Dispatch it from the bulk send.`, link: dispatch };
  });
}

export async function bulkDispatchAction(_p: OpsState, fd: FormData): Promise<OpsState> {
  return run(async (identity) => {
    const r = await N.dispatchBulk(needId(fd, "bulk_id", "The bulk send"), need(fd, "audience_hash", "The audience"), identity);
    if (!r.ok) return fail(r.error, "notification-svc did not dispatch the bulk send");
    const sent = (r.data.results ?? []).filter((x) => x.communication_id).length;
    return { status: "done", message: `Dispatched: ${sent} communication${sent === 1 ? "" : "s"} created for ${r.data.bulk_send.audience_count} recipients. Each appears in the register as it is delivered.` };
  });
}

// ── regulated notices ───────────────────────────────────────────────────────

export async function noticeRecordAction(_p: OpsState, fd: FormData): Promise<OpsState> {
  return run(async (identity) => {
    const id = needId(fd, "notice_id", "The notice");
    const move = need(fd, "move", "The action");
    if (move === "evidence") {
      const r = await N.requestManualEvidence(id, { kind: need(fd, "kind", "What it evidences"), artifact_ref: need(fd, "artifact_ref", "The evidence reference"), reason: need(fd, "reason", "Why") }, identity);
      if (!r.ok) return fail(r.error, "notification-svc did not take the evidence");
      return { status: "done", message: "Asked: the evidence applies once a second person approves it.", link: { href: href({ tab: "sends", approval: r.data.approval.approval_id }), label: "Open the approval" } };
    }
    if (move === "declare") {
      const r = await N.declareNoticeRecord(id, { jurisdiction_scope: need(fd, "jurisdiction_scope", "The jurisdiction"), declaration_reason: opt(fd, "declaration_reason"), drc_record_ref: opt(fd, "drc_record_ref") }, identity);
      return r.ok ? { status: "done", message: `Declared as a record: ${r.data.record_status.replace(/_/g, " ").toLowerCase()}${r.data.drc_record_ref ? ` (${r.data.drc_record_ref})` : ""}.` } : fail(r.error, "notification-svc did not declare the record");
    }
    if (move === "ack") {
      const disposition = need(fd, "disposition", "Your answer") as "ACKNOWLEDGED" | "DECLINED" | "DISPUTED";
      const r = await N.acknowledgeNotice({ notice_id: id, notice_version: Number(need(fd, "notice_version", "The version")), disposition, content_hash: need(fd, "content_hash", "The content"), comment: opt(fd, "comment") }, identity);
      return r.ok ? { status: "done", message: `Recorded: you ${disposition.toLowerCase()} version ${r.data.notice_version}, bound to the exact wording you were shown.` } : fail(r.error, "notification-svc did not record your answer");
    }
    throw new FormProblem("Unknown action.");
  });
}

// ── message types (intents and templates) ───────────────────────────────────

function intentInputOf(fd: FormData, entity: string): N.IntentInput {
  const purpose = need(fd, "purpose_class", "The purpose");
  const d = purposeDefaults(purpose);
  const contract = parseVariableContract(String(fd.get("variables_contract") ?? ""));
  if (!contract.ok) throw new FormProblem(contract.error);
  const channels = fd.getAll("allowed_channels").map(String);
  if (channels.length === 0) throw new FormProblem("Pick at least one channel.");
  const mandatory = fd.get("mandatory") === "on";
  return {
    legal_entity_id: entity,
    intent_code: need(fd, "intent_code", "The code").toUpperCase(),
    display_name: need(fd, "display_name", "The name"),
    purpose_class: purpose,
    domain_owner: need(fd, "domain_owner", "The owning team"),
    sensitivity: opt(fd, "sensitivity") ?? d.sensitivity,
    urgency: opt(fd, "urgency") ?? d.urgency,
    evidence_class: opt(fd, "evidence_class") ?? d.evidence,
    allowed_channels: channels,
    mandatory,
    bulk_allowed: fd.get("bulk_allowed") === "on",
    record_requirement: fd.get("record_requirement") === "on",
    ack_requirement: purpose === "REGULATED_RIGHTS_AFFECTING" ? opt(fd, "ack_requirement") ?? "NONE" : "NONE",
    variable_contract: contract.contract,
  };
}

/**
 * Draft a message type in one press: the intent (v1, DRAFT), then one
 * template per chosen channel from the same subject and wording, each
 * validated. A second person then approves and publishes it.
 */
export async function draftMessageTypeAction(_p: OpsState, fd: FormData): Promise<OpsState> {
  return run(async (identity) => {
    const entity = identity.legalEntityId;
    if (!entity) throw new FormProblem("Your session names no legal entity.");
    const input = intentInputOf(fd, entity);
    const subject = need(fd, "subject", "The subject");
    const body = need(fd, "body", "The wording");
    const i = await N.createIntent(input, identity);
    if (!i.ok) return fail(i.error, "notification-svc did not record the message type");
    const link = { href: href({ tab: "types", intent: i.data.intent_id }), label: "Open the message type" };
    const notes: string[] = [];
    for (const channel of input.allowed_channels) {
      const t = await N.createTemplate({ intent_id: i.data.intent_id, channel, locale: opt(fd, "locale") ?? "en-GB", subject, body }, identity);
      if (!t.ok) {
        notes.push(`${channel}: not drafted (${explain(t.error)})`);
        continue;
      }
      const v = await N.moveTemplate(t.data.template_version_id, "validate", identity);
      if (v.ok) notes.push(`${channel}: validated`);
      else {
        const report = (v.error.body as N.TemplateVersion | undefined)?.validation_report;
        notes.push(`${channel}: validation failed${report?.findings?.length ? ` (${report.findings.map((f) => f.message ?? f.code).join("; ")})` : ` (${explain(v.error)})`}`);
      }
    }
    return {
      status: "done",
      link,
      message: `${i.data.intent_code} v1 is drafted. ${notes.join(" · ")}. Share the link: someone else approves and publishes it before it can be sent.`,
    };
  });
}

/** Activate, retire, or approve-and-publish a message type, or draft its next version. */
export async function intentAction(_p: OpsState, fd: FormData): Promise<OpsState> {
  return run(async (identity) => {
    const id = needId(fd, "intent_id", "The message type");
    const move = need(fd, "move", "The action");
    if (move === "retire") {
      const r = await N.retireIntent(id, identity);
      return r.ok ? { status: "done", message: `${r.data.intent_code} is retired: nothing new can be sent with it. What was sent stays on record.` } : fail(r.error, "notification-svc did not retire it");
    }
    if (move === "version") {
      const cur = await N.getIntent(id, identity);
      if (!cur.ok) return fail(cur.error, "The message type could not be read");
      const r = await N.createIntentVersion(id, intentInputOf(fd, cur.data.intent.legal_entity_id), identity);
      return r.ok ? { status: "done", message: `v${r.data.version} is drafted. Add its templates, then someone else approves and publishes it.` } : fail(r.error, "notification-svc did not draft the new version");
    }
    if (move === "approve_all") {
      const [cur, tpl] = await Promise.all([N.getIntent(id, identity), N.listIntentTemplates(id, identity)]);
      if (!cur.ok) return fail(cur.error, "The message type could not be read");
      if (!tpl.ok) return fail(tpl.error, "Its templates could not be read");
      const latest = cur.data.versions.reduce((a, b) => (b.version > a.version ? b : a), cur.data.intent);
      const plan = approvalPlan(latest, tpl.data, identity.principalId);
      if (!plan.anything) throw new FormProblem(plan.blockedOwn ? "Everything waiting here was written by you: someone else must approve it." : "Nothing here is waiting for approval.");
      const done: string[] = [];
      if (plan.activate) {
        const a = await N.activateIntent(id, latest.version, identity);
        if (!a.ok) return fail(a.error, "notification-svc did not activate the message type");
        done.push(`v${latest.version} active`);
      }
      for (const t of plan.approve) {
        const a = await N.moveTemplate(t, "approve", identity);
        if (!a.ok) return { ...fail(a.error, `Stopped after ${done.join(", ") || "nothing"}: a template was not approved`) };
      }
      let published = 0;
      for (const t of plan.publish) {
        const p = await N.moveTemplate(t, "publish", identity);
        if (!p.ok) return { ...fail(p.error, `Stopped after ${[...done, `${plan.approve.length} approved`].join(", ")}: a template was not published`) };
        published++;
      }
      done.push(`${plan.approve.length} template${plan.approve.length === 1 ? "" : "s"} approved`, `${published} published`);
      return { status: "done", message: `${done.join(", ")}. It can be sent now.${plan.blockedOwn ? " Versions you wrote yourself still wait for someone else." : ""}` };
    }
    throw new FormProblem("Unknown action.");
  });
}

/** One template command, a new template on a message type, or a preview. */
export async function templateAction(_p: OpsState, fd: FormData): Promise<OpsState> {
  return run(async (identity) => {
    const move = need(fd, "move", "The action");
    if (move === "add") {
      const t = await N.createTemplate(
        { intent_id: needId(fd, "intent_id", "The message type"), channel: need(fd, "channel", "The channel"), locale: opt(fd, "locale") ?? "en-GB", subject: need(fd, "subject", "The subject"), body: need(fd, "body", "The wording") },
        identity,
      );
      if (!t.ok) return fail(t.error, "notification-svc did not draft the template");
      const v = await N.moveTemplate(t.data.template_version_id, "validate", identity);
      return v.ok ? { status: "done", message: `${t.data.channel} ${t.data.locale} v${t.data.version} is drafted and validated; someone else approves and publishes it.` } : fail(v.error, "Drafted, but validation did not pass");
    }
    const id = needId(fd, "template_version_id", "The template");
    if (move === "preview") {
      const r = await N.renderPreview(id, vars(fd), identity);
      if (!r.ok) return fail(r.error, "notification-svc did not render the preview");
      if (r.data.refusal) return { status: "refused", message: `Not rendered: ${r.data.refusal.detail ?? r.data.refusal.reason ?? r.data.refusal.reason_code}.` };
      return { status: "unchanged", message: r.data.synthetic_data ? "Preview with sample values (nothing was sent)." : "Preview (nothing was sent).", preview: { subject: r.data.subject, body: r.data.body, hash: r.data.content_hash } };
    }
    if (!["validate", "approve", "reject", "publish", "retire"].includes(move)) throw new FormProblem("Unknown action.");
    const r = await N.moveTemplate(id, move as N.TemplateMove, identity);
    if (!r.ok) {
      const report = (r.error.body as N.TemplateVersion | undefined)?.validation_report;
      if (move === "validate" && report && !report.passed) return { status: "refused", message: `Validation did not pass: ${report.findings.map((f) => f.message ?? f.code).join("; ")}` };
      return fail(r.error, `notification-svc did not ${move} the template`);
    }
    return { status: "done", message: `${r.data.channel} ${r.data.locale} v${r.data.version} is ${r.data.status.toLowerCase()}.` };
  });
}

// ── suppressions ────────────────────────────────────────────────────────────

export async function suppressionAction(_p: OpsState, fd: FormData): Promise<OpsState> {
  return run(async (identity) => {
    const move = need(fd, "move", "The action");
    if (move === "add") {
      const principal = opt(fd, "subject_principal_id");
      const address = opt(fd, "address");
      if (!principal && !address) throw new FormProblem("Name the person, or the address, to suppress.");
      const until = opt(fd, "effective_until");
      const r = await N.addSuppression(
        {
          ...(principal ? { subject_principal_id: principal } : {}),
          ...(address ? { endpoint: { channel: opt(fd, "endpoint_channel") ?? "EMAIL", address } } : {}),
          channel_scope: opt(fd, "channel_scope") ?? "ALL",
          purpose_scope: opt(fd, "purpose_scope") ?? "ALL",
          reason: need(fd, "reason", "The reason"),
          source: "OPERATOR",
          source_evidence_ref: need(fd, "source_evidence_ref", "The evidence"),
          ...(until ? { effective_until: new Date(`${until}T23:59:59Z`).toISOString() } : {}),
        },
        identity,
      );
      if (!r.ok) return fail(r.error, "notification-svc did not record the suppression");
      return { status: r.status === 200 ? "unchanged" : "done", message: r.status === 200 ? "That suppression already exists; nothing new was recorded." : "Suppressed. Sends it covers are refused from now on, and say why." };
    }
    if (move === "lift") {
      const r = await N.liftSuppression(needId(fd, "suppression_id", "The suppression"), { evidence_ref: need(fd, "evidence_ref", "The evidence"), reason: need(fd, "reason", "Why it is lifted") }, identity);
      if (!r.ok) return fail(r.error, "notification-svc did not lift it");
      if (r.data.approval)
        return { status: "done", message: "Asked: lifting this kind of suppression needs a second person. Share the approval link.", link: { href: href({ tab: "sends", approval: r.data.approval.approval_id }), label: "Open the approval" } };
      return { status: "done", message: "Lifted. The suppression stays on record with your evidence." };
    }
    if (move === "exception") {
      const r = await N.requestEndpointException(
        { recipient_principal_id: need(fd, "recipient_principal_id", "The person"), channel: need(fd, "channel", "The channel"), address: need(fd, "address", "The address"), verification_ref: need(fd, "verification_ref", "How it was verified"), reason: need(fd, "reason", "Why") },
        identity,
      );
      if (!r.ok) return fail(r.error, "notification-svc did not take the request");
      return { status: "done", message: "Asked: the address may be used once a second person approves it.", link: { href: href({ tab: "sends", approval: r.data.approval.approval_id }), label: "Open the approval" } };
    }
    throw new FormProblem("Unknown action.");
  });
}

// ── channels ────────────────────────────────────────────────────────────────

export async function channelAction(_p: OpsState, fd: FormData): Promise<OpsState> {
  return run(async (identity) => {
    const move = need(fd, "move", "The action");
    const reason = need(fd, "reason", "The reason");
    if (move === "circuit") {
      const open = need(fd, "open", "Open or close") === "true";
      const r = await N.setCircuit(need(fd, "binding_id", "The provider"), open, reason, identity);
      return r.ok ? { status: "done", message: open ? "Circuit opened: this provider is not used until it is closed again; sends fail over where they can." : "Circuit closed: the provider is used again." } : fail(r.error, "notification-svc did not change the circuit");
    }
    if (move === "stream") {
      const state = need(fd, "state", "The state") as "ACTIVE" | "PAUSED";
      const r = await N.setStream(need(fd, "stream", "The stream"), state, reason, identity);
      return r.ok ? { status: "done", message: state === "PAUSED" ? `${r.data.stream} is paused: its sends wait until it is resumed.` : `${r.data.stream} is active again.` } : fail(r.error, "notification-svc did not change the stream");
    }
    throw new FormProblem("Unknown action.");
  });
}
