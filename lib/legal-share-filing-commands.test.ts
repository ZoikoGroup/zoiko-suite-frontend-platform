import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, buildBody, resolvePath } from "./register-commands";
import { VERSIONED_COMMANDS, withExpectedVersion } from "./versioned-commands";
import { describeFilingResult, filingActions } from "./legal-share-filing-commands";
import { filingReviewItem, filingItem } from "./api/contract-governance";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;
const ATTEST = { scope: "Transfer T1 and its filing", authority_reference: "AUTH-9", received_at: "2026-12-01", document_hash: "a".repeat(64), source_artifact_ref: "doc-7" };

describe("share-transaction filings", () => {
  it("act on the open transaction, and on a picked filing where one is named", () => {
    expect(resolvePath(get("share_txn_filing_submit"), "T1", "")).toBe("/v1/share-transactions/T1/filings");
    expect(resolvePath(get("share_txn_filing_ack"), "T1", "F2")).toBe("/v1/share-transactions/T1/filings/F2/acknowledge");
    expect(resolvePath(get("share_txn_filing_review"), "T1", "F2")).toBe("/v1/share-transactions/T1/filings/F2/acknowledgement-reviews");
    expect(resolvePath(get("share_txn_filing_resolve"), "T1", "F2")).toBe("/v1/share-transactions/T1/filings/F2/resolve");
    expect(resolvePath(get("share_txn_evidence_attach"), "T1", "")).toBe("/v1/share-transactions/T1/evidence-attachments");
  });

  it("send the picked filing as submission_id, which the service requires to match the path", () => {
    const r = buildBody(get("share_txn_filing_review"), ATTEST, "e1", "p1", "F2");
    expect(r).toEqual({ ok: true, body: { submission_id: "F2", ...ATTEST, received_at: "2026-12-01T00:00:00Z" } });
    expect(buildBody(get("share_txn_filing_review"), ATTEST, "e1", "p1", "").ok).toBe(false);
  });

  it("acknowledgement needs the review id and repeats the attested fields", () => {
    const c = get("share_txn_filing_ack");
    const v = { outcome: "ACCEPTED", registry_ref: "R-1", decided_on: "2026-12-02", review_id: "rv1", ...ATTEST };
    const r = buildBody(c, v, "e1", "p1", "F2");
    expect(r).toMatchObject({ ok: true, body: { submission_id: "F2", review_id: "rv1", outcome: "ACCEPTED", document_hash: "a".repeat(64) } });
    expect(buildBody(c, { ...v, review_id: "" }, "e1", "p1", "F2")).toEqual({ ok: false, message: "Review id is required." });
    expect(c.danger).toBe(true);
  });

  it("resolution is always NOT_RECEIVED and never sends a submission id", () => {
    const r = buildBody(get("share_txn_filing_resolve"), { reason: "Registry confirmed by phone", resolved_on: "2026-12-03" }, "e1", "p1", "F2");
    expect(r).toEqual({ ok: true, body: { outcome: "NOT_RECEIVED", reason: "Registry confirmed by phone", resolved_on: "2026-12-03" } });
  });

  it("submission and evidence need their required fields", () => {
    expect(buildBody(get("share_txn_filing_submit"), { outcome: "SUBMITTED", submitted_on: "" }, "e1").ok).toBe(false);
    expect(buildBody(get("share_txn_evidence_attach"), { evidence_type: "CONSENT", document_ref: "d1", digest_sha256: "" }, "e1")).toEqual({ ok: false, message: "SHA-256 digest is required." });
  });

  it("all send the transaction's version, which the service checks", () => {
    for (const k of ["share_txn_filing_submit", "share_txn_filing_review", "share_txn_filing_ack", "share_txn_filing_resolve", "share_txn_evidence_attach"]) expect(VERSIONED_COMMANDS.has(k)).toBe(true);
    expect(withExpectedVersion("share_txn_filing_ack", { outcome: "ACCEPTED" }, "6")).toEqual({ outcome: "ACCEPTED", expected_version: 6 });
  });

  it("offers each step only on the filing stage it can apply to", () => {
    expect(filingActions("SUBMISSION", "SUBMISSION_ATTEMPT")).toEqual(["share_txn_filing_review", "share_txn_filing_ack"]);
    expect(filingActions("SUBMISSION", "SUBMISSION_OUTCOME_UNKNOWN")).toContain("share_txn_filing_resolve");
    expect(filingActions("SUBMISSION", "ACCEPTANCE")).toEqual([]);
    expect(filingActions("ACKNOWLEDGEMENT", "ACKNOWLEDGEMENT")).toEqual([]);
  });

  it("shows the review id after a review and nothing for other results", () => {
    expect(describeFilingResult("share_txn_filing_review", { review_id: "rv9" })?.message).toContain("rv9");
    expect(describeFilingResult("share_txn_filing_review", {})).toBeNull();
    expect(describeFilingResult("share_txn_filing_ack", { review_id: "rv9" })).toBeNull();
  });

  it("lists a filing without claiming the registry reference was verified", () => {
    const i = filingItem({ filing_id: "F2", kind: "SUBMISSION", outcome: "SUBMITTED", stage: "SUBMISSION_ATTEMPT", occurred_on: "2026-12-01", recorded_by: "u1", registry_ref: "R-1" });
    expect(i.actionFor).toEqual(["share_txn_filing_review", "share_txn_filing_ack"]);
    expect(i.lines.join(" ")).toContain("not verified");
  });

  it("lists a recorded review with the id an acknowledgement must cite, and claims nothing about the registry", () => {
    const i = filingReviewItem({ review_id: "srv-1", submission_id: "sfl-1", scope: "SHARE_ISSUE", authority_reference: "AUTH-1", reviewed_by: "u2", recorded_at: "2026-12-20T10:00:00Z", document_check: "VERIFIED", source_artifact_ref: "vault://d", document_hash: "ab" });
    expect(i.id).toBe("srv-1");
    const text = i.lines.join(" ");
    expect(text).toContain("review id srv-1");
    expect(text).toContain("reviewed by u2 on 2026-12-20");
    expect(text).not.toMatch(/accepted|effective/i);
    expect(text).not.toContain("false");
  });
});
