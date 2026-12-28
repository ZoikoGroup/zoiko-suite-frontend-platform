// workflow-svc (:8090) — the work queue, operator repair and emergency approval.
//
// Work items (WFC-02) are the tasks a workflow or case leaves for a person or a
// queue: claimed, released, completed. WORK_ITEM_READ / _MANAGE / _COMPLETE at
// the platform scope.
//
// Operator actions (WF-S24, routed 28 Dec 2026) repair a stuck workflow from a
// fixed catalogue. Low-risk kinds run when asked; high-risk kinds wait for a
// second person, and workflow-svc (and its database) refuse the requester as
// that person. Everything an action changes goes through the workflow's own
// transition, so it is in the trail and the governance log like any decision.
//
// Emergency approval (WF-S25) decides the current stage under a live
// break-glass session (opened on the Authorization console). authorization-svc
// must grant WORKFLOW_APPROVE through that session; the workflow's definition
// must allow the bypassed condition; a review task is filed that the approver
// cannot complete.

import { apiGet, apiPost, type ApiResult, type ApiWriteResult, type Identity } from "./client";
import { etagFor, type WorkflowInstance } from "./workflow";

const SERVICE = "workflow" as const;

type Caller = Identity & { principalId: string; tenantId: string };

function records<T>(data: unknown, what: string): ApiResult<{ records: T[]; nextCursor?: string }> {
  if (Array.isArray(data)) return { ok: true, data: { records: data as T[] } };
  const d = data as { records?: T[] | null; next_cursor?: string } | null;
  if (d && (Array.isArray(d.records) || d.records === null)) return { ok: true, data: { records: d.records ?? [], nextCursor: d.next_cursor || undefined } };
  return { ok: false, error: { kind: "malformed", message: `workflow-svc answered ${what} without a records list` } };
}

// ─── Work items ──────────────────────────────────────────────────────────────

export type WorkItemState = "UNASSIGNED" | "CLAIMED" | "COMPLETED" | "CANCELLED";

export type WorkItem = {
  work_item_id: string;
  tenant_id: string;
  legal_entity_id: string;
  case_id?: string | null;
  workflow_instance_id?: string | null;
  item_type: string;
  queue?: string | null;
  role?: string | null;
  assignee_principal_id?: string | null;
  state: WorkItemState | string;
  mandatory: boolean;
  completion_schema?: Record<string, unknown> | null;
  due_at?: string | null;
  created_at: string;
  updated_at: string;
  row_version: number;
};

export async function listWorkItems(
  identity: Identity,
  filters: { state?: string; assignee?: string; workflowInstanceId?: string; limit?: number } = {},
): Promise<ApiResult<{ records: WorkItem[]; nextCursor?: string }>> {
  const r = await apiGet<unknown>(SERVICE, "/v1/work-items", {
    identity,
    query: {
      state: filters.state,
      assignee_principal_id: filters.assignee,
      workflow_instance_id: filters.workflowInstanceId,
      limit: filters.limit ?? 200,
    },
  });
  return r.ok ? records<WorkItem>(r.data, "/v1/work-items") : r;
}

export type WorkItemCommand = "claim" | "release" | "complete";

export function runWorkItemCommand(input: {
  identity: Caller;
  workItemId: string;
  command: WorkItemCommand;
  completionData?: Record<string, unknown>;
  rowVersion?: number | string;
  idempotencyKey: string;
}): Promise<ApiWriteResult<WorkItem>> {
  const body =
    input.command === "claim"
      ? { assignee_principal_id: input.identity.principalId }
      : input.command === "complete"
        ? { completion_data: input.completionData ?? {} }
        : {};
  return apiPost<WorkItem>(SERVICE, `/v1/work-items/${encodeURIComponent(input.workItemId)}/${input.command}`, body, {
    identity: input.identity,
    idempotencyKey: input.idempotencyKey,
    ifMatch: etagFor(input.rowVersion),
  });
}

// ─── Operator actions ────────────────────────────────────────────────────────

export type OperatorActionKind =
  | "RETRY_TIMER"
  | "RECOMPUTE_NEXT_ACTION"
  | "FORCE_ESCALATE"
  | "FORCE_EXPIRE"
  | "REQUEUE_PARKED_EVENT"
  | "RELEASE_CLAIM";

