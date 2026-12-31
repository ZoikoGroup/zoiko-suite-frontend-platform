"use server";

// Server Actions for workflow-svc (:8090).
//
// Server Actions are reachable by direct POST, not only through this UI, so the
// session is verified inside every action. The session's signed envelope is
// forwarded (toIdentity) as well as the X-*-Id headers: workflow-svc verifies
// the envelope against identity-context-svc's JWKS and session status, and in
// require mode a header-only call is refused.
//
// Status mapping is the same everywhere below. 403 is a governance answer —
// the control said no — and reads as `refused`. 503 means a dependency the
// service checks before acting could not be reached, so it refused rather than
// guessed; that is an `error`, because nothing was decided.

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { SESSION_COOKIE, decodeSession, toIdentity, type SessionIdentity } from "@/lib/auth";
import type { LookupState } from "@/components/admin/shared";
import {
  createWorkflow,
  createWorkflowDefinition,
  decideWorkflow,
  describeWorkflowStatus,
  etagFor,
  explainWorkflowError,
  getApprovalEvidence,
  getWorkflow,
  runDefinitionCommand,
  runLifecycleCommand,
  verifyRelease,
  type DefinitionCommand,
  type LifecycleCommand,
  type ReleaseVerification,
  type StageInput,
  type WorkflowDefinition,
} from "@/lib/api/workflow";
import {
  OPERATOR_KINDS,
  decideOperatorAction,
  emergencyApprove,
  explainOpsError,
  requestOperatorAction,
  runWorkItemCommand,
  type EmergencyCondition,
  type OperatorActionKind,
  type WorkItemCommand,
} from "@/lib/api/workflow-ops";
import type {
  DecideWorkflowState,
  DefineWorkflowState,
  DefinitionCommandState,
  LifecycleState,
  ReleaseState,
  StartWorkflowState,
  WorkflowRecord,
} from "./state";

const EXPIRED = "Your session has expired — sign in again.";

async function requireIdentity(): Promise<SessionIdentity> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.email || !session.principalId || !session.tenantId) throw new Error("Unauthorized");
  return toIdentity(session);
}

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Read the stage builder's hidden field back into stages, checking what the
 * service would refuse anyway so the reader gets the reason before a round
 * trip. The service remains the authority — these only name a slip early.
 */
function parseStages(raw: string, initiator: string): { stages: StageInput[] } | { error: string } {
  if (!raw) return { stages: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: "The stage list could not be read. Reload the page and add the stages again." };
  }
  if (!Array.isArray(parsed)) return { error: "The stage list could not be read." };

  const stages: StageInput[] = [];
  for (const [i, entry] of parsed.entries()) {
    const n = i + 1;
    const s = entry as Partial<StageInput> & { quorum_approvers_text?: string };
    const type = s.stage_type ?? "SINGLE";
    const due = Number(s.due_at_hours);
    const dueAtHours = Number.isFinite(due) && due > 0 ? Math.floor(due) : undefined;

    if (type === "SINGLE") {
      const approver = (s.approver_principal_id ?? "").trim();
      if (!approver) return { error: `Stage ${n} needs an approver.` };
      if (approver === initiator) {
        return { error: `Stage ${n} names you as its approver. The initiator can never approve their own workflow.` };
      }
      stages.push({ stage_type: "SINGLE", approver_principal_id: approver, due_at_hours: dueAtHours });
    } else if (type === "QUORUM") {
      const pool = (s.quorum_approvers ?? []).map((p) => p.trim()).filter(Boolean);
      const needed = Number(s.required_approvals);
      if (pool.length === 0) return { error: `Stage ${n} is a quorum with nobody in its pool.` };
      if (new Set(pool).size !== pool.length) return { error: `Stage ${n} lists the same approver twice.` };
      if (pool.includes(initiator)) {
        return { error: `Stage ${n} includes you in its pool. The initiator can never approve their own workflow.` };
      }
      if (!Number.isInteger(needed) || needed < 1 || needed > pool.length) {
        return { error: `Stage ${n} needs between 1 and ${pool.length} approvals.` };
      }
      stages.push({ stage_type: "QUORUM", quorum_approvers: pool, required_approvals: needed, due_at_hours: dueAtHours });
    } else if (type === "ROLE") {
      const role = (s.approver_role ?? "").trim();
      if (!role) return { error: `Stage ${n} needs a role.` };
      stages.push({ stage_type: "ROLE", approver_role: role, due_at_hours: dueAtHours });
    } else {
      return { error: `Stage ${n} has an unknown type.` };
    }
  }

  const seen = new Map<string, number>();
  for (const [i, stage] of stages.entries()) {
    const people = stage.stage_type === "QUORUM" ? (stage.quorum_approvers ?? []) : stage.approver_principal_id ? [stage.approver_principal_id] : [];
    for (const p of people) {
      const first = seen.get(p);
      if (first !== undefined) {
        return { error: `The same approver appears in stages ${first} and ${i + 1}. Nobody decides two stages of one workflow.` };
      }
      seen.set(p, i + 1);
    }
  }
  return { stages };
}

