"use server";

// Server Actions of the Obligations console. Each is one governed write to the
// service that owns the record, as the signed-in person, and reports what the
// service answered — a refusal is the system working and reads as one.

import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { SESSION_COOKIE, decodeSession, toIdentity, type SessionIdentity } from "@/lib/auth";
import type { ApiError } from "@/lib/api/client";
import * as O from "@/lib/api/obligations";
import { createWorkflow, listWorkflows } from "@/lib/api/workflow";
import type { CommandState } from "./console-state";

const PATH = "/admin/obligations";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class FormProblem extends Error {}

async function me(): Promise<SessionIdentity | null> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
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

function refused(e: ApiError): boolean {
  return e.kind === "http" && (e.status === 400 || e.status === 403 || e.status === 404 || e.status === 409 || e.status === 412 || e.status === 422 || e.status === 428);
}

/** The service's own words, with the cases a person can act on spelled out. */
function explain(e: ApiError): string {
  const m = e.message;
  // workflow-svc checks the chosen reviewer's grants, not the requester's.
  if (m.includes("approver_not_authorized"))
    return "That reviewer holds no approval grant on this obligation's legal entity, so workflow-svc refused the review. Choose someone who can approve there.";
  if (e.status === 403) return `Refused: your grants do not allow this on the obligation's legal entity. (${m})`;
  if (m.includes("control_not_found")) return "policy-svc holds no control with that reference, so nothing was linked.";
  if (m.includes("policy_service_unavailable")) return "policy-svc could not confirm the control, so the link was refused rather than recorded against an unverified control. Try again shortly.";
  if (m.includes("control_already_linked")) return "That control is already linked to this obligation.";
  if (m.includes("control_link_ended")) return "That link was already ended; its first reason stands.";
  if (m.includes("jurisdiction_not_found")) return "That jurisdiction is not active in jurisdiction-rules-svc, so the obligation was not recorded.";
  if (m.includes("jurisdiction_service_unavailable")) return "jurisdiction-rules-svc could not validate the jurisdiction, so the write was refused (fail closed). Try again shortly.";
  if (m.includes("idempotency_key_conflict") || m.includes("IDEMPOTENCY_MISMATCH"))
    return "This form's earlier submission was recorded with different details. Close the form, open it again and resubmit.";
  if (m.includes("obligation_conflict")) return "An obligation with that code already exists with a different entity, jurisdiction, type, due date or title. Pick another code.";
  if (e.status === 412 || m.includes("version_mismatch")) return "Someone changed this obligation since you opened it. Reload and make the change again.";
  if (m.includes("invalid_transition")) return "That status move is not allowed from the obligation's current status.";
  if (m.includes("already_closed")) return "The obligation is closed; it takes no further changes.";
  return m;
}

async function run(fn: (id: SessionIdentity) => Promise<CommandState>): Promise<CommandState> {
  const identity = await me();
  if (!identity) return { status: "error", message: "Your session has expired — sign in again." };
  try {
    const out = await fn(identity);
    if (out.status === "done") revalidatePath(PATH, "layout");
    return out;
  } catch (e) {
    if (e instanceof FormProblem) return { status: "refused", message: e.message };
    throw e;
  }
}

function fail(e: ApiError, what: string): CommandState {
  return { status: refused(e) ? "refused" : "error", message: `${what}: ${explain(e)}` };
}

