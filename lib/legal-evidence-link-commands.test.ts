import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, buildBody, resolvePath } from "./register-commands";
import { VERSIONED_COMMANDS, withExpectedVersion } from "./versioned-commands";
import { describeEvidenceLinkResult, evidenceLinkActions, EVIDENCE_LINK_KEYS } from "./legal-evidence-link-commands";
import { evidenceLinkItem, supersessionItem } from "./api/contract-governance";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;

describe("evidence link corrections", () => {
  it("act on the picked link, and the approval also names the proposal in the path", () => {
    expect(resolvePath(get("evidence_link_supersede"), "T1", "E5")).toBe("/v1/evidence-links/E5/supersessions");
    expect(resolvePath(get("evidence_link_restrict"), "T1", "E5")).toBe("/v1/evidence-links/E5/restrict");
    expect(resolvePath(get("evidence_link_supersession_approve"), "T1", "E5", { supersession_id: "S 9" })).toBe("/v1/evidence-links/E5/supersessions/S%209/approve");
  });

  it("send the successor as an object, and nothing when marking disputed", () => {
    const c = get("evidence_link_supersede");
    const base = { disposition: "SUPERSEDED", reason: "Wrong file", effective_date: "2026-12-01", source: "Registry query" };
    expect(buildBody(c, { ...base, evidence_type: "CONSENT", document_ref: "d2", digest_sha256: "b".repeat(64) }, "e1")).toEqual({ ok: true, body: { ...base, successor: { evidence_type: "CONSENT", document_ref: "d2", digest_sha256: "b".repeat(64) } } });
    expect(buildBody(c, { ...base, disposition: "DISPUTED" }, "e1")).toEqual({ ok: true, body: { ...base, disposition: "DISPUTED" } });
    expect(buildBody(c, { ...base, reason: "" }, "e1")).toEqual({ ok: false, message: "Reason is required." });
  });

  it("approval keeps the proposal id out of the body and requires it", () => {
    const c = get("evidence_link_supersession_approve");
    expect(buildBody(c, { supersession_id: "S9" }, "e1")).toEqual({ ok: true, body: {} });
    expect(buildBody(c, { supersession_id: "" }, "e1")).toEqual({ ok: false, message: "Proposal id is required." });
  });

  it("restriction needs a class and a reason and is a confirmed step", () => {
    const c = get("evidence_link_restrict");
    expect(buildBody(c, { restriction_class: "PERSONAL_DATA", reason: "Contains an ID number" }, "e1")).toEqual({ ok: true, body: { restriction_class: "PERSONAL_DATA", reason: "Contains an ID number" } });
    expect(buildBody(c, { restriction_class: "", reason: "x" }, "e1").ok).toBe(false);
    expect(c.danger).toBe(true);
  });

  it("send the link's own version, which the form takes from the picked item", () => {
    for (const k of EVIDENCE_LINK_KEYS) {
      expect(VERSIONED_COMMANDS.has(k)).toBe(true);
      expect(get(k).subVersioned).toBe(true);
    }
    expect(withExpectedVersion("evidence_link_restrict", { reason: "x" }, "3")).toEqual({ reason: "x", expected_version: 3 });
  });

  it("offers a link's commands only while it is in force", () => {
    expect(evidenceLinkActions("ACTIVE")).toEqual(EVIDENCE_LINK_KEYS);
    for (const s of ["SUPERSEDED", "DISPUTED", ""]) expect(evidenceLinkActions(s)).toEqual([]);
  });

  it("carries the link's version and standing into the drawer item", () => {
    const i = evidenceLinkItem({ evidence_id: "E5", evidence_type: "CONSENT", document_ref: "d1", document_check: "NOT_CHECKED", link_status: "ACTIVE", link_version: 4, recorded_by: "u1" });
    expect(i.version).toBe(4);
    expect(i.lines).not.toContain("false");
    expect(i.actionFor).toEqual(EVIDENCE_LINK_KEYS);
    const old = evidenceLinkItem({ evidence_id: "E6", evidence_type: "CONSENT", document_ref: "d0", link_status: "SUPERSEDED", link_version: 5, superseded_by_evidence_id: "E7" });
    expect(old.actionFor).toEqual([]);
    expect(old.lines.join(" ")).toContain("superseded by E7");
  });

  it("shows the proposal id after a proposal and nothing for other results", () => {
    expect(describeEvidenceLinkResult("evidence_link_supersede", { supersession_id: "S9" })?.message).toContain("S9");
    expect(describeEvidenceLinkResult("evidence_link_supersede", {})).toBeNull();
    expect(describeEvidenceLinkResult("evidence_link_restrict", { supersession_id: "S9" })).toBeNull();
  });

  it("lists a waiting proposal with the id the approver must enter, and says nothing has changed", () => {
    const w = supersessionItem({ supersession_id: "lev-1", evidence_id: "E5", status: "PROPOSED", disposition: "SUPERSEDED", prior_document_ref: "d0", proposed_by: "u1", recorded_at: "2026-12-20T10:00:00Z", reason: "wrong file", source: "audit", effective_date: "2026-12-21", successor: { document_ref: "d1" }, successor_document_check: "VERIFIED" });
    expect(w.id).toBe("lev-1");
    expect(w.status).toBe("WAITING_FOR_APPROVAL");
    const text = w.lines.join(" ");
    expect(text).toContain("proposal id lev-1");
    expect(text).toContain("the link has not changed until a different person approves");
    expect(text).not.toContain("false");
    const done = supersessionItem({ supersession_id: "lev-2", evidence_id: "E6", status: "APPROVED", disposition: "DISPUTED", prior_document_ref: "d2", approved_by: "u2", approved_at: "2026-12-21T09:00:00Z" });
    expect(done.status).toBe("APPROVED");
    expect(done.lines.join(" ")).toContain("approved by u2 on 2026-12-21");
  });
});
