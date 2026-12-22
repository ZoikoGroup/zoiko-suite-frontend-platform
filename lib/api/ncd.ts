// notification-svc's governed-communication control plane (ZS-SVC-Y-001,
// NCD-01…05) and the per-notice operator actions of the delivery register.
//
// The control plane is addressed BY ID: there is no list of intents,
// communications, approvals, bulk sends or regulated notices. The console
// therefore links every answer to the record it made (?comm=, ?approval=,
// ?intent=, ?notice=) and offers an "Open by id" box; a second person decides
// an approval from the link the requester shares. The only NCD registers are
// /v1/exceptions, /v1/suppressions, /v1/provider-bindings and /v1/reputation.
//
// Grants (authorization-svc, on the record's legal entity): NOTIFICATION_SEND
// (send, cancel, resend, prepare, dispatch, notices), NOTIFICATION_VIEW (reads,
// evidence, exceptions, reputation), TEMPLATE_MANAGE / TEMPLATE_APPROVE
// (intents, templates; approve also decides bulk sends),
// NOTIFICATION_SUPPRESS (suppressions, endpoint exceptions, provider circuits
// at platform scope, streams), NOTIFICATION_RESOLVE_OUTCOME (unknown outcomes,
// misdelivery, manual evidence; also decides resend approvals). The author of
// an intent or template version may not approve it, and nobody decides their
// own approval request.

import { apiGet, apiPost, type ApiResult, type ApiWriteResult, type Identity } from "./client";

const enc = encodeURIComponent;

// ── per-notice actions (/v1/notifications/{id}/…) ────────────────────────────

export type DeliveryStatus = {
  notification_id: string;
  status: string;
  failure_reason?: string;
  sent_at?: string;
  resolved_at?: string;
  error_code?: string;
};

export type DeliveryFact = {
  evidence_id?: string;
  fact_type?: string;
  kind?: string;
  source?: string;
  provider_message_id?: string;
  occurred_at?: string;
  recorded_at?: string;
  detail?: unknown;
  [k: string]: unknown;
};

export const getDeliveryStatus = (id: string, identity: Identity) =>
  apiGet<DeliveryStatus>("notification", `/v1/notifications/${enc(id)}/delivery-status`, { identity });

export const getNoticeEvidence = (id: string, identity: Identity) =>
  apiGet<{ notification_id: string; evidence: DeliveryFact[] | null; notice?: string }>("notification", `/v1/notifications/${enc(id)}/evidence`, { identity });

/** Cancel a notice that has not concluded (If-Match = "v<record_version>"). */
export const cancelNotice = (i: { id: string; version: number; reason: string; identity: Identity }) =>
  apiPost<Record<string, unknown>>("notification", `/v1/notifications/${enc(i.id)}/cancel`, { reason: i.reason }, { identity: i.identity, ifMatch: `"v${i.version}"` });

/** Send a concluded notice again, with a reason (If-Match). */
export const resendNotice = (i: { id: string; version: number; reason: string; identity: Identity }) =>
  apiPost<Record<string, unknown>>("notification", `/v1/notifications/${enc(i.id)}/resend`, { reason: i.reason }, { identity: i.identity, ifMatch: `"v${i.version}"` });

/** Record what really happened to a DELIVERY_UNKNOWN notice: SENT or FAILED, with a note (If-Match). */
export const resolveNoticeOutcome = (i: { id: string; version: number; status: "SENT" | "FAILED"; note: string; providerResponse?: string; identity: Identity }) =>
  apiPost<Record<string, unknown>>(
    "notification",
    `/v1/notifications/${enc(i.id)}/resolve-delivery-outcome`,
    { resolved_status: i.status, resolution_note: i.note, ...(i.providerResponse ? { provider_response: i.providerResponse } : {}) },
    { identity: i.identity, ifMatch: `"v${i.version}"` },
  );

// ── NCD-01: communication intents and their templates ───────────────────────