/** Add Obligation: POST /v1/obligations, then one link per chosen control. */
export async function addObligation(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const entity = need(fd, "legal_entity_id", "The legal entity");
    if (!UUID.test(entity)) throw new FormProblem("Pick a legal entity from the list.");
    const due = need(fd, "due_date", "The due date");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new FormProblem("The due date must be a calendar date.");
    const caller = { ...identity, legalEntityId: entity };
    const r = await O.raiseObligation({
      identity: caller,
      principalId: identity.principalId,
      legalEntityId: entity,
      jurisdictionId: need(fd, "jurisdiction_id", "The jurisdiction"),
      obligationSourceType: need(fd, "obligation_source_type", "The source type"),
      obligationSourceId: need(fd, "obligation_source_id", "The source document id"),
      obligationCode: need(fd, "obligation_code", "The obligation id"),
      obligationType: need(fd, "obligation_type", "The obligation type"),
      dueDate: `${due}T00:00:00Z`,
      severityLevel: need(fd, "severity_level", "The severity"),
      responsibleFunction: need(fd, "responsible_function", "The responsible function"),
      sourceReference: need(fd, "source_reference", "The source document"),
      title: need(fd, "title", "The title"),
      description: opt(fd, "description"),
      ownerPrincipalId: opt(fd, "owner_principal_id"),
      idempotencyKey: opt(fd, "draft_key"),
    });
    if (!r.ok) return fail(r.error, "obligations-svc did not record the obligation");
    const o = r.data;
    if (r.status === 200) {
      return { status: "unchanged", obligationId: o.obligation_id, message: `${o.obligation_code} already exists with these details; nothing new was written.` };
    }
    const controls = fd.getAll("control_ref").map(String).filter(Boolean);
    const linked: string[] = [];
    const notLinked: string[] = [];
    for (const ref of controls) {
      const l = await O.linkControl({ obligationId: o.obligation_id, controlRef: ref, identity: caller });
      if (l.ok) linked.push(ref);
      else notLinked.push(`${ref} (${explain(l.error)})`);
    }
    return {
      status: "done",
      obligationId: o.obligation_id,
      message: `${o.obligation_code} is recorded and owed by ${o.due_date.slice(0, 10)}.${notLinked.length ? ` Not linked: ${notLinked.join("; ")}` : ""}`,
      details: [
        { label: "Obligation", value: o.obligation_code },
        { label: "Status", value: o.obligation_status },
        ...(linked.length ? [{ label: "Linked controls", value: linked.join(", ") }] : []),
      ],
    };
  });
}

/** Request Review: an OBLIGATION_REVIEW approval in workflow-svc, decided by someone else. */
export async function requestReview(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const obligationId = need(fd, "obligation_id", "The obligation");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    const reviewer = need(fd, "reviewer", "A reviewer");
    if (reviewer === identity.principalId) throw new FormProblem("Choose someone else: you cannot review your own request.");
    // One open review per obligation. A second request while one waits for a
    // decision is refused here; the console used to accept as many as were
    // sent (three for OBL-WALK-0001 in the live walk, 21 Dec 2026).
    for (const status of ["PENDING", "ESCALATED"]) {
      const open = await listWorkflows(identity, {
        workflowType: "OBLIGATION_REVIEW",
        status,
        legalEntityId: entity,
        subjectType: "obligation",
        subjectId: obligationId,
        limit: 1,
      });
      if (!open.ok) return fail(open.error, "workflow-svc could not say whether a review is already open, so none was requested");
      if (open.data.records.length > 0) {
        return {
          status: "refused",
          obligationId,
          message: "A review of this obligation is already waiting for a decision, so a second one was not requested.",
          details: [{ label: "Open review", value: open.data.records[0].workflow_instance_id }],
        };
      }
    }
    const r = await createWorkflow({
      identity,
      legalEntityId: entity,
      workflowType: "OBLIGATION_REVIEW",
      subjectType: "obligation",
      subjectId: obligationId,
      stages: [{ stage_type: "SINGLE", approver_principal_id: reviewer }],
      idempotencyKey: opt(fd, "draft_key") ?? crypto.randomUUID(),
    });
    if (!r.ok) return fail(r.error, "workflow-svc did not open the review");
    return {
      status: "done",
      obligationId,
      message: "Review requested. It is waiting for the reviewer in Workflows & Approvals, and the obligation shows as Awaiting Review until they decide.",
      details: [{ label: "Approval reference", value: r.data.workflow_instance_id }],
    };
  });
}

const FIELD_LABEL: Record<string, string> = {
  title: "title",
  description: "description",
  owner_principal_id: "owner",
  due_date: "due date",
  severity_level: "severity",
};

