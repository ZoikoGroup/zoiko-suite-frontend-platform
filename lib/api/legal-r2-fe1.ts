// Reads for the Round 2 Legal console, part fe1 (IP review pack constraints and retirement preview, signing authority
// profiles, permit lifecycle). Shapes follow contract-lifecycle-svc and filing-tracker-svc openapi.yaml.
//
// A read that failed is an error the page shows, never an empty list. Values are returned as the service sent them;
// nothing is defaulted and no state is inferred.

import { apiGet, type ApiResult, type Identity } from "./client";
import { explainRegisterError } from "./legal-registers";

export type Rec = Record<string, unknown>;
const enc = encodeURIComponent;

async function get(service: "contracts" | "filingTracker", path: string, identity: Identity, query?: Record<string, string | number | undefined>): Promise<ApiResult<Rec>> {
  const r = await apiGet<Rec>(service, path, { identity, query });
  if (!r.ok) return { ok: false, error: { ...r.error, message: explainRegisterError(r.error.message) } };
  return { ok: true, data: r.data ?? {} };
}

const list = (r: ApiResult<Rec>, key: string): ApiResult<Rec[]> => (r.ok ? { ok: true, data: Array.isArray(r.data[key]) ? (r.data[key] as Rec[]) : [] } : r);

// ── IP review (contract-lifecycle-svc) ──────────────────────────────────────

export async function listPackConstraints(identity: Identity, entity: string, status?: string): Promise<ApiResult<{ rows: Rec[]; notice: string }>> {
  const r = await get("contracts", "/v1/ip-review-pack-constraints", identity, { legal_entity_id: entity, status });
  if (!r.ok) return r;
  return { ok: true, data: { rows: Array.isArray(r.data.constraints) ? (r.data.constraints as Rec[]) : [], notice: [r.data.notice, r.data.note].filter((x) => typeof x === "string" && x).join(" ") } };
}

export async function listReviewPolicies(identity: Identity, entity: string): Promise<ApiResult<Rec[]>> {
  return list(await get("contracts", "/v1/ip-review-policies", identity, { legal_entity_id: entity }), "policies");
}

/** GET .../retirement-impact: writes nothing. Its `digest` must be sent back with the retirement. */
export function previewPolicyRetirement(identity: Identity, entity: string, policyId: string, successor?: string, exception?: string): Promise<ApiResult<Rec>> {
  return get("contracts", `/v1/ip-review-policies/${enc(policyId)}/retirement-impact`, identity, { legal_entity_id: entity, successor_policy_id: successor, exception_ref: exception });
}

// ── signing authority profiles (contract-lifecycle-svc) ─────────────────────

export async function listSigningProfiles(identity: Identity, filters: { status?: string; contract_type?: string; profile_legal_entity_id?: string; profile_key?: string }): Promise<ApiResult<Rec[]>> {
  return list(await get("contracts", "/v1/signing-authority-profiles", identity, filters), "profiles");
}

export const getSigningProfile = (identity: Identity, id: string): Promise<ApiResult<Rec>> => get("contracts", `/v1/signing-authority-profiles/${enc(id)}`, identity);

// ── permits (filing-tracker-svc) ────────────────────────────────────────────

export async function listPermitRegister(identity: Identity, entity: string, status?: string): Promise<ApiResult<Rec[]>> {
  return list(await get("filingTracker", "/v1/permits", identity, { legal_entity_id: entity, status, limit: 200 }), "permits");
}

export const getPermitDetail = (identity: Identity, id: string): Promise<ApiResult<Rec>> => get("filingTracker", `/v1/permits/${enc(id)}`, identity);

export type PermitSections = {
  changes: ApiResult<Rec[]>;
  conflicts: ApiResult<Rec[]>;
  facts: ApiResult<Rec[]>;
  evidence: ApiResult<Rec[]>;
  renewals: ApiResult<Rec[]>;
};

/** Each section is read on its own, so one that fails says so and the others still show. */
export async function readPermitSections(identity: Identity, id: string): Promise<PermitSections> {
  const p = `/v1/permits/${enc(id)}`;
  const [changes, conflicts, facts, evidence, renewals] = await Promise.all([
    get("filingTracker", `${p}/change-requests`, identity),
    get("filingTracker", `${p}/conflicts`, identity),
    get("filingTracker", `${p}/authority-facts`, identity),
    get("filingTracker", `${p}/evidence`, identity),
    get("filingTracker", `${p}/renewals`, identity),
  ]);
  return { changes: list(changes, "change_requests"), conflicts: list(conflicts, "conflicts"), facts: list(facts, "facts"), evidence: list(evidence, "evidence"), renewals: list(renewals, "renewals") };
}
