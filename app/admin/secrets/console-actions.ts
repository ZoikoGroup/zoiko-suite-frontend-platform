"use server";

// Server Actions behind the Secret Vault console's dialogs
// (components/admin/secrets/console/actions-client.tsx). Each returns the
// shared AuthzResult, so ActionDialog shows a refusal beside the form and a
// success as a plain result. None of them refreshes the page: the dialog does
// that when the reader closes the result.
//
// The vault decides everything: who may register, activate, seed, rotate or
// end a lease (SECRET_* actions checked with authorization-svc), and who may
// get a lease (the secret's allow list). The console only catches empty fields.
//
// Secret values never come back out. A value typed into "Register secret" goes
// straight to the vault; a lease token minted by "Request access" is dropped
// here, before anything reaches the browser.

import { cookies } from "next/headers";
import { SESSION_COOKIE, decodeSession, type SessionIdentity } from "@/lib/auth";
import {
  DATA_CLASSIFICATIONS,
  SECRET_CLASSES,
  activateSecretPolicyVersion,
  brokerSecret,
  createSecretPolicy,
  createSecretPolicyVersion,
  createSharedSecretException,
  emergencyRetrieval,
  explainSecretVaultError,
  putSecretMaterial,
  revokeLease,
  revokeSharedSecretException,
  rotateSecret,
} from "@/lib/api/secret-vault";
import type { EmergencyResult } from "./state";
import type { ApiError } from "@/lib/api/client";
import type { AuthzResult } from "@/app/admin/authorization/state";

const EXPIRED: AuthzResult = { status: "signin", message: "Your session has expired. Sign in again." };

async function requireIdentity(): Promise<SessionIdentity | null> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.email || !session.principalId || !session.tenantId) return null;
  return { principalId: session.principalId, tenantId: session.tenantId, legalEntityId: session.legalEntityId };
}

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

function fail(error: ApiError, what: string, subject?: "lease" | "version"): AuthzResult {
  if (error.status === 401) return { status: "signin", message: "The vault did not accept your sign-in. Sign in again, then repeat this." };
  if (error.message.includes("authorization_denied") || (error.status === 403 && !error.message.includes("access_denied")))
    return { status: "refused", message: `Your role is not allowed to ${what}. Nothing was changed.` };
  if (error.kind === "unreachable" || error.kind === "timeout")
    return { status: "error", message: "The vault service could not be reached, so nothing was changed. Try again in a minute." };
  const message = explainSecretVaultError(error.message, subject);
  return { status: error.status && error.status < 500 ? "refused" : "error", message };
}

// ── Register a secret: path → access rule → activate → (value) ───────────────

const LEASE_MINUTES = [5, 15, 60, 240, 1440];
/** "Rotate automatically every" choices, in days; 0 = no schedule. */
const ROTATE_DAYS = [0, 30, 60, 90, 180, 365];

