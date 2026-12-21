import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, buildBody, commandsFor, resolvePath } from "./register-commands";
import { AMEND_WARNING, EXECUTE_NOTE } from "./legal-resolution-commands";
import { explainConflict } from "./legal-extra-commands";
import { buildResolutionDetail, digestText, effectiveText, lifecycleFacts, markerLine, verificationItems } from "./api/resolutions";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;
const RID = "7b0f1c1e-0000-4000-8000-000000000001";
const keys = (status: string) => commandsFor("resolution", status).map((c) => c.key);

describe("resolution commands by status", () => {
  it("offers only what can apply at each step of the lifecycle", () => {
    expect(keys("DRAFT")).toEqual(["resolution_propose", "resolution_amend_text", "resolution_external_adoption_record", "resolution_external_adoption_verify", "resolution_roster_sync"]);
    expect(keys("PROPOSED")).toEqual(["resolution_amend_text", "resolution_open_voting", "resolution_snapshot_create", "resolution_proxy_record", "resolution_entitlement_conflict", "resolution_external_adoption_record", "resolution_external_adoption_verify", "resolution_proxy_verify", "resolution_roster_sync"]);
    expect(keys("OPEN")).toEqual(["resolution_amend_text", "resolution_vote", "resolution_consent", "resolution_conflict", "resolution_close_voting", "resolution_restart_voting", "resolution_proxy_record", "resolution_entitlement_conflict", "resolution_proxy_verify"]);
    expect(keys("PASSED")).toEqual(["resolution_approve_minutes", "resolution_execute", "resolution_supersede"]);
    expect(keys("FAILED")).toEqual(["resolution_approve_minutes", "resolution_archive"]);
    expect(keys("EXECUTED")).toEqual(["resolution_approve_minutes", "resolution_supersede", "resolution_archive"]);
    expect(keys("ARCHIVED")).toEqual([]);
  });

  it("sends every command to board-resolutions-svc with the resolution id in the path", () => {
    for (const c of commandsFor("resolution")) {
      expect(c.service).toBe("boardResolutions");
      expect(c.withEntity).toBeUndefined();
      expect(resolvePath(c, RID, "").startsWith(`/v1/resolutions/${RID}/`)).toBe(true);
    }
    expect(resolvePath(get("resolution_amend_text"), RID, "")).toBe(`/v1/resolutions/${RID}/amend-text`);
    expect(resolvePath(get("resolution_conflict"), RID, "")).toBe(`/v1/resolutions/${RID}/conflicts`);
  });

  it("asks for confirmation on the commands that are final or void votes", () => {
    for (const k of ["resolution_amend_text", "resolution_close_voting", "resolution_approve_minutes", "resolution_execute", "resolution_supersede", "resolution_archive"]) {
      expect(get(k).danger).toBe(true);
    }
    expect(get("resolution_propose").danger).toBeUndefined();
  });
});