/** Edit title, description, owner, due date or severity: PATCH under If-Match. */
export async function editAttributes(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const obligationId = need(fd, "obligation_id", "The obligation");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    const version = Number(need(fd, "version", "The version"));
    const caller = { ...identity, legalEntityId: entity };
    const cur = await O.getObligation(obligationId, caller);
    if (!cur.ok) return fail(cur.error, "obligations-svc did not return the obligation");
    const o = cur.data;
    const changes: Parameters<typeof O.patchObligation>[0]["changes"] = {};
    const title = opt(fd, "title");
    // A title may be changed, never blanked (obligations-svc refuses ""):
    // an emptied box used to be skipped and answered "nothing differs".
    if (!title && (o.title ?? "").trim()) throw new FormProblem("The title cannot be left empty. Type a title, or reload to keep the current one.");
    if (title && title !== (o.title ?? "")) changes.title = title;
    const description = String(fd.get("description") ?? "").trim();
    if (description !== (o.description ?? "")) changes.description = description;
    const owner = opt(fd, "owner_principal_id");
    if (owner && owner !== (o.owner_principal_id ?? "")) changes.owner_principal_id = owner;
    const due = opt(fd, "due_date");
    if (due && due !== o.due_date.slice(0, 10)) changes.due_date = `${due}T00:00:00Z`;
    const sev = opt(fd, "severity_level");
    if (sev && sev !== o.severity_level) changes.severity_level = sev;
    if (Object.keys(changes).length === 0) return { status: "unchanged", obligationId, message: "Nothing differs from the stored obligation; nothing was written." };
    const r = await O.patchObligation({ obligationId, version, identity: caller, changes });
    if (!r.ok) return fail(r.error, "obligations-svc did not save the change");
    return {
      status: "done",
      obligationId,
      message: `Saved: ${Object.keys(changes)
        .map((k) => FIELD_LABEL[k] ?? k.replace(/_/g, " "))
        .join(", ")}.`,
      details: [{ label: "Version", value: String(r.data.version ?? "") }],
    };
  });
}

/** Link a policy-svc control; the service confirms it exists there first. */
export async function linkControlAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const obligationId = need(fd, "obligation_id", "The obligation");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    const ref = need(fd, "control_ref", "A control");
    const r = await O.linkControl({ obligationId, controlRef: ref, identity: { ...identity, legalEntityId: entity } });
    if (!r.ok) return fail(r.error, "obligations-svc did not link the control");
    return { status: "done", obligationId, message: `${ref} is linked${r.data.control_title ? ` (${r.data.control_title})` : ""}.` };
  });
}

/** End a control link once, with a reason. Links are never deleted. */
export async function endLinkAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const obligationId = need(fd, "obligation_id", "The obligation");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    const linkId = need(fd, "link_id", "The link");
    const reason = need(fd, "reason", "A reason");
    const r = await O.endControlLink({ obligationId, linkId, reason, identity: { ...identity, legalEntityId: entity } });
    if (!r.ok) return fail(r.error, "obligations-svc did not end the link");
    return { status: "done", obligationId, message: `The link to ${r.data.control_ref} is ended; it stays in the history.` };
  });
}

/** Move the status: the LEGACY machine, or an EXTENDED transition with its evidence. */
export async function moveStatus(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const obligationId = need(fd, "obligation_id", "The obligation");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    const lifecycle = opt(fd, "lifecycle") ?? "LEGACY";
    const target = need(fd, "target", "The new status");
    const current = opt(fd, "current") ?? "";
    const caller = { ...identity, legalEntityId: entity };
    if (target === "VALIDATE") {
      const r = await O.validateCandidate({ obligationId, principalId: identity.principalId, identity: caller });
      if (!r.ok) return fail(r.error, "obligations-svc did not validate the candidate");
      return { status: "done", obligationId, message: "Validated: the obligation is now PLANNED and can be scheduled." };
    }
    if (lifecycle === "EXTENDED") {
      const r = await O.transitionExtended({
        obligationId,
        status: target,
        identity: caller,
        evidence: {
          trigger_description: opt(fd, "trigger_description"),
          calculation_method: opt(fd, "calculation_method"),
          fulfillment_evidence_ref: opt(fd, "fulfillment_evidence_ref"),
          waiver_authority_reference: opt(fd, "waiver_authority_reference"),
          waiver_reason_code: opt(fd, "waiver_reason_code"),
          not_applicable_reason: opt(fd, "not_applicable_reason"),
          breach_note: opt(fd, "breach_note"),
          dispute_reason: opt(fd, "dispute_reason"),
          superseded_by_obligation_id: opt(fd, "superseded_by_obligation_id"),
        },
      });
      if (!r.ok) return fail(r.error, "obligations-svc did not move the obligation");
      return { status: "done", obligationId, message: `Now ${r.data.obligation_status}.` };
    }
    const r = await O.transitionObligation({ obligationId, status: target, identity: caller });
    if (!r.ok) return fail(r.error, "obligations-svc did not move the obligation");
    if (current === target) return { status: "unchanged", obligationId, message: `Already ${target}; nothing changed.` };
    return { status: "done", obligationId, message: `Now ${r.data.obligation_status}.` };
  });
}

