// Round 2 Legal console (CTO directive ZS-LEG-DEC-055 item O5), part fe1: IP review pack constraints and policy
// retirement, signing authority profiles, and the permit lifecycle (maker-checker change requests, authority
// conflicts, evidence verification).
//
// Every route, body field and refusal below is taken from the services' openapi.yaml (contract-lifecycle-svc and
// filing-tracker-svc). One table defines what a command asks and what it sends, so the form, the Server Action and
// the tests share it. Nothing here decides a legal outcome: the service does, and the console shows only what the
// service answered. There is no optimistic state anywhere: a command that succeeds is reported from the service's
// own response, and the page is re-read.

import type { ServiceName } from "./api/config";

export type R2Field = {
  name: string;
  label: string;
  kind: "text" | "textarea" | "date" | "number" | "select" | "json";
  required?: boolean;
  options?: readonly (readonly [string, string])[];
  hint?: string;
};

/** none: no expected_version is sent. mandatory: the service answers 428 without one. optional: sent when the page knows it. */
export type VersionRule = "none" | "mandatory" | "optional";

export type R2Command = {
  key: string;
  service: ServiceName;
  title: string;
  description: string;
  /** Path under the service. `id` is the record the page shows; `sub` an item of it. */
  path: (id: string, sub: string) => string;
  /** contract-lifecycle-svc policy routes name the entity the permission is checked on in a query string. */
  entityQuery?: boolean;
  fields: readonly R2Field[];
  version: VersionRule;
  needsSub?: boolean;
  /** A step recorded in the legal history that cannot be taken back: the form asks for confirmation. */
  confirm?: boolean;
  /** The status the service must report on the record after this command; anything else is shown as not confirmed. */
  expectStatus?: string;
  /** Which part of the response carries the record whose status is checked. */
  resultAt?: string;
  body: (v: Record<string, string>, who: string) => { ok: true; body: Record<string, unknown> } | { ok: false; message: string };
};

const enc = encodeURIComponent;
const MONTHS_DAYS = [["MONTHS", "Months"], ["DAYS", "Days"]] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SHA_RE = /^[0-9a-f]{64}$/;

const put = (o: Record<string, unknown>, k: string, v: string | undefined): void => {
  if (v !== undefined && v.trim() !== "") o[k] = v.trim();
};
const need = (v: Record<string, string>, ...names: [string, string][]): string | null => {
  for (const [n, label] of names) if (!(v[n] ?? "").trim()) return `${label} is required.`;
  return null;
};
const fail = (message: string) => ({ ok: false as const, message });
const int = (raw: string | undefined, label: string, min = 0): number | string => {
  const t = (raw ?? "").trim();
  if (!/^\d+$/.test(t)) return `${label} must be a whole number.`;
  const n = Number(t);
  return Number.isSafeInteger(n) && n >= min ? n : `${label} must be a whole number of at least ${min}.`;
};