describe("resolution command bodies", () => {
  it("amend-text needs the new text and a reason, and warns that votes are voided", () => {
    const c = get("resolution_amend_text");
    expect(c.description).toContain(AMEND_WARNING);
    expect(AMEND_WARNING).toContain("voids every vote");
    expect(buildBody(c, { content: "", reason: "x" }, "e1")).toEqual({ ok: false, message: "New text is required." });
    expect(buildBody(c, { content: "New wording", reason: "" }, "e1")).toEqual({ ok: false, message: "Why the text changes is required." });
    expect(buildBody(c, { content: "New wording", reason: "Typo" }, "e1")).toEqual({ ok: true, body: { content: "New wording", reason: "Typo" } });
  });

  it("open-voting names the approved policy and the entitlement snapshot, and no longer sends a roster or quorum", () => {
    const c = get("resolution_open_voting");
    expect(buildBody(c, { voting_policy_id: "pol-1", entitlement_snapshot_id: "snap-1" }, "e1")).toEqual({ ok: true, body: { voting_policy_id: "pol-1", entitlement_snapshot_id: "snap-1" } });
    expect(buildBody(c, { voting_policy_id: "", entitlement_snapshot_id: "snap-1" }, "e1")).toEqual({ ok: false, message: "Voting policy id is required." });
    expect(buildBody(c, { voting_policy_id: "pol-1", entitlement_snapshot_id: "" }, "e1")).toEqual({ ok: false, message: "Entitlement snapshot id is required." });
    expect(c.fields.map((f) => f.name)).toEqual(["voting_policy_id", "entitlement_snapshot_id"]);
  });

  it("restart-voting needs a reason and asks for confirmation", () => {
    const c = get("resolution_restart_voting");
    expect(c.danger).toBe(true);
    expect(buildBody(c, { reason: "" }, "e1")).toEqual({ ok: false, message: "Why voting restarts is required." });
    expect(buildBody(c, { reason: "Roster changed" }, "e1")).toEqual({ ok: true, body: { reason: "Roster changed" } });
  });

  it("never sends the voter or declarant: the service takes it from the signed-in principal", () => {
    expect(buildBody(get("resolution_conflict"), { nature: "Director of the counterparty" }, "e1", "principal-1")).toEqual({ ok: true, body: { nature: "Director of the counterparty" } });
    expect(buildBody(get("resolution_vote"), { vote: "FOR" }, "e1", "principal-1")).toEqual({ ok: true, body: { vote: "FOR" } });
    expect(buildBody(get("resolution_consent"), { consent: "GIVEN" }, "e1", "principal-1")).toEqual({ ok: true, body: { consent: "GIVEN" } });
  });

  it("approve-minutes, execute, supersede and archive carry the references they need", () => {
    expect(buildBody(get("resolution_approve_minutes"), { minutes_document_vault_id: "", minutes_digest: "" }, "e1")).toEqual({ ok: false, message: "Minutes document reference is required." });
    expect(buildBody(get("resolution_approve_minutes"), { minutes_document_vault_id: "doc-1", minutes_digest: "" }, "e1")).toEqual({ ok: true, body: { minutes_document_vault_id: "doc-1" } });
    expect(buildBody(get("resolution_execute"), { execution_document_vault_id: "doc-2", execution_reference: "SIG-9" }, "e1")).toEqual({ ok: true, body: { execution_document_vault_id: "doc-2", execution_reference: "SIG-9" } });
    expect(buildBody(get("resolution_supersede"), { superseded_by: "" }, "e1")).toEqual({ ok: false, message: "Replacing resolution id is required." });
    expect(buildBody(get("resolution_archive"), { reason: "" }, "e1")).toEqual({ ok: false, message: "Why it is archived is required." });
    expect(buildBody(get("resolution_archive"), { reason: "Retention" }, "e1")).toEqual({ ok: true, body: { reason: "Retention" } });
  });

  it("states on the execute command that it is authorization evidence only", () => {
    expect(get("resolution_execute").description).toContain(EXECUTE_NOTE);
    expect(EXECUTE_NOTE).toContain("authorization evidence only");
    expect(get("resolution_execute").done).toContain("no target action performed");
  });
});

describe("resolution refusals", () => {
  it("gives a next step and keeps the service's words", () => {
    const locked = explainConflict("resolution text is locked once voting has closed");
    expect(locked).toContain("supersede this resolution");
    expect(locked).toContain("resolution text is locked once voting has closed");
    expect(explainConflict("resolution text no longer matches its frozen digest")).toContain("Do not proceed");
    expect(explainConflict("this resolution is decided by the other method (vote versus written consent)")).toContain("written-consent resolution takes consents");
    expect(explainConflict("only a passed resolution can be executed")).toContain("Close voting first");
  });

  it("leaves a refusal it does not know exactly as the service gave it", () => {
    expect(explainConflict("something else entirely")).toBe("something else entirely");
  });
});