export const PURPOSE_CLASSES = [
  "OPERATIONAL_WORKFLOW",
  "TRANSACTIONAL_RELATIONSHIP",
  "SERVICE_INFORMATION",
  "SECURITY_CRITICAL",
  "REGULATED_RIGHTS_AFFECTING",
  "MARKETING_PROMOTIONAL",
] as const;
export const NCD_CHANNELS = ["IN_APP", "EMAIL"] as const;
export const ACK_REQUIREMENTS = ["NONE", "RECEIPT", "AUTHENTICATED_ACK", "ACCEPTANCE"] as const;

export type VariableSpec = { name: string; type: string; required: boolean; sensitivity: string; allowed_values?: string[]; fallback_text?: string };

export type IntentInput = {
  legal_entity_id: string;
  intent_code: string;
  display_name: string;
  purpose_class: string;
  domain_owner: string;
  sensitivity: string;
  urgency: string;
  evidence_class: string;
  allowed_channels: string[];
  fallback_allowed?: boolean;
  mandatory?: boolean;
  preference_override_allowed?: boolean;
  bulk_allowed?: boolean;
  record_requirement?: boolean;
  ack_requirement?: string;
  variable_contract: VariableSpec[];
};

export type Intent = IntentInput & {
  intent_id: string;
  version: number;
  status: "DRAFT" | "ACTIVE" | "RETIRED" | "SUPERSEDED" | string;
  created_by_principal_id: string;
  created_at: string;
  approved_by_principal_id?: string;
  activated_at?: string;
  effective_from?: string;
  retired_at?: string;
  quiet_hours_policy?: string;
  marketing_allowed?: boolean;
  default_expiry_seconds?: number;
};

export type ValidationReport = { passed: boolean; findings: { code?: string; message?: string; severity?: string; [k: string]: unknown }[]; checks: string[]; checked_at: string };

export type TemplateVersion = {
  template_version_id: string;
  template_id: string;
  version: number;
  intent_id: string;
  intent_version: number;
  channel: string;
  locale: string;
  subject: string;
  body: string;
  content_hash: string;
  status: "DRAFT" | "REVIEW" | "APPROVED" | "PUBLISHED" | "REJECTED" | "RETIRED" | string;
  created_by_principal_id: string;
  created_at: string;
  validation_report?: ValidationReport | null;
  approved_by_principal_id?: string;
  published_at?: string;
  retired_at?: string;
};

export const createIntent = (input: IntentInput, identity: Identity) =>
  apiPost<Intent>("notification", "/v1/communication-intents", input, { identity: { ...identity, legalEntityId: input.legal_entity_id } });

export const getIntent = (id: string, identity: Identity) =>
  apiGet<{ intent: Intent; versions: Intent[] }>("notification", `/v1/communication-intents/${enc(id)}`, { identity });

export const createIntentVersion = (id: string, input: IntentInput, identity: Identity) =>
  apiPost<Intent>("notification", `/v1/communication-intents/${enc(id)}/versions`, input, { identity });

/** Approve and activate a DRAFT version (never by its author). */
export const activateIntent = (id: string, version: number, identity: Identity) =>
  apiPost<Intent>("notification", `/v1/communication-intents/${enc(id)}/activate`, { version }, { identity });

export const retireIntent = (id: string, identity: Identity) =>
  apiPost<Intent>("notification", `/v1/communication-intents/${enc(id)}/retire`, {}, { identity });

export async function listIntentTemplates(id: string, identity: Identity): Promise<ApiResult<TemplateVersion[]>> {
  const r = await apiGet<{ templates: TemplateVersion[] | null }>("notification", `/v1/communication-intents/${enc(id)}/templates`, { identity });
  return r.ok ? { ok: true, data: r.data.templates ?? [] } : r;
}

export const createTemplate = (input: { intent_id: string; channel: string; locale: string; subject: string; body: string }, identity: Identity) =>
  apiPost<TemplateVersion>("notification", "/v1/templates", input, { identity });

export type TemplateMove = "validate" | "approve" | "reject" | "publish" | "retire";