/** Record a filing requirement under the obligation. */
export async function addFiling(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const obligationId = need(fd, "obligation_id", "The obligation");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    const caller = { ...identity, legalEntityId: entity };
    // obligations-svc answers 201 with the EXISTING row when the same type,
    // authority and channel are already recorded, so the ids read first tell
    // a new requirement from a repeat (the console said "recorded" for both).
    const before = await O.listFilingRequirements(obligationId, caller);
    const known = new Set(before.ok ? before.data.map((f) => f.filing_requirement_id) : []);
    const r = await O.addFilingRequirement({
      obligationId,
      filingType: need(fd, "filing_type", "The filing type"),
      filingAuthority: need(fd, "filing_authority", "The filing authority"),
      submissionChannel: need(fd, "submission_channel", "The submission channel"),
      identity: caller,
    });
    if (!r.ok) return fail(r.error, "obligations-svc did not record the filing requirement");
    const f = r.data;
    const what = `${f.filing_type.replace(/_/g, " ")} · ${f.filing_authority} · ${f.submission_channel}`;
    if (known.has(f.filing_requirement_id)) {
      return { status: "unchanged", obligationId, message: `${what} is already recorded under this obligation (${f.filing_status}); nothing new was written.` };
    }
    return { status: "done", obligationId, message: `Filing requirement ${what} recorded (${f.filing_status}).` };
  });
}

/**
 * Record an applicability decision for the obligation's own jurisdiction and
 * entity. The signed-in person is the decider; dates are calendar days, the
 * decision taking effect at the start of the day (UTC).
 */
export async function recordApplicabilityAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const obligationId = need(fd, "obligation_id", "The obligation");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    const decision = need(fd, "decision", "The decision");
    const from = need(fd, "effective_from", "The effective date");
    const to = opt(fd, "effective_to");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to))) throw new FormProblem("Dates must be calendar dates.");
    if (to && to <= from) throw new FormProblem("The end date must be after the effective date.");
    const confidenceRaw = opt(fd, "confidence");
    const confidence = confidenceRaw === undefined ? undefined : Number(confidenceRaw) / 100;
    if (confidence !== undefined && (!Number.isFinite(confidence) || confidence < 0 || confidence > 1)) throw new FormProblem("Confidence is a percentage from 0 to 100.");
    const notes = opt(fd, "uncertainty_notes");
    if (decision === "UNCERTAIN" && !notes) throw new FormProblem("Say what makes the answer uncertain.");
    const r = await O.recordApplicability({
      obligationId,
      principalId: identity.principalId,
      jurisdictionCode: need(fd, "jurisdiction_code", "The jurisdiction"),
      entityRef: entity,
      decision,
      sourceRuleRef: need(fd, "source_rule_ref", "The rule the decision rests on"),
      sourceRuleVersion: need(fd, "source_rule_version", "The rule version"),
      effectiveFrom: `${from}T00:00:00Z`,
      effectiveTo: to ? `${to}T00:00:00Z` : undefined,
      confidence,
      uncertaintyNotes: notes,
      reviewRequired: fd.get("review_required") === "on",
      identity: { ...identity, legalEntityId: entity },
      idempotencyKey: opt(fd, "draft_key"),
    });
    if (!r.ok) return fail(r.error, "obligations-svc did not record the decision");
    if (r.status === 200) return { status: "unchanged", obligationId, message: "This decision was already recorded; nothing new was written." };
    return { status: "done", obligationId, message: `Recorded: ${r.data.decision.replace(/_/g, " ")} from ${from}.` };
  });
}

/**
 * Move a filing requirement along its lifecycle: submit (with the submission
 * reference), confirm (with the authority's confirmation reference), or any
 * other allowed move (a rejection or withdrawal says why). Sent with the
 * row_version the page read, so a move on a filing someone changed meanwhile
 * is refused instead of applied to the wrong state.
 */
