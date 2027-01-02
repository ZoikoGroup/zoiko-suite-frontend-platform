// secret-vault-integration-svc (:8087, /secret-vault-integration-svc through the
// gateway) — the policy-gated broker in front of secret material.
//
// WHAT THIS SERVICE NEVER HOLDS: a secret value. Postgres holds policy metadata
// (who may read what), lease metadata (who was granted access, until when), and
// an append-only audit log. The material itself lives behind a vault backend and
// is reachable only as a short-lived lease token. Nothing in the types below is
// a credential — except `lease_token`, which is, and which is why it is never
// stored, never logged, and never rendered by this console.
//
// The access path, in order, because each step is separately observable:
//
//   1. A secret policy names a path and a class. Immutable once created.
//   2. A policy version says which workloads may broker it, and for how long a
//      lease may live. Created DRAFT; must be activated to have any effect.
//   3. Material is seeded into the vault backend for that path. Without this,
//      every broker attempt fails at the vault even when policy would allow it.
//   4. A broker request resolves the active version for the path and scope,
//      checks the caller against allowed_workload_ids, and either grants a lease
//      or denies.
//   5. Rotation revokes every live lease for the path.
//
// DENY BY ABSENCE. If no policy is active for a path and scope, the broker
// refuses — it does not pass the question back to the caller the way policy-svc's
// evaluate does. An unconfigured secret is an inaccessible secret. That posture
// makes step 3 easy to skip and hard to diagnose, so the console surfaces the
// distinction between "policy said no" (403) and "no policy at all" (404).

import {
  apiGet,
  apiPost,
  type ApiResult,
  type ApiWriteResult,
  type Identity,
} from "./client";

// Every call here forwards the caller's identity as headers, not only as body
// fields. This client used to send NO headers at all: the principal went in the
// body while the service reads X-Principal-Id, so every write answered 401, and
// the tenant went nowhere at all — which the service did not notice either,
// because until the scope was closed it read no tenant header. `callerTenantId`
// is the caller's OWN tenant and is distinct from a `tenantId` scope field,
// which names the scope a policy binds and may legitimately be absent (global).
type CallerIdentity = Identity & { principalId: string; tenantId: string };

/** Secret classes the console offers. Data-driven in the service; new classes
 *  need no code change there, so this list constrains only our own forms. */
/**
 * §4 purpose_context values this console asserts, one per kind of write.
 *
 * Not decoration and not optional: secret-vault-integration-svc marks
 * purpose_context RequiredOnWrite — "required for governed sensitive access" —
 * and refuses every write without it as 400 envelope_incomplete, before the
 * request reaches a handler. Nothing here passed one, so every form on the
 * Secret Vault page was refused: registering a path, activating a version,
 * seeding material, brokering, revoking and rotating alike. Same defect, same
 * fix as the governance decision register.
 *
 * Distinct values per operation rather than one blanket string, because the
 * field records WHY privileged material is being touched and these are
 * genuinely different reasons — provisioning material is not the same act as
 * brokering it, and an auditor reading the service's audit log should be able
 * to tell them apart without inferring it from the route.
 */
const PURPOSE = {
  /** Registering a path, adding a version, activating one. */
  policyAdministration: "SECRET_POLICY_ADMINISTRATION",
  /** Seeding material into the vault backend. Administrative, never on the request path. */
  materialProvisioning: "SECRET_MATERIAL_PROVISIONING",
  /** Requesting a short-lived lease over material. */
  brokerage: "SECRET_ACCESS_BROKERAGE",
  /** Ending one lease early. */
  leaseRevocation: "SECRET_LEASE_REVOCATION",
  /** Replacing material, which invalidates every live lease on the path. */
  rotation: "SECRET_ROTATION",
  /** Opening or closing a break-glass window (a shared-secret exception). */
  exceptionAdministration: "SECRET_EXCEPTION_ADMINISTRATION",
  /** Taking the raw value out under an open exception (break-glass). */
  emergencyRetrieval: "SECRET_EMERGENCY_RETRIEVAL",
} as const;

/** Every secret type the console shows. The register reads the vault one type
 *  at a time, so a type missing here is a secret missing from the page. The
 *  last three are the types the vault's sign and use routes work with. */