/** validate (TEMPLATE_MANAGE; answers 422 with the report when it fails), approve / reject / publish / retire (TEMPLATE_APPROVE). */
export const moveTemplate = (id: string, move: TemplateMove, identity: Identity) =>
  apiPost<TemplateVersion>("notification", `/v1/templates/${enc(id)}/${move}`, {}, { identity });

export type RenderPreview = {
  subject: string;
  body: string;
  content_hash: string;
  synthetic_data: boolean;
  redacted_variables: string[];
  template_status: string;
  /** Answered with 200: the values do not fit the variable contract, so nothing rendered. */
  refusal?: { reason_code?: string; reason?: string; detail?: string } | null;
};

export const renderPreview = (templateVersionId: string, variables: Record<string, string>, identity: Identity) =>
  apiPost<RenderPreview>("notification", "/v1/render-previews", { template_version_id: templateVersionId, variables }, { identity });

export type EffectiveSet = { intent?: Intent | null; templates?: TemplateVersion[] | null; transaction_time: string; [k: string]: unknown };

export const getEffective = (id: string, identity: Identity) => apiGet<EffectiveSet>("notification", `/v1/intents/${enc(id)}/effective`, { identity });

// ── §10.1 communications ────────────────────────────────────────────────────

export type Permission = { decision: "PERMIT" | "RESTRICT" | "DENY" | "INDETERMINATE"; decision_id?: string };

export type CommunicationInput = {
  intent_id: string;
  legal_entity_id: string;
  recipient_principal_id: string;
  locale: string;
  variables?: Record<string, string>;
  source_event_id: string;
  source_event_type?: string;
  privacy_permission: Permission;
  marketing_permission: Permission;
};

export type Communication = {
  communication_id: string;
  legal_entity_id: string;
  intent_id: string;
  intent_version?: number;
  purpose_class?: string;
  source_event_id: string;
  source_event_type?: string;
  recipient_principal_id: string;
  locale: string;
  lifecycle_state: string;
  blocked_reason_code?: string;
  blocked_detail?: string;
  expires_at?: string;
  priority?: number;
  supersedes_communication_id?: string;
  bulk_id?: string;
  created_by_principal_id: string;
  created_at: string;
  prepared_at?: string;
  dispatched_at?: string;
  concluded_at?: string;
};

export type Claims = {
  delivery_state: string;
  submitted_to_provider: boolean;
  provider_accepted: boolean;
  delivered: boolean;
  opened_or_displayed: boolean;
  acknowledged: boolean;
  acknowledgment_state: string;
  legally_served: string;
  statement: string;
};

export type Route = { channel: string; binding_id: string; endpoint_masked?: string; provenance?: string };

export type Job = { job_id: string; origin: string; routes: Route[]; route_index: number; attempts_on_route: number; max_attempts_per_route: number; state: string; stream: string; next_run_at?: string; concluded_at?: string };

export type Attempt = {
  attempt_id: string;
  job_id: string;
  channel: string;
  binding_id: string;
  origin: string;
  state: string;
  provider_message_id?: string;
  failure_code?: string;
  failure_detail?: string;
  retryable: boolean;
  created_at: string;
  state_changed_at?: string;
  recipient_snapshot?: { endpoint_masked?: string; provenance?: string };
};

export type CommunicationView = { communication: Communication; claims?: Claims; jobs?: Job[] | null; attempts?: Attempt[] | null };

export const createCommunication = (input: CommunicationInput, identity: Identity) =>
  apiPost<{ communication: Communication; replayed: boolean; reason?: string }>("notification", "/v1/communications", input, {
    identity: { ...identity, legalEntityId: input.legal_entity_id },
  });

export const getCommunication = (id: string, identity: Identity) => apiGet<CommunicationView>("notification", `/v1/communications/${enc(id)}`, { identity });

export type Refusal = { reason?: string; reason_code?: string; detail?: string };

export const prepareCommunication = (id: string, identity: Identity) =>
  apiPost<{ communication: Communication; refusal?: Refusal | null; renders?: unknown[] }>("notification", `/v1/communications/${enc(id)}/prepare`, {}, { identity });