export async function moveFilingAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const obligationId = need(fd, "obligation_id", "The obligation");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    const filingId = need(fd, "filing_requirement_id", "The filing requirement");
    const target = need(fd, "target", "The new filing status");
    const version = Number(need(fd, "row_version", "The filing's version"));
    if (!Number.isInteger(version) || version < 1) throw new FormProblem("Reload the page: the filing's version is missing.");
    const text = opt(fd, "text");
    if ((target === "SUBMITTED" || target === "CONFIRMED" || target === "REJECTED" || target === "WITHDRAWN") && !text) {
      throw new FormProblem(
        target === "SUBMITTED" ? "Enter the submission reference the authority gave."
          : target === "CONFIRMED" ? "Enter the authority's confirmation reference."
          : "Say why the filing is " + (target === "REJECTED" ? "rejected." : "withdrawn."),
      );
    }
    const r = await O.moveFiling({ obligationId, filingId, target, version, text, identity: { ...identity, legalEntityId: entity } });
    if (!r.ok && (r.error.status === 412 || r.error.message.includes("version_mismatch"))) {
      return { status: "refused", message: "Someone moved this filing since you opened the page, so nothing was changed. Reload and make the move again." };
    }
    if (!r.ok) return fail(r.error, "obligations-svc did not move the filing");
    const f = r.data;
    const what = `${f.filing_type.replace(/_/g, " ")} · ${f.filing_authority} · ${f.submission_channel}`;
    return { status: "done", obligationId, message: `${what} is now ${f.filing_status.replace(/_/g, " ")}.` };
  });
}

// ── Deadline clocks ──────────────────────────────────────────────────────────

