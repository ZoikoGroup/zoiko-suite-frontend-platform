// Client for workforce-console-svc: the HR & Workforce action register
// (ZS-PP-HR-020-R V2.0 section 08). Field names are the Go service's own
// (internal/domain/types.go): read there, not guessed.
import { apiGet, apiPost, type ApiResult } from "./client";
import type { Identity } from "./envelope";

export type WorkforceState =
  | "OPEN"
  | "IN_PROGRESS"
  | "WAITING_REVIEW"
  | "BLOCKED"
  | "COMPLETED"
  | "CANCELLED";

export type WorkforceActionType =
  "ONBOARDING" | "LEAVE" | "ELIGIBILITY" | "HR_CASE" | "LIFECYCLE";

export type WorkforceAction = {
  action_id: string;
  legal_entity_id: string;
  action_type: WorkforceActionType;
  source_service: string;
  source_ref: string;
  employee_id?: string;
  title: string;
  owner_role: string;
  assigned_to?: string;
  due_at?: string;
  timezone: string;
  action_state: WorkforceState;
  privacy_class: "INTERNAL" | "RESTRICTED" | "PRIVILEGED";
  evidence_refs: string[];
  submitted_by?: string;
  row_version: number;
  created_at: string;
  updated_at: string;
  /** Derived by the service from due_at, the action's own zone and its state. */
  overdue: boolean;
  /** True when privileged fields were withheld from this caller. */
  redacted?: boolean;
};

export type WorkforceReceipt = {
  seq: number;
  receipt_id: string;
  action_id: string;
  kind: "REGISTERED" | "ASSIGNED" | "TRANSITION";
  from_state?: WorkforceState;
  to_state: WorkforceState;
  actor_id: string;
  reason?: string;
  evidence_ref?: string;
  policy_version: string;
  resulting_version: number;
  occurred_at: string;
  redacted?: boolean;
};

export type WorkforcePermitted = {
  next_state: WorkforceState;
  required_action: string;
  authorized: boolean;
};

export type WorkforceDetail = {
  action: WorkforceAction;
  permitted_actions: WorkforcePermitted[];
  audit_excerpt: WorkforceReceipt[];
  note: string;
};

export type WorkforceCommandResult = {
  action: WorkforceAction;
  receipt: WorkforceReceipt;
  replayed: boolean;
};

type ListResponse = {
  items?: WorkforceAction[];
  next_cursor?: string;
  total?: number;
};

/** Most pages one console load will follow. The page says when it stopped early. */
const MAX_PAGES = 8;

export type WorkforceRegisterRead = {
  items: WorkforceAction[];
  total: number;
  /** True when more rows exist than were loaded. */
  truncated: boolean;
};

/**
 * Read the register for one entity, following the service's keyset cursor.
 * The service pages server-side; this loads at most MAX_PAGES pages so the
 * console cannot be made to pull an unbounded register in one render.
 */
export async function listWorkforceActions(
  entityId: string,
  identity?: Identity,
  filter: {
    type?: string;
    state?: string;
    dueWindow?: string;
    owner?: string;
  } = {},
): Promise<ApiResult<WorkforceRegisterRead>> {
  const items: WorkforceAction[] = [];
  let cursor: string | undefined;
  let total = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await apiGet<ListResponse>(
      "workforceConsole",
      "/v1/workforce/actions",
      {
        identity,
        query: {
          entity_id: entityId,
          type: filter.type,
          state: filter.state,
          due_window: filter.dueWindow,
          owner: filter.owner,
          limit: 100,
          cursor,
        },
      },
    );
    if (!res.ok) return res;
    items.push(...(res.data.items ?? []));
    total = res.data.total ?? items.length;
    cursor = res.data.next_cursor || undefined;
    if (!cursor) break;
  }
  return { ok: true, data: { items, total, truncated: items.length < total } };
}

