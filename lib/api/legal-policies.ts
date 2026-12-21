// Reads for the policy and binding registers of the CTO directive: voting policies and identity bindings
// (board-resolutions-svc, Q10), execution policies (contract-lifecycle-svc, Q11) and IP review cadence policies
// (contract-lifecycle-svc, Q15).
//
// The same rules as lib/api/legal-ops.ts: a read that failed is an error the page shows and never an empty list, and
// a value the service marks UNVERIFIED, NOT_CHECKED or NOT_CONFIGURED is carried into the text as it was given.
// Policy content is supplied by Legal. Nothing here supplies or defaults any of it.

import { apiGet, type ApiResult, type Identity } from "./client";
import type { ServiceName } from "./config";
import { explainRegisterError } from "./legal-registers";
import type { OpsDetail, OpsList } from "./legal-ops";

type Rec = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const day = (v: unknown): string => s(v).slice(0, 10);
const words = (v: string): string => v.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const arr = (v: unknown): Rec[] => (Array.isArray(v) ? (v as Rec[]) : []);
const strs = (v: unknown): string[] => (Array.isArray(v) ? (v as unknown[]).map(s).filter(Boolean) : []);
const version = (r: Rec): number | undefined => (typeof r.row_version === "number" && Number.isInteger(r.row_version) && r.row_version >= 1 ? r.row_version : undefined);
const by = (who: unknown, when: unknown): string => (s(who) ? `${s(who)}${when ? `, ${day(when)}` : ""}` : "—");

export type PolicyKind = "voting_policy" | "identity_binding" | "execution_policy" | "ip_review_policy";
export const POLICY_KINDS: readonly PolicyKind[] = ["voting_policy", "identity_binding", "execution_policy", "ip_review_policy"];
export const isPolicyKind = (k: string): k is PolicyKind => (POLICY_KINDS as readonly string[]).includes(k);

const notFound = (what: string): ApiResult<never> => ({ ok: false, error: { kind: "http", status: 404, message: `That ${what} is not on the register.` } });

async function rows(service: ServiceName, path: string, key: string, identity: Identity, query?: Record<string, string | number | undefined>): Promise<ApiResult<{ rows: Rec[]; body: Rec }>> {
  const r = await apiGet<Rec>(service, path, { identity, query });
  if (!r.ok) return { ok: false, error: { ...r.error, message: explainRegisterError(r.error.message) } };
  return { ok: true, data: { rows: arr((r.data ?? {})[key]), body: r.data ?? {} } };
}

// ── voting policies ─────────────────────────────────────────────────────────

export async function listVotingPolicies(identity: Identity, entity: string): Promise<ApiResult<OpsList>> {
  const r = await rows("boardResolutions", "/v1/voting-policies", "policies", identity, { legal_entity_id: entity, limit: 200 });
  if (!r.ok) return r;
  return {
    ok: true,
    data: {
      note: "The rules of each policy are supplied by the company secretary or counsel. The service ships no default rules, and a resolution opens for voting only under an approved policy.",
      columns: ["Policy", "Decision", "Jurisdiction", "Instrument", "Effective from", "Status"],
      rows: r.data.rows.map((p) => ({ id: s(p.policy_id), status: s(p.status), cells: [`${s(p.policy_key)} v${s(p.version)}`, s(p.decision_type), s(p.jurisdiction), `${s(p.instrument_ref)} ${s(p.instrument_version)}`.trim(), day(p.effective_from), words(s(p.status))] })),
    },
  };
}

export async function getVotingPolicyDetail(identity: Identity, id: string): Promise<ApiResult<OpsDetail>> {
  const r = await apiGet<Rec>("boardResolutions", `/v1/voting-policies/${encodeURIComponent(id)}`, { identity });
  if (!r.ok) return { ok: false, error: { ...r.error, message: explainRegisterError(r.error.message) } };
  const p = r.data ?? {};
  if (!s(p.policy_id)) return notFound("voting policy");
  return {
    ok: true,
    data: {
      rowVersion: version(p), kind: "voting_policy", id, title: `${s(p.policy_key)} v${s(p.version)}`, status: s(p.status) || "DRAFT",
      facts: [["Decision type", s(p.decision_type)], ["Jurisdiction", s(p.jurisdiction)], ["Governing instrument", `${s(p.instrument_ref)} ${s(p.instrument_version)}`.trim()], ["Effective", `${day(p.effective_from)} to ${day(p.effective_to) || "open"}`], ["Authored", by(p.authored_by, undefined)], ["Approved", by(p.approved_by, undefined)], ["Approval evidence", s(p.approval_evidence_ref) || "—"], ["Content hash", s(p.content_hash)]],
      sections: [{ label: "Rules (as supplied by Legal, shown exactly as stored)", items: [{ id: "rules", title: "Rules", lines: [JSON.stringify(p.rules ?? {}, null, 2)] }] }],
    },
  };
}