export const R2_COMMANDS: readonly R2Command[] = [
  // ── IP review: pack constraints and policy retirement (contract-lifecycle-svc) ─────────────────────────────
  {
    key: "ip_constraint_create", service: "contracts", title: "Draft a pack constraint", entityQuery: true, version: "none",
    description: "What a certified mandatory pack says about reviewing an asset in a jurisdiction. The pack id and version come from the certified pack and are never defaulted. A draft constrains nothing until a second person certifies it.",
    path: () => "/v1/ip-review-pack-constraints",
    fields: [
      { name: "constraint_key", label: "Constraint key", kind: "text", required: true, hint: "An existing key drafts that key's next version." },
      { name: "jurisdiction", label: "Jurisdiction", kind: "text", required: true, hint: "Use * when the requirement is the same everywhere." },
      { name: "ip_type", label: "IP type", kind: "text" },
      { name: "requirement", label: "Requirement", kind: "select", required: true, options: [["MAX_INTERVAL", "Maximum interval"], ["NONE_REQUIRED", "None required"]] },
      { name: "max_unit", label: "Interval unit", kind: "select", options: MONTHS_DAYS },
      { name: "max_value", label: "Interval value", kind: "number" },
      { name: "required_anchor", label: "Required anchor date", kind: "select", options: [["FILED_ON", "Filed on"], ["REGISTERED_ON", "Registered on"]] },
      { name: "pack_id", label: "Pack id", kind: "text", required: true },
      { name: "pack_version", label: "Pack version", kind: "text", required: true },
      { name: "legal_source_ref", label: "Legal source reference", kind: "text", required: true },
      { name: "effective_from", label: "Effective from", kind: "date", required: true },
    ],
    body(v, who) {
      const e = need(v, ["constraint_key", "Constraint key"], ["jurisdiction", "Jurisdiction"], ["requirement", "Requirement"], ["pack_id", "Pack id"], ["pack_version", "Pack version"], ["legal_source_ref", "Legal source reference"], ["effective_from", "Effective from"]);
      if (e) return fail(e);
      if (!DATE_RE.test(v.effective_from)) return fail("Effective from must be a date (YYYY-MM-DD).");
      const b: Record<string, unknown> = { authored_by: who };
      for (const k of ["constraint_key", "jurisdiction", "ip_type", "requirement", "pack_id", "pack_version", "legal_source_ref", "effective_from", "required_anchor"]) put(b, k, v[k]);
      if (v.requirement === "MAX_INTERVAL") {
        if (!v.max_unit || !(v.max_value ?? "").trim()) return fail("A maximum interval needs a unit and a value.");
        const n = int(v.max_value, "Interval value", 1);
        if (typeof n === "string") return fail(n);
        b.max_unit = v.max_unit;
        b.max_value = n;
      }
      return { ok: true, body: b };
    },
  },
  {
    key: "ip_constraint_certify", service: "contracts", title: "Certify the constraint", entityQuery: true, version: "mandatory", confirm: true, expectStatus: "CERTIFIED",
    description: "A different person from the author certifies a draft. The constraint counts as certified only when the service says so in its answer; until then the register keeps showing it as a draft.",
    path: (id) => `/v1/ip-review-pack-constraints/${enc(id)}/certify`,
    fields: [{ name: "note", label: "Certification note", kind: "textarea" }],
    body(v, who) { const b: Record<string, unknown> = { certified_by: who }; put(b, "note", v.note); return { ok: true, body: b }; },
  },
  {
    key: "ip_constraint_retire", service: "contracts", title: "Retire the constraint", entityQuery: true, version: "mandatory", confirm: true, expectStatus: "RETIRED",
    description: "The requirement for its scope reverts to whatever other certified record covers it, or to UNKNOWN.",
    path: (id) => `/v1/ip-review-pack-constraints/${enc(id)}/retire`,
    fields: [{ name: "reason", label: "Reason", kind: "textarea", required: true }],
    body(v, who) { const e = need(v, ["reason", "Reason"]); if (e) return fail(e); return { ok: true, body: { reason: v.reason.trim(), retired_by: who } }; },
  },
  {
    key: "ip_policy_retire", service: "contracts", title: "Retire the review policy", entityQuery: true, version: "mandatory", confirm: true, expectStatus: "RETIRED", resultAt: "policy",
    description: "An approved policy is retired only with a successor or a governed exception, the digest of the retirement preview shown above, and by someone other than its author and approver. The digest is taken from the preview and cannot be edited.",
    path: (id) => `/v1/ip-review-policies/${enc(id)}/retire`,
    fields: [
      { name: "reason", label: "Reason", kind: "textarea", required: true },
      { name: "successor_policy_id", label: "Successor policy id", kind: "text" },
      { name: "exception_ref", label: "Governed exception reference", kind: "text" },
      { name: "impact_digest", label: "Preview digest", kind: "text", hint: "Filled from the preview. Required to retire an approved policy." },
    ],
    body(v, who) {
      const e = need(v, ["reason", "Reason"]);
      if (e) return fail(e);
      const b: Record<string, unknown> = { reason: v.reason.trim(), retired_by: who };
      for (const k of ["successor_policy_id", "exception_ref", "impact_digest"]) put(b, k, v[k]);
      return { ok: true, body: b };
    },
  },

  // ── Signing authority profiles (contract-lifecycle-svc) ────────────────────────────────────────────────────
  {
    key: "signing_profile_create", service: "contracts", title: "Draft a signing authority profile", entityQuery: true, version: "none",
    description: "A profile is exact: legal entity, contract type and currency. Every limit is a whole number in the currency's minor unit and must be stated; there is no implicit unlimited authority. Content comes from Legal; the console supplies none. Content cannot be edited once drafted.",
    path: () => "/v1/signing-authority-profiles",
    fields: [
      { name: "profile_key", label: "Profile key", kind: "text", required: true },
      { name: "contract_type", label: "Contract type", kind: "text", required: true, hint: "As the service names it, for example SERVICES." },
      { name: "profile_legal_entity_id", label: "Legal entity the profile covers", kind: "text", required: true },
      { name: "currency", label: "Currency", kind: "text", required: true },
      { name: "minor_unit_exponent", label: "Minor unit exponent (0 to 4)", kind: "number", required: true },
      { name: "allowed_capacities", label: "Allowed signing capacities", kind: "text", required: true, hint: "Comma separated, as Legal states them." },
      { name: "single_signer_limit_minor", label: "Single signer limit (minor units)", kind: "number", required: true },
      { name: "joint_signer_limit_minor", label: "Joint signer limit (minor units)", kind: "number" },
      { name: "joint_min_signatories", label: "Joint minimum signatories (2 to 10)", kind: "number" },
      { name: "board_resolution_required_above_minor", label: "Board resolution required above (minor units)", kind: "number" },
      { name: "legal_source_ref", label: "Legal source reference", kind: "text", required: true },
      { name: "effective_from", label: "Effective from", kind: "date", required: true },
      { name: "effective_to", label: "Effective to", kind: "date" },
    ],
    body(v, who) {
      const e = need(v, ["profile_key", "Profile key"], ["contract_type", "Contract type"], ["profile_legal_entity_id", "Legal entity"], ["currency", "Currency"], ["allowed_capacities", "Allowed capacities"], ["legal_source_ref", "Legal source reference"], ["effective_from", "Effective from"]);
      if (e) return fail(e);
      const exp = int(v.minor_unit_exponent, "Minor unit exponent");
      if (typeof exp === "string") return fail(exp);
      if (exp > 4) return fail("Minor unit exponent must be between 0 and 4.");
      const single = int(v.single_signer_limit_minor, "Single signer limit");
      if (typeof single === "string") return fail(single);
      const caps = v.allowed_capacities.split(",").map((c) => c.trim()).filter(Boolean);
      if (!caps.length) return fail("Allowed capacities is required.");
      if (!DATE_RE.test(v.effective_from) || ((v.effective_to ?? "") && !DATE_RE.test(v.effective_to))) return fail("Dates must be YYYY-MM-DD.");
      const b: Record<string, unknown> = { legal_entity_id: v.profile_legal_entity_id.trim(), minor_unit_exponent: exp, single_signer_limit_minor: single, allowed_capacities: caps, authored_by: who };
      for (const k of ["profile_key", "contract_type", "currency", "legal_source_ref", "effective_from", "effective_to"]) put(b, k, v[k]);
      for (const [k, label, min] of [["joint_signer_limit_minor", "Joint signer limit", 0], ["joint_min_signatories", "Joint minimum signatories", 2], ["board_resolution_required_above_minor", "Board resolution threshold", 0]] as const) {
        if ((v[k] ?? "").trim()) {
          const n = int(v[k], label, min);
          if (typeof n === "string") return fail(n);
          b[k] = n;
        }
      }
      if ((b.joint_signer_limit_minor === undefined) !== (b.joint_min_signatories === undefined)) return fail("A joint rule needs both the joint limit and the minimum signatories.");
      if (typeof b.joint_min_signatories === "number" && b.joint_min_signatories > 10) return fail("Joint minimum signatories must be between 2 and 10.");
      return { ok: true, body: b };
    },
  },
  {
    key: "signing_profile_approve", service: "contracts", title: "Approve the profile", entityQuery: true, version: "mandatory", confirm: true, expectStatus: "APPROVED",
    description: "Maker-checker: the approver must differ from the author (refused 403 authority_profile_self_approval otherwise). Approval supersedes the approved profile for the same entity, type and currency. The profile counts as approved only when the service says so.",
    path: (id) => `/v1/signing-authority-profiles/${enc(id)}/approve`,
    fields: [{ name: "note", label: "Approval note", kind: "textarea" }],
    body(v, who) { const b: Record<string, unknown> = { approved_by: who }; put(b, "note", v.note); return { ok: true, body: b }; },
  },
  {
    key: "signing_profile_retire", service: "contracts", title: "Retire the profile", entityQuery: true, version: "mandatory", confirm: true, expectStatus: "RETIRED",
    description: "Evidence already evaluated under a retired profile is refused at acceptance (409 authority_profile_changed).",
    path: (id) => `/v1/signing-authority-profiles/${enc(id)}/retire`,
    fields: [{ name: "reason", label: "Reason", kind: "textarea", required: true }],
    body(v, who) { const e = need(v, ["reason", "Reason"]); if (e) return fail(e); return { ok: true, body: { reason: v.reason.trim(), retired_by: who } }; },
  },

  // ── Permit lifecycle (filing-tracker-svc) ──────────────────────────────────────────────────────────────────
  {
    key: "permit_change_request", service: "filingTracker", title: "Raise a change request", version: "mandatory",
    description: "Suspension, revocation, reinstatement, variation and correction go through a request that a different person approves. Raising one changes nothing on the permit. An act ordered by the authority, a variation and a correction need an evidence reference.",
    path: (id) => `/v1/permits/${enc(id)}/change-requests`,
    fields: [
      { name: "kind", label: "Kind", kind: "select", required: true, options: [["SUSPEND", "Suspend"], ["REVOKE", "Revoke"], ["REINSTATE", "Reinstate"], ["VARIATION", "Variation"], ["CORRECTION", "Correction"]] },
      { name: "authority_action", label: "Who acted", kind: "select", required: true, options: [["AUTHORITY_ORDERED", "The authority ordered it"], ["ENTITY_INITIATED", "The entity initiated it"]] },
      { name: "reason", label: "Reason", kind: "textarea", required: true },
      { name: "effective_on", label: "Effective on", kind: "date" },
      { name: "evidence_ref", label: "Evidence reference", kind: "text" },
      { name: "evidence_digest", label: "Evidence SHA-256 digest", kind: "text", hint: "64 lowercase hex characters, when the evidence has one." },
      { name: "payload", label: "Variation or correction values (JSON)", kind: "json", hint: "Only the fields the service lists for a variation or correction, for example {\"new_expires_on\":\"2027-06-30\"}." },
    ],
    body(v) {
      const e = need(v, ["kind", "Kind"], ["authority_action", "Who acted"], ["reason", "Reason"]);
      if (e) return fail(e);
      const needsEvidence = v.authority_action === "AUTHORITY_ORDERED" || v.kind === "VARIATION" || v.kind === "CORRECTION";
      if (needsEvidence && !(v.evidence_ref ?? "").trim()) return fail("An evidence reference is required for an authority-ordered act, a variation and a correction.");
      if ((v.evidence_digest ?? "").trim() && !SHA_RE.test(v.evidence_digest.trim())) return fail("The digest must be 64 lowercase hex characters.");
      if ((v.effective_on ?? "") && !DATE_RE.test(v.effective_on)) return fail("Effective on must be a date (YYYY-MM-DD).");
      const b: Record<string, unknown> = {};
      for (const k of ["kind", "authority_action", "reason", "effective_on", "evidence_ref", "evidence_digest"]) put(b, k, v[k]);
      if ((v.payload ?? "").trim()) {
        try {
          const p: unknown = JSON.parse(v.payload);
          if (typeof p !== "object" || p === null || Array.isArray(p)) return fail("The values must be a JSON object.");
          b.payload = p;
        } catch { return fail("The values are not valid JSON."); }
      }
      return { ok: true, body: b };
    },
  },
  {
    key: "permit_change_approve", service: "filingTracker", title: "Approve and apply the change", version: "mandatory", needsSub: true, confirm: true,
    description: "The approver must differ from the requester (403 independent_actor_required). Approval applies the change in the same step and records it against the request's evidence; it never stands in for an act of the authority. It is refused while an authority conflict is open for a reinstatement or variation. The permit changes only when the service answers.",
    path: (id, sub) => `/v1/permits/${enc(id)}/change-requests/${enc(sub)}/approve`,
    fields: [{ name: "note", label: "Decision note", kind: "textarea" }],
    body(v) { const b: Record<string, unknown> = {}; put(b, "note", v.note); return { ok: true, body: b }; },
  },
  {
    key: "permit_change_decline", service: "filingTracker", title: "Decline the change", version: "optional", needsSub: true, confirm: true,
    description: "The permit is not touched. The same independence rule as approval applies.",
    path: (id, sub) => `/v1/permits/${enc(id)}/change-requests/${enc(sub)}/decline`,
    fields: [{ name: "note", label: "Decision note", kind: "textarea", required: true }],
    body(v) { const e = need(v, ["note", "Decision note"]); if (e) return fail(e); return { ok: true, body: { note: v.note.trim() } }; },
  },
  {
    key: "permit_authority_fact", service: "filingTracker", title: "Record a regulator source's fact", version: "optional",
    description: "Records what a regulator source states about one permit field. A fact that disagrees with the standing fact opens an authority conflict routed to Legal. Both facts are kept; the permit's own values do not change.",
    path: (id) => `/v1/permits/${enc(id)}/authority-facts`,
    fields: [
      { name: "field", label: "Field", kind: "select", required: true, options: [["PERMIT_NO", "Permit number"], ["ISSUED_ON", "Issued on"], ["VALID_FROM", "Valid from"], ["EXPIRES_ON", "Expires on"], ["STATUS", "Status"]] },
      { name: "value", label: "Value stated", kind: "text", required: true },
      { name: "source", label: "Regulator source", kind: "text", required: true },
      { name: "evidence_ref", label: "Evidence reference", kind: "text", required: true },
      { name: "evidence_digest", label: "Evidence SHA-256 digest", kind: "text" },
      { name: "observed_on", label: "Observed on", kind: "date" },
    ],
    body(v) {
      const e = need(v, ["field", "Field"], ["value", "Value stated"], ["source", "Regulator source"], ["evidence_ref", "Evidence reference"]);
      if (e) return fail(e);
      if ((v.evidence_digest ?? "").trim() && !SHA_RE.test(v.evidence_digest.trim())) return fail("The digest must be 64 lowercase hex characters.");
      const b: Record<string, unknown> = {};
      for (const k of ["field", "value", "source", "evidence_ref", "evidence_digest", "observed_on"]) put(b, k, v[k]);
      return { ok: true, body: b };
    },
  },
  {
    key: "permit_conflict_resolve", service: "filingTracker", title: "Resolve the authority conflict", version: "optional", needsSub: true, confirm: true,
    description: "Legal resolves it with the authority's clarification. The resolver must be independent of whoever raised the conflict and of both fact recorders. Neither fact is edited; permit values change only by an authoritative correction.",
    path: (id, sub) => `/v1/permits/${enc(id)}/conflicts/${enc(sub)}/resolve`,
    fields: [
      { name: "resolution", label: "Resolution", kind: "textarea", required: true },
      { name: "evidence_ref", label: "Authority's clarification (evidence reference)", kind: "text", required: true },
      { name: "accepted_fact_id", label: "Accepted fact id", kind: "text", hint: "One of the two facts above, when one is accepted." },
    ],
    body(v) {
      const e = need(v, ["resolution", "Resolution"], ["evidence_ref", "Evidence reference"]);
      if (e) return fail(e);
      const b: Record<string, unknown> = {};
      for (const k of ["resolution", "evidence_ref", "accepted_fact_id"]) put(b, k, v[k]);
      return { ok: true, body: b };
    },
  },
  {
    key: "permit_evidence_link", service: "filingTracker", title: "Link evidence", version: "none",
    description: "Links a document-vault reference to the permit. The reference is carried as given: it is not checked against the vault, and it establishes nothing until an independent reviewer verifies it.",
    path: (id) => `/v1/permits/${enc(id)}/evidence`,
    fields: [{ name: "document_ref", label: "Document reference", kind: "text", required: true }, { name: "description", label: "Description", kind: "text" }],
    body(v) {
      const e = need(v, ["document_ref", "Document reference"]);
      if (e) return fail(e);
      const b: Record<string, unknown> = {};
      for (const k of ["document_ref", "description"]) put(b, k, v[k]);
      return { ok: true, body: b };
    },
  },
  {
    key: "permit_evidence_verify", service: "filingTracker", title: "Verify or reject evidence", version: "none", needsSub: true, confirm: true,
    description: "An independent reviewer decision against the stored digest; the verifier must differ from the person who linked the evidence. VERIFIED needs a digest. This is a reviewer check, not the authority's confirmation.",
    path: (id, sub) => `/v1/permits/${enc(id)}/evidence/${enc(sub)}/verify`,
    fields: [
      { name: "status", label: "Decision", kind: "select", required: true, options: [["VERIFIED", "Verified"], ["REJECTED", "Rejected"]] },
      { name: "note", label: "Note", kind: "textarea", hint: "Required when rejecting." },
    ],
    body(v) {
      if (v.status !== "VERIFIED" && v.status !== "REJECTED") return fail("Decision is required.");
      if (v.status === "REJECTED" && !(v.note ?? "").trim()) return fail("A note is required when rejecting.");
      const b: Record<string, unknown> = { status: v.status };
      put(b, "note", v.note);
      return { ok: true, body: b };
    },
  },
];