export async function getWorkforceAction(
  id: string,
  identity?: Identity,
): Promise<ApiResult<WorkforceDetail>> {
  return apiGet<WorkforceDetail>(
    "workforceConsole",
    `/v1/workforce/actions/${encodeURIComponent(id)}`,
    { identity },
  );
}

export async function listWorkforceAudit(
  id: string,
  identity?: Identity,
): Promise<ApiResult<WorkforceReceipt[]>> {
  const out: WorkforceReceipt[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await apiGet<{
      items?: WorkforceReceipt[];
      next_cursor?: string;
    }>(
      "workforceConsole",
      `/v1/workforce/actions/${encodeURIComponent(id)}/audit`,
      { identity, query: { cursor, limit: 100 } },
    );
    if (!res.ok) return res;
    out.push(...(res.data.items ?? []));
    cursor = res.data.next_cursor || undefined;
    if (!cursor) break;
  }
  return { ok: true, data: out };
}

export type RegisterWorkforceActionBody = {
  legal_entity_id: string;
  action_type: WorkforceActionType;
  source_service: string;
  source_ref: string;
  employee_id?: string;
  title: string;
  owner_role: string;
  assigned_to?: string;
  due_at?: string;
  timezone?: string;
  privacy_class?: "INTERNAL" | "RESTRICTED" | "PRIVILEGED";
};

/**
 * Register a source record in the action register. Idempotent on
 * (action_type, source_ref): the key is derived from them, so a double click or
 * a retry resolves to the same entry instead of a second one.
 */
export async function registerWorkforceAction(
  body: RegisterWorkforceActionBody,
  identity?: Identity,
): Promise<ApiResult<WorkforceAction>> {
  const res = await apiPost<WorkforceAction>(
    "workforceConsole",
    "/v1/workforce/actions",
    body,
    {
      identity,
      idempotencyKey: `register:${body.action_type}:${body.source_ref}`,
      purposeContext: "workforce.action.register",
    },
  );
  return res.ok ? { ok: true, data: res.data } : res;
}

/** Move an action. `key` identifies THIS user decision so a retry is collapsed (AT-13). */
export async function transitionWorkforceAction(
  id: string,
  body: {
    expected_version: number;
    next_state: WorkforceState;
    reason?: string;
    evidence_ref?: string;
  },
  key: string,
  identity?: Identity,
): Promise<ApiResult<WorkforceCommandResult>> {
  const res = await apiPost<WorkforceCommandResult>(
    "workforceConsole",
    `/v1/workforce/actions/${encodeURIComponent(id)}/transition`,
    body,
    {
      identity,
      idempotencyKey: key,
      purposeContext: "workforce.action.transition",
    },
  );
  return res.ok ? { ok: true, data: res.data } : res;
}

export async function assignWorkforceAction(
  id: string,
  body: { expected_version: number; assigned_to: string; reason?: string },
  key: string,
  identity?: Identity,
): Promise<ApiResult<WorkforceCommandResult>> {
  const res = await apiPost<WorkforceCommandResult>(
    "workforceConsole",
    `/v1/workforce/actions/${encodeURIComponent(id)}/assign`,
    body,
    {
      identity,
      idempotencyKey: key,
      purposeContext: "workforce.action.assign",
    },
  );
  return res.ok ? { ok: true, data: res.data } : res;
}

export type WorkforceSummary = {
  as_of: string;
  entity_ids: string[];
  total: number;
  overdue: number;
  by_state: Record<string, number>;
  by_type: Record<string, number>;
  denominator_note: string;
};

export async function getWorkforceSummary(
  entityIds: string[],
  identity?: Identity,
): Promise<ApiResult<WorkforceSummary>> {
  return apiGet<WorkforceSummary>("workforceConsole", "/v1/workforce/summary", {
    identity,
    query: { entity_ids: entityIds.join(",") },
  });
}