export async function registerSecretAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const path = text(fd, "secret_path");
  const cls = text(fd, "secret_class");
  const classification = text(fd, "data_classification");
  const rawScope = text(fd, "scope");
  const scope = rawScope === "global" ? "global" : rawScope === "entity" ? "entity" : "tenant";
  const minutes = Number(text(fd, "lease_minutes"));
  const workloads = text(fd, "workloads")
    .split(/[\n,]/)
    .map((w) => w.trim())
    .filter(Boolean);
  const value = String(fd.get("value") ?? "");

  if (!path) return { status: "refused", message: "Give the secret a path, for example payments/prod/processor-credential." };
  if (/\s/.test(path)) return { status: "refused", message: "A path cannot contain spaces. Use / and - to separate words." };
  if (!(SECRET_CLASSES as readonly string[]).includes(cls)) return { status: "refused", message: "Choose what kind of secret this is." };
  if (!(DATA_CLASSIFICATIONS as readonly string[]).includes(classification)) return { status: "refused", message: "Choose a data classification." };
  if (!LEASE_MINUTES.includes(minutes)) return { status: "refused", message: "Choose how long one lease may last." };
  const rotateDays = Number(text(fd, "rotate_days") || "0");
  if (!ROTATE_DAYS.includes(rotateDays)) return { status: "refused", message: "Choose how often the vault rotates it, or Off." };
  if (scope === "entity" && !identity.legalEntityId) return { status: "refused", message: "Your sign-in names no legal entity, so a rule for your legal entity cannot be made. Choose your tenant or all tenants." };

  const caller = { principalId: identity.principalId, callerTenantId: identity.tenantId };
  const done: { label: string; value: string }[] = [];

  // 1. The path. A repeat with the same type is a replay, not an error.
  const policy = await createSecretPolicy({ secretPath: path, secretClass: cls, dataClassification: classification, ...caller });
  if (!policy.ok) return fail(policy.error, "register secrets");
  done.push({ label: "Registered", value: policy.status === 201 ? path : `${path} (already registered)` });

  // 2. The access rule (who may use it, how long a lease lasts), as a draft.
  const version = await createSecretPolicyVersion({
    secretPolicyId: policy.data.secret_policy_id,
    allowedWorkloadIds: workloads,
    maxLeaseDurationSeconds: minutes * 60,
    effectiveFrom: new Date().toISOString(),
    tenantId: scope === "global" ? undefined : identity.tenantId,
    legalEntityId: scope === "entity" ? identity.legalEntityId : undefined,
    rotationIntervalSeconds: rotateDays ? rotateDays * 86_400 : undefined,
    ...caller,
  });
  if (!version.ok) {
    const f = fail(version.error, "set access rules");
    return { ...f, message: `The path was registered, but its access rule was not saved: ${f.message}`, details: done };
  }

  // 3. Activate it: until then the vault ignores the rule.
  const active = await activateSecretPolicyVersion({
    secretPolicyId: policy.data.secret_policy_id,
    versionId: version.data.secret_policy_version_id,
    recordVersion: version.data.record_version,
    ...caller,
  });
  if (!active.ok) {
    const f = fail(active.error, "activate access rules", "version");
    return { ...f, message: `The path and its rule were saved, but the rule is not switched on: ${f.message}`, details: done };
  }
  done.push({ label: "Who can use it", value: workloads.length ? workloads.join(", ") : "Nobody yet (locked)" });
  done.push({ label: "Lease length", value: minutes >= 60 ? `${minutes / 60} h` : `${minutes} min` });
  done.push({ label: "Automatic rotation", value: rotateDays ? `Every ${rotateDays} days` : "Off (rotate by hand)" });

  // 4. The value, if one was given. Sent once, never echoed back.
  if (value) {
    const stored = await putSecretMaterial({
      secretPolicyId: policy.data.secret_policy_id,
      materialBase64: Buffer.from(value, "utf-8").toString("base64"),
      ...caller,
    });
    if (!stored.ok) {
      const f = fail(stored.error, "store secret values");
      return { ...f, message: `The secret is registered and its rule is on, but the value was not stored: ${f.message}`, details: done };
    }
    done.push({ label: "Value", value: "Stored encrypted in the vault" });
  } else {
    done.push({ label: "Value", value: "Not stored yet — leases will fail until it is" });
  }

  return {
    status: "done",
    message: workloads.length
      ? "The secret is registered and switched on. Listed workloads can now ask the vault for a short lease."
      : "The secret is registered but locked: no workload is on its allow list yet.",
    details: done,
  };
}

// ── Change who can use it (a new rule version, switched on) ──────────────────

/** The longest lease the dialog offers: 24 hours. */
const MAX_LEASE_SECONDS = 86_400;

/**
 * Replace a secret's access rule: who may ask for a lease, and how long one
 * lasts. The vault keeps rules as versions, so this adds a version in the SAME
 * scope as the current one (tenant, all tenants or one legal entity), carrying
 * its automatic rotation, and switches it on. Switching it on replaces the old
 * version, which stays in the rule history.
 */