export const SECRET_CLASSES = [
  "DATABASE_CREDENTIAL",
  "INTEGRATION_TOKEN",
  "BANK_CREDENTIAL",
  "ESIGNATURE_CREDENTIAL",
  "PRIVATE_KEY",
  "ENCRYPTION_MATERIAL_REFERENCE",
  "API_SIGNING_SECRET",
  "SERVICE_TO_SERVICE_TRUST_MATERIAL",
  "WEBHOOK_SIGNING",
  "PROVIDER_CREDENTIAL",
  "CALLBACK_SECRET",
] as const;

/** The four the service validates against when data_classification is supplied.
 *  Anything else is a 400 — unlike secret_class, this one IS a closed set. */
export const DATA_CLASSIFICATIONS = [
  "PUBLIC",
  "INTERNAL",
  "CONFIDENTIAL",
  "RESTRICTED",
] as const;

export const AUDIT_EVENT_TYPES = [
  "REQUESTED",
  "GRANTED",
  "DENIED",
  "REVOKED",
  "ROTATED",
] as const;

export type LeaseStatus = "GRANTED" | "EXPIRED" | "REVOKED";

/** Wire shape. Field names match the Go json tags exactly. */
export type SecretPolicy = {
  secret_policy_id: string;
  secret_class: string;
  /** An opaque reference into the vault backend. Never the value. Unique on its
   *  own — the natural key for this table. */
  secret_path: string;
  created_at: string;
  created_by_principal_id: string;
  data_classification: string;
};

export type SecretPolicyVersion = {
  secret_policy_version_id: string;
  secret_policy_id: string;
  tenant_id: string | null;
  legal_entity_id: string | null;
  /** JSON array of workload/principal ids permitted to broker this secret. */
  allowed_workload_ids: unknown;
  max_lease_duration_seconds: number;
  effective_from: string;
  effective_to: string | null;
  version_status: "DRAFT" | "ACTIVE" | "SUPERSEDED" | "RETIRED" | string;
  created_at: string;
  created_by_principal_id: string;
  /** API-3 optimistic-concurrency version; sent back as If-Match "v<n>". */
  record_version?: number;
};

export type ApplicableSecretPolicyVersion = SecretPolicyVersion & {
  secret_class: string;
  secret_path: string;
  /** The vault's own automated rotation schedule (28 Dec 2026); absent when the version is not scheduled. */
  rotation_interval_seconds?: number;
  next_rotation_at?: string;
};

export type SecretLease = {
  lease_id: string;
  request_id: string;
  secret_policy_version_id: string;
  secret_class: string;
  secret_path: string;
  requested_by_principal_id: string;
  tenant_id: string | null;
  legal_entity_id: string | null;
  status: LeaseStatus | string;
  granted_at: string;
  expires_at: string;
  revoked_at: string | null;
  correlation_id: string;
  created_at: string;
  /** API-3 optimistic-concurrency version; sent back as If-Match "v<n>". */
  record_version?: number;
};

export type SecretAuditEntry = {
  audit_log_id: string;
  event_type: string;
  secret_class: string;
  secret_path: string;
  /** The SUBJECT: whose access to the material this entry concerns. */
  requested_by_principal_id: string;
  /**
   * The ACTOR: the authenticated caller that performed the act.
   *
   * Equal to `requested_by_principal_id` for REQUESTED, GRANTED and DENIED,
   * where a workload is asking for its own access. Genuinely different for
   * REVOKED — an operator ending somebody else's lease — which is the case the
   * column was added for: before it existed the log could say a lease was
   * revoked and whose it was, but not who revoked it.
   *
   * null on rows written before the service captured it (migration 000004).
   * Not backfilled: copying the subject across would be right for three event
   * types and wrong for the one that matters.
   */
  acted_by_principal_id: string | null;
  tenant_id: string | null;
  legal_entity_id: string | null;
  /** null for REQUESTED and DENIED — nothing was granted to reference. */
  lease_id: string | null;
  /** null for a DENIED where no policy existed at all for the path. */
  secret_policy_version_id: string | null;
  request_id: string | null;
  outcome_detail: string;
  correlation_id: string;
  recorded_at: string;
};

// ─── Policies ────────────────────────────────────────────────────────────────

export type CreateSecretPolicyInput = {
  secretClass: string;
  /** The idempotency key. Reusing a path with a different class is a 409. */
  secretPath: string;
  principalId: string;
  /** The caller's own verified tenant, forwarded as X-Tenant-Id. */
  callerTenantId: string;
  dataClassification?: string;
  secretPolicyID?: string;
};