// ─── Cross-domain handoff (spec J06, AT-14) ──────────────────────────────────
// A completed HR action is published to Payroll. HR completion and Payroll's
// acknowledgement are separate facts: the action stays COMPLETED and the handoff
// has its own state. Field names are the Go service's own
// (internal/domain/handoff.go).

export type WorkforceHandoffState = "PENDING" | "ACKNOWLEDGED" | "REJECTED";

export type WorkforceHandoff = {
  handoff_id: string;
  legal_entity_id: string;
  action_id: string;
  action_type: WorkforceActionType;
  employee_id?: string;
  destination: "PAYROLL";
  /** The receipt that recorded the HR decision being published. */
  source_event_id: string;
  action_version: number;
  handoff_state: WorkforceHandoffState;
  attempts: number;
  ack_ref?: string;
  /** A fixed code, never free text; present only on a rejection. */
  reason_code?: string;
  requested_by: string;
  acknowledged_by?: string;
  acknowledged_at?: string;
  privacy_class: "INTERNAL" | "RESTRICTED" | "PRIVILEGED";
  row_version: number;
  created_at: string;
  updated_at: string;
  redacted?: boolean;
};

export type WorkforceHandoffReceipt = {
  seq: number;
  receipt_id: string;
  handoff_id: string;
  kind: "REQUESTED" | "ACKNOWLEDGED" | "REJECTED" | "RETRIED";
  from_state?: WorkforceHandoffState;
  to_state: WorkforceHandoffState;
  actor_id: string;
  ack_ref?: string;
  reason_code?: string;
  policy_version: string;
  resulting_version: number;
  occurred_at: string;
};

export type WorkforceHandoffResult = {
  handoff: WorkforceHandoff;
  receipt: WorkforceHandoffReceipt;
  replayed: boolean;
};

export async function listWorkforceHandoffs(
  entityId: string,
  identity?: Identity,
  filter: { actionId?: string; state?: WorkforceHandoffState } = {},
): Promise<ApiResult<WorkforceHandoff[]>> {
  const res = await apiGet<{ items?: WorkforceHandoff[] }>(
    "workforceConsole",
    "/v1/workforce/handoffs",
    {
      identity,
      query: {
        entity_id: entityId,
        action_id: filter.actionId,
        state: filter.state,
        limit: 100,
      },
    },
  );
  if (!res.ok) return res;
  return { ok: true, data: res.data.items ?? [] };
}

export async function listWorkforceHandoffAudit(
  id: string,
  identity?: Identity,
): Promise<ApiResult<WorkforceHandoffReceipt[]>> {
  const out: WorkforceHandoffReceipt[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await apiGet<{
      items?: WorkforceHandoffReceipt[];
      next_cursor?: string;
    }>(
      "workforceConsole",
      `/v1/workforce/handoffs/${encodeURIComponent(id)}/audit`,
      { identity, query: { cursor, limit: 100 } },
    );
    if (!res.ok) return res;
    out.push(...(res.data.items ?? []));
    cursor = res.data.next_cursor || undefined;
    if (!cursor) break;
  }
  return { ok: true, data: out };
}

export async function createWorkforceHandoff(
  body: { action_id: string; destination: "PAYROLL"; version: number },
  key: string,
  identity?: Identity,
): Promise<ApiResult<WorkforceHandoffResult>> {
  return apiPost<WorkforceHandoffResult>(
    "workforceConsole",
    "/v1/workforce/handoffs",
    body,
    {
      identity,
      idempotencyKey: key,
      purposeContext: "workforce.handoff.request",
    },
  );
}

export async function retryWorkforceHandoff(
  id: string,
  body: { expected_version: number },
  key: string,
  identity?: Identity,
): Promise<ApiResult<WorkforceHandoffResult>> {
  return apiPost<WorkforceHandoffResult>(
    "workforceConsole",
    `/v1/workforce/handoffs/${encodeURIComponent(id)}/retry`,
    body,
    {
      identity,
      idempotencyKey: key,
      purposeContext: "workforce.handoff.retry",
    },
  );
}