export async function changeAccessAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const id = text(fd, "secret_policy_id");
  const path = text(fd, "secret_path");
  const seconds = Number(text(fd, "lease_seconds"));
  const rotation = Number(text(fd, "rotation_seconds") || "0");
  const workloads = [
    ...new Set(
      text(fd, "workloads")
        .split(/[\n,]/)
        .map((w) => w.trim())
        .filter(Boolean),
    ),
  ];
  if (!id) return { status: "refused", message: "No secret was named." };
  if (!Number.isInteger(seconds) || seconds < 60 || seconds > MAX_LEASE_SECONDS) return { status: "refused", message: "Choose how long one lease may last." };
  if (workloads.some((w) => /\s/.test(w))) return { status: "refused", message: "A workload ID cannot contain spaces. Put one ID on each line." };
  const rawScope = text(fd, "scope");
  const scope = rawScope === "global" ? "global" : rawScope === "entity" ? "entity" : "tenant";
  const entity = text(fd, "legal_entity_id");
  if (scope === "entity" && !/^[0-9a-f-]{36}$/i.test(entity)) return { status: "refused", message: "This rule's legal entity could not be read. Reload the page and try again." };

  const caller = { principalId: identity.principalId, callerTenantId: identity.tenantId };
  const version = await createSecretPolicyVersion({
    secretPolicyId: id,
    allowedWorkloadIds: workloads,
    maxLeaseDurationSeconds: seconds,
    effectiveFrom: new Date().toISOString(),
    // Same scope as the current rule. The tenant is always the reader's own,
    // never one named by the form.
    tenantId: scope === "global" ? undefined : identity.tenantId,
    legalEntityId: scope === "entity" ? entity : undefined,
    rotationIntervalSeconds: rotation > 0 ? rotation : undefined,
    ...caller,
  });
  if (!version.ok) return fail(version.error, "change access rules");

  const active = await activateSecretPolicyVersion({
    secretPolicyId: id,
    versionId: version.data.secret_policy_version_id,
    recordVersion: version.data.record_version,
    ...caller,
  });
  if (!active.ok) {
    const f = fail(active.error, "switch on access rules", "version");
    return { ...f, message: `The new rule was saved as a draft, but it is not switched on, so the old one still applies: ${f.message}` };
  }
  const details = [
    { label: "Secret", value: path || id },
    { label: "Who can use it", value: workloads.length ? workloads.join(", ") : "Nobody (locked)" },
    { label: "Lease length", value: seconds >= 3600 ? `${seconds / 3600} h` : `${Math.round(seconds / 60)} min` },
  ];
  return {
    status: "done",
    message: workloads.length
      ? "The new rule is on. Only the listed workloads can ask for a lease from now on; the old rule is kept in the history."
      : "The new rule is on and the secret is locked: the vault refuses every request until a workload is added.",
    details,
  };
}

// ── Store a value ────────────────────────────────────────────────────────────

/** Store (or replace) a secret's value by hand. Sent once, never echoed back. */
export async function storeValueAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;
  const id = text(fd, "secret_policy_id");
  const value = String(fd.get("value") ?? "");
  if (!id) return { status: "refused", message: "No secret was named." };
  if (!value.trim()) return { status: "refused", message: "Type the value to store." };
  const stored = await putSecretMaterial({
    secretPolicyId: id,
    materialBase64: Buffer.from(value, "utf-8").toString("base64"),
    principalId: identity.principalId,
    callerTenantId: identity.tenantId,
  });
  if (!stored.ok) return fail(stored.error, "store secret values");
  return {
    status: "done",
    message: "The value is stored encrypted in the vault. Workloads on the allow list get it through a short lease; it is never shown on this page.",
    details: [{ label: "Secret", value: stored.data.secret_path }],
  };
}

// ── Request access (a lease for yourself) ────────────────────────────────────

