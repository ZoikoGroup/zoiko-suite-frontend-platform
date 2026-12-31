import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, buildBody, commandsFor, resolvePath } from "./register-commands";
import { VERSIONED_COMMANDS, withExpectedVersion } from "./versioned-commands";
import { describeDeadlineResult } from "./legal-licence-commands";
import { deadlineEvaluationItem, licenceEvaluationLines, type LicenceEvaluation } from "./api/legal-registers";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;

describe("permit deadline evaluation", () => {
  it("sends identifiers only, with the permit's id from the open record", () => {
    const c = get("permit_deadline_evaluate");
    expect(resolvePath(c, "P1", "")).toBe("/v1/licence-deadline-evaluations");
    expect(resolvePath(get("permit_deadline_preview"), "P1", "")).toBe("/v1/licence-deadline-evaluations:preview");
    expect(buildBody(c, { applicability_decision_id: "AD1", note: "after renewal" }, "e1", "p1", "", "P1")).toEqual({ ok: true, body: { legal_entity_id: "e1", permit_id: "P1", applicability_decision_id: "AD1", note: "after renewal" } });
    expect(buildBody(c, {}, "e1", "p1", "", "P1")).toEqual({ ok: true, body: { legal_entity_id: "e1", permit_id: "P1" } });
    expect(buildBody(c, {}, "e1", "p1", "", "").ok).toBe(false);
    for (const k of ["permit_deadline_evaluate", "permit_deadline_preview"]) for (const f of get(k).fields) expect(["applicability_decision_id", "note"]).toContain(f.name);
  });

  it("is offered on a permit, and the evaluation sends the chain's latest sequence", () => {
    expect(commandsFor("permit", "ACTIVE").map((x) => x.key)).toContain("permit_deadline_evaluate");
    expect(get("permit_deadline_evaluate").versionFrom).toBe("chain");
    expect(VERSIONED_COMMANDS.has("permit_deadline_evaluate")).toBe(true);
    expect(withExpectedVersion("permit_deadline_evaluate", { permit_id: "P1" }, "3")).toEqual({ permit_id: "P1", expected_version: 3 });
    expect(VERSIONED_COMMANDS.has("permit_deadline_preview")).toBe(false);
  });

  it("never reports an uncertified result as a deadline", () => {
    expect(describeDeadlineResult("permit_deadline_evaluate", { result: "NOT_CONFIGURED", action_required: { summary: "Name the applicability decision" } })?.message).toContain("No deadline was certified. Action needed: Name the applicability decision");
    expect(describeDeadlineResult("permit_deadline_evaluate", { result: "CERTIFIED" })?.message).toContain("CERTIFIED");
    expect(describeDeadlineResult("permit_deadline_evaluate", { result: "CERTIFIED", unchanged: true })?.message).toContain("Nothing has changed");
    const p = describeDeadlineResult("permit_deadline_preview", { result: "PREVIEW_CALCULATED", warnings: ["Not certified."] })!;
    expect(p.message).toContain("never certified");
    expect(p.message).toContain("Not certified.");
    expect(describeDeadlineResult("x", { result: "CERTIFIED" })).toBeNull();
  });

  it("lists a deadline only for a certified evaluation, and the reasons and action otherwise", () => {
    const cert = deadlineEvaluationItem({ evaluation_id: "E1", sequence: 2, result: "CERTIFIED", due_instant: "2027-03-31T23:59:59Z", base_date: "2027-01-01", rule_hash: "h1", permit_version: 4, permit_status: "ACTIVE", created_by: "u1", created_at: "2026-12-21T10:00:00Z", change_reasons: ["PERMIT_EXPIRY_CHANGED"] });
    expect(cert.lines.join(" ")).toContain("deadline 2027-03-31T23:59:59Z");
    expect(cert.lines.join(" ")).toContain("permit expiry changed");
    const gap = deadlineEvaluationItem({ evaluation_id: "E0", sequence: 1, result: "BLOCKED", due_instant: "2027-01-01T00:00:00Z", permit_version: 3, permit_status: "ACTIVE", reasons: [{ code: "CALENDAR_MISMATCH", field: "calendar", detail: "digest differs" }], action_required: { summary: "Resolve the calendar", assignee: "LEGAL_OPS" } });
    const text = gap.lines.join(" ");
    expect(text).toContain("no deadline certified");
    expect(text).not.toContain("2027-01-01");
    expect(gap.lines).not.toContain("false");
    expect(text).toContain("reason CALENDAR_MISMATCH (calendar): digest differs");
    expect(text).toContain("route to LEGAL_OPS");
  });
});

describe("licence evaluation of a licence type", () => {
  const base: LicenceEvaluation = { evaluation_id: "L1", jurisdiction_code: "GB", licence_code: "MSB", issue_date: "2026-01-01", as_of: "2026-09-01", outcome: "LICENCE_EVALUATED", valid_until: "2027-01-01", renewal_window_opens: "2026-10-03", grace_ends_on: "2027-01-31", days_to_expiry: 122, certification_status: "LEGACY_UNVERIFIED", created_by: "u1" };

  it("is an entity command whose body carries the entity and the question only", () => {
    const c = get("licence_evaluate");
    expect(c.kind).toBe("entity");
    expect(buildBody(c, { jurisdiction: "GB", licence_code: "MSB", issue_date: "2026-01-01", as_of: "2026-09-01" }, "e1")).toEqual({ ok: true, body: { legal_entity_id: "e1", jurisdiction: "GB", licence_code: "MSB", issue_date: "2026-01-01", as_of: "2026-09-01" } });
    expect(buildBody(c, { jurisdiction: "GB", licence_code: "", issue_date: "2026-01-01", as_of: "2026-09-01" }, "e1")).toEqual({ ok: false, message: "Licence code is required." });
  });

  it("shows the window the service gave and always marks it legacy unverified", () => {
    const t = licenceEvaluationLines(base).join(" ");
    expect(t).toContain("valid until 2027-01-01");
    expect(t).toContain("renewal window opens 2026-10-03");
    expect(t).toContain("LEGACY_UNVERIFIED");
  });

  it("says there are no dates when the service had no rule", () => {
    const t = licenceEvaluationLines({ ...base, outcome: "NO_RULE", valid_until: undefined, renewal_window_opens: undefined, grace_ends_on: undefined, days_to_expiry: undefined }).join(" ");
    expect(t).toContain("no dates: no rule");
    expect(t).not.toContain("valid until");
  });
});
