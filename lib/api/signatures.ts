// Reads for the signature envelopes of esignature-integration-svc (LEG-08): the envelope list, and one envelope with
// its signers, provider attempts, certificate validation, signed artifact and audit trail.
//
// Every section is read on its own and keeps its own failure: a section the service refused or could not answer says
// so, and is never drawn as empty. What the service has not checked is carried in as the service states it
// (NOT_CHECKED, NOT_CONFIGURED, UNVERIFIED): nothing here defaults a missing answer to a good one.

import { apiGet, type ApiResult, type Identity } from "./client";
import { versionOf } from "@/lib/versioned-commands";
import { explainRegisterError } from "./legal-registers";
import type { OpsDetail, OpsItem, OpsList, OpsSection } from "./legal-ops";

type Rec = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
// A false or empty part is left out, so `condition && "text"` never prints the word false.
const join = (...p: unknown[]): string[] => p.filter((x) => x !== false && x !== true).map(s).filter(Boolean);
const day = (v: unknown): string => s(v).slice(0, 10);
const stamp = (v: unknown): string => s(v).replace("T", " ").slice(0, 16);
const words = (v: string): string => v.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const enc = encodeURIComponent;
const SVC = "esignatureIntegration" as const;

/** The envelope states in which a signer's authority can still be decided, and the key of the command that does it. */
export const AUTHORITY_COMMAND = "authority_validate";

/** What an envelope's approval check means in words. The service records it at send; before then it is not checked. */
export function approvalText(check: string): string {
  switch (check) {
    case "VERIFIED": return "Verified: the contract was approved";
    case "REJECTED": return "Rejected: the contract is not approved, so the envelope cannot be sent";
    case "NOT_CONFIGURED": return "Not configured: this service is not set up to ask the contract service";
    case "NOT_CHECKED": return "Not checked";
    default: return check ? words(check) : "Not checked";
  }
}

/** What a signer's authority status means in words. NOT_CHECKED stays NOT_CHECKED: no one has validated it. */
export function authorityText(status: string): string {
  switch (status) {
    case "VALIDATED": return "validated";
    case "REJECTED": return "rejected";
    default: return "NOT_CHECKED: no one has validated this signer's authority";
  }
}

/** The certificate state, with the effect the profile gives it. No record at all is NOT_CHECKED. */
export function certificateText(status: string, action?: string): string {
  const st = status || "NOT_CHECKED";
  if (st === "NOT_CHECKED") return "NOT_CHECKED: no validation has been recorded";
  if ((st === "EXPIRED" || st === "REVOKED") && action) return `${st}: the signature profile says ${action === "BLOCK" ? "block" : "review"}`;
  return st;
}

// ── lists ───────────────────────────────────────────────────────────────────

export async function listEnvelopeRegister(identity: Identity, entityId: string): Promise<ApiResult<OpsList>> {
  const r = await apiGet<{ envelopes?: Rec[]; total?: number }>(SVC, "/v1/esignature/envelopes", { identity, query: { legal_entity_id: entityId } });
  if (!r.ok) return r;
  const rows = r.data.envelopes ?? [];
  return {
    ok: true,
    data: {
      columns: ["Document", "Provider", "Status", "Signer", "Contract", "Document digest", "Created"],
      note: `${r.data.total ?? rows.length} envelope${(r.data.total ?? rows.length) === 1 ? "" : "s"}. A signature envelope records the intent to sign and what the provider reported; it says nothing about whether a signature is legally valid. Open one to see its approval check, signers, certificate and audit trail.`,
      rows: rows.map((e) => ({
        id: s(e.envelope_id),
        status: s(e.status),
        cells: [
          s(e.document_title) || "Untitled",
          s(e.provider) || "—",
          words(s(e.status)),
          s(e.signer_name) ? `${s(e.signer_name)} <${s(e.signer_email)}>` : s(e.signer_email),
          s(e.contract_id) || "—",
          s(e.document_hash) ? `${s(e.document_hash).slice(0, 12)}…` : "none bound",
          day(e.created_at),
        ],
      })),
    },
  };
}

// ── one envelope ────────────────────────────────────────────────────────────

type Got = { ok: true; data: Rec } | { ok: false; error: string; status?: number };

async function read(identity: Identity, path: string): Promise<Got> {
  const r = await apiGet<Rec>(SVC, path, { identity });
  return r.ok ? { ok: true, data: r.data ?? {} } : { ok: false, error: explainRegisterError(r.error.message), status: r.error.status };
}