/** Register a secret path. Immutable — grants come from its versions, not from it. */
export async function createSecretPolicy(
  input: CreateSecretPolicyInput,
): Promise<ApiWriteResult<SecretPolicy>> {
  return apiPost<SecretPolicy>(
    "secretVault",
    "/v1/secret-policies",
    {
      ...(input.secretPolicyID ? { secret_policy_id: input.secretPolicyID } : {}),
      secret_class: input.secretClass,
      secret_path: input.secretPath,
      created_by_principal_id: input.principalId,
      ...(input.dataClassification ? { data_classification: input.dataClassification } : {}),
    },
    {
      identity: { principalId: input.principalId, tenantId: input.callerTenantId },
      purposeContext: PURPOSE.policyAdministration,
    },
  );
}

/** Who is reading: a full identity, or (legacy callers) only a tenant. Every
 *  vault read is authorized against the principal, so pass the identity. */
export type Caller = string | Identity;
const callerIdentity = (caller: Caller): Identity => (typeof caller === "string" ? { tenantId: caller } : caller);

/** If-Match for an API-3 mutation: the version as last read. */
function ifMatch(version: number | undefined): Record<string, string> | undefined {
  return version && version > 0 ? { "If-Match": `"v${version}"` } : undefined;
}

/**
 * The ACTIVE versions of a secret class applying to a scope, most-specific first.
 *
 * `secret_class` is required — like policy-svc, this service answers "what
 * applies here", not "what exists". There is no endpoint that lists every secret
 * policy, so the console reads the applicable set per class.
 */
export async function listApplicableSecretPolicyVersions(scope: {
  secretClass: string;
  tenantId?: string;
  legalEntityId?: string;
  /** The caller's own verified tenant. A global-only read still has a caller. */
  callerTenantId: string;
  /** The reader. Every vault read is authorized (SECRET_POLICY_LIST), so it
   *  needs a principal, not only a tenant. */
  caller?: Identity;
}): Promise<ApiResult<ApplicableSecretPolicyVersion[]>> {
  const result = await apiGet<ApplicableSecretPolicyVersion[]>(
    "secretVault",
    "/v1/secret-policies",
    {
      query: {
        secret_class: scope.secretClass,
        tenant_id: scope.tenantId,
        legal_entity_id: scope.legalEntityId,
      },
      identity: scope.caller ?? { tenantId: scope.callerTenantId },
    },
  );

  if (!result.ok) return result;
  if (!Array.isArray(result.data)) {
    return {
      ok: false,
      error: {
        kind: "malformed",
        message: "secret-vault-integration-svc returned a non-array policy list",
      },
    };
  }
  return { ok: true, data: result.data };
}

/** Every version of one secret policy, whatever its status. */
export async function listSecretPolicyVersions(
  secretPolicyId: string,
  caller: Caller,
): Promise<ApiResult<SecretPolicyVersion[]>> {
  const result = await apiGet<SecretPolicyVersion[]>(
    "secretVault",
    `/v1/secret-policies/${encodeURIComponent(secretPolicyId)}/versions`,
    { identity: callerIdentity(caller) },
  );

  if (!result.ok) return result;
  if (!Array.isArray(result.data)) {
    return {
      ok: false,
      error: {
        kind: "malformed",
        message: "secret-vault-integration-svc returned a non-array version list",
      },
    };
  }

  const sorted = [...result.data].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  return { ok: true, data: sorted };
}

export type CreateSecretPolicyVersionInput = {
  secretPolicyId: string;
  /** Principals permitted to broker this secret. An empty list is accepted and
   *  denies everyone — a valid lockdown, and worth stating rather than guessing. */
  allowedWorkloadIds: string[];
  /** Must be greater than zero; the service rejects 0 and negatives. */
  maxLeaseDurationSeconds: number;
  effectiveFrom: string;
  effectiveTo?: string;
  tenantId?: string;
  legalEntityId?: string;
  principalId: string;
  /** The caller's own verified tenant. The scope a version binds can be global;
   *  who published it cannot. */
  callerTenantId: string;
  /** Rotate the material automatically every N seconds (the vault's sweeper). Omitted: no schedule. */
  rotationIntervalSeconds?: number;
};