/** Evidence references, one per line: TYPE:reference[:subtype] (obligations-svc's format). */
function evidenceRefs(fd: FormData, required: boolean): string[] {
  const refs = (opt(fd, "evidence_refs") ?? "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (required && refs.length === 0) throw new FormProblem("Give at least one evidence reference.");
  const bad = refs.find((r) => !/^[^:\s]+:[^:\s][^\s]*$/.test(r));
  if (bad) throw new FormProblem(`"${bad}" is not an evidence reference: write TYPE:reference, e.g. FILING_RECEIPT:MTD-2026-Q4-001.`);
  return refs;
}

function clockVersion(fd: FormData): number {
  const v = Number(need(fd, "row_version", "The clock's version"));
  if (!Number.isInteger(v) || v < 1) throw new FormProblem("Reload the page: the clock's version is missing.");
  return v;
}

/**
 * The subject fingerprint obligations-svc binds a waiver or not-applicable
 * approval to (domain.AuthoritySubjectFingerprint): sha256 of the JSON of
 * {clock_id, action, reason_code, evidence_refs sorted}, written as Go's
 * encoding/json writes it (fields in that order; <, >, & and U+2028/9
 * escaped; no evidence is null). An approval for another reason or other
 * evidence does not match and is refused.
 */
function authorityFingerprint(clockId: string, action: string, reasonCode: string, refs: string[]): string {
  const json = JSON.stringify({ clock_id: clockId, action, reason_code: reasonCode, evidence_refs: refs.length ? [...refs].sort() : null }).replace(
    /[<>&\u2028\u2029]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  );
  return "sha256:" + createHash("sha256").update(json, "utf8").digest("hex");
}

function explainClock(e: ApiError, what: string): CommandState {
  const m = e.message;
  if (e.status === 412 || m.includes("version_mismatch")) return { status: "refused", message: "Someone changed this clock since you opened the page, so nothing was changed. Reload and try again." };
  if (m.includes("approval_required")) {
    const own = m.includes("approved their own request");
    const fingerprint = m.includes("fingerprint");
    return {
      status: "refused",
      message: own
        ? "You approved this request yourself, so it cannot be used: someone else must approve it."
        : fingerprint
          ? "The approval does not cover this: the reason code or the evidence differs from what was approved. Enter exactly the reason code and evidence the approval was asked for."
          : "The chosen workflow is not an approval of this clock's request, or nobody has approved it yet.",
    };
  }
  if (m.includes("evidence_missing")) return { status: "refused", message: `evidence-requirements-svc found the evidence insufficient, so the clock was not fulfilled. (${m})` };
  if (m.includes("evidence_requirements_unavailable") || m.includes("evidence-requirements-svc unavailable")) return { status: "error", message: "evidence-requirements-svc could not check the evidence, so the clock was not fulfilled (fail closed). Try again shortly." };
  if (m.includes("workflow_unavailable")) return { status: "error", message: "workflow-svc could not confirm the approval, so nothing was changed (fail closed). Try again shortly." };
  if (m.includes("no_running_clock")) return { status: "refused", message: "The obligation has no running deadline clock to fulfil." };
  if (m.includes("computed_state")) return { status: "refused", message: "Due soon, due and overdue are computed from the clock's times; they cannot be set." };
  return fail(e, what);
}

/** The escalation policy a new clock follows, when one was picked. */
function policyOf(fd: FormData): { escalation_policy_id?: string } {
  const id = opt(fd, "escalation_policy_id");
  if (id && !UUID.test(id)) throw new FormProblem("Pick an escalation policy from the list.");
  return id ? { escalation_policy_id: id } : {};
}

/** Start a deadline clock: jurisdiction-rules-svc calculates its due instant from the rule and the facts. */
export async function startClockAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const obligationId = need(fd, "obligation_id", "The obligation");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    const periodEnd = opt(fd, "period_end");
    const eventDate = opt(fd, "event_date");
    if (!periodEnd && !eventDate) throw new FormProblem("Give the period end or the event date the rule counts from.");
    const dueSoon = opt(fd, "due_soon_days");
    const r = await O.startClock({
      obligationId,
      identity: { ...identity, legalEntityId: entity },
      idempotencyKey: opt(fd, "draft_key") ?? crypto.randomUUID(),
      body: {
        clock_class: need(fd, "clock_class", "The clock class"),
        jurisdiction_code: need(fd, "jurisdiction_code", "The jurisdiction code"),
        rule_obligation_code: need(fd, "rule_obligation_code", "The rule's obligation code"),
        facts: { ...(periodEnd ? { period_end: periodEnd } : {}), ...(eventDate ? { event_date: eventDate } : {}) },
        trigger: {
          event_id: crypto.randomUUID(),
          event_type: need(fd, "event_type", "What happened (event type)"),
          event_time: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
          source_object_type: need(fd, "source_object_type", "The source record type"),
          source_object_id: need(fd, "source_object_id", "The source record id"),
        },
        ...(fd.get("planned") === "on" ? { planned: true } : {}),
        ...(dueSoon ? { due_soon_days: Number(dueSoon) } : {}),
        ...policyOf(fd),
      },
    });
    if (!r.ok) return explainClock(r.error, "obligations-svc did not start the clock");
    const c = r.data;
    return { status: r.status === 200 ? "unchanged" : "done", obligationId, message: `${r.status === 200 ? "This clock was already started" : "Clock started"}: ${c.clock_class.replace(/_/g, " ")}, due ${c.local_due_date ?? c.due_at} (${c.timezone ?? "UTC"}), ${c.clock_state.replace(/_/g, " ")}.` };
  });
}

/** Activate a PLANNED clock, fulfil it with evidence, or recalculate it with a reason. */
export async function clockCommandAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const obligationId = need(fd, "obligation_id", "The obligation");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    const clockId = need(fd, "clock_id", "The clock");
    const command = need(fd, "command", "The command");
    const version = clockVersion(fd);
    if (command === "recalculate") {
      const rc = await O.recalculateClock({
        obligationId, clockId, version,
        reasonCode: need(fd, "reason_code", "The reason code"),
        reasonText: opt(fd, "reason_text"),
        identity: { ...identity, legalEntityId: entity },
        idempotencyKey: opt(fd, "draft_key") ?? crypto.randomUUID(),
      });
      if (!rc.ok) return explainClock(rc.error, "obligations-svc did not recalculate the clock");
      const { superseded, clock, successor } = rc.data;
      if (superseded) {
        return { status: "done", obligationId, message: `Recalculated: the due date moved, so this clock is superseded by a new one due ${successor?.local_due_date ?? successor?.due_at ?? "(see the new clock)"}.` };
      }
      return { status: "unchanged", obligationId, message: `Recalculated: the rule and calendar give the same due date (${clock.local_due_date ?? clock.due_at}), so the clock is unchanged.` };
    }
    let body: Record<string, unknown> = {};
    if (command === "satisfy") {
      const confirmation = opt(fd, "domain_confirmation_ref");
      body = { evidence_refs: evidenceRefs(fd, true), ...(confirmation ? { domain_confirmation_ref: confirmation } : {}) };
    } else if (command !== "activate") {
      throw new FormProblem("Unknown clock command.");
    }
    const r = await O.clockCommand({
      obligationId, clockId, command: command as "activate" | "satisfy", version, body,
      identity: { ...identity, legalEntityId: entity }, idempotencyKey: opt(fd, "draft_key") ?? crypto.randomUUID(),
    });
    if (!r.ok) return explainClock(r.error, `obligations-svc did not ${command} the clock`);
    return { status: "done", obligationId, message: `The clock is now ${r.data.clock_state.replace(/_/g, " ")}.` };
  });
}