function refusedOrError(status: number | undefined, message: string) {
  return status === 403 || status === 401
    ? { status: "refused" as const, message: explainWorkflowError(message) }
    : { status: "error" as const, message: explainWorkflowError(message) };
}

// ─── Look up one workflow ────────────────────────────────────────────────────

export async function lookupWorkflowAction(
  _prev: LookupState<WorkflowRecord>,
  formData: FormData,
): Promise<LookupState<WorkflowRecord>> {
  let identity: SessionIdentity;
  try {
    identity = await requireIdentity();
  } catch {
    return { status: "error", message: EXPIRED };
  }

  const id = text(formData, "workflow_instance_id");
  if (!UUID.test(id)) return { status: "error", message: "Enter a workflow ID (a UUID)." };

  const [workflow, trail] = await Promise.all([getWorkflow(id, identity), getApprovalEvidence(id, identity)]);
  if (!workflow.ok) {
    if (workflow.error.status === 404) {
      return {
        status: "missing",
        message:
          "No workflow with that ID is visible to you. The lookup is scoped to your tenant, so either it does not exist or it belongs to another tenant — from here the two are indistinguishable.",
      };
    }
    return { status: "error", message: explainWorkflowError(workflow.error.message) };
  }

  return {
    status: "found",
    message: "",
    record: {
      workflow: workflow.data,
      transitions: trail.ok ? trail.data : null,
      transitionsError: trail.ok ? undefined : explainWorkflowError(trail.error.message),
    },
  };
}

// ─── Start a workflow ────────────────────────────────────────────────────────

export async function startWorkflowAction(
  _prev: StartWorkflowState,
  formData: FormData,
): Promise<StartWorkflowState> {
  let identity: SessionIdentity;
  try {
    identity = await requireIdentity();
  } catch {
    return { status: "error", message: EXPIRED };
  }

  const workflowType = text(formData, "workflow_type").toUpperCase();
  const legalEntityId = text(formData, "legal_entity_id") || identity.legalEntityId;
  const subjectType = text(formData, "subject_type");
  const subjectId = text(formData, "subject_id");
  const escalationTarget = text(formData, "escalation_target");
  const definitionId = text(formData, "workflow_definition_id");
  const idempotencyKey = text(formData, "idempotency_key");
  const causationId = text(formData, "causation_id");

  if (!workflowType) return { status: "error", message: "A workflow type is required." };
  if (causationId && !/^[A-Za-z0-9._:-]{1,128}$/.test(causationId)) {
    return { status: "error", message: "The governance decision ID is at most 128 letters, digits, dots, dashes, underscores or colons." };
  }
  if (!UUID.test(legalEntityId)) return { status: "error", message: "The legal entity must be a UUID." };
  if (Boolean(subjectType) !== Boolean(subjectId)) {
    return { status: "error", message: "Give both the subject type and the subject ID, or neither." };
  }
  if (definitionId && !UUID.test(definitionId)) {
    return { status: "error", message: "The definition ID must be a UUID." };
  }
  if (escalationTarget && escalationTarget === identity.principalId) {
    return { status: "error", message: "The escalation target may not be the initiator." };
  }

  const parsed = parseStages(text(formData, "stages"), identity.principalId);
  if ("error" in parsed) return { status: "error", message: parsed.error };
  if (!definitionId && parsed.stages.length === 0) {
    return { status: "error", message: "Add at least one stage, or start from a definition." };
  }

  const result = await createWorkflow({
    identity,
    legalEntityId,
    workflowType,
    subjectType: subjectType || undefined,
    subjectId: subjectId || undefined,
    escalationTarget: escalationTarget || undefined,
    workflowDefinitionId: definitionId || undefined,
    stages: parsed.stages,
    idempotencyKey,
    causationId: causationId || undefined,
  });

  if (!result.ok) return refusedOrError(result.error.status, result.error.message);

  refresh();
  const wf = result.data;
  const stages = wf.stages?.length ?? 0;
  if (result.status === 200) {
    return {
      status: "replayed",
      workflow: wf,
      message: `This submission already started workflow ${wf.workflow_instance_id}, so nothing new was created.`,
    };
  }
  return {
    status: "started",
    workflow: wf,
    message: `Started ${wf.workflow_type} with ${stages} stage${stages === 1 ? "" : "s"}. It now waits on stage 1.`,
  };
}