/** Add a DRAFT access rule to a secret policy. Has no effect until activated. */
export async function createSecretPolicyVersion(
  input: CreateSecretPolicyVersionInput,
): Promise<ApiWriteResult<SecretPolicyVersion>> {
  return apiPost<SecretPolicyVersion>(
    "secretVault",
    `/v1/secret-policies/${encodeURIComponent(input.secretPolicyId)}/versions`,
    {
      ...(input.tenantId ? { tenant_id: input.tenantId } : {}),
      ...(input.legalEntityId ? { legal_entity_id: input.legalEntityId } : {}),
      allowed_workload_ids: input.allowedWorkloadIds,
      max_lease_duration_seconds: input.maxLeaseDurationSeconds,
      effective_from: input.effectiveFrom,
      ...(input.effectiveTo ? { effective_to: input.effectiveTo } : {}),
      ...(input.rotationIntervalSeconds ? { rotation_interval_seconds: input.rotationIntervalSeconds } : {}),
      created_by_principal_id: input.principalId,
    },
    {
      identity: { principalId: input.principalId, tenantId: input.callerTenantId },
      purposeContext: PURPOSE.policyAdministration,
    },
  );
}

/** Activate a DRAFT version. Legal only from DRAFT — otherwise 409. */
/** A version plus whether the activating call is what transitioned it. The
 *  service returns 200 either way; `transitioned` is the only difference
 *  between a real DRAFT->ACTIVE and a no-op repeat. */
export type ActivatedVersion = SecretPolicyVersion & { transitioned: boolean };

export async function activateSecretPolicyVersion(input: {
  secretPolicyId: string;
  versionId: string;
  principalId: string;
  callerTenantId: string;
  /** The version's record_version as last read. Omitted, it is read now. The
   *  service refuses an activation without If-Match (428, API-3). */
  recordVersion?: number;
}): Promise<ApiWriteResult<ActivatedVersion>> {
  let version = input.recordVersion;
  if (version === undefined) {
    const history = await listSecretPolicyVersions(input.secretPolicyId, {
      principalId: input.principalId,
      tenantId: input.callerTenantId,
    });
    if (!history.ok) return { ok: false, error: history.error };
    const row = history.data.find((v) => v.secret_policy_version_id === input.versionId);
    if (!row) return { ok: false, error: { kind: "http", status: 404, message: "secret_policy_version_not_found" } };
    version = row.record_version;
  }
  return apiPost<ActivatedVersion>(
    "secretVault",
    `/v1/secret-policies/${encodeURIComponent(
      input.secretPolicyId,
    )}/versions/${encodeURIComponent(input.versionId)}/activate`,
    { activated_by_principal_id: input.principalId },
    {
      identity: { principalId: input.principalId, tenantId: input.callerTenantId },
      purposeContext: PURPOSE.policyAdministration,
      extraHeaders: ifMatch(version),
    },
  );
}

export type PutMaterialResult = {
  secret_policy_id: string;
  secret_path: string;
  status: string;
};

/**
 * Seed the actual secret material into the vault backend for a policy's path.
 *
 * The step that makes the grant path reachable at all: without it, a broker
 * request passes every policy check and then fails at the vault, which reads as
 * an outage rather than as unprovisioned configuration.
 *
 * The material is sent base64-encoded and is never stored by this console, never
 * echoed back by the service, and never logged. It goes straight to the backend.
 */
export async function putSecretMaterial(input: {
  secretPolicyId: string;
  materialBase64: string;
  principalId: string;
  callerTenantId: string;
}): Promise<ApiWriteResult<PutMaterialResult>> {
  return apiPost<PutMaterialResult>(
    "secretVault",
    `/v1/secret-policies/${encodeURIComponent(input.secretPolicyId)}/material`,
    { material_base64: input.materialBase64 },
    {
      identity: { principalId: input.principalId, tenantId: input.callerTenantId },
      purposeContext: PURPOSE.materialProvisioning,
    },
  );
}

export type RotateResult = {
  secret_policy_id: string;
  secret_path: string;
  revoked_lease_count: number;
  rotated_at: string;
};

/**
 * Rotate a secret, revoking every currently-GRANTED lease on its path.
 *
 * Idempotent on request_id: a retry returns the original rotation and revokes
 * nothing further. Note that a replayed response reports `revoked_lease_count`
 * as 0 — that is the replay, not a rotation that revoked nothing, and the console
 * does not present the two the same way.
 *
 * The service flags its own limitation here: the revoke step and the audit write
 * are separate store calls rather than one transaction, so a crash between them
 * can leave leases revoked with no ROTATED record.
 */
export async function rotateSecret(input: {
  secretPolicyId: string;
  requestId: string;
  principalId: string;
  callerTenantId: string;
}): Promise<ApiWriteResult<RotateResult>> {
  return apiPost<RotateResult>(
    "secretVault",
    `/v1/secret-policies/${encodeURIComponent(input.secretPolicyId)}/rotate`,
    { request_id: input.requestId, rotated_by_principal_id: input.principalId },
    {
      correlationId: input.requestId,
      identity: { principalId: input.principalId, tenantId: input.callerTenantId },
      purposeContext: PURPOSE.rotation,
    },
  );
}