/**
 * Step 1 of a waiver or not-applicable call: open an approval workflow for a
 * second person, bound to this clock, reason code and evidence.
 */
export async function requestClockApprovalAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const obligationId = need(fd, "obligation_id", "The obligation");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    const clockId = need(fd, "clock_id", "The clock");
    const kind = need(fd, "kind", "The kind of approval");
    const approver = need(fd, "approver", "The approver");
    if (approver === identity.principalId) throw new FormProblem("Choose someone else: the person asking cannot approve their own waiver.");
    const reasonCode = need(fd, "reason_code", "The reason code");
    const refs = evidenceRefs(fd, true);
    const action = kind === "not-applicable" ? "NOT_APPLICABLE" : "WAIVE";
    const r = await createWorkflow({
      identity,
      legalEntityId: entity,
      workflowType: kind === "not-applicable" ? "OBLIGATION_NOT_APPLICABLE" : "OBLIGATION_WAIVER",
      subjectType: "OBLIGATION_CLOCK",
      subjectId: clockId,
      subjectFingerprint: authorityFingerprint(clockId, action, reasonCode, refs),
      stages: [{ stage_type: "SINGLE", approver_principal_id: approver }],
      idempotencyKey: opt(fd, "draft_key") ?? crypto.randomUUID(),
    });
    if (!r.ok) return fail(r.error, "workflow-svc did not open the approval");
    return {
      status: "done",
      obligationId,
      message: `Approval requested (workflow ${r.data.workflow_instance_id.slice(0, 8)}…). Once it is approved, apply it below with the same reason code ${reasonCode} and the same evidence.`,
    };
  });
}

/** Step 2: apply an approved waiver or not-applicable decision to the clock. */
export async function applyClockAuthorityAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const obligationId = need(fd, "obligation_id", "The obligation");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    const clockId = need(fd, "clock_id", "The clock");
    const kind = need(fd, "kind", "The command");
    const version = clockVersion(fd);
    const text = opt(fd, "reason_text");
    const decision = opt(fd, "applicability_decision_id");
    if (kind === "not-applicable" && !decision) throw new FormProblem("Choose the NOT APPLICABLE applicability decision this rests on.");
    const r = await O.clockCommand({
      obligationId, clockId, command: kind === "not-applicable" ? "not-applicable" : "waive", version,
      body: {
        reason_code: need(fd, "reason_code", "The reason code"),
        ...(text ? { reason_text: text } : {}),
        evidence_refs: evidenceRefs(fd, true),
        approval_reference: need(fd, "approval_reference", "The approved workflow"),
        ...(decision ? { applicability_decision_id: decision } : {}),
      },
      identity: { ...identity, legalEntityId: entity },
      idempotencyKey: opt(fd, "draft_key") ?? crypto.randomUUID(),
    });
    if (!r.ok) return explainClock(r.error, `obligations-svc did not ${kind === "not-applicable" ? "mark the clock not applicable" : "waive the clock"}`);
    return { status: "done", obligationId, message: `The clock is now ${r.data.clock_state.replace(/_/g, " ")}.` };
  });
}