export const dispatchCommunication = (id: string, identity: Identity) =>
  apiPost<{ communication: Communication; job?: Job }>("notification", `/v1/communications/${enc(id)}/dispatch`, {}, { identity });

export const cancelCommunication = (id: string, reason: string, identity: Identity) =>
  apiPost<{ communication: Communication; jobs_cancelled: number }>("notification", `/v1/communications/${enc(id)}/cancel`, { reason }, { identity });

/** 202 {job} or, for a regulated / mandatory / security communication, 202 {approval}. */
export const resendCommunication = (id: string, reason: string, identity: Identity) =>
  apiPost<{ job?: Job; approval?: Approval; message?: string }>("notification", `/v1/communications/${enc(id)}/resend`, { reason }, { identity });

export const resolveAttempt = (id: string, attemptId: string, body: { resolved_state: "ACCEPTED" | "DELIVERED" | "FAILED"; evidence_ref: string; note: string }, identity: Identity) =>
  apiPost<Attempt>("notification", `/v1/communications/${enc(id)}/attempts/${enc(attemptId)}/resolve`, body, { identity });

export const reportMisdelivery = (id: string, reason: string, identity: Identity) =>
  apiPost<Communication>("notification", `/v1/communications/${enc(id)}/misdelivery`, { reason }, { identity });

/** Re-run recipient resolution and the channel decision against today's facts. */
export const revalidateCommunication = (id: string, identity: Identity) =>
  apiPost<{ communication: Communication; channel_decision?: unknown }>("notification", "/v1/revalidate", { communication_id: id }, { identity });

export type EvidenceBundle = { communication?: Communication; attempts?: Attempt[] | null; exceptions?: NcdException[] | null; [k: string]: unknown };

export const getEvidenceBundle = (id: string, identity: Identity) => apiGet<EvidenceBundle>("notification", `/v1/evidence/${enc(id)}`, { identity });

// ── approvals (second principal) ────────────────────────────────────────────

export type Approval = {
  approval_id: string;
  legal_entity_id: string;
  kind: "RESEND" | "MANUAL_EVIDENCE" | "SUPPRESSION_LIFT" | "BULK_SEND" | "ENDPOINT_EXCEPTION" | string;
  target_id: string;
  payload: Record<string, unknown> | null;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | string;
  requested_by_principal_id: string;
  requested_at: string;
  decided_by_principal_id?: string;
  decided_at?: string;
  decision_note?: string;
};

export const getApproval = (id: string, identity: Identity) => apiGet<Approval>("notification", `/v1/approvals/${enc(id)}`, { identity });

export const decideApproval = (id: string, approve: boolean, note: string, identity: Identity) =>
  apiPost<{ approval: Approval; result?: unknown }>("notification", `/v1/approvals/${enc(id)}/${approve ? "approve" : "reject"}`, note ? { note } : {}, { identity });

// ── bulk sends ──────────────────────────────────────────────────────────────

export type BulkSend = {
  bulk_id: string;
  legal_entity_id: string;
  intent_id: string;
  recipients: string[];
  audience_count: number;
  audience_hash: string;
  locale: string;
  requires_approval: boolean;
  approval_id?: string;
  status: string;
  requested_by_principal_id: string;
  created_at: string;
  dispatched_at?: string;
};

export const previewBulk = (
  input: { intent_id: string; legal_entity_id: string; source_event_id: string; recipients: string[]; variables?: Record<string, string>; locale: string; reason?: string },
  identity: Identity,
) => apiPost<{ bulk_send: BulkSend; approval?: Approval | null }>("notification", "/v1/bulk-sends", input, { identity: { ...identity, legalEntityId: input.legal_entity_id } });

/** Dispatch a previewed bulk send; the audience hash proves it is the audience that was previewed (and approved). */
export const dispatchBulk = (id: string, audienceHash: string, identity: Identity) =>
  apiPost<{ bulk_send: BulkSend; results?: { recipient_principal_id?: string; communication_id?: string; status?: string; reason?: string }[] }>(
    "notification",
    `/v1/bulk-sends/${enc(id)}/dispatch`,
    { audience_hash: audienceHash },
    { identity },
  );