// ─── Broker and leases ───────────────────────────────────────────────────────

export type BrokerResult = {
  lease_id: string;
  secret_path: string;
  /** A live credential-adjacent token. Never rendered, never persisted by this
   *  console — only its presence is reported. */
  lease_token: string;
  expires_at: string;
};

/**
 * Request access to a secret.
 *
 * Idempotent on request_id for everything durable — the lease row, the audit
 * trail, the emitted events. The lease token itself is re-minted on every call
 * including retries, by design: it is a short-lived pointer, not the lease's
 * identity.
 */
export async function brokerSecret(input: {
  secretPath: string;
  requestId: string;
  /** The signed-in caller, never a name typed into a form: it is sent as both
   *  requested_by_principal_id and X-Principal-Id. */
  principalId: string;
  tenantId?: string;
  legalEntityId?: string;
  correlationId?: string;
  /** The caller's own verified tenant. */
  callerTenantId: string;
}): Promise<ApiWriteResult<BrokerResult>> {
  return apiPost<BrokerResult>(
    "secretVault",
    "/v1/secrets/broker",
    {
      secret_path: input.secretPath,
      request_id: input.requestId,
      requested_by_principal_id: input.principalId,
      ...(input.tenantId ? { tenant_id: input.tenantId } : {}),
      ...(input.legalEntityId ? { legal_entity_id: input.legalEntityId } : {}),
      correlation_id: input.correlationId ?? input.requestId,
    },
    {
      correlationId: input.correlationId ?? input.requestId,
      // The broker used to take its whole tenant scope from the body, so the
      // policy that decided the request, the lease it minted and the audit entry
      // it wrote could all belong to a tenant the caller merely named.
      identity: { principalId: input.principalId, tenantId: input.callerTenantId },
      purposeContext: PURPOSE.brokerage,
    },
  );
}

export type LeaseFilters = {
  principal?: string;
  secretClass?: string;
  tenantId?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
};

/** Lease records matching the filters. */
export async function listLeases(
  caller: Caller,
  filters: LeaseFilters = {},
): Promise<ApiResult<SecretLease[]>> {
  const result = await apiGet<SecretLease[]>("secretVault", "/v1/secrets/leases", {
    query: {
      principal: filters.principal,
      secret_class: filters.secretClass,
      tenant_id: filters.tenantId,
      from: filters.from,
      to: filters.to,
      limit: filters.limit,
      offset: filters.offset,
    },
    // The tenant filter used to be optional on the service side, so omitting it
    // listed every tenant's live leases. It is now the verified scope, and a
    // tenant_id naming a different one is refused.
    identity: callerIdentity(caller),
  });

  if (!result.ok) return result;
  if (!Array.isArray(result.data)) {
    return {
      ok: false,
      error: {
        kind: "malformed",
        message: "secret-vault-integration-svc returned a non-array lease list",
      },
    };
  }
  return { ok: true, data: result.data };
}

export async function getLease(
  leaseId: string,
  caller: Caller,
): Promise<ApiResult<SecretLease>> {
  return apiGet<SecretLease>(
    "secretVault",
    `/v1/secrets/leases/${encodeURIComponent(leaseId)}`,
    { identity: callerIdentity(caller) },
  );
}

/**
 * Revoke a lease.
 *
 * 409 `invalid_transition` means the lease was already REVOKED or EXPIRED. The
 * service returns 200 with the unchanged lease when nothing transitioned, so a
 * successful response does not by itself prove a revocation happened — the
 * lease's `revoked_at` does.
 */
/** A lease plus whether the revoking call is what revoked it. `revoked_at`
 *  cannot answer that — it is already set on a repeat. */
export type RevokedLease = SecretLease & { transitioned: boolean };

export async function revokeLease(
  leaseId: string,
  identity: CallerIdentity,
  /** The lease's record_version as last read. Omitted, it is read now. The
   *  service refuses a revoke without If-Match (428, API-3). */
  recordVersion?: number,
): Promise<ApiWriteResult<RevokedLease>> {
  let version = recordVersion;
  if (version === undefined) {
    const current = await getLease(leaseId, identity);
    if (!current.ok) return { ok: false, error: current.error };
    version = current.data.record_version;
  }
  return apiPost<RevokedLease>(
    "secretVault",
    `/v1/secrets/leases/${encodeURIComponent(leaseId)}/revoke`,
    {},
    { identity, purposeContext: PURPOSE.leaseRevocation, extraHeaders: ifMatch(version) },
  );
}

