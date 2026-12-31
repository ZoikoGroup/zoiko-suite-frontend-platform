// Write commands for the signature envelopes of esignature-integration-svc (LEG-08).
//
// Same shape and same Server Action as lib/register-commands.ts, so the same rules hold: the action runs only a command
// named here, the service authorizes each one, and a refusal is shown as the service gave it. Pure data plus two pure
// functions that put a result into words, so a client form can import it.
//
// What the console says about a result is what the service answered: a send that timed out is "outcome unknown", not
// failed; a void or refresh a provider adapter cannot do is "no adapter", not hidden; an integrity check that
// invalidated an envelope says whether the provider still holds it.

import type { Command, Field } from "@/lib/register-commands";

const TXT = "textarea" as const;
const SEL = "select" as const;
const DATE = "date" as const;
const SVC = "esignatureIntegration" as const;

const reason = (label = "Reason"): Field => ({ name: "reason", label, kind: TXT, required: true });
const DIGEST_HINT = "A SHA-256 digest as 64 hex characters, with or without a sha256: prefix.";

export const SIGNATURE_COMMANDS: readonly Command[] = [
  { key: "envelope_create_draft", kind: "entity", title: "Create a draft envelope", service: SVC, path: "/v1/esignature/envelopes", withEntity: true, fixed: { draft: true }, done: "Draft envelope created. Nothing has been sent to a provider.",
    description: "Stores the envelope as pending without contacting any provider, so signers can be added and checked before it is sent. The document digest is asked for here because the service has no way to add one to a draft later: an envelope with none cannot be sent.",
    fields: [
      { name: "provider", label: "Provider", required: true, hint: "The name of a configured e-signature provider. If none is configured, sending is refused." },
      { name: "document_title", label: "Document title", required: true },
      { name: "signer_name", label: "Primary signer name", required: true },
      { name: "signer_email", label: "Primary signer email", required: true },
      { name: "document_hash", label: "Document digest", required: true, hint: DIGEST_HINT },
      { name: "contract_id", label: "Contract id", hint: "Lets the service check that the contract is approved before sending. Without it the approval check is NOT_CHECKED." },
      { name: "document_vault_id", label: "Document vault id", hint: "Carried as given and not checked against the vault." },
    ] },
  { key: "participant_add", kind: "envelope", when: ["PENDING"], title: "Add a signer or witness", service: SVC, path: "/v1/esignature/envelopes/{id}/participants", done: "Added. Their authority is NOT_CHECKED until someone else validates it.",
    description: "Only while the envelope is still pending: once it is sent, the signer set is bound and cannot change. The person who adds a signer cannot validate that signer's authority.",
    fields: [{ name: "email", label: "Email", required: true }, { name: "name", label: "Name", required: true }, { name: "role", label: "Role", kind: SEL, required: true, options: [["SIGNER", "Signer"], ["WITNESS", "Witness"], ["APPROVER", "Approver"], ["CC", "Copy only"]] }] },
  { key: "authority_validate", kind: "envelope", needsSub: true, title: "Decide a signer's authority", service: SVC, path: "/v1/esignature/participants/{sub}/validate-authority", done: "Authority decision recorded.",
    description: "Records that this signer is, or is not, authorised to sign for the entity. It needs evidence and cannot be done by the person who added the signer. A rejected signer blocks sending.",
    fields: [{ name: "outcome", label: "Decision", kind: SEL, required: true, options: [["VALIDATED", "Authority validated"], ["REJECTED", "Authority rejected"]] }, { name: "evidence_ref", label: "Evidence reference", required: true, hint: "A document-vault reference. It is carried as given and not checked against the vault." }] },
  { key: "envelope_send", kind: "envelope", when: ["PENDING"], title: "Send for signature", service: SVC, path: "/v1/esignature/envelopes/{id}/send", danger: true, done: "Sent to the provider.",
    description: "Binds the signer set and the document digest, checks the contract is approved, and calls the provider. The envelope must already carry a document digest. If the provider does not answer in time the envelope becomes PENDING_UNKNOWN and must be resolved before anything is re-sent. Every signer must have validated signing authority, including the primary signer: add them as a signer first, then have someone else validate them.",
    fields: [] },
  { key: "envelope_refresh", kind: "envelope", when: ["SENT", "DELIVERED", "PENDING_UNKNOWN"], title: "Refresh from the provider", service: SVC, path: "/v1/esignature/envelopes/{id}/refresh-status", done: "Provider status applied.",
    description: "Asks the provider for its own view and applies it forward only. Where the provider cannot report status, the service answers that no adapter supports it.",
    fields: [] },
  { key: "envelope_resolve_unknown", kind: "envelope", when: ["PENDING_UNKNOWN"], title: "Resolve an unknown outcome", service: SVC, path: "/v1/esignature/envelopes/{id}/resolve-unknown", danger: true, done: "Unknown outcome resolved on the original envelope.",
    description: "The provider did not answer, so what happened is unknown. Close it by stating what the provider's own records show, with the reference that proves it. Nothing is re-sent or replaced.",
    fields: [{ name: "attempt_id", label: "Attempt id", hint: "From the provider attempts list. Left blank, the latest unknown attempt is resolved." }, { name: "outcome", label: "What the provider shows", kind: SEL, required: true, options: [["SUCCEEDED", "The action went through"], ["FAILED", "The action did not happen"]] }, { name: "provider_response_ref", label: "Provider reference", required: true, hint: "The provider's own reference or ticket that shows the answer." }, { name: "external_ref", label: "Provider envelope reference", hint: "Required when a send is resolved as having gone through and the envelope has none." }] },
  { key: "envelope_void", kind: "envelope", when: ["PENDING", "SENT", "DELIVERED"], title: "Void this envelope", service: SVC, path: "/v1/esignature/envelopes/{id}/void", danger: true, done: "Envelope voided.",
    description: "An envelope the provider never received is voided here. Otherwise the provider is asked, and if no adapter can void, the service says so and the envelope stays as it was.",
    fields: [reason("Why it is voided")] },
  { key: "envelope_integrity_check", kind: "envelope", when: ["SENT", "DELIVERED"], title: "Check integrity", service: SVC, path: "/v1/esignature/envelopes/{id}/integrity-check", danger: true, done: "Integrity checked.",
    description: "Compares the signer set and, if you give one, the current document digest with what the envelope was bound to when sent. A difference invalidates this service's record of the envelope. It cannot void the envelope at the provider: the result says whether that is still to be done.",
    fields: [{ name: "document_hash", label: "Current document digest", hint: `Optional. ${DIGEST_HINT}` }] },
  { key: "envelope_verify_artifact", kind: "envelope", when: ["SIGNED"], title: "Verify the signed artifact", service: SVC, path: "/v1/esignature/envelopes/{id}/verify-artifact", done: "Verification recorded.",
    description: "Compares a digest you computed from the signed document with the hash sealed when the envelope completed, and applies the signature profile's action for the certificate state. It compares digests only; it is not a statement about legal validity.",
    fields: [{ name: "artifact_hash", label: "Signed artifact digest", required: true, hint: DIGEST_HINT }] },
  { key: "certificate_record", kind: "envelope", title: "Record a certificate validation", service: SVC, path: "/v1/esignature/envelopes/{id}/certificate-validation", done: "Certificate validation recorded.",
    description: "A person's assertion about the signing certificate, with its evidence and source, recorded under your name. This service does not check certificates itself: until one is recorded, the state is NOT_CHECKED. An expired or revoked certificate can block sealing the completion evidence, depending on the signature profile.",
    fields: [{ name: "status", label: "Certificate state", kind: SEL, required: true, options: [["VALID", "Valid"], ["EXPIRED", "Expired"], ["REVOKED", "Revoked"], ["UNKNOWN", "Could not be determined"]] }, { name: "certificate_ref", label: "Certificate reference", required: true }, { name: "valid_from", label: "Valid from", kind: DATE, timestamp: true }, { name: "valid_to", label: "Valid to", kind: DATE, timestamp: true }, { name: "source", label: "Source of the answer", required: true, placeholder: "Trust service lookup" }, { name: "evidence_ref", label: "Evidence reference", required: true, hint: "A document-vault reference. It is carried as given and not checked against the vault." }] },
];