// ─── Decide the current stage ────────────────────────────────────────────────

export async function decideWorkflowAction(
  _prev: DecideWorkflowState,
  formData: FormData,
): Promise<DecideWorkflowState> {
  let identity: SessionIdentity;
  try {
    identity = await requireIdentity();
  } catch {
    return { status: "error", message: EXPIRED };
  }

  const id = text(formData, "workflow_instance_id");
  const decision = text(formData, "decision");
  const rationale = text(formData, "rationale");
  const quorum = formData.get("quorum") === "on" || formData.get("quorum") === "true";
  const idempotencyKey = text(formData, "idempotency_key");
  // The version the decider was looking at: the decision is refused (412)
  // rather than applied if the workflow moved on since the page was read.
  const ifMatch = etagFor(text(formData, "row_version"));

  if (!UUID.test(id)) return { status: "error", message: "Enter the workflow ID (a UUID)." };
  if (decision !== "APPROVE" && decision !== "REJECT") return { status: "error", message: "Choose approve or reject." };
  if (decision === "REJECT" && !rationale) {
    return { status: "error", message: "A rejection needs a reason. It is recorded with the decision." };
  }
  if (rationale.length > 1000) return { status: "error", message: "Keep the comment to 1,000 characters." };

  const result = await decideWorkflow({
    identity,
    workflowInstanceId: id,
    decision,
    rationale: rationale || undefined,
    quorum,
    idempotencyKey: idempotencyKey || crypto.randomUUID(),
    ifMatch,
  });
  if (!result.ok) return refusedOrError(result.error.status, result.error.message);

  refresh();
  const wf = result.data;
  const now = describeWorkflowStatus(String(wf.workflow_status)).label;
  if (!wf.decision_id) {
    return {
      status: "replayed",
      workflow: wf,
      message: `This decision was already recorded, so nothing new was written. The workflow is: ${now}.`,
    };
  }
  return {
    status: "decided",
    workflow: wf,
    message: `${decision === "APPROVE" ? (quorum ? "Approval vote" : "Approval") : quorum ? "Rejection vote" : "Rejection"} recorded. The workflow is now: ${now}.`,
  };
}

// ─── Lifecycle commands ──────────────────────────────────────────────────────

const LIFECYCLE: Record<LifecycleCommand, string> = {
  escalate: "Escalated. The current stage stays decidable by its approver.",
  "escalate-to": "Escalated to the named owner, who may now decide the current stage.",
  cancel: "Cancelled. A cancelled workflow is finished and cannot be decided.",
  "request-changes": "Reopened for a new review cycle. The initiator is asked for changes.",
  invalidate: "Invalidated. The approval no longer covers its subject and cannot be released against.",
};