// ── NCD-05 regulated notices ────────────────────────────────────────────────

export type RegulatedNotice = {
  notice_id: string;
  notice_version: number;
  legal_entity_id: string;
  communication_id: string;
  legal_basis_ref: string;
  recipient_capacity: string;
  delivery_methods: string[];
  content_hash: string;
  locale: string;
  effective_date?: string;
  deadline_at?: string;
  ack_requirement: string;
  evidence_requirement: string;
  record_requirement: boolean;
  record_status: string;
  drc_record_ref?: string;
  state: string;
  legal_sufficiency: string;
  created_by_principal_id: string;
  created_at: string;
  state_changed_at: string;
};

export type Acknowledgment = { ack_id: string; notice_version: number; actor_principal_id: string; method: string; disposition: string; content_hash: string; comment?: string; acknowledged_at: string };

export type NoticeView = { notice: RegulatedNotice; versions: RegulatedNotice[] | null; acknowledgments: Acknowledgment[] | null; content?: { subject: string; body: string } | null };

export const createNotice = (
  input: { communication_id: string; legal_basis_ref: string; recipient_capacity: string; ack_requirement?: string; deadline_at?: string; effective_date?: string },
  identity: Identity,
) => apiPost<RegulatedNotice>("notification", "/v1/regulated-notices", input, { identity });

export const getNotice = (id: string, identity: Identity) => apiGet<NoticeView>("notification", `/v1/regulated-notices/${enc(id)}`, { identity });

/** Operator evidence (DELIVERY_EVIDENCED or RECEIPT_ACKNOWLEDGED): applies only once a second principal approves. */
export const requestManualEvidence = (id: string, body: { kind: string; artifact_ref: string; reason: string }, identity: Identity) =>
  apiPost<{ approval: Approval; message?: string }>("notification", `/v1/regulated-notices/${enc(id)}/manual-evidence`, body, { identity });

/** Declare the notice's evidence package as a record (in the document vault unless a record ref is given). */
export const declareNoticeRecord = (id: string, body: { jurisdiction_scope: string; declaration_reason?: string; drc_record_ref?: string }, identity: Identity) =>
  apiPost<RegulatedNotice>("notification", `/v1/regulated-notices/${enc(id)}/record-declaration`, body, { identity });

/** The recipient's own acknowledgment, decline or dispute of the exact version and content they were shown. */
export const acknowledgeNotice = (body: { notice_id: string; notice_version: number; disposition: "ACKNOWLEDGED" | "DECLINED" | "DISPUTED"; content_hash: string; comment?: string }, identity: Identity) =>
  apiPost<Acknowledgment>("notification", "/v1/acknowledgments", body, { identity });

// ── NCD-02 suppressions and endpoint exceptions ─────────────────────────────

export const SUPPRESSION_REASONS = [
  "HARD_BOUNCE",
  "COMPLAINT_ABUSE",
  "MARKETING_OPTOUT",
  "CHANNEL_MUTE",
  "SECURITY_HOLD",
  "LEGAL_RESTRICTION",
  "TEMP_SOFT_BOUNCE",
  "ENDPOINT_INVALID",
] as const;

export type Suppression = {
  suppression_id: string;
  subject_principal_id?: string;
  endpoint_masked?: string;
  channel_scope: string;
  purpose_scope: string;
  reason: string;
  source: string;
  source_evidence_ref: string;
  effective_from: string;
  effective_until?: string;
  created_by_principal_id: string;
  created_at: string;
  lifted_at?: string;
  lifted_by_principal_id?: string;
  lift_evidence_ref?: string;
  legacy?: boolean;
};

