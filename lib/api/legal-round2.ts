// Server-side reads for the Round 2 Legal console screens. Routes and shapes are taken from the services' openapi.yaml
// (obligation-tracking-svc, board-resolutions-svc and the containment / outbox routes of the services that have them).
// Types are tolerant: every record keeps an index signature so an additive field never breaks a screen.

import { apiGet, type ApiResult, type Identity } from "./client";
import type { ServiceName } from "./config";

type Extra = { [k: string]: unknown };

export type ScopeItem = { issue: string; reason: string };

export type Dispute = Extra & {
  dispute_id: string;
  obligation_id: string;
  legal_entity_id: string;
  status: string;
  case_state?: string;
  reason: string;
  counterparty_position?: string;
  evidence_refs: string[];
  raised_by: string;
  raised_at: string;
  row_version: number;
  disputed_scope?: string;
  outcome_code?: string;
  resolution?: string;
  resolution_scope?: string;
  policy_version?: string;
  decision_date?: string;
  effective_date?: string;
  remedy_command_refs?: string[];
  resolution_evidence_refs?: string[];
  scope_items?: ScopeItem[];
  obligation_revision?: number;
  reconciliation_status?: string;
  decision_model?: number;
  resolved_by?: string;
  resolved_at?: string;
  withdrawn_by?: string;
  withdrawn_at?: string;
  withdrawal_reason?: string;
  escalation_reason?: string;
  legacy_origin?: boolean;
};

export type SuccessorDecision = Extra & {
  successor_version: number;
  supersedes_version: number;
  outcome_code: string;
  reason: string;
  resolution_scope?: string;
  scope_items?: ScopeItem[];
  evidence_refs?: string[];
  adjudicator_id?: string;
  policy_version?: string;
  decision_date?: string;
  effective_date?: string;
  remedy_command_refs?: string[];
  recorded_at?: string;
};

export type DisputeEvent = Extra & {
  seq: number;
  from_status?: string;
  to_status?: string;
  actor_id?: string;
  note?: string;
  evidence_refs?: string[];
  occurred_at?: string;
};

export type Reconciliation = Extra & {
  reconciliation_id: string;
  dispute_id: string;
  status: string;
  target_state?: string;
  outcome_code?: string;
  reason?: string;
  scope_items?: ScopeItem[];
  evidence_refs?: string[];
  policy_version?: string;
  decision_date?: string;
  effective_date?: string;
  remedy_command_refs?: string[];
  proposed_by?: string;
  proposed_at?: string;
  decided_by?: string;
  decided_at?: string;
  decision_note?: string;
};

export type DisputeDetail = Dispute & {
  history?: DisputeEvent[];
  successor_decisions?: SuccessorDecision[];
  quarantine_reconciliations?: Reconciliation[];
};

export type QuarantinedDispute = Extra & {
  dispute_id: string;
  obligation_id: string;
  status: string;
  outcome_code?: string;
  raised_by?: string;
  row_version: number;
  reconciliation_status: string;
  quarantine_reason?: string;
  quarantined_at?: string;
  reconciliations?: Reconciliation[];
};

export type QuarantinePage = { quarantined_disputes: QuarantinedDispute[]; count?: number; total?: number; limit?: number; offset?: number };

export type ContainmentSwitch = Extra & {
  switch_id: string;
  legal_entity_id: string;
  command_class: string;
  status: string;
  purpose?: string;
  requested_by?: string;
  approved_by?: string | null;
  expires_at?: string;
  overdue_review?: boolean;
  row_version?: number;
};

export type ProxyDelegation = Extra & {
  delegation_id: string;
  resolution_id: string;
  entitlement_id: string;
  proxy_party_id: string;
  instruction?: string;
  instrument_evidence_ref?: string;
  valid_from?: string;
  valid_to?: string | null;
  verification_status?: string;
  recorded_by?: string;
  verified_by?: string | null;
  revoked_at?: string | null;
  revoked_by?: string | null;
  revocation_reason?: string | null;
};

export type ParkedEvent = Extra & {
  outbox_event_id: string;
  event_type: string;
  aggregate_type?: string;
  publish_attempts?: number;
  last_error?: string | null;
  last_error_class?: string | null;
  quarantine_reason?: string;
  parked_at?: string | null;
  age_seconds?: number;
  requeues?: number;
};

export type Redrive = Extra & {
  redrive_id: string;
  mode?: string;
  status: string;
  requested_count?: number;
  direct_limit?: number;
  reason?: string;
  evidence_ref?: string | null;
  requested_by?: string;
  requested_at?: string;
  expires_at?: string;
  decided_by?: string | null;
  decided_at?: string | null;
  decision_note?: string | null;
  requeued_count?: number | null;
  skipped_count?: number | null;
};

const OT: ServiceName = "obligationTracking";

export const listDisputes = (id: Identity, obligationId: string): Promise<ApiResult<{ disputes: Dispute[]; count?: number }>> =>
  apiGet(OT, `/v1/obligations/${encodeURIComponent(obligationId)}/disputes`, { identity: id });

export const getDispute = (id: Identity, disputeId: string): Promise<ApiResult<DisputeDetail>> =>
  apiGet(OT, `/v1/obligation-disputes/${encodeURIComponent(disputeId)}`, { identity: id });

export const listQuarantine = (
  id: Identity,
  q: { reconciliationStatus?: "QUARANTINED" | "RECONCILED"; limit?: number; offset?: number },
): Promise<ApiResult<QuarantinePage>> =>
  apiGet(OT, "/v1/obligation-dispute-quarantine", {
    identity: id,
    query: { reconciliation_status: q.reconciliationStatus, limit: q.limit, offset: q.offset },
  });

export const listContainment = (id: Identity, svc: ServiceName): Promise<ApiResult<ContainmentSwitch[]>> =>
  apiGet(svc, "/v1/containment-switches", { identity: id, query: { legal_entity_id: id.legalEntityId } });

export const containmentHistory = (id: Identity, svc: ServiceName, switchId: string): Promise<ApiResult<Extra[]>> =>
  apiGet(svc, `/v1/containment-switches/${encodeURIComponent(switchId)}/history`, { identity: id });

export const listProxyDelegations = (id: Identity, resolutionId: string): Promise<ApiResult<{ proxy_delegations: ProxyDelegation[] }>> =>
  apiGet("boardResolutions", `/v1/resolutions/${encodeURIComponent(resolutionId)}/proxy-delegations`, { identity: id });

export const listParked = (id: Identity, svc: ServiceName, limit = 50): Promise<ApiResult<{ parked: ParkedEvent[]; count?: number }>> =>
  apiGet(svc, "/v1/admin/outbox/parked", { identity: id, query: { legal_entity_id: id.legalEntityId, limit } });

export const listRedrives = (id: Identity, svc: ServiceName, status?: string): Promise<ApiResult<{ redrives: Redrive[]; count?: number }>> =>
  apiGet(svc, "/v1/admin/outbox/redrives", { identity: id, query: { legal_entity_id: id.legalEntityId, status, limit: 50 } });