export const R2_COMMAND_BY_KEY: ReadonlyMap<string, R2Command> = new Map(R2_COMMANDS.map((c) => [c.key, c]));
export const r2Commands = (...keys: string[]): R2Command[] => keys.map((k) => R2_COMMAND_BY_KEY.get(k)).filter((c): c is R2Command => !!c);

// ── what the console says about a refusal ──────────────────────────────────────────────────────────────────

export type R2Outcome =
  | "ok" | "unauthorized" | "refused" | "separation" | "stale" | "version_required" | "conflict" | "unprocessable" | "unavailable" | "not_found" | "error";

const SEPARATION = new Set(["independent_actor_required", "authority_profile_self_approval", "segregation_of_duties", "actor_mismatch"]);

/** The stable `code` of a refusal body, when the service sent one. */
export function refusalCode(body: unknown, message: string): string {
  const c = (body as { code?: unknown } | null | undefined)?.code;
  if (typeof c === "string" && c) return c;
  const m = /\b(version_conflict|expected_version_required|independent_actor_required|authority_profile_self_approval|authority_conflict|ip_review_retirement_blocked|ip_review_retirement_impact_changed|ip_review_pack_constraint_conflict|authority_profile_changed|segregation_of_duties|invalid_expected_version)\b/.exec(message);
  return m ? m[1] : "";
}