export async function listSuppressions(q: { principalId?: string; channel?: string; activeOnly?: boolean }, identity: Identity): Promise<ApiResult<Suppression[]>> {
  const r = await apiGet<{ suppressions: Suppression[] | null }>("notification", "/v1/suppressions", {
    identity,
    query: { principal_id: q.principalId, channel: q.channel, active: q.activeOnly === false ? "false" : undefined, legal_entity_id: identity.legalEntityId },
  });
  return r.ok ? { ok: true, data: r.data.suppressions ?? [] } : r;
}

export const addSuppression = (
  body: { subject_principal_id?: string; endpoint?: { channel: string; address: string }; channel_scope: string; purpose_scope: string; reason: string; source: string; source_evidence_ref: string; effective_until?: string },
  identity: Identity,
) => apiPost<Suppression>("notification", "/v1/suppressions", body, { identity });

/** 200 lifted, or 202 {approval} when a second principal must agree (hard bounce, complaint, operator hold). */
export const liftSuppression = (id: string, body: { evidence_ref: string; reason: string }, identity: Identity) =>
  apiPost<Suppression & { approval?: Approval; suppression?: Suppression; message?: string }>("notification", `/v1/suppressions/${enc(id)}/lift`, body, { identity });

export const requestEndpointException = (body: { recipient_principal_id: string; channel: string; address: string; verification_ref: string; reason: string }, identity: Identity) =>
  apiPost<{ approval: Approval; message?: string }>("notification", "/v1/recipient-endpoint-exceptions", body, { identity });

// ── NCD-03 / NCD-04 operations ──────────────────────────────────────────────

export type ProviderBinding = {
  binding_id: string;
  channel: string;
  provider_name: string;
  regions: string[];
  evidence_capability: string;
  supports_receipts: boolean;
  sender_identity: string;
  certified: boolean;
  failover_group: string;
  priority: number;
  status: string;
  health: string;
  circuit_open?: boolean;
  [k: string]: unknown;
};

export async function listBindings(identity: Identity): Promise<ApiResult<ProviderBinding[]>> {
  const r = await apiGet<{ bindings: ProviderBinding[] | null }>("notification", "/v1/provider-bindings", { identity });
  return r.ok ? { ok: true, data: r.data.bindings ?? [] } : r;
}

/** Open (stop using) or close a provider binding's circuit, with a reason (platform scope). */
export const setCircuit = (id: string, open: boolean, reason: string, identity: Identity) =>
  apiPost<{ binding_id: string; circuit_open: boolean }>("notification", `/v1/provider-bindings/${enc(id)}/circuit`, { open, reason }, { identity });

export const STREAMS = ["CRITICAL", "TRANSACTIONAL", "OPERATIONAL", "MARKETING"] as const;

/** Pause or resume a sender stream, with a reason. */
export const setStream = (stream: string, state: "ACTIVE" | "PAUSED", reason: string, identity: Identity) =>
  apiPost<{ stream: string; state: string }>("notification", `/v1/streams/${enc(stream)}`, { state, reason }, { identity });

export type Reputation = {
  window: string;
  rows: { tenant_id: string; stream: string; binding_id: string; attempts: number; hard_bounces: number; complaints: number; failures: number; hard_bounce_rate: number; complaint_rate: number }[] | null;
  stream_states: Record<string, string> | null;
};

export const getReputation = (identity: Identity) => apiGet<Reputation>("notification", "/v1/reputation", { identity, query: { legal_entity_id: identity.legalEntityId } });

export type NcdException = {
  exception_id: string;
  communication_id?: string;
  attempt_id?: string;
  notice_id?: string;
  kind: string;
  reason_code?: string;
  detail: string;
  created_at: string;
  resolved_at?: string;
  resolution?: string;
};

export async function listExceptions(openOnly: boolean, identity: Identity): Promise<ApiResult<NcdException[]>> {
  const r = await apiGet<{ exceptions: NcdException[] | null }>("notification", "/v1/exceptions", {
    identity,
    query: { open: openOnly ? undefined : "false", legal_entity_id: identity.legalEntityId },
  });
  return r.ok ? { ok: true, data: r.data.exceptions ?? [] } : r;
}

export type WriteResult<T> = ApiWriteResult<T>;