export type OperatorActionStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXECUTED" | "EXPIRED";

export type OperatorAction = {
  operator_action_id: string;
  tenant_id: string;
  workflow_instance_id?: string | null;
  outbox_event_id?: string | null;
  kind: OperatorActionKind | string;
  status: OperatorActionStatus | string;
  reason: string;
  scope?: string | null;
  evidence_refs: string[];
  requested_by: string;
  requested_at: string;
  approved_by?: string | null;
  approved_at?: string | null;
  rejected_by?: string | null;
  rejected_at?: string | null;
  rejection_reason?: string | null;
  executed_at?: string | null;
  execution_result?: string | null;
  requires_approval: boolean;
  row_version: number;
};

/** The catalogue, in words. `highRisk` kinds wait for a second person. */
export const OPERATOR_KINDS: { kind: OperatorActionKind; label: string; help: string; highRisk: boolean; target: "workflow" | "event" }[] = [
  { kind: "RETRY_TIMER", label: "Re-run the timer", help: "The next sweep re-checks deadlines, expiry and escalation now.", highRisk: false, target: "workflow" },
  { kind: "RECOMPUTE_NEXT_ACTION", label: "Recompute the next action", help: "Sets the next action from the current stage's deadline.", highRisk: false, target: "workflow" },
  { kind: "FORCE_ESCALATE", label: "Force escalation", help: "Escalates the workflow now. Needs a second person.", highRisk: true, target: "workflow" },
  { kind: "FORCE_EXPIRE", label: "Force expiry", help: "Ends the workflow as expired; it must be started again. Needs a second person.", highRisk: true, target: "workflow" },
  { kind: "RELEASE_CLAIM", label: "Release claimed tasks", help: "Returns the workflow's claimed tasks to their queue. Needs a second person.", highRisk: true, target: "workflow" },
  { kind: "REQUEUE_PARKED_EVENT", label: "Re-send a parked event", help: "Delivery of this event gave up; the relay tries again.", highRisk: false, target: "event" },
];

export function operatorKindLabel(kind: string): string {
  return OPERATOR_KINDS.find((k) => k.kind === kind)?.label ?? kind;
}

export async function listOperatorActions(
  identity: Identity,
  filters: { status?: string; workflowInstanceId?: string; limit?: number } = {},
): Promise<ApiResult<{ records: OperatorAction[]; nextCursor?: string }>> {
  const r = await apiGet<unknown>(SERVICE, "/v1/operator-actions", {
    identity,
    query: { status: filters.status, workflow_instance_id: filters.workflowInstanceId, limit: filters.limit ?? 100 },
  });
  return r.ok ? records<OperatorAction>(r.data, "/v1/operator-actions") : r;
}

export function requestOperatorAction(input: {
  identity: Caller;
  kind: OperatorActionKind;
  workflowInstanceId?: string;
  outboxEventId?: string;
  reason: string;
  idempotencyKey: string;
}): Promise<ApiWriteResult<OperatorAction>> {
  return apiPost<OperatorAction>(
    SERVICE,
    "/v1/operator-actions",
    {
      kind: input.kind,
      reason: input.reason,
      ...(input.workflowInstanceId ? { workflow_instance_id: input.workflowInstanceId } : {}),
      ...(input.outboxEventId ? { outbox_event_id: input.outboxEventId } : {}),
    },
    { identity: input.identity, idempotencyKey: input.idempotencyKey },
  );
}

export function decideOperatorAction(input: {
  identity: Caller;
  operatorActionId: string;
  decision: "approve" | "reject";
  reason?: string;
  rowVersion?: number | string;
  idempotencyKey: string;
}): Promise<ApiWriteResult<OperatorAction>> {
  return apiPost<OperatorAction>(
    SERVICE,
    `/v1/operator-actions/${encodeURIComponent(input.operatorActionId)}/${input.decision}`,
    input.decision === "reject" ? { reason: input.reason ?? "" } : undefined,
    { identity: input.identity, idempotencyKey: input.idempotencyKey, ifMatch: etagFor(input.rowVersion) },
  );
}

export type ParkedOutboxEvent = {
  outbox_event_id: string;
  destination: string;
  aggregate_type: string;
  aggregate_id: string;
  event_type: string;
  legal_entity_id?: string | null;
  publish_attempts: number;
  last_error?: string | null;
  created_at: string;
};