export async function requestAccessAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;
  const path = text(fd, "secret_path");
  if (!path) return { status: "refused", message: "No secret was named." };

  const result = await brokerSecret({
    secretPath: path,
    requestId: text(fd, "request_id") || crypto.randomUUID(),
    principalId: identity.principalId,
    tenantId: identity.tenantId,
    callerTenantId: identity.tenantId,
  });
  if (!result.ok) {
    const { status, message } = result.error;
    if (status === 403 && message.includes("access_denied"))
      return { status: "refused", message: "Refused: you are not on this secret's allow list. The refusal is recorded in the audit log." };
    if (status === 404) return { status: "refused", message: "Refused: no switched-on access rule covers this secret in your scope." };
    if (message.includes("vault_backend_unavailable"))
      return { status: "error", message: "The rule allows you, but the vault holds no value for this secret yet, so no lease was issued." };
    return fail(result.error, "request access");
  }
  // The token is a live credential: dropped here, never sent to the browser.
  const { lease_id, expires_at } = result.data;
  return {
    status: "done",
    message: "Access granted. A short-lived lease was issued to you; the value itself is never shown on this page.",
    details: [
      { label: "Lease", value: lease_id },
      { label: "Ends", value: new Date(expires_at).toUTCString() },
    ],
  };
}

// ── Rotate now ───────────────────────────────────────────────────────────────

export async function rotateSecretAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;
  const id = text(fd, "secret_policy_id");
  if (!id) return { status: "refused", message: "No secret was named." };

  const result = await rotateSecret({
    secretPolicyId: id,
    requestId: text(fd, "request_id") || crypto.randomUUID(),
    principalId: identity.principalId,
    callerTenantId: identity.tenantId,
  });
  if (!result.ok) return fail(result.error, "rotate secrets");
  const n = result.data.revoked_lease_count;
  return {
    status: "done",
    message: `Rotated. The vault replaced the value and ended ${n === 1 ? "1 live lease" : `${n} live leases`}; workloads ask again for a fresh lease.`,
    details: [
      { label: "Secret", value: result.data.secret_path },
      { label: "Rotated at", value: new Date(result.data.rotated_at).toUTCString() },
    ],
  };
}

// ── End a lease early ────────────────────────────────────────────────────────

export async function endLeaseAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;
  const leaseId = text(fd, "lease_id");
  if (!leaseId) return { status: "refused", message: "No lease was named." };

  const known = Number(text(fd, "lease_version"));
  const result = await revokeLease(leaseId, { principalId: identity.principalId, tenantId: identity.tenantId }, known > 0 ? known : undefined);
  if (!result.ok) {
    if (result.error.status === 409) return { status: "done", message: "This lease had already expired, so it grants nothing. Nothing needed doing." };
    return fail(result.error, "end leases", "lease");
  }
  return result.data.transitioned
    ? { status: "done", message: "Lease ended. The workload must ask the vault again to regain access, and the revocation is in the audit log." }
    : { status: "done", message: "This lease was already ended. Nothing was changed." };
}

// ── Emergency access (break-glass) ───────────────────────────────────────────

/** How long a break-glass window may stay open, in hours. */
const WINDOW_HOURS = [1, 4, 24, 72];

/**
 * Open a break-glass window on one path: an exception with a reason, an
 * evidence reference and an expiry. The opener is its approver and may not
 * retrieve under it themselves: a second person does.
 */