export async function lifecycleAction(_prev: LifecycleState, formData: FormData): Promise<LifecycleState> {
  let identity: SessionIdentity;
  try {
    identity = await requireIdentity();
  } catch {
    return { status: "error", message: EXPIRED };
  }

  const id = text(formData, "workflow_instance_id");
  const command = text(formData, "command") as LifecycleCommand;
  const escalationTarget = text(formData, "escalation_target");
  const reasonCode = text(formData, "reason_code");
  const narrative = text(formData, "narrative");
  // The row_version the operator read, sent as If-Match. Older forms named it
  // expected_version.
  const rowVersion = text(formData, "row_version") || text(formData, "expected_version");
  const idempotencyKey = text(formData, "idempotency_key");

  if (!UUID.test(id)) return { status: "error", message: "Enter the workflow ID (a UUID)." };
  if (!(command in LIFECYCLE)) return { status: "error", message: "Choose what to do." };
  if (command === "escalate-to") {
    if (!escalationTarget) return { status: "error", message: "Name who to escalate to." };
    if (escalationTarget === identity.principalId) return { status: "error", message: "You cannot escalate a workflow to yourself." };
    if (!reasonCode) return { status: "error", message: "Give a reason code for the escalation." };
  }
  if (command === "request-changes" && !narrative) {
    return { status: "error", message: "Say what needs to change. It is recorded and shown to the initiator." };
  }
  if (command === "invalidate") {
    if (!reasonCode) return { status: "error", message: "Choose a governed reason for the invalidation." };
    if (!/^\d+$/.test(rowVersion)) {
      return { status: "error", message: "Invalidating needs the version you last read. Reload the page and try again." };
    }
  }
  if (rowVersion && !/^\d+$/.test(rowVersion)) return { status: "error", message: "The version read with the page is not a number. Reload and try again." };

  const result = await runLifecycleCommand({
    identity,
    workflowInstanceId: id,
    command,
    escalationTarget: escalationTarget || undefined,
    reasonCode: reasonCode || undefined,
    narrative: narrative || undefined,
    rowVersion: rowVersion || undefined,
    idempotencyKey: idempotencyKey || crypto.randomUUID(),
  });
  if (!result.ok) return refusedOrError(result.error.status, result.error.message);

  refresh();
  return { status: "done", message: LIFECYCLE[command] };
}

// ─── Verify release ──────────────────────────────────────────────────────────

export async function verifyReleaseAction(_prev: ReleaseState, formData: FormData): Promise<ReleaseState> {
  let identity: SessionIdentity;
  try {
    identity = await requireIdentity();
  } catch {
    return { status: "error", message: EXPIRED };
  }

  const id = text(formData, "workflow_instance_id");
  const fingerprint = text(formData, "subject_fingerprint").toLowerCase();
  const version = text(formData, "subject_version");

  if (!UUID.test(id)) return { status: "error", message: "Enter the workflow ID (a UUID)." };
  if (!/^sha256:[0-9a-f]{64}$/.test(fingerprint)) {
    return { status: "error", message: "The fingerprint must be sha256: followed by 64 hex characters." };
  }
  if (version && !/^\d+$/.test(version)) return { status: "error", message: "The subject version must be a whole number." };

  const rowVersion = text(formData, "row_version");
  const result = await verifyRelease({
    identity,
    workflowInstanceId: id,
    currentSubjectFingerprint: fingerprint,
    expectedSubjectVersion: version ? Number(version) : undefined,
    rowVersion: /^\d+$/.test(rowVersion) ? rowVersion : undefined,
  });

  if (!result.ok) {
    // 409 with a body is the service answering "this approval does not cover
    // the subject as it is now". That is the rule doing its job, so it is read
    // as a result rather than reported as a failed request.
    const body = result.error.body as Partial<ReleaseVerification> | undefined;
    if (result.error.status === 409 && body && body.can_release === false) {
      return {
        status: "not-covered",
        result: body as ReleaseVerification,
        message: `Do not release. ${body.reason ?? "The approval does not cover the subject as it is now."}`,
      };
    }
    return refusedOrError(result.error.status, result.error.message);
  }

  return {
    status: result.data.can_release ? "covered" : "not-covered",
    result: result.data,
    message: result.data.can_release
      ? "The approval covers the subject as it is now. Release may proceed."
      : `Do not release. ${result.data.reason ?? ""}`.trim(),
  };
}

// ─── Definitions ─────────────────────────────────────────────────────────────