export async function listParkedOutboxEvents(identity: Identity): Promise<ApiResult<ParkedOutboxEvent[]>> {
  const r = await apiGet<unknown>(SERVICE, "/v1/outbox/parked", { identity, query: { limit: 100 } });
  if (!r.ok) return r;
  const list = records<ParkedOutboxEvent>(r.data, "/v1/outbox/parked");
  return list.ok ? { ok: true, data: list.data.records } : list;
}

// ─── Emergency approval ──────────────────────────────────────────────────────

export type EmergencyCondition = "QUORUM" | "TIMING";

export type EmergencyApproval = {
  emergency_approval_id: string;
  workflow_instance_id: string;
  stage_order?: number | null;
  review_cycle?: number | null;
  break_glass_session_id: string;
  reason_code: string;
  incident_ref?: string | null;
  conditions: EmergencyCondition[];
  approved_by: string;
  approved_at: string;
  review_work_item_id?: string | null;
};

export function emergencyApprove(input: {
  identity: Caller;
  workflowInstanceId: string;
  breakGlassSessionId: string;
  reasonCode: string;
  rationale: string;
  conditions: EmergencyCondition[];
  incidentRef?: string;
  rowVersion?: number | string;
  idempotencyKey: string;
}): Promise<ApiWriteResult<{ emergency_approval: EmergencyApproval; workflow_instance: WorkflowInstance; decision_id?: string }>> {
  return apiPost(
    SERVICE,
    `/v1/workflows/${encodeURIComponent(input.workflowInstanceId)}/emergency-approve`,
    {
      break_glass_session_id: input.breakGlassSessionId,
      reason_code: input.reasonCode,
      rationale: input.rationale,
      conditions: input.conditions,
      ...(input.incidentRef ? { incident_ref: input.incidentRef } : {}),
    },
    { identity: input.identity, idempotencyKey: input.idempotencyKey, ifMatch: etagFor(input.rowVersion) },
  );
}

export async function listEmergencyApprovals(
  identity: Identity,
  filters: { workflowInstanceId?: string } = {},
): Promise<ApiResult<EmergencyApproval[]>> {
  const r = await apiGet<unknown>(SERVICE, "/v1/emergency-approvals", {
    identity,
    query: { workflow_instance_id: filters.workflowInstanceId, limit: 100 },
  });
  if (!r.ok) return r;
  const list = records<EmergencyApproval>(r.data, "/v1/emergency-approvals");
  return list.ok ? { ok: true, data: list.data.records } : list;
}

const ERRORS: [string, string][] = [
  ["requester_cannot_approve", "You asked for this repair, so someone else must approve it. Four eyes hold whatever grants you have."],
  ["operator_action_not_pending", "This repair is no longer waiting for a decision. Reload to see where it stands."],
  ["outbox_event_not_parked", "That event is not parked (it was delivered, or re-sent already)."],
  ["reason_required", "Give a reason. It is recorded with the repair."],
  ["break_glass_session_required", "An emergency approval needs a live, approved break-glass session that covers WORKFLOW_APPROVE. Open one on Authorization → Break-glass, then use its ID here."],
  ["emergency_not_allowed", "Not allowed: the workflow's route does not permit an emergency for this, or there is nothing to bypass (the stage is not overdue, escalated or a quorum). Decide it the normal way."],
  ["actor_cannot_complete_review", "You made the emergency approval this review checks, so someone else must complete it."],
  ["conditions_required", "Say what the emergency bypasses: the quorum, the timing, or both."],
  ["work_item_not_found", "That task no longer exists in your tenant."],
  ["completion_incomplete", "The task's completion form asks for more: fill in every required field (the message names them)."],
  ["not_work_item_assignee", "Someone else has claimed this task, so only they can complete it. Ask them to release it if it should be yours."],
  ["work_item_not_bulk_safe", "This task is not marked bulk-safe, so it has to be completed on its own."],
  ["precondition_failed", "The task changed since you loaded the page (someone claimed or released it). Reload and try again."],
  ["invalid_transition", "That is not possible in the task's or workflow's current state. Reload to see where it stands."],
];

export function explainOpsError(message: string): string {
  for (const [code, text] of ERRORS) if (message.includes(code)) return text;
  return message;
}