export async function openExceptionAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;
  const path = text(fd, "secret_path");
  const reason = text(fd, "reason");
  const evidence = text(fd, "evidence_reference");
  const hours = Number(text(fd, "hours"));
  if (!path) return { status: "refused", message: "No secret was named." };
  if (reason.length < 10) return { status: "refused", message: "Say why emergency access is needed, in at least 10 characters." };
  if (!evidence) return { status: "refused", message: "Give the incident or ticket that justifies it, for example INC-2041." };
  if (!WINDOW_HOURS.includes(hours)) return { status: "refused", message: "Choose how long the window stays open." };
  const global = text(fd, "scope") === "global";
  const r = await createSharedSecretException({
    secretPath: path,
    reason,
    evidenceReference: evidence,
    expiresAt: new Date(Date.now() + hours * 3_600_000).toISOString(),
    tenantId: global ? undefined : identity.tenantId,
    identity: { principalId: identity.principalId, tenantId: identity.tenantId },
  });
  if (!r.ok) {
    if (r.error.status === 409) return { status: "refused", message: "An emergency window like this one is already recorded for this secret." };
    return fail(r.error, "open emergency access");
  }
  return {
    status: "done",
    message: `Emergency access to ${path} is open until ${new Date(r.data.expires_at).toUTCString()}. Someone other than you can now retrieve the value once; you cannot.`,
    details: [
      { label: "Evidence", value: r.data.evidence_reference },
      { label: "Applies to", value: r.data.tenant_id ? "Your tenant" : "All tenants" },
    ],
  };
}

/** Close a break-glass window before it expires. */
export async function revokeExceptionAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;
  const id = text(fd, "exception_id");
  if (!id) return { status: "refused", message: "No window was named." };
  const version = Number(text(fd, "record_version"));
  const r = await revokeSharedSecretException({
    exceptionId: id,
    recordVersion: version > 0 ? version : undefined,
    identity: { principalId: identity.principalId, tenantId: identity.tenantId },
  });
  if (!r.ok) {
    if (r.error.status === 412) return { status: "refused", message: "This window changed since the page loaded. Close this, let the page refresh, and try again." };
    if (r.error.status === 409) return { status: "done", message: "This window had already expired, so nothing was open." };
    return fail(r.error, "close emergency access");
  }
  return "status" in r.data && r.data.status === "already_revoked"
    ? { status: "done", message: "This window was already closed. Nothing was changed." }
    : { status: "done", message: "Emergency access is closed. Nobody can retrieve the value under it any more; it stays on record." };
}

/**
 * Break-glass retrieval: the vault checks for an open window on the path, that
 * the caller did not open it, and records EMERGENCY_RETRIEVAL before it
 * releases the value. The value goes only to this caller's dialog.
 */
export async function emergencyRetrievalAction(_prev: EmergencyResult, fd: FormData): Promise<EmergencyResult> {
  const identity = await requireIdentity();
  if (!identity) return { status: "signin", message: "Your session has expired. Sign in again." };
  const id = text(fd, "secret_policy_id");
  const reason = text(fd, "reason");
  if (!id) return { status: "refused", message: "No secret was named." };
  if (reason.length < 10) return { status: "refused", message: "Say why you need the value, in at least 10 characters. It is recorded with the retrieval." };
  const r = await emergencyRetrieval({
    secretPolicyId: id,
    requestId: text(fd, "request_id") || crypto.randomUUID(),
    reason,
    identity: { principalId: identity.principalId, tenantId: identity.tenantId },
  });
  if (!r.ok) {
    const m = r.error.message;
    if (m.includes("exception_self_approval")) return { status: "refused", message: "You opened this emergency window, so you cannot use it. Someone else must retrieve the value." };
    if (m.includes("no_active_exception")) return { status: "refused", message: "No emergency window is open for this secret. Open one first; then someone other than you retrieves." };
    if (m.includes("evidence_unavailable")) return { status: "error", message: "The vault could not record the retrieval, so it released nothing. Try again shortly." };
    if (m.includes("vault_backend_unavailable")) return { status: "error", message: "The vault holds no readable value for this secret right now. Nothing was released." };
    const f = fail(r.error, "use emergency retrieval");
    return { status: f.status === "signin" ? "signin" : f.status === "refused" ? "refused" : "error", message: f.message };
  }
  let material: string;
  try {
    material = Buffer.from(r.data.material_base64, "base64").toString("utf-8");
  } catch {
    material = r.data.material_base64;
  }
  return { status: "done", message: "Retrieved. The vault recorded this retrieval with your name and reason.", material, path: r.data.secret_path };
}