export async function defineWorkflowAction(
  _prev: DefineWorkflowState,
  formData: FormData,
): Promise<DefineWorkflowState> {
  let identity: SessionIdentity;
  try {
    identity = await requireIdentity();
  } catch {
    return { status: "error", message: EXPIRED };
  }

  const workflowType = text(formData, "workflow_type").toUpperCase();
  const version = Number(text(formData, "version"));
  const name = text(formData, "name");
  const description = text(formData, "description");

  if (!workflowType) return { status: "error", message: "A workflow type is required." };
  if (!Number.isInteger(version) || version < 1) return { status: "error", message: "The version must be a whole number of 1 or more." };

  // The initiator check does not apply to a definition — nobody has started it
  // yet — so the pool and duplicate checks run with no initiator.
  const parsed = parseStages(text(formData, "stages"), "");
  if ("error" in parsed) return { status: "error", message: parsed.error };
  if (parsed.stages.length === 0) return { status: "error", message: "A definition needs at least one stage." };
  if (formData.get("emergency_allowed") === "true" && formData.getAll("emergency_conditions").length === 0) {
    return { status: "error", message: "To allow emergency approval, tick what it may bypass: an overdue stage, a quorum, or both." };
  }

  const result = await createWorkflowDefinition({
    identity,
    workflowType,
    version,
    name: name || undefined,
    description: description || undefined,
    stages: parsed.stages,
    emergencyAllowed: formData.get("emergency_allowed") === "true",
    emergencyConditions: formData
      .getAll("emergency_conditions")
      .map(String)
      .filter((c): c is "QUORUM" | "TIMING" => c === "QUORUM" || c === "TIMING"),
  });
  if (!result.ok) return refusedOrError(result.error.status, result.error.message);

  // "Save & send for validation": the draft goes straight to
  // VALIDATION_PENDING, where someone other than the author approves it.
  if (text(formData, "then") === "validate" && result.data.status === "DRAFT") {
    const sent = await runDefinitionCommand({
      identity,
      workflowDefinitionId: result.data.workflow_definition_id,
      command: "validate",
      rowVersion: result.data.row_version,
    });
    refresh();
    if (!sent.ok) {
      return {
        status: "defined",
        definition: result.data,
        message: `Saved v${result.data.version} as a draft, but sending it for validation failed: ${explainWorkflowError(sent.error.message)}`,
      };
    }
    const after = "status" in sent.data && sent.data.status ? { ...result.data, ...(sent.data as WorkflowDefinition) } : result.data;
    return {
      status: "defined",
      definition: after,
      message: `Saved ${result.data.name || result.data.workflow_type} v${result.data.version} and sent it for validation. Someone other than you approves it next.`,
    };
  }

  refresh();
  return {
    status: "defined",
    definition: result.data,
    message:
      result.data.status === "DRAFT"
        ? `Saved ${result.data.name || result.data.workflow_type} v${result.data.version} as a draft. Validate it, have someone else approve it, then publish it.`
        : `Registered ${result.data.workflow_type} v${result.data.version}.`,
  };
}

// What each command did, in the reader's terms. Suspend and retire differ in
// the WFC-01 lifecycle: a suspended route can be activated again, a retired
// one cannot.
const DEFINITION_DONE: Record<DefinitionCommand, string> = {
  validate: "Sent for validation. Someone other than the author now approves the route.",
  approve: "Validation approved. Submit it for publication approval next.",
  reject: "Rejected. Nothing can start from it; register a corrected version.",
  "submit-approval": "Submitted for publication approval.",
  publish: "Published. New workflows of this type can start from it.",
  activate: "Activated. New workflows can start from this definition again.",
  suspend: "Suspended. Nothing new can start from it; workflows already running keep the route they started with.",
  retire: "Retired. Nothing new can start from it; workflows already running keep the route they started with.",
  supersede: "Superseded. This definition is now inactive and points at its replacement.",
};

