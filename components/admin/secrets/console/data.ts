// Secret Vault console: the reads one render needs, live with the reader's own
// session, mapped into lib/secret-vault-console.ts's Input.
//
// secret-vault-integration-svc has no "list every secret" route: it answers
// which ACTIVE rules apply per secret class, so the register is one read per
// class. Leases and the audit log are tenant-scoped by the service and paged
// 200 at a time (newest first); the page reads a bounded number of pages and
// says so when it stops early. A read that fails is named under "Partial data"
// and its figures show "—", never zero.

import { cache } from "react";
import type { SessionIdentity } from "@/lib/auth";
import { apiGet, type ApiError, type ApiResult } from "@/lib/api/client";
import { serviceUrl } from "@/lib/api/config";
import {
  SECRET_CLASSES,
  listSecretPolicyVersions,
  listSharedSecretExceptions,
  type ApplicableSecretPolicyVersion,
  type SecretAuditEntry,
  type SecretLease,
  type SecretPolicyVersion,
} from "@/lib/api/secret-vault";
import { DAY, WINDOW_DAYS, buildModel, type Input, type Model, type Probe } from "@/lib/secret-vault-console";

const PAGE = 200;
const MAX_PAGES = 5;

export type VaultData = { input: Input; model: Model; problems: string[] };

function why(e: ApiError): string {
  if (e.status === 401) return "the vault did not accept your sign-in. Sign out and sign in again";
  if (e.status === 403) return "your role is not granted this read";
  if (e.status === 503) return "the vault could not reach its database or a dependency just now";
  if (e.kind === "unreachable") return "the vault service is not reachable";
  if (e.kind === "timeout") return "the vault service did not answer in time";
  return e.message;
}

/** Up to MAX_PAGES pages of a list route that pages with limit/offset. */
async function pages<T>(path: string, identity: SessionIdentity, query: Record<string, string | undefined>): Promise<ApiResult<{ rows: T[]; capped: boolean }>> {
  const rows: T[] = [];
  for (let n = 0; n < MAX_PAGES; n++) {
    const r = await apiGet<T[]>("secretVault", path, { identity, query: { ...query, limit: PAGE, offset: n * PAGE } });
    if (!r.ok) return r;
    if (!Array.isArray(r.data)) return { ok: false, error: { kind: "malformed", message: `${path} answered in an unexpected shape` } };
    rows.push(...r.data);
    if (r.data.length < PAGE) return { ok: true, data: { rows, capped: false } };
  }
  return { ok: true, data: { rows, capped: true } };
}

async function probe(): Promise<Probe> {
  const started = Date.now();
  try {
    const res = await fetch(`${serviceUrl("secretVault")}/readyz`, { signal: AbortSignal.timeout(1500), cache: "no-store" });
    const latencyMs = Date.now() - started;
    return res.ok ? { state: "ready", latencyMs } : { state: "not-ready", httpStatus: res.status, latencyMs };
  } catch {
    return { state: "unreachable" };
  }
}

const rfc3339 = (t: number) => new Date(t).toISOString().replace(/\.\d{3}Z$/, "Z");

export const loadVault = cache(async (identity: SessionIdentity): Promise<VaultData> => {
  const now = Date.now();
  const problems: string[] = [];

  const [classReads, leasesRead, auditRead, rotationsRead, exceptionsRead, health] = await Promise.all([
    Promise.all(
      SECRET_CLASSES.map((cls) =>
        apiGet<ApplicableSecretPolicyVersion[]>("secretVault", "/v1/secret-policies", { identity, query: { secret_class: cls, tenant_id: identity.tenantId } }),
      ),
    ),
    pages<SecretLease>("/v1/secrets/leases", identity, {}),
    pages<SecretAuditEntry>("/v1/secrets/audit", identity, { from: rfc3339(now - WINDOW_DAYS * DAY) }),
    pages<SecretAuditEntry>("/v1/secrets/audit", identity, { event_type: "ROTATED" }),
    listSharedSecretExceptions(identity),
    probe(),
  ]);

  // Secrets: one read per class. All failing means the register is unreadable;
  // some failing means it is partial.
  const failed = classReads.flatMap((r, i) => (r.ok && Array.isArray(r.data) ? [] : [{ cls: SECRET_CLASSES[i], r }]));
  let versions: ApplicableSecretPolicyVersion[] | null = classReads.flatMap((r) => (r.ok && Array.isArray(r.data) ? r.data : []));
  if (failed.length === classReads.length) {
    versions = null;
    const first = failed[0].r;
    problems.push(`Secrets: ${first.ok ? "the vault answered in an unexpected shape" : why(first.error)}.`);
  } else if (failed.length) {
    problems.push(`${failed.length} of ${classReads.length} secret types could not be read (${failed.map((f) => f.cls.toLowerCase().replace(/_/g, " ")).join(", ")}).`);
  }

  if (!leasesRead.ok) problems.push(`Leases: ${why(leasesRead.error)}. Live lease counts show "—".`);
  else if (leasesRead.data.capped) problems.push(`Only the newest ${(PAGE * MAX_PAGES).toLocaleString()} leases were read.`);
  if (!auditRead.ok) problems.push(`Access audit log: ${why(auditRead.error)}. Request figures and the chart show "—".`);
  else if (auditRead.data.capped) problems.push(`Only the newest ${(PAGE * MAX_PAGES).toLocaleString()} audit entries of the last ${WINDOW_DAYS} days were read.`);
  if (!rotationsRead.ok) problems.push(`Rotation history: ${why(rotationsRead.error)}. "Last rotated" counts from when each rule took effect.`);
  // A 403 on the break-glass register is the role, not a fault: shown as "Not visible".
  if (!exceptionsRead.ok && exceptionsRead.error.status !== 403) problems.push(`Emergency-access register: ${why(exceptionsRead.error)}.`);

  const input: Input = {
    now,
    versions,
    leases: leasesRead.ok ? leasesRead.data.rows : null,
    audit: auditRead.ok ? auditRead.data.rows : null,
    rotations: rotationsRead.ok ? rotationsRead.data.rows : null,
    exceptions: exceptionsRead.ok ? exceptionsRead.data : null,
    health,
  };
  return { input, model: buildModel(input), problems };
});

/**
 * The audit log for a period longer than the page's own window (the Audit log
 * tab's 90 days). Read only when that tab asks for it. Its failure is reported
 * by the tab itself, not under "Partial data".
 */
export async function loadAuditPeriod(identity: SessionIdentity, days: number): Promise<{ rows: SecretAuditEntry[] | null; problem: string | null; capped: boolean }> {
  const r = await pages<SecretAuditEntry>("/v1/secrets/audit", identity, { from: rfc3339(Date.now() - days * DAY) });
  if (!r.ok) return { rows: null, problem: `The audit log for the last ${days} days could not be read: ${why(r.error)}.`, capped: false };
  return { rows: r.data.rows, problem: null, capped: r.data.capped };
}

/** Every version of one secret's access rule, for the details card's rule history. */
export async function loadRuleHistory(identity: SessionIdentity, secretPolicyId: string): Promise<{ versions: SecretPolicyVersion[] | null; problem: string | null }> {
  const r = await listSecretPolicyVersions(secretPolicyId, identity);
  if (!r.ok) return { versions: null, problem: `The rule history could not be read: ${why(r.error)}.` };
  return { versions: r.data, problem: null };
}