// ── identity bindings ───────────────────────────────────────────────────────

export async function listIdentityBindings(identity: Identity, entity: string): Promise<ApiResult<OpsList>> {
  const r = await rows("boardResolutions", "/v1/identity-bindings", "bindings", identity, { legal_entity_id: entity, limit: 200 });
  if (!r.ok) return r;
  return {
    ok: true,
    data: {
      note: "A binding ties a party that holds voting rights to the person who may cast its vote. Only a verified, currently valid binding lets a ballot count. Whether the person exists in the identity service is shown as the service reports it.",
      columns: ["Party", "Person", "Kind", "Valid from", "Valid to", "Status"],
      rows: r.data.rows.map((b) => ({ id: s(b.binding_id), status: s(b.verification_status), cells: [s(b.party_id), s(b.principal_id), words(s(b.binding_kind)), day(b.valid_from), day(b.valid_to) || "open", words(s(b.verification_status))] })),
    },
  };
}

export async function getIdentityBindingDetail(identity: Identity, id: string): Promise<ApiResult<OpsDetail>> {
  const r = await apiGet<Rec>("boardResolutions", `/v1/identity-bindings/${encodeURIComponent(id)}`, { identity });
  if (!r.ok) return { ok: false, error: { ...r.error, message: explainRegisterError(r.error.message) } };
  const b = r.data ?? {};
  if (!s(b.binding_id)) return notFound("identity binding");
  const marker = b.iam_principal_exists;
  return {
    ok: true,
    data: {
      rowVersion: version(b), kind: "identity_binding", id, title: `${s(b.party_id)} bound to ${s(b.principal_id)}`, status: s(b.verification_status) || "UNVERIFIED",
      facts: [["Party", s(b.party_id)], ["Person", s(b.principal_id)], ["Kind", words(s(b.binding_kind))], ["Valid", `${day(b.valid_from)} to ${day(b.valid_to) || "open"}`], ["Provenance", s(b.provenance)], ["Authority evidence", s(b.authority_evidence_ref) || "—"], ["Recorded by", s(b.recorded_by) || "—"], ["Verified by", s(b.verified_by) || "—"], ["Verification evidence", s(b.verification_evidence_ref) || "—"], ["Revoked", b.revoked_at ? day(b.revoked_at) : "—"], ["Person exists in identity service", marker ? (typeof marker === "string" ? marker : s((marker as Rec).status ?? (marker as Rec).state ?? JSON.stringify(marker))) : "NOT_STATED"]],
      sections: [],
    },
  };
}

// ── execution policies ──────────────────────────────────────────────────────

export async function listExecutionPolicies(identity: Identity): Promise<ApiResult<OpsList>> {
  const r = await rows("contracts", "/v1/execution-policies", "policies", identity);
  if (!r.ok) return r;
  return {
    ok: true,
    data: {
      note: "Each policy is for one contract type, one governing-law jurisdiction and one execution form. Legal supplies the content. With no approved policy for a contract, the service refuses to record its execution.",
      columns: ["Policy", "Contract type", "Jurisdiction", "Execution form", "Effective from", "Status"],
      rows: r.data.rows.map((p) => ({ id: s(p.policy_id), status: s(p.status), cells: [`${s(p.policy_key)} v${s(p.policy_version)}`, s(p.contract_type), s(p.jurisdiction), words(s(p.execution_form)), day(p.effective_from), words(s(p.status))] })),
    },
  };
}