function sectionOf(label: string, got: Got, items: (d: Rec) => OpsItem[], subCommand?: string[]): OpsSection {
  return got.ok ? { label, items: items(got.data), subCommand } : { label, items: [], error: got.error };
}

const arr = (v: unknown): Rec[] => (Array.isArray(v) ? (v as Rec[]) : []);

export function signerItems(d: Rec): OpsItem[] {
  const items: OpsItem[] = [
    {
      id: "primary",
      title: `${s(d.primary_signer_email) || "Primary signer"} (primary signer on the envelope)`,
      lines: ["Authority is validated on participants; the primary signer is carried on the envelope row"],
    },
  ];
  for (const p of arr(d.participants)) {
    const status = s(p.authority_status) || "NOT_CHECKED";
    items.push({
      id: s(p.participant_id),
      title: `${s(p.name) || s(p.email)} <${s(p.email)}> — ${words(s(p.role))}`,
      status: s(p.participant_state),
      actionFor: status === "NOT_CHECKED" ? [AUTHORITY_COMMAND] : undefined,
      lines: join(
        `authority ${authorityText(status)}`,
        p.authority_evidence_ref && `evidence ${s(p.authority_evidence_ref)} (carried as given)`,
        p.authority_validated_by && `by ${s(p.authority_validated_by)} ${day(p.authority_validated_at)}`,
        p.added_by_principal_id && `added by ${s(p.added_by_principal_id)}`,
        p.signed_at && `signed ${stamp(p.signed_at)}`,
        p.declined_at && `declined ${stamp(p.declined_at)}${p.decline_reason ? `: ${s(p.decline_reason)}` : ""}`,
      ),
    });
  }
  return items;
}

export function attemptItems(d: Rec): OpsItem[] {
  return arr(d.attempts).map((a) => ({
    id: s(a.attempt_id),
    title: `${words(s(a.attempted_action))} — ${s(a.attempt_id)}`,
    status: s(a.outcome),
    lines: join(
      `attempted ${stamp(a.attempted_at)}`,
      a.error_detail && `error: ${s(a.error_detail)}`,
      a.provider_response_ref && `provider reference ${s(a.provider_response_ref)}`,
      a.resolved_at && `resolved ${stamp(a.resolved_at)} by ${s(a.resolved_by_principal_id)}`,
      s(a.outcome) === "UNKNOWN" && "the provider did not answer: this is not a success and not a failure",
    ),
  }));
}

export function auditItems(d: Rec): OpsItem[] {
  return arr(d.events).map((e) => ({
    id: s(e.audit_id),
    title: words(s(e.event_type)),
    lines: join(`${stamp(e.occurred_at)} by ${s(e.actor_id)}`, e.detail && Object.keys(e.detail as Rec).length ? JSON.stringify(e.detail) : ""),
  }));
}