export type AuditFilters = {
  principal?: string;
  secretPath?: string;
  eventType?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
};

/** The append-only access audit log. Every request, grant, denial, revocation,
 *  and rotation — denials included, which is what makes it evidence. */
export async function listSecretAudit(
  caller: Caller,
  filters: AuditFilters = {},
): Promise<ApiResult<SecretAuditEntry[]>> {
  const result = await apiGet<SecretAuditEntry[]>("secretVault", "/v1/secrets/audit", {
    query: {
      principal: filters.principal,
      secret_path: filters.secretPath,
      event_type: filters.eventType,
      from: filters.from,
      to: filters.to,
      limit: filters.limit,
      offset: filters.offset,
    },
    // The service's audit filter had no tenant field at all, so this log was
    // readable across every tenant. It is now scoped to the verified header.
    identity: callerIdentity(caller),
  });

  if (!result.ok) return result;
  if (!Array.isArray(result.data)) {
    return {
      ok: false,
      error: {
        kind: "malformed",
        message: "secret-vault-integration-svc returned a non-array audit list",
      },
    };
  }
  return { ok: true, data: result.data };
}

// ─── Break-glass register ────────────────────────────────────────────────────

/** A time-boxed, evidence-backed window that makes emergency retrieval of one
 *  path possible. Holds no material. Status: ACTIVE | REVOKED | EXPIRED. */
export type SharedSecretException = {
  exception_id: string;
  secret_path: string;
  reason: string;
  evidence_reference: string;
  approved_by_principal_id: string;
  tenant_id: string | null;
  expires_at: string;
  status: "ACTIVE" | "REVOKED" | "EXPIRED" | string;
  created_at: string;
  revoked_at: string | null;
  revoked_by: string | null;
  /** API-3: revoke names it as If-Match "v<record_version>". */
  record_version?: number;
};

/**
 * Open a break-glass window on one path: an evidence-backed, time-boxed
 * override (SECRET_EXCEPTION_CREATE, platform scope). The caller is recorded as
 * its approver and may NOT then retrieve under it: a second person does.
 * No tenantId = it applies to every tenant.
 */
export async function createSharedSecretException(input: {
  secretPath: string;
  reason: string;
  evidenceReference: string;
  expiresAt: string;
  tenantId?: string;
  identity: Identity & { principalId: string; tenantId: string };
}): Promise<ApiWriteResult<SharedSecretException>> {
  return apiPost<SharedSecretException>(
    "secretVault",
    "/v1/shared-secret-exceptions",
    {
      secret_path: input.secretPath,
      reason: input.reason,
      evidence_reference: input.evidenceReference,
      expires_at: input.expiresAt,
      ...(input.tenantId ? { tenant_id: input.tenantId } : {}),
    },
    { identity: input.identity, purposeContext: PURPOSE.exceptionAdministration },
  );
}

/** Close an ACTIVE exception before it expires (If-Match = its record_version). */
export async function revokeSharedSecretException(input: {
  exceptionId: string;
  recordVersion?: number;
  identity: Identity & { principalId: string; tenantId: string };
}): Promise<ApiWriteResult<SharedSecretException | { exception_id: string; status: string }>> {
  return apiPost<SharedSecretException | { exception_id: string; status: string }>(
    "secretVault",
    `/v1/shared-secret-exceptions/${encodeURIComponent(input.exceptionId)}/revoke`,
    {},
    { identity: input.identity, purposeContext: PURPOSE.exceptionAdministration, extraHeaders: ifMatch(input.recordVersion) },
  );
}

/**
 * Break-glass: take the raw value out under an ACTIVE exception for the path
 * (SECRET_EMERGENCY_RETRIEVAL). Refused 403 no_active_exception without one,
 * and exception_self_approval for the person who opened it. The vault records
 * EMERGENCY_RETRIEVAL before it releases anything. The value is handed to the
 * one person who asked, once: never stored, logged or cached by this console.
 */
export async function emergencyRetrieval(input: {
  secretPolicyId: string;
  requestId: string;
  reason: string;
  identity: Identity & { principalId: string; tenantId: string };
}): Promise<ApiWriteResult<{ secret_policy_id: string; secret_path: string; material_base64: string }>> {
  return apiPost<{ secret_policy_id: string; secret_path: string; material_base64: string }>(
    "secretVault",
    `/v1/secret-policies/${encodeURIComponent(input.secretPolicyId)}/emergency-retrieval`,
    { request_id: input.requestId, reason: input.reason },
    { identity: input.identity, purposeContext: PURPOSE.emergencyRetrieval, correlationId: input.requestId },
  );
}