export async function getExecutionPolicyDetail(identity: Identity, id: string): Promise<ApiResult<OpsDetail>> {
  const r = await apiGet<Rec>("contracts", `/v1/execution-policies/${encodeURIComponent(id)}`, { identity });
  if (!r.ok) return { ok: false, error: { ...r.error, message: explainRegisterError(r.error.message) } };
  const p = r.data ?? {};
  if (!s(p.policy_id)) return notFound("execution policy");
  return {
    ok: true,
    data: {
      rowVersion: version(p), kind: "execution_policy", id, title: `${s(p.policy_key)} v${s(p.policy_version)}`, status: s(p.status) || "DRAFT",
      facts: [["Contract type", s(p.contract_type)], ["Jurisdiction", s(p.jurisdiction)], ["Execution form", words(s(p.execution_form))], ["Signer authority", words(s(p.authority_requirement))], ["Required formalities", strs(p.required_formalities).map(words).join(", ") || "—"], ["Alternative evidence", strs(p.alternative_evidence_required).join(", ") || "—"], ["Legal source", s(p.legal_source_ref)], ["Formation profile basis", s(p.profile_basis_ref) || "—"], ["Effective", `${day(p.effective_from)} to ${day(p.effective_to) || "open"}`], ["Authored", by(p.authored_by, p.authored_at)], ["Approved", by(p.approved_by, p.approved_at)], ["Approval note", s(p.approval_note) || "—"], ["Retired", by(p.retired_by, p.retired_at)], ["Retirement reason", s(p.retirement_reason) || "—"]],
      sections: [],
    },
  };
}

// ── IP review cadence policies ──────────────────────────────────────────────

export async function listIPReviewPolicies(identity: Identity, entity: string): Promise<ApiResult<OpsList>> {
  const r = await rows("contracts", "/v1/ip-review-policies", "policies", identity, { legal_entity_id: entity });
  if (!r.ok) return r;
  const notice = s(r.data.body.notice) || s(r.data.body.internal_default_notice);
  return {
    ok: true,
    data: {
      note: `${notice ? `${notice} ` : ""}A cadence policy sets how often the company reviews an asset internally. It never changes a renewal, licensing or other mandatory deadline. With no approved policy the labelled internal default applies, which is the company's own and not statutory.`,
      columns: ["Policy", "Applies to", "Cadence", "Effective from", "Status"],
      rows: r.data.rows.map((p) => ({ id: s(p.policy_id), status: s(p.status), cells: [`${s(p.policy_key)} v${s(p.policy_version)}`, [s(p.ip_type) || "any type", s(p.risk_tier) || "any tier"].join(", "), `${s(p.cadence_value)} ${s(p.cadence_unit).toLowerCase()}`, day(p.effective_from), words(s(p.status))] })),
    },
  };
}

export async function getIPReviewPolicyDetail(identity: Identity, id: string, entity: string): Promise<ApiResult<OpsDetail>> {
  const r = await apiGet<Rec>("contracts", `/v1/ip-review-policies/${encodeURIComponent(id)}`, { identity, query: { legal_entity_id: entity } });
  if (!r.ok) return { ok: false, error: { ...r.error, message: explainRegisterError(r.error.message) } };
  const p = (r.data?.policy as Rec | undefined) ?? r.data ?? {};
  if (!s(p.policy_id)) return notFound("IP review policy");
  return {
    ok: true,
    data: {
      rowVersion: version(p), kind: "ip_review_policy", id, title: `${s(p.policy_key)} v${s(p.policy_version)}`, status: s(p.status) || "DRAFT",
      facts: [["Cadence", `${s(p.cadence_value)} ${s(p.cadence_unit).toLowerCase()}`], ["IP type", s(p.ip_type) || "Any"], ["Risk tier", s(p.risk_tier) || "Any"], ["Legal entity", s(p.legal_entity_id) || "Whole tenant"], ["Effective from", day(p.effective_from)], ["Reason", s(p.reason)], ["Authored", by(p.authored_by, p.authored_at)], ["Approved", by(p.approved_by, p.approved_at)], ["Approval note", s(p.approval_note) || "—"], ["Retired", by(p.retired_by, p.retired_at)], ["Retirement reason", s(p.retirement_reason) || "—"]],
      sections: [{ label: "History (who, when, why)", items: arr(r.data?.history).map((h) => ({ id: s(h.history_id), title: words(s(h.action)), lines: [`${s(h.actor_id)}, ${day(h.occurred_at)}`, s(h.reason)].filter(Boolean) })) }],
    },
  };
}

export function getPolicyDetail(identity: Identity, kind: PolicyKind, id: string, entity: string): Promise<ApiResult<OpsDetail>> {
  switch (kind) {
    case "voting_policy": return getVotingPolicyDetail(identity, id);
    case "identity_binding": return getIdentityBindingDetail(identity, id);
    case "execution_policy": return getExecutionPolicyDetail(identity, id);
    case "ip_review_policy": return getIPReviewPolicyDetail(identity, id, entity);
  }
}