describe("resolution detail", () => {
  const verification = { voter_population: "UNVERIFIED", conflict_rules: "NOT_EVALUATED", minutes_document: "NOT_CHECKED", execution_document: "NOT_CHECKED", text_digest: "MATCHES" };

  it("shows the markers the service sent, verbatim", () => {
    const items = verificationItems(verification);
    expect(items.map((i) => i.title)).toEqual([
      "Voter population: UNVERIFIED", "Conflict rules: NOT_EVALUATED", "Minutes document: NOT_CHECKED", "Execution document: NOT_CHECKED", "Text digest: MATCHES",
    ]);
    expect(markerLine("Voter population", undefined)).toBe("Voter population: NOT_STATED");
  });

  it("states the effective state and digest check in words, and flags a mismatch", () => {
    expect(effectiveText("EFFECTIVE")).toBe("In force");
    expect(effectiveText("PENDING_EFFECTIVE_DATE")).toContain("not yet in force");
    expect(effectiveText("EXPIRED")).toContain("no longer in force");
    expect(effectiveText("NOT_EXECUTED")).toBe("Not executed");
    expect(effectiveText(undefined)).toBe("Not stated");
    expect(digestText("MATCHES", "abcdef0123456789abcdef")).toBe("Matches the frozen digest (abcdef0123456789…)");
    expect(digestText("MISMATCH", "abcdef0123456789abcdef")).toContain("MISMATCH");
    expect(digestText(undefined, undefined)).toBe("Not stated (none recorded)");
  });

  it("builds facts without inventing dates or references that are absent", () => {
    const facts = Object.fromEntries(lifecycleFacts({ effective_from: "2026-12-01T00:00:00Z", lifecycle: { mode: "WRITTEN_CONSENT", text_version: 2, content_digest: "ff00ff00ff00ff00ff00", effective_state: "NOT_EXECUTED" } }, verification));
    expect(facts["Method"]).toBe("Written consent");
    expect(facts["Executed"]).toBe("Not executed");
    expect(facts["Minutes"]).toBe("Not approved");
    expect(facts["Quorum met"]).toBe("Not recorded");
    expect(facts["Archived"]).toBe("—");
    expect(facts["Roster as of"]).toBe("—");
    expect(facts["Effective"]).toBe("2026-12-01");
  });

  it("assembles the drawer from the head record and the evidence package", () => {
    const head = { resolution_id: RID, resolution_number: "R-7", title: "Approve budget", category: "FINANCIAL", status: "PASSED", content: "Resolved that...", votes_for: 3, votes_against: 0, abstentions: 1, effective_from: "2026-12-01", lifecycle: { mode: "MEETING", text_version: 1, content_digest: "aa11aa11aa11aa11aa11", effective_state: "NOT_EXECUTED" } };
    const evidence = {
      ok: true as const,
      data: {
        verification, authorization_evidence_only: true,
        text_versions: [{ version: 1, content_digest: "aa11aa11aa11aa11aa11", changed_by: "p1", changed_at: "2026-12-01T10:00:00Z", votes_invalidated: 0 }],
        voter_population: [{ voter_principal_id: "p1", frozen_at: "2026-12-02T10:00:00Z" }],
        votes: [{ voter_principal_id: "p1", vote: "FOR", cast_at: "2026-12-03T10:00:00Z", cast_by: "p1", conflict_declared: true }],
        conflicts: [{ conflict_id: "c1", voter_principal_id: "p1", nature: "Holds shares in the supplier", declared_at: "2026-12-03T09:00:00Z", declared_by: "p1" }],
        vote_invalidations: [{ voter_principal_id: "p2", vote: "AGAINST", cast_at: "2026-12-02T12:00:00Z", text_version: 1, invalidated_at: "2026-12-02T13:00:00Z", invalidated_by: "p1", reason: "Wording changed" }],
        quorum: { roster_size: 4, quorum_threshold: 3, votes_cast: 4, quorum_met: true, roster_basis: "CALLER_ASSERTED" },
      },
    };
    const d = buildResolutionDetail(RID, head, evidence);
    expect(d.kind).toBe("resolution");
    expect(d.title).toBe("R-7 Approve budget");
    expect(d.status).toBe("PASSED");
    const byLabel = Object.fromEntries(d.sections.map((x) => [x.label, x]));
    expect(byLabel["Verification (what the service did and did not check)"].items[0].title).toBe("Voter population: UNVERIFIED");
    expect(byLabel["Votes and consents"].items[0].lines).toContain("conflict declared");
    expect(byLabel["Conflicts declared"].items[0].lines[0]).toBe("Holds shares in the supplier");
    expect(byLabel["Votes voided by a text change"].items[0].lines.join(" ")).toContain("reason: Wording changed");
    expect(byLabel["What this resolution authorizes"].items[0].title).toBe("Authorization evidence only");
    expect(d.facts.find(([k]) => k === "Quorum")?.[1]).toContain("4 of 3 needed");
  });

  it("says so when the evidence package could not be read, and still shows the resolution", () => {
    const head = { resolution_id: RID, resolution_number: "R-8", title: "Hire", status: "OPEN", content: "Text", lifecycle: {} };
    const d = buildResolutionDetail(RID, head, { ok: false, error: { status: 403, message: "forbidden" } } as never);
    const sec = d.sections.find((x) => x.label === "Evidence package")!;
    expect(sec.items).toEqual([]);
    expect((sec.error ?? "").length > 0).toBe(true);
    expect(d.sections[0].items[0].title).toBe("Text");
  });
});

describe("creating a meeting or a resolution", () => {
  it("raises a resolution as a draft, acting as the signed-in principal", () => {
    const r = buildBody(get("resolution_create"), { title: "Approve budget", category: "FINANCIAL", mode: "WRITTEN_CONSENT", content: "Resolved that...", effective_from: "2026-12-01" }, "e1", "p1");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.body.draft).toBe(true);
      expect(r.body.created_by).toBe("p1");
      expect(r.body.legal_entity_id).toBe("e1");
      expect(r.body.mode).toBe("WRITTEN_CONSENT");
    }
    expect(buildBody(get("resolution_create"), { title: "x", category: "FINANCIAL", mode: "MEETING", content: "", effective_from: "2026-12-01" }, "e1", "p1").ok).toBe(false);
  });
  it("sends the meeting time as a timestamp", () => {
    const r = buildBody(get("meeting_create"), { title: "Board", scheduled_at: "2026-12-20", effective_from: "2026-12-20" }, "e1", "p1");
    expect(r.ok && r.body.scheduled_at === "2026-12-20T00:00:00Z").toBe(true);
  });
});