export async function definitionCommandAction(
  _prev: DefinitionCommandState,
  formData: FormData,
): Promise<DefinitionCommandState> {
  let identity: SessionIdentity;
  try {
    identity = await requireIdentity();
  } catch {
    return { status: "error", message: EXPIRED };
  }

  const definitionId = text(formData, "workflow_definition_id");
  const command = text(formData, "command") as DefinitionCommand;
  const newDefinitionId = text(formData, "new_definition_id");
  const rowVersion = text(formData, "row_version");
  const reasonCode = text(formData, "reason_code");
  const narrative = text(formData, "narrative");
  const effectiveFrom = text(formData, "effective_from");

  if (!UUID.test(definitionId)) return { status: "error", message: "Choose a definition." };
  if (!(command in DEFINITION_DONE)) return { status: "error", message: "Choose what to do." };
  if (!/^\d+$/.test(rowVersion)) return { status: "error", message: "The version read with the page is missing. Reload the page and try again." };
  if (command === "supersede") {
    if (!UUID.test(newDefinitionId)) return { status: "error", message: "Choose the definition that replaces it." };
    if (newDefinitionId === definitionId) return { status: "error", message: "A definition cannot supersede itself." };
  }
  if ((command === "approve" || command === "reject") && !reasonCode) {
    return { status: "error", message: "Choose a reason. It is recorded with the decision." };
  }
  let effectiveIso: string | undefined;
  if (command === "publish" && effectiveFrom) {
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom) ? `${effectiveFrom}T00:00:00Z` : effectiveFrom);
    if (Number.isNaN(d.getTime())) return { status: "error", message: "The effective date could not be read." };
    effectiveIso = d.toISOString().replace(/\.\d{3}Z$/, "Z");
  }

  const result = await runDefinitionCommand({
    identity,
    workflowDefinitionId: definitionId,
    command,
    rowVersion,
    newDefinitionId: newDefinitionId || undefined,
    reasonCode: reasonCode || undefined,
    narrative: narrative || undefined,
    effectiveFrom: effectiveIso,
  });
  if (!result.ok) return refusedOrError(result.error.status, result.error.message);

  refresh();
  return { status: "done", message: DEFINITION_DONE[command] };
}

// ─── Work queue, operator repair, emergency approval (28 Dec 2026) ───────────

function opsRefusedOrError(status: number | undefined, message: string): LifecycleState {
  const text = explainOpsError(message);
  const explained = text === message ? explainWorkflowError(message) : text;
  return status === 403 || status === 401 ? { status: "refused", message: explained } : { status: "error", message: explained };
}

const WORK_ITEM_DONE: Record<WorkItemCommand, string> = {
  claim: "Claimed. The task is yours until you complete or release it.",
  release: "Released. The task is back in its queue for anyone to claim.",
  complete: "Completed. The task is closed and its outcome recorded.",
};

export async function workItemAction(_prev: LifecycleState, formData: FormData): Promise<LifecycleState> {
  let identity: SessionIdentity;
  try {
    identity = await requireIdentity();
  } catch {
    return { status: "error", message: EXPIRED };
  }
  const id = text(formData, "work_item_id");
  const command = text(formData, "command") as WorkItemCommand;
  if (!UUID.test(id)) return { status: "error", message: "The task ID is missing. Reload the page." };
  if (!(command in WORK_ITEM_DONE)) return { status: "error", message: "Choose what to do with the task." };

  let completionData: Record<string, unknown> | undefined;
  if (command === "complete") {
    const outcome = text(formData, "review_outcome");
    const notes = text(formData, "notes");
    if (!notes) return { status: "error", message: "Write what you found. It is recorded with the task." };
    if (notes.length > 2000) return { status: "error", message: "Keep the notes to 2,000 characters." };
    completionData = { notes, ...(outcome ? { review_outcome: outcome } : {}) };
  }
  const result = await runWorkItemCommand({
    identity,
    workItemId: id,
    command,
    completionData,
    rowVersion: text(formData, "row_version") || undefined,
    idempotencyKey: text(formData, "idempotency_key") || crypto.randomUUID(),
  });
  if (!result.ok) return opsRefusedOrError(result.error.status, result.error.message);
  refresh();
  return { status: "done", message: WORK_ITEM_DONE[command] };
}

