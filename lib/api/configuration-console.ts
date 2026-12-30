// configuration-feature-flag-svc (:8086): the governed surface behind the
// Feature Flags & Configuration console (CFG-FE-1, 29 Dec 2026).
//
// lib/api/configuration.ts keeps the original flag/setting reads and writes;
// this file adds the console's list reads (GET /v1/config/summary,
// /v1/config/definitions, /v1/config/changes, /v1/emergency-changes,
// /v1/kill-switches, /v1/release-plans, /v1/flag-retirements,
// /v1/config/overrides, /v1/runtime/attestations, /v1/runtime/drift) and every
// governed command: publish, overrides, change sets, emergency changes, kill
// switches, release plans, retirement, evaluation and resolution.
//
// Commands that need If-Match read the record first and send its ETag, so a
// stale screen is refused by the service (412) instead of overwriting.

import { apiGet, apiPost, apiPut, type ApiResult, type ApiWriteResult, type Identity } from "./client";

// ── wire shapes ─────────────────────────────────────────────────────────────

export type SafetyClass = "S0" | "S1" | "S2" | "S3";

export type Definition = {
  definition_id: string;
  key: string;
  owner: string;
  value_type: string;
  safety_class: SafetyClass | string;
  allowed_scopes: string[];
  default_value?: unknown;
  fallback_policy: string;
  sensitivity: string;
  effective_model: string;
  lifecycle: string;
  flag_class?: string | null;
  retirement_deadline?: string | null;
  allowed_regions?: string[];
  created_by_principal_id: string;
  updated_by_principal_id: string;
  created_at: string;
  updated_at: string;
  record_version: number;
  latest_version?: number;
  latest_published_at?: string;
  latest_approval_reference?: string | null;
};

export type ChangePart = {
  kind: "config" | "flag" | string;
  key: string;
  scope: { environment: string; tenant_id?: string | null; layer?: string; scope_id?: string };
  new_value?: unknown;
  new_enabled?: boolean | null;
  rollout_percentage?: number | null;
  remove?: boolean;
};

export type Change = {
  change_id: string;
  change_class: string;
  environment: string;
  tenant_id?: string | null;
  before_snapshot_id?: string | null;
  proposed_snapshot_id?: string | null;
  parts: ChangePart[];
  status: string;
  approval?: { approved: boolean; by_principal_id: string; approved_at: string; wfc_reference?: string | null } | null;
  approval_required: boolean;
  planned_effective_at?: string | null;
  activated_at?: string | null;
  verified_at?: string | null;
  rollback_change_id?: string | null;
  created_by_principal_id: string;
  created_at: string;
  updated_at: string;
  record_version: number;
};

export type EmergencyChange = {
  emergency_change_id: string;
  key: string;
  environment: string;
  tenant_id?: string | null;
  new_value: unknown;
  reason: string;
  incident_id: string;
  actor_principal_id: string;
  expires_at: string;
  status: string;
  retrospective_due_at?: string | null;
  retrospective_closed_at?: string | null;
  retrospective_reference?: string | null;
  reverted_to_prior: boolean;
  had_prior: boolean;
  kind?: string;
  activated_at?: string | null;
  created_at: string;
  record_version: number;
};

export type KillSwitch = {
  kill_switch_id: string;
  flag_key: string;
  environment: string;
  tenant_id?: string | null;
  reason: string;
  incident_id?: string;
  safe_behavior: "DISABLE" | "DEGRADE_ONLY" | string;
  expires_at: string;
  expired_at?: string | null;
  created_by_principal_id: string;
  created_at: string;
};

export type ReleasePlan = {
  release_plan_id: string;
  flag_key: string;
  environment: string;
  tenant_id?: string | null;
  strategy: string;
  salt: string;
  bucket_count: number;
  targeting_hash: string;
  targeting_rules: { percentage?: number; eligibility?: { plans?: string[]; regions?: string[]; tenant_ids?: string[] } } | null;
  version: number;
  published_at: string;
  published_by_principal_id: string;
  record_version: number;
};

export type FlagRetirement = {
  retirement_id: string;
  key: string;
  environment: string;
  tenant_id?: string | null;
  final_enabled: boolean;
  final_rollout: number;
  reusable: boolean;
  consumer_scan_evidence?: unknown;
  retired_by_principal_id: string;
  retired_at: string;
  removed_at?: string | null;
  record_version: number;
};

export type LayerOverride = {
  override_id: string;
  key: string;
  environment: string;
  tenant_id?: string | null;
  layer: string;
  scope_id?: string | null;
  value: unknown;
  effective_from: string;
  created_by_principal_id: string;
};

export type Attestation = {
  attestation_id: string;
  runtime_id: string;
  environment: string;
  tenant_id?: string | null;
  observed_snapshot_id?: string | null;
  observed_epoch: number;
  observed_digest: string;
  reported_at: string;
  freshness_deadline: string;
};

