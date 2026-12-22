"use server";

// Server Actions of the Obligations console. Each is one governed write to the
// service that owns the record, as the signed-in person, and reports what the
// service answered — a refusal is the system working and reads as one.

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
