import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, buildBody, commandsFor, resolvePath } from "./register-commands";
import { describeSignatureResult, explainProviderRefusal } from "./legal-signature-commands";
import { approvalText, attemptItems, auditItems, authorityText, certificateText, signerItems } from "./api/signatures";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;
const HASH = "a".repeat(64);

describe("signature envelope commands", () => {
  it("offers each command only in the states where it can apply", () => {
    const keys = (status: string) => commandsFor("envelope", status).map((c) => c.key).sort();
    expect(keys("PENDING")).toEqual(["authority_validate", "certificate_record", "envelope_send", "envelope_void", "participant_add"]);
    expect(keys("SENT")).toEqual(["authority_validate", "certificate_record", "envelope_integrity_check", "envelope_refresh", "envelope_void"]);
    expect(keys("PENDING_UNKNOWN")).toEqual(["authority_validate", "certificate_record", "envelope_refresh", "envelope_resolve_unknown"]);
    expect(keys("SIGNED")).toEqual(["authority_validate", "certificate_record", "envelope_verify_artifact"]);
    // a declined, expired or voided envelope is final: only the records that do not change it remain
    expect(keys("DECLINED")).toEqual(["authority_validate", "certificate_record"]);
  });

  it("sends to esignature-integration-svc with the envelope id in the path, and the signer id for authority", () => {
    expect(get("envelope_send").service).toBe("esignatureIntegration");
    expect(resolvePath(get("envelope_send"), "e 1", "")).toBe("/v1/esignature/envelopes/e%201/send");
    expect(resolvePath(get("envelope_void"), "e1", "")).toBe("/v1/esignature/envelopes/e1/void");
    expect(resolvePath(get("envelope_refresh"), "e1", "")).toBe("/v1/esignature/envelopes/e1/refresh-status");
    expect(resolvePath(get("authority_validate"), "e1", "p/9")).toBe("/v1/esignature/participants/p%2F9/validate-authority");
    expect(get("authority_validate").needsSub).toBe(true);
  });

  it("creates only a draft: the draft flag is fixed and a form cannot change it", () => {
    const c = get("envelope_create_draft");
    const v = { provider: "ACME", document_title: "MSA", signer_name: "A", signer_email: "a@x.io", document_hash: HASH, contract_id: "", document_vault_id: "" };
    expect(buildBody(c, v, "ent-1")).toEqual({ ok: true, body: { draft: true, legal_entity_id: "ent-1", provider: "ACME", document_title: "MSA", signer_name: "A", signer_email: "a@x.io", document_hash: HASH } });
    expect(buildBody(c, { ...v, document_hash: "" }, "ent-1")).toEqual({ ok: false, message: "Document digest is required." });
  });

  it("needs a reason to void and evidence to decide authority, and sends the decision", () => {
    expect(buildBody(get("envelope_void"), { reason: "" }, "e")).toEqual({ ok: false, message: "Why it is voided is required." });
    expect(buildBody(get("envelope_void"), { reason: "Wrong signer" }, "e")).toEqual({ ok: true, body: { reason: "Wrong signer" } });
    expect(buildBody(get("authority_validate"), { outcome: "VALIDATED", evidence_ref: "" }, "e")).toEqual({ ok: false, message: "Evidence reference is required." });
    expect(buildBody(get("authority_validate"), { outcome: "REJECTED", evidence_ref: "VAULT-1" }, "e")).toEqual({ ok: true, body: { outcome: "REJECTED", evidence_ref: "VAULT-1" } });
  });

  it("resolves an unknown outcome only with the provider's own reference", () => {
    const c = get("envelope_resolve_unknown");
    expect(c.danger).toBe(true);
    expect(buildBody(c, { attempt_id: "", outcome: "SUCCEEDED", provider_response_ref: "", external_ref: "" }, "e")).toEqual({ ok: false, message: "Provider reference is required." });
    expect(buildBody(c, { attempt_id: "", outcome: "FAILED", provider_response_ref: "TCK-4", external_ref: "" }, "e")).toEqual({ ok: true, body: { outcome: "FAILED", provider_response_ref: "TCK-4" } });
    expect(buildBody(c, { attempt_id: "a1", outcome: "SUCCEEDED", provider_response_ref: "TCK-5", external_ref: "ENV-77" }, "e")).toEqual({ ok: true, body: { attempt_id: "a1", outcome: "SUCCEEDED", provider_response_ref: "TCK-5", external_ref: "ENV-77" } });
  });

  it("sends certificate dates as RFC 3339 timestamps, and leaves unset dates out", () => {
    const c = get("certificate_record");
    const v = { status: "VALID", certificate_ref: "CERT-1", valid_from: "2026-01-02", valid_to: "", source: "Trust lookup", evidence_ref: "VAULT-2" };
    expect(buildBody(c, v, "e")).toEqual({ ok: true, body: { status: "VALID", certificate_ref: "CERT-1", valid_from: "2026-01-02T00:00:00Z", source: "Trust lookup", evidence_ref: "VAULT-2" } });
    expect(buildBody(c, { ...v, source: "" }, "e")).toEqual({ ok: false, message: "Source of the answer is required." });
  });
});