export type Drift = {
  drift_id: string;
  runtime_id: string;
  environment: string;
  tenant_id?: string | null;
  desired_snapshot_id?: string | null;
  desired_epoch?: number | null;
  desired_digest?: string | null;
  observed_snapshot_id?: string | null;
  observed_epoch?: number | null;
  observed_digest?: string | null;
  drift_class: string;
  severity: string;
  detected_at: string;
  remediation_status: string;
};

export type Summary = {
  definitions_published: number;
  definitions_draft: number;
  definitions_retired: number;
  changes_by_status: Record<string, number>;
  emergency_by_status: Record<string, number>;
  retrospectives_overdue: number;
  kill_switches_active: number;
  drift_open: number;
  overrides_by_layer: Record<string, number>;
  flags_current: number;
  config_entries_current: number;
  flags_retired: number;
  snapshots_by_environment: Record<string, number>;
  environments: string[];
  generated_at: string;
};

export type ResolvedValue = {
  key: string;
  environment: string;
  tenant_id?: string | null;
  value?: unknown;
  outcome: string;
  reason: string;
  layer: string;
  safety_class?: string;
  fallback_policy?: string;
};

export type Resolution = {
  snapshot_id: string;
  environment: string;
  epoch: number;
  digest: string;
  issued_at: string;
  freshness_deadline: string;
  stale?: boolean;
  values: ResolvedValue[];
};

export type Evaluation = {
  key: string;
  enabled: boolean;
  rollout_percentage: number;
  outcome: string;
  reason: string;
  snapshot_id: string;
  epoch: number;
  digest: string;
  release_plan_id?: string | null;
  kill_switch_id?: string | null;
};

// ── reads ───────────────────────────────────────────────────────────────────

type ListQuery = Record<string, string | number | undefined>;

function list<T>(path: string, identity: Identity, query: ListQuery = {}): Promise<ApiResult<T[]>> {
  return apiGet<T[]>("configuration", path, { identity, query: { limit: 500, ...query } }).then((r) =>
    r.ok && !Array.isArray(r.data) ? { ok: false, error: { kind: "malformed", message: `${path} did not return a list` } } : r,
  );
}

export const getSummary = (identity: Identity) => apiGet<Summary>("configuration", "/v1/config/summary", { identity });
export const listDefinitions = (identity: Identity, q?: ListQuery) => list<Definition>("/v1/config/definitions", identity, q);
export const listChanges = (identity: Identity, q?: ListQuery) => list<Change>("/v1/config/changes", identity, q);
export const listEmergencyChanges = (identity: Identity, q?: ListQuery) => list<EmergencyChange>("/v1/emergency-changes", identity, q);
export const listKillSwitches = (identity: Identity, q?: ListQuery) => list<KillSwitch>("/v1/kill-switches", identity, q);
export const listReleasePlans = (identity: Identity, q?: ListQuery) => list<ReleasePlan>("/v1/release-plans", identity, q);
export const listFlagRetirements = (identity: Identity, q?: ListQuery) => list<FlagRetirement>("/v1/flag-retirements", identity, q);
export const listOverrides = (identity: Identity, q?: ListQuery) => list<LayerOverride>("/v1/config/overrides", identity, q);
export const listAttestations = (identity: Identity, q?: ListQuery) => list<Attestation>("/v1/runtime/attestations", identity, q);
export const listDrift = (identity: Identity, q?: ListQuery) => list<Drift>("/v1/runtime/drift", identity, q);

/** A record plus the ETag the service answered it with (If-Match on the next command). */
async function withETag<T>(path: string, identity: Identity): Promise<ApiResult<{ data: T; etag: string | null }>> {
  let etag: string | null = null;
  const r = await apiGet<T>("configuration", path, { identity, onHeaders: (h) => (etag = h.get("etag")) });
  return r.ok ? { ok: true, data: { data: r.data, etag } } : r;
}

export const getDefinition = (key: string, identity: Identity) =>
  withETag<Definition>(`/v1/config/definitions/${encodeURIComponent(key)}`, identity);
export const getChange = (id: string, identity: Identity) => withETag<Change>(`/v1/config/changes/${encodeURIComponent(id)}`, identity);
export const getEmergencyChange = (id: string, identity: Identity) =>
  withETag<EmergencyChange>(`/v1/emergency-changes/${encodeURIComponent(id)}`, identity);

// ── commands ────────────────────────────────────────────────────────────────

export type DefinitionInput = {
  key: string;
  owner: string;
  value_type: string;
  safety_class: string;
  allowed_scopes: string[];
  fallback_policy: string;
  sensitivity: string;
  default_value?: unknown;
  flag_class?: string;
  retirement_deadline?: string;
};

export const createDefinition = (input: DefinitionInput, identity: Identity) =>
  apiPost<Definition>("configuration", "/v1/config/definitions", input, { identity });