export async function getEnvelopeOpsDetail(identity: Identity, id: string): Promise<ApiResult<OpsDetail>> {
  const e = enc(id);
  const head = await apiGet<Rec>(SVC, `/v1/esignature/envelopes/${e}`, { identity });
  if (!head.ok) return head;
  const env = head.data;
  const [gov, signers, attempts, cert, artifact, audit] = await Promise.all([
    read(identity, `/v1/esignature/envelopes/${e}/governance`),
    read(identity, `/v1/esignature/envelopes/${e}/signers`),
    read(identity, `/v1/esignature/envelopes/${e}/attempts`),
    read(identity, `/v1/esignature/envelopes/${e}/certificate-validation`),
    read(identity, `/v1/esignature/envelopes/${e}/signed-artifact`),
    read(identity, `/v1/esignature/envelopes/${e}/audit-trail`),
  ]);

  const g = gov.ok ? gov.data : null;
  const govFact = (f: (g: Rec) => string): string => (g ? f(g) : "Could not be read");
  const unresolved = g ? Number(g.unresolved_unknown_attempts ?? 0) : 0;
  const facts: [string, string][] = [
    ["Provider", s(env.provider) || "—"],
    ["Signer", s(env.signer_name) ? `${s(env.signer_name)} <${s(env.signer_email)}>` : s(env.signer_email)],
    ["Contract", s(env.contract_id) || "none named"],
    ["Document digest", s(env.document_hash) ? `sha256:${s(env.document_hash)}` : "none bound: it cannot be sent until one is"],
    ["Provider reference", s(env.external_ref) || "none yet"],
    ["Approval check", govFact((x) => approvalText(s(x.approval_check)))],
    ["Signer set", govFact((x) => (x.signer_set_digest ? `bound ${day(x.signer_set_bound_at)}, digest ${s(x.signer_set_digest).slice(0, 12)}…` : "not bound: it binds when the envelope is sent"))],
    ["Certificate", govFact((x) => certificateText(cert.ok ? s(cert.data.status) : "NOT_CHECKED", s(x.certificate_failure_action)))],
    ["Unresolved UNKNOWN outcomes", govFact(() => String(unresolved))],
  ];
  if (g?.approval_detail) facts.push(["Approval detail", s(g.approval_detail)]);
  if (g?.status_before_unknown) facts.push(["Status before UNKNOWN", words(s(g.status_before_unknown))]);
  if (g?.void_reason) facts.push(["Void reason", s(g.void_reason)]);
  if (g?.invalidation_reason) facts.push(["Invalidated", `${day(g.invalidated_at)}: ${s(g.invalidation_reason)}`]);
  if (!gov.ok) facts.push(["Governance", `Could not be read. ${gov.error}`]);

  const certItems = (d: Rec): OpsItem[] => {
    const latest = (d.latest ?? null) as Rec | null;
    if (!latest) return [{ id: "none", title: "NOT_CHECKED", lines: ["No certificate validation has been recorded for this envelope. A validation is a person's assertion with its evidence, not an automatic check."] }];
    return [{
      id: s(latest.validation_id),
      title: `${s(latest.status)} — certificate ${s(latest.certificate_ref)}`,
      status: s(d.effect) && s(d.effect) !== "NONE" ? s(d.effect) : undefined,
      lines: join(
        `source ${s(latest.source)}, evidence ${s(latest.evidence_ref)} (carried as given)`,
        latest.valid_from && `valid from ${day(latest.valid_from)}`,
        latest.valid_to && `valid to ${day(latest.valid_to)}`,
        `recorded ${stamp(latest.recorded_at)} by ${s(latest.recorded_by)}`,
        d.failure_action && `profile action on failure: ${s(d.failure_action)}`,
      ),
    }];
  };

  const artifactSection: OpsSection = artifact.ok
    ? {
        label: "Signed artifact",
        items: (() => {
          const ev = (artifact.data.evidence ?? null) as Rec | null;
          const out: OpsItem[] = [];
          if (ev) out.push({ id: s(ev.evidence_id), title: `Completion evidence sealed ${stamp(ev.sealed_at)}`, lines: join(`artifact hash ${s(ev.completed_artifact_hash)}`, `certificate ${s(ev.completion_certificate_ref)}`, `sealed by ${s(ev.sealed_by_principal_id)}`) });
          const v = (artifact.data.latest_verification ?? null) as Rec | null;
          out.push(v
            ? { id: s(v.verification_id), title: `Last verification: ${s(v.outcome)}`, status: s(v.outcome), lines: join(`hash ${s(v.hash_result)}, certificate ${s(v.certificate_status)}`, `${stamp(v.verified_at)} by ${s(v.verified_by)}`, "a comparison of digests, not a statement about legal validity") }
            : { id: "unverified", title: "Not verified", lines: ["No one has compared a signed artifact with the sealed hash."] });
          return out;
        })(),
      }
    : artifact.status === 409
      ? { label: "Signed artifact", items: [{ id: "none", title: "No completion evidence is sealed", lines: ["The envelope has not completed, or its evidence has not been sealed. There is no signed artifact to verify yet."] }] }
      : { label: "Signed artifact", items: [], error: artifact.error };

  return {
    ok: true,
    data: {
      kind: "envelope",
      rowVersion: versionOf(env),
      id,
      title: s(env.document_title) || "Signature envelope",
      status: s(env.status),
      facts,
      sections: [
        sectionOf("Signers", signers, signerItems, [AUTHORITY_COMMAND]),
        sectionOf("Provider attempts", attempts, (d) => {
          const items = attemptItems(d);
          return items.length ? items : [{ id: "none", title: "No provider attempt is recorded", lines: ["Nothing has been sent to or asked of a provider for this envelope."] }];
        }),
        sectionOf("Certificate validation", cert, certItems),
        artifactSection,
        sectionOf("Audit trail", audit, auditItems),
      ],
    },
  };
}