/** The break-glass register. Needs the SECRET_EXCEPTION_LIST action, so a 403
 *  here means the reader's role does not see it, not that it is empty. */
export async function listSharedSecretExceptions(
  identity: Identity & { principalId: string; tenantId: string },
  filters: { status?: string; secretPath?: string } = {},
): Promise<ApiResult<SharedSecretException[]>> {
  const result = await apiGet<SharedSecretException[]>("secretVault", "/v1/shared-secret-exceptions", {
    query: { status: filters.status, secret_path: filters.secretPath },
    identity,
  });
  if (!result.ok) return result;
  if (!Array.isArray(result.data)) {
    return {
      ok: false,
      error: { kind: "malformed", message: "secret-vault-integration-svc returned a non-array exception list" },
    };
  }
  return { ok: true, data: result.data };
}

// ─── Derived views ───────────────────────────────────────────────────────────

export type LeaseStats = {
  live: number;
  revoked: number;
  expired: number;
  /** Leases whose status is still GRANTED but whose expires_at has passed. The
   *  service has no expiry sweep, so these sit as GRANTED indefinitely. */
  staleGranted: number;
};

/**
 * Roll up leases, separating "GRANTED and still valid" from "GRANTED but past
 * its expiry".
 *
 * That separation matters: nothing in this service transitions a lease to
 * EXPIRED. `status` stays GRANTED forever, and only `expires_at` says otherwise,
 * so counting raw statuses would report expired access as live.
 */
export function summariseLeases(leases: SecretLease[], now = Date.now()): LeaseStats {
  let live = 0;
  let revoked = 0;
  let expired = 0;
  let staleGranted = 0;

  for (const lease of leases) {
    if (lease.status === "REVOKED") {
      revoked += 1;
      continue;
    }
    if (lease.status === "EXPIRED") {
      expired += 1;
      continue;
    }
    // staleGranted is a canary, not an expected state. The service computes
    // status on read (`GRANTED AND expires_at < NOW() -> EXPIRED`), so a lease
    // that still says GRANTED past its expiry means something bypassed that
    // read path — a raw stored status, or a changed expiry contract. Counting it
    // separately keeps it from being reported as live.
    if (new Date(lease.expires_at).getTime() <= now) staleGranted += 1;
    else live += 1;
  }

  return { live, revoked, expired, staleGranted };
}

/** Whether a lease still grants access right now, by expiry rather than status. */
export function isLeaseLive(lease: SecretLease, now = Date.now()): boolean {
  return lease.status === "GRANTED" && new Date(lease.expires_at).getTime() > now;
}

/** allowed_workload_ids as a string array, whatever the service stored. */
export function allowedWorkloads(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((entry): entry is string => typeof entry === "string");
}

/**
 * What a failure was about, when the error code alone cannot say.
 *
 * `invalid_transition` is returned by two unrelated routes — activating a
 * non-DRAFT version and revoking a terminal lease — so the code on its own is
 * not enough to explain the failure. The caller knows which route it invoked;
 * this carries that through.
 */
export type VaultErrorSubject = "version" | "lease";