export const publishDefinition = (key: string, lifecycle: "published" | "deprecated" | "retired", identity: Identity, approvalReference?: string) =>
  apiPost<{ version: number; digest: string; lifecycle: string }>(
    "configuration",
    `/v1/config/definitions/${encodeURIComponent(key)}/publish`,
    approvalReference ? { lifecycle, approval_reference: approvalReference } : { lifecycle },
    { identity },
  );

export type OverrideLayer = "environment" | "service" | "tenant" | "org_unit" | "user_preference";

export const setOverride = (layer: OverrideLayer, body: { key: string; environment: string; value: unknown; scope_id?: string }, identity: Identity) =>
  apiPut<unknown>("configuration", `/v1/config/overrides/${layer}`, body, { identity });

export const resolveConfig = (body: { environment: string; tenant_id?: string; keys?: string[] }, identity: Identity) =>
  apiPost<Resolution>("configuration", "/v1/config/resolve", body, { identity });

export type ChangeInput = {
  change_class: string;
  environment: string;
  tenant_id?: string;
  parts: ChangePart[];
};

export const proposeChange = (input: ChangeInput, identity: Identity) =>
  apiPost<Change>("configuration", "/v1/config/changes", input, { identity });

export const approveChange = (id: string, etag: string, approved: boolean, identity: Identity, wfcReference?: string) =>
  apiPost<Change>(
    "configuration",
    `/v1/config/changes/${encodeURIComponent(id)}/approve`,
    wfcReference ? { approved, wfc_reference: wfcReference } : { approved },
    { identity, extraHeaders: { "If-Match": etag } },
  );

export const activateChange = (id: string, etag: string, identity: Identity) =>
  apiPost<Change>("configuration", `/v1/config/changes/${encodeURIComponent(id)}/activate`, {}, { identity, extraHeaders: { "If-Match": etag } });

export const rollbackChange = (id: string, etag: string, identity: Identity) =>
  apiPost<Change>("configuration", `/v1/config/changes/${encodeURIComponent(id)}/rollback`, {}, { identity, extraHeaders: { "If-Match": etag } });

export type EmergencyInput = {
  key: string;
  environment: string;
  tenant_id?: string;
  new_value: unknown;
  reason: string;
  incident_id: string;
  expires_at: string;
};

export const createEmergencyChange = (input: EmergencyInput, identity: Identity) =>
  apiPost<EmergencyChange>("configuration", "/v1/emergency-changes", input, { identity });

export const activateEmergencyChange = (id: string, etag: string, identity: Identity) =>
  apiPost<EmergencyChange>("configuration", `/v1/emergency-changes/${encodeURIComponent(id)}/activate`, {}, {
    identity,
    extraHeaders: { "If-Match": etag },
  });

export const closeRetrospective = (id: string, reference: string, identity: Identity) =>
  apiPost<EmergencyChange>("configuration", `/v1/emergency-changes/${encodeURIComponent(id)}/retrospective`, { reference }, { identity });

export const activateKillSwitch = (
  key: string,
  body: { environment: string; tenant_id?: string; reason: string; incident_id?: string; safe_behavior: "DISABLE" | "DEGRADE_ONLY"; expires_at: string },
  identity: Identity,
) => apiPost<KillSwitch>("configuration", `/v1/flags/${encodeURIComponent(key)}/kill-switch`, body, { identity });

export const publishReleasePlan = (
  key: string,
  body: { environment: string; tenant_id?: string; strategy: string; targeting_rules: Record<string, unknown>; salt?: string; bucket_count?: number },
  precondition: { ifMatch?: string; first?: boolean },
  identity: Identity,
) =>
  apiPost<ReleasePlan>("configuration", `/v1/flags/${encodeURIComponent(key)}/release-plans`, body, {
    identity,
    extraHeaders: precondition.first ? { "If-None-Match": "*" } : { "If-Match": precondition.ifMatch ?? "" },
  });

export const retireFlag = (key: string, body: { environment: string; tenant_id?: string; final_enabled: boolean; final_rollout?: number }, identity: Identity) =>
  apiPost<FlagRetirement>("configuration", `/v1/flags/${encodeURIComponent(key)}/retire`, body, { identity });

export const markFlagRemoved = (key: string, etag: string, body: { environment: string; consumer_scan_evidence: Record<string, unknown> }, identity: Identity) =>
  apiPost<FlagRetirement>("configuration", `/v1/flags/${encodeURIComponent(key)}/removal`, body, { identity, extraHeaders: { "If-Match": etag } });

export const evaluateFlag = (key: string, body: { environment: string; tenant_id?: string; subject_key: string; context?: Record<string, unknown> }, identity: Identity, plan?: string) =>
  apiPost<Evaluation>("configuration", `/v1/flags/${encodeURIComponent(key)}/evaluate`, body, {
    identity,
    extraHeaders: plan ? { "X-Commercial-Plan": plan } : undefined,
  });

export type { ApiWriteResult };
