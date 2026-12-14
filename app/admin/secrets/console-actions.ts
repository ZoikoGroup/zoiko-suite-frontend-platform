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
  explainSecretVaultError,
  putSecretMaterial,
  revokeLease,
  rotateSecret,
} from "@/lib/api/secret-vault";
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

export async function registerSecretAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const path = text(fd, "secret_path");
  const cls = text(fd, "secret_class");
  const classification = text(fd, "data_classification");
  const scope = text(fd, "scope") === "global" ? "global" : "tenant";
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