describe("what a signature result says", () => {
  it("reports an unchecked signer authority and the approval check when sending", () => {
    const m = describeSignatureResult("envelope_send", { approval_check: "NOT_CHECKED", approval_detail: "the envelope names no contract_id", signer_authority_unchecked: 2 });
    expect(m?.status).toBe("ok");
    expect(m?.message).toContain("Approval check: not checked");
    expect(m?.message).toContain("2 signers' authority was NOT_CHECKED");
    expect(describeSignatureResult("envelope_send", { approval_check: "VERIFIED", signer_authority_unchecked: 0 })?.message).toContain("No signer was left with an unchecked authority");
  });

  it("says plainly when the provider still holds an invalidated envelope", () => {
    const held = describeSignatureResult("envelope_integrity_check", { result: "INVALIDATED", reasons: ["signer set changed"], provider_void_required: true });
    expect(held?.status).toBe("conflict");
    expect(held?.message).toContain("signer set changed");
    expect(held?.message).toContain("must be voided there as well, and this service has not done that");
    expect(describeSignatureResult("envelope_integrity_check", { result: "INVALIDATED", provider_void_required: false })?.message).toContain("nothing to void there");
    expect(describeSignatureResult("envelope_integrity_check", { result: "INTACT" })?.status).toBe("ok");
    expect(describeSignatureResult("envelope_integrity_check", { result: "NOT_BOUND" })?.status).toBe("conflict");
  });

  it("does not call an unverified artifact a success", () => {
    expect(describeSignatureResult("envelope_verify_artifact", { outcome: "VERIFIED", hash_result: "MATCH", certificate_status: "VALID" })?.message).toContain("not a statement about legal validity");
    const bad = describeSignatureResult("envelope_verify_artifact", { outcome: "HASH_MISMATCH", hash_result: "MISMATCH", certificate_status: "NOT_CHECKED" });
    expect(bad?.status).toBe("conflict");
    expect(bad?.message).toContain("Not verified: hash mismatch");
    expect(describeSignatureResult("envelope_verify_artifact", { outcome: "BLOCKED", hash_result: "MATCH", certificate_status: "REVOKED" })?.status).toBe("conflict");
  });

  it("leaves other commands on their own sentence", () => {
    expect(describeSignatureResult("authority_validate", {})).toBe(null);
  });

  it("states a missing adapter, a missing provider and a silent provider as what they are", () => {
    expect(explainProviderRefusal(501, "the configured provider adapter cannot void envelopes")).toContain("No provider adapter supports this yet");
    expect(explainProviderRefusal(503, "esignature_provider_not_configured")).toContain("No e-signature provider is configured");
    const unknown = explainProviderRefusal(502, "provider_outcome_unknown: the envelope is PENDING_UNKNOWN");
    expect(unknown).toContain("unknown, not failed");
    expect(unknown).toContain("PENDING_UNKNOWN");
    expect(explainProviderRefusal(502, "provider_send_failed")).toContain("has not changed");
    expect(explainProviderRefusal(500, "boom")).toBe(null);
    expect(explainProviderRefusal(503, "database unavailable")).toBe(null);
  });
});

describe("how an envelope reads", () => {
  it("never turns an absent check into a good one", () => {
    expect(approvalText("")).toBe("Not checked");
    expect(approvalText("NOT_CONFIGURED")).toContain("Not configured");
    expect(approvalText("REJECTED")).toContain("cannot be sent");
    expect(authorityText("")).toContain("NOT_CHECKED");
    expect(authorityText("VALIDATED")).toBe("validated");
    expect(certificateText("")).toContain("NOT_CHECKED");
    expect(certificateText("REVOKED", "BLOCK")).toBe("REVOKED: the signature profile says block");
    expect(certificateText("EXPIRED", "REVIEW")).toBe("EXPIRED: the signature profile says review");
    expect(certificateText("VALID", "BLOCK")).toBe("VALID");
  });

  it("makes only an unchecked signer a target of the authority command", () => {
    const items = signerItems({ primary_signer_email: "p@x.io", participants: [
      { participant_id: "p1", email: "a@x.io", name: "A", role: "SIGNER", participant_state: "INVITED", authority_status: "NOT_CHECKED" },
      { participant_id: "p2", email: "b@x.io", name: "B", role: "WITNESS", participant_state: "INVITED", authority_status: "VALIDATED", authority_validated_by: "u2", authority_evidence_ref: "V-1" },
    ] });
    expect(items.map((i) => i.actionFor)).toEqual([undefined, ["authority_validate"], undefined]);
    expect(items[0].title).toContain("primary signer");
    expect(items[2].lines.join(" ")).toContain("authority validated");
    expect(items[2].lines.join(" ")).toContain("carried as given");
  });

  it("states an unknown attempt as neither success nor failure, and lists the audit events", () => {
    const a = attemptItems({ attempts: [{ attempt_id: "at1", attempted_action: "SEND", outcome: "UNKNOWN", attempted_at: "2026-12-01T10:00:00Z" }] });
    expect(a[0].status).toBe("UNKNOWN");
    expect(a[0].lines.join(" ")).toContain("not a success and not a failure");
    const e = auditItems({ events: [{ audit_id: "x", event_type: "ENVELOPE_VOIDED", actor_id: "u1", occurred_at: "2026-12-02T09:30:00Z", detail: { reason: "r" } }] });
    expect(e[0].title).toBe("Envelope voided");
    expect(e[0].lines.join(" ")).toContain("by u1");
  });
});