/**
 * Sorts a refusal the way the API standard does: 401 unauthenticated, 403 unauthorized (and separation of duties),
 * 409 state or version conflict, 412/428 version precondition, 422 valid but not supported, 501/503 not available.
 */
export function classifyRefusal(status: number | undefined, message: string, body?: unknown): { outcome: R2Outcome; code: string; text: string } {
  const code = refusalCode(body, message);
  const tail = message ? ` Service said: ${message}` : "";
  if (status === 401) return { outcome: "unauthorized", code, text: "Your session has expired. Sign in again; nothing was changed." };
  if (status === 403 && SEPARATION.has(code)) return { outcome: "separation", code, text: `Separation of duties: a different person must do this step. Nothing was changed.${tail}` };
  if (status === 403) return { outcome: "refused", code, text: `You do not hold the permission this step needs for this legal entity. Nothing was changed.${tail}` };
  if (status === 404) return { outcome: "not_found", code, text: "The service does not show this record to you. Nothing was changed." };
  if (status === 409 && code === "version_conflict") {
    const row = (body as { row_version?: unknown } | null | undefined)?.row_version;
    return { outcome: "stale", code, text: `This record changed after you opened it${typeof row === "number" ? ` (it is now at version ${row})` : ""}, so nothing was done. Reload the record, check what changed, and try again.` };
  }
  if (status === 412 || status === 428 || code === "expected_version_required") return { outcome: "version_required", code, text: "The service needs the version you read and this page did not hold one. Reload the record and try again. Nothing was changed." };
  if (status === 409) return { outcome: "conflict", code, text: `The record is not in a state that allows this step. Nothing was changed.${tail}` };
  if (status === 422) return { outcome: "unprocessable", code, text: `The request was understood but the service will not accept it. Nothing was changed.${tail}` };
  if (status === 501) return { outcome: "unavailable", code, text: "The service does not offer this operation yet. Nothing was changed." };
  if (status === 503) return { outcome: "unavailable", code, text: "A dependency the service fails closed on (authorization or the decision log) could not be reached, so the step was not taken. Try again later." };
  return { outcome: "error", code, text: message || "The service could not complete this. Nothing is known to have changed." };
}