/** Fulfil every running clock of the obligation with one set of evidence. */
export async function satisfyObligationAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const obligationId = need(fd, "obligation_id", "The obligation");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    const version = Number(need(fd, "version", "The obligation's version"));
    const r = await O.satisfyObligation({
      obligationId, version, evidenceRefs: evidenceRefs(fd, true), domainConfirmationRef: opt(fd, "domain_confirmation_ref"),
      identity: { ...identity, legalEntityId: entity }, idempotencyKey: opt(fd, "draft_key") ?? crypto.randomUUID(),
    });
    if (!r.ok) {
      if (r.error.status === 412 || r.error.message.includes("version_mismatch")) return { status: "refused", message: "Someone changed this obligation since you opened it, so nothing was fulfilled. Reload and try again." };
      return explainClock(r.error, "obligations-svc did not fulfil the obligation");
    }
    const n = r.data.clocks?.length ?? 0;
    return { status: "done", obligationId, message: `Fulfilled ${n} running ${n === 1 ? "clock" : "clocks"} of the obligation with this evidence.` };
  });
}

/** Link a workflow instance to the obligation, or remove the link. */
export async function workflowLinkAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const obligationId = need(fd, "obligation_id", "The obligation");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    const caller = { ...identity, legalEntityId: entity };
    if (fd.get("op") === "unlink") {
      const r = await O.unlinkObligationWorkflow({ obligationId, identity: caller });
      if (!r.ok) return fail(r.error, "obligations-svc did not remove the link");
      return { status: "done", obligationId, message: "The workflow link is removed." };
    }
    const workflowId = need(fd, "workflow_id", "The workflow id");
    if (!UUID.test(workflowId)) throw new FormProblem("A workflow id is a UUID, e.g. as shown on Workflows & Approvals.");
    const r = await O.linkObligationWorkflow({ obligationId, workflowId, identity: caller });
    if (!r.ok) return fail(r.error, "obligations-svc did not link the workflow");
    return { status: "done", obligationId, message: `Linked to workflow ${workflowId.slice(0, 8)}….` };
  });
}

/** Raise an obligation from a catalogue definition and start its clock in one step. */
export async function evaluateAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const entity = need(fd, "legal_entity_id", "The legal entity");
    if (!UUID.test(entity)) throw new FormProblem("Pick a legal entity from the list.");
    const periodEnd = opt(fd, "period_end");
    const eventDate = opt(fd, "event_date");
    if (!periodEnd && !eventDate) throw new FormProblem("Give the period end or the event date the rule counts from.");
    const clockClass = need(fd, "clock_class", "The clock class");
    const owner = opt(fd, "owner_principal_id");
    const r = await O.evaluateObligation({
      identity: { ...identity, legalEntityId: entity },
      idempotencyKey: opt(fd, "draft_key") ?? crypto.randomUUID(),
      obligation: {
        legal_entity_id: entity,
        obligation_code: need(fd, "obligation_code", "The obligation id"),
        obligation_definition_id: need(fd, "obligation_definition_id", "The catalogue definition"),
        lifecycle_model: "EXTENDED",
        clock_class: clockClass,
        title: opt(fd, "title"),
        ...(owner ? { owner_principal_id: owner } : {}),
      },
      clock: {
        clock_class: clockClass,
        jurisdiction_code: need(fd, "jurisdiction_code", "The jurisdiction code"),
        rule_obligation_code: need(fd, "rule_obligation_code", "The rule's obligation code"),
        facts: { ...(periodEnd ? { period_end: periodEnd } : {}), ...(eventDate ? { event_date: eventDate } : {}) },
        trigger: {
          event_id: crypto.randomUUID(),
          event_type: need(fd, "event_type", "What happened (event type)"),
          event_time: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
          source_object_type: need(fd, "source_object_type", "The source record type"),
          source_object_id: need(fd, "source_object_id", "The source record id"),
        },
        ...policyOf(fd),
      },
    });
    if (!r.ok) return explainClock(r.error, "obligations-svc did not evaluate the obligation");
    const o = r.data.obligation;
    const c = r.data.clock;
    return {
      status: r.status === 200 ? "unchanged" : "done",
      obligationId: o?.obligation_id,
      message: `${o?.obligation_code ?? "The obligation"} is raised from the catalogue${c ? `, clock due ${c.local_due_date ?? c.due_at} (${c.timezone ?? "UTC"})` : ""}.`,
    };
  });
}