// ── what a result means ─────────────────────────────────────────────────────

export type ResultNote = { status: "ok" | "conflict"; message: string };
type Rec = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const words = (v: string): string => v.toLowerCase().replace(/_/g, " ");

/**
 * What to tell the reader about a successful call, where the plain "done" sentence would say too little or too much.
 * Null leaves the command's own sentence in place.
 */
export function describeSignatureResult(key: string, data: unknown): ResultNote | null {
  const d = (data ?? {}) as Rec;
  switch (key) {
    case "envelope_send": {
      const unchecked = Number(d.signer_authority_unchecked ?? 0);
      const parts = [`Sent to the provider. Approval check: ${words(str(d.approval_check) || "not_checked")}.`];
      if (d.approval_detail) parts.push(str(d.approval_detail));
      parts.push(unchecked > 0 ? `${unchecked} signer${unchecked === 1 ? "'s" : "s'"} authority was NOT_CHECKED when it was sent.` : "No signer was left with an unchecked authority.");
      return { status: "ok", message: parts.join(" ") };
    }
    case "envelope_integrity_check": {
      const result = str(d.result);
      const reasons = Array.isArray(d.reasons) ? (d.reasons as unknown[]).map(str).join("; ") : "";
      if (result === "INVALIDATED") {
        return {
          status: "conflict",
          message: `The envelope no longer matches what it was bound to${reasons ? `: ${reasons}` : ""}. This service has invalidated its record of it. ${d.provider_void_required ? "The provider still holds the envelope: it must be voided there as well, and this service has not done that." : "The provider does not hold it, so there is nothing to void there."}`,
        };
      }
      if (result === "INTACT") return { status: "ok", message: "Intact: the signer set and document digest still match what the envelope was bound to." };
      if (result === "NOT_BOUND") return { status: "conflict", message: "Nothing to compare: the envelope was never bound to a signer set and digest, because it has not been sent." };
      return { status: "ok", message: `Integrity result: ${words(result || "unknown")}.` };
    }
    case "envelope_verify_artifact": {
      const outcome = str(d.outcome);
      const detail = `Hash ${words(str(d.hash_result) || "unknown")}; certificate ${str(d.certificate_status) || "NOT_CHECKED"}.`;
      if (outcome === "VERIFIED") return { status: "ok", message: `Verified: the digest matches the sealed hash. ${detail} This compares digests; it is not a statement about legal validity.` };
      return { status: "conflict", message: `Not verified: ${words(outcome || "unknown")}. ${detail}` };
    }
    case "envelope_refresh":
      return { status: "ok", message: `Provider status applied. The envelope is now ${words(str(d.status) || "unchanged")}.` };
    case "envelope_void":
      return { status: "ok", message: `The envelope is ${words(str(d.status) || "voided")}.` };
    case "envelope_resolve_unknown": {
      const env = (d.envelope ?? {}) as Rec;
      return { status: "ok", message: `Unknown outcome resolved on the original envelope. It is now ${words(str(env.status) || "updated")}.` };
    }
    case "participant_add":
      return { status: "ok", message: "Added. Their authority is NOT_CHECKED until someone else validates it." };
    default:
      return null;
  }
}

/**
 * The words for a refusal the generic handler would flatten: no adapter (501), no provider (503), and a provider that
 * did not answer (502). Null leaves the generic handling in place.
 */
export function explainProviderRefusal(status: number | undefined, message: string): string | null {
  if (status === 501) return `No provider adapter supports this yet, so nothing was done. ${message}`.trim();
  if (status === 503 && /provider/i.test(message)) return `No e-signature provider is configured, so nothing was sent to a provider. ${message}`.trim();
  if (status === 502 && /unknown/i.test(message)) return `The provider did not answer in time, so the outcome is unknown, not failed. The envelope is PENDING_UNKNOWN: resolve it on this envelope before anything is re-sent. ${message}`.trim();
  if (status === 502) return `The provider reported a failure. The envelope has not changed. ${message}`.trim();
  return null;
}