/**
 * Reads the status the service reported after a command. A command that expects a status is reported as done only
 * when the answer says so; otherwise the message says the service did not confirm it. No status is assumed.
 */
export function confirmedStatus(cmd: R2Command, data: unknown): { confirmed: boolean; message: string } {
  const root = (data ?? {}) as Record<string, unknown>;
  const rec = (cmd.resultAt ? root[cmd.resultAt] : root) as Record<string, unknown> | undefined;
  const status = typeof rec?.status === "string" ? rec.status : "";
  const row = typeof rec?.row_version === "number" ? ` (version ${rec.row_version})` : "";
  if (!cmd.expectStatus) return { confirmed: true, message: `The service accepted "${cmd.title}".${status ? ` It reports status ${status}${row}.` : ""}` };
  if (status === cmd.expectStatus) return { confirmed: true, message: `Confirmed by the service: status is now ${status}${row}.` };
  return { confirmed: false, message: `The service answered but did not report status ${cmd.expectStatus}${status ? ` (it reports ${status})` : ""}. Treat this as NOT done and reload the record.` };
}

export const R2_UNAVAILABLE_ENDPOINTS: readonly string[] = [
  "contract-lifecycle-svc: no endpoint lists the schedules a pack constraint affects, so a constraint's own reach is not previewed; only the policy retirement preview (GET /v1/ip-review-policies/{id}/retirement-impact) exists.",
  "contract-lifecycle-svc: signing-authority-profiles has no history or audit-trail endpoint, so only each stored version is shown.",
  "filing-tracker-svc: no endpoint returns the content of a permit's evidence document or checks the reference with document-vault-svc (link_verified is always false), so the evidence preview shows the reference, role, stored digest and review verdict as recorded, not the document.",
  "filing-tracker-svc: no direct approve-or-reject endpoint for a single evidence link other than verify; there is no unlink for evidence.",
];