export async function requestOperatorActionAction(_prev: LifecycleState, formData: FormData): Promise<LifecycleState> {
  let identity: SessionIdentity;
  try {
    identity = await requireIdentity();
  } catch {
    return { status: "error", message: EXPIRED };
  }
  const kind = text(formData, "kind") as OperatorActionKind;
  const meta = OPERATOR_KINDS.find((k) => k.kind === kind);
  if (!meta) return { status: "error", message: "Choose a repair from the list." };
  const target = text(formData, "target");
  const reason = text(formData, "reason");
  if (!UUID.test(target)) {
    return { status: "error", message: meta.target === "event" ? "Choose the parked event to re-send." : "Enter the workflow ID (a UUID)." };
  }
  if (!reason) return { status: "error", message: "Give a reason. It is recorded with the repair." };
  if (reason.length > 2000) return { status: "error", message: "Keep the reason to 2,000 characters." };

  const result = await requestOperatorAction({
    identity,
    kind,
    reason,
    ...(meta.target === "event" ? { outboxEventId: target } : { workflowInstanceId: target }),
    idempotencyKey: text(formData, "idempotency_key") || crypto.randomUUID(),
  });
  if (!result.ok) return opsRefusedOrError(result.error.status, result.error.message);
  refresh();
  const oa = result.data;
  if (result.status === 200) return { status: "done", message: "This repair was already asked for, so nothing new was written." };
  return {
    status: "done",
    message:
      oa.status === "PENDING"
        ? `${meta.label}: asked for. It runs once a second person approves it on this tab.`
        : `${meta.label}: done. ${oa.execution_result ?? ""}`.trim(),
  };
}

export async function decideOperatorActionAction(_prev: LifecycleState, formData: FormData): Promise<LifecycleState> {
  let identity: SessionIdentity;
  try {
    identity = await requireIdentity();
  } catch {
    return { status: "error", message: EXPIRED };
  }
  const id = text(formData, "operator_action_id");
  const decision = text(formData, "decision");
  const reason = text(formData, "reason");
  if (!UUID.test(id)) return { status: "error", message: "The repair ID is missing. Reload the page." };
  if (decision !== "approve" && decision !== "reject") return { status: "error", message: "Choose approve or reject." };
  if (decision === "reject" && !reason) return { status: "error", message: "Say why you turn it down. It is recorded." };

  const result = await decideOperatorAction({
    identity,
    operatorActionId: id,
    decision,
    reason: reason || undefined,
    rowVersion: text(formData, "row_version") || undefined,
    idempotencyKey: text(formData, "idempotency_key") || crypto.randomUUID(),
  });
  if (!result.ok) return opsRefusedOrError(result.error.status, result.error.message);
  refresh();
  return decision === "approve"
    ? { status: "done", message: `Approved and run. ${result.data.execution_result ?? ""}`.trim() }
    : { status: "done", message: "Turned down. Nothing was changed." };
}

export async function emergencyApproveAction(_prev: LifecycleState, formData: FormData): Promise<LifecycleState> {
  let identity: SessionIdentity;
  try {
    identity = await requireIdentity();
  } catch {
    return { status: "error", message: EXPIRED };
  }
  const id = text(formData, "workflow_instance_id");
  const session = text(formData, "break_glass_session_id");
  const reasonCode = text(formData, "reason_code");
  const rationale = text(formData, "rationale");
  const conditions = formData.getAll("conditions").map(String).filter((c): c is EmergencyCondition => c === "QUORUM" || c === "TIMING");
  if (!UUID.test(id)) return { status: "error", message: "The workflow ID is missing. Reload the page." };
  if (!UUID.test(session)) return { status: "error", message: "Paste the ID of your live break-glass session (a UUID)." };
  if (!reasonCode) return { status: "error", message: "Choose why this is an emergency." };
  if (!rationale) return { status: "error", message: "Explain the emergency. It is recorded and reviewed afterwards." };
  if (conditions.length === 0) return { status: "error", message: "Tick what the emergency bypasses." };

  const result = await emergencyApprove({
    identity,
    workflowInstanceId: id,
    breakGlassSessionId: session,
    reasonCode,
    rationale,
    conditions,
    incidentRef: text(formData, "incident_ref") || undefined,
    rowVersion: text(formData, "row_version") || undefined,
    idempotencyKey: text(formData, "idempotency_key") || crypto.randomUUID(),
  });
  if (!result.ok) return opsRefusedOrError(result.error.status, result.error.message);
  refresh();
  const now = describeWorkflowStatus(String(result.data.workflow_instance?.workflow_status ?? "")).label;
  return {
    status: "done",
    message: result.data.decision_id
      ? `Emergency approval recorded. The workflow is now: ${now}. A review task was filed on the Work Queue tab; someone other than you must complete it.`
      : "This emergency approval was already recorded, so nothing new was written.",
  };
}