/** Turn a backend failure into something an operator can act on. */
export function explainSecretVaultError(message: string, subject?: VaultErrorSubject): string {
  if (message.includes("no_applicable_secret_policy")) {
    return "No ACTIVE secret policy covers that path and scope, so access was refused. This service denies by absence — an unconfigured secret is an inaccessible one. Check that a version exists AND has been activated.";
  }
  if (message.includes("access_denied")) {
    return "A policy was found and it does not list this principal in allowed_workload_ids. This is a genuine denial, and it is recorded in the audit log as one.";
  }
  // A rotate of a path that never had a value stored. The service used to answer
  // 503 store_unavailable here, which read as "the database is down".
  if (message.includes("secret_material_not_found")) {
    return "This secret has no stored value yet, so there is nothing to rotate. Store a value first (Details → Store a value). Nothing was changed.";
  }
  if (message.includes("vault_backend_unavailable")) {
    return "The vault backend could not be reached, so nothing was stored, rotated or issued. Try again in a minute.";
  }
  if (message.includes("secret_policy_version_conflict")) {
    return "A version with this scope and effective date already exists with different allowed workloads. Create a new version rather than restating this one.";
  }
  if (message.includes("secret_policy_conflict")) {
    return "That secret path is already registered with a different class. Paths are unique — this is a redefinition, not a retry.";
  }
  // Checked before secret_policy_not_found: the version code is the more
  // specific of the two, matching how secret_policy_version_conflict precedes
  // secret_policy_conflict above.
  if (message.includes("secret_policy_version_not_found")) {
    return "That version does not exist under this policy. Check the version ID — and that it belongs to the policy ID in the field above it, because a version from a different policy reads as absent here.";
  }
  if (message.includes("secret_policy_not_found")) {
    return "That secret policy does not exist.";
  }
  if (message.includes("lease_not_found")) {
    return "That lease does not exist.";
  }
  if (message.includes("invalid_transition")) {
    if (subject === "version") {
      // Verified against the live service: only DRAFT → ACTIVE is allowed, and
      // re-activating an ACTIVE version is a 200 no-op (now reported via the
      // response's `transitioned` flag) rather than a conflict. So a 409 here
      // means the version was SUPERSEDED by a newer one activated in the same
      // scope — not that it is already in force.
      return "This version was SUPERSEDED by a newer one activated for the same scope, and a superseded version cannot be brought back. Only a DRAFT version can be activated — create a new version instead.";
    }
    if (subject === "lease") {
      // Not "already REVOKED": that case is a 200 returning the record
      // unchanged. A 409 means the lease reads EXPIRED, which is the ordinary
      // end of its life — status is computed on every read as
      // `GRANTED AND expires_at < NOW() -> EXPIRED`, so it needs no sweep and no
      // external write. Verified live against a one-second lease.
      return "This lease has passed its expiry, so it already grants nothing and only a GRANTED lease can be revoked. Nothing needs doing — expiry is evaluated whenever the lease is read, so this access ended on its own.";
    }
    return "That transition is not legal from the record's current state: a version can only be activated while DRAFT, and a lease can only be revoked while GRANTED.";
  }
  if (message.includes("invalid_classification")) {
    return "Data classification must be PUBLIC, INTERNAL, CONFIDENTIAL, or RESTRICTED.";
  }
  if (message.includes("max_lease_duration_seconds")) {
    return "Maximum lease duration must be greater than zero seconds.";
  }
  if (message.includes("material_base64")) {
    return "The secret material must be valid base64.";
  }
  if (message.includes("invalid_policy_payload")) {
    return "The matched policy version has an unreadable allowed_workload_ids list, so authorization could not be determined and access was refused.";
  }
  if (message.includes("missing_field")) {
    return `A required field was empty: ${message.split("missing_field").pop()?.trim() || "check the form"}.`;
  }
  if (message.includes("store_unavailable")) {
    return "secret-vault-integration-svc could not reach its database. Nothing was written.";
  }
  // Checked before the generic tenant cases below: this one is about the shape
  // of an id, not about scope. The service used to answer 503 store_unavailable
  // for a malformed id -- a caller's own mistake reported as an outage -- and
  // now names the offending parameter instead.
  if (message.includes("invalid_path_parameter")) {
    return "One of the IDs in that request is not a UUID. Check the ID fields above -- a truncated paste is the usual cause.";
  }
  if (message.includes("authorization_denied")) {
    return "authorization-svc refused this action for your principal. You need the matching SECRET_* grant on the platform scope, not just access to this page.";
  }
  if (message.includes("authz_unavailable")) {
    return "authorization-svc could not be reached, so the action was refused rather than allowed. This is a dependency outage, not a permissions problem -- nothing was written.";
  }
  if (message.includes("tenant_scope_mismatch")) {
    return "The tenant in the request body is not the tenant you are signed in as. A version can only be published into your own tenant's scope.";
  }
  if (message.includes("tenant_scope_missing")) {
    return "No tenant scope reached the service. The gateway sets it from a verified identity -- sign in again.";
  }
  if (message.includes("envelope_incomplete")) {
    return "The request was missing a mandatory service-contract header and was refused before reaching a handler. Every write here needs a purpose, an idempotency key, and the caller's identity.";
  }
  if (message.includes("invalid_scope")) {
    return "A global version (no tenant) cannot name a legal entity -- that scope would govern every tenant while naming an entity inside one of them. Set a tenant, or clear the legal entity.";
  }
  if (message.includes("request_too_large")) {
    return "That request body exceeded the 256 KiB cap. Secret material is meant to be a credential, not a file.";
  }
  return message;
}
