import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, buildBody, commandsFor, resolvePath } from "./register-commands";
import { explainConflict } from "./legal-extra-commands";
import { feedRuleMapping, feedRuleStatus, orderFeedRules, type FeedRule } from "./api/register-feed";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;

const rule = (over: Partial<FeedRule> = {}): FeedRule => ({
  rule_id: "r1", source_service: "filing-tracker-svc", event_type: "permit.issued", jurisdiction_code: "*", anchor_path: "payload.permit.issued_on",
  anchor_kind: "EVENT_DATE", rule_obligation_code: "PERMIT_RENEWAL", obligation_definition_id: "d1", clock_class: "REGULATORY", reason: "Renewals are statutory",
  created_by: "p1", created_at: "2026-12-01T10:00:00Z", ...over,
});

const FULL = {
  source_service: "filing-tracker-svc", event_type: "permit.issued", jurisdiction_code: "", jurisdiction_path: "", anchor_path: "payload.permit.issued_on",
  anchor_kind: "EVENT_DATE", rule_obligation_code: "PERMIT_RENEWAL", obligation_definition_id: "11111111-1111-4111-8111-111111111111", clock_class: "REGULATORY",
  due_soon_days: "", reason: "Renewals are statutory",
};

describe("LEG-12 feed rule commands", () => {
  it("creates a rule at platform scope: no legal entity in the body, blanks left out", () => {
    const c = get("feed_rule_create");
    expect(c.service).toBe("obligations");
    expect(c.path).toBe("/v1/register-feed/rules");
    expect(c.withEntity).toBeUndefined();
    const r = buildBody(c, FULL, "e1");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.body.legal_entity_id).toBeUndefined();
      expect(r.body.jurisdiction_code).toBeUndefined();
      expect(r.body.due_soon_days).toBeUndefined();
      expect(r.body.anchor_kind).toBe("EVENT_DATE");
    }
  });

  it("sends the due-soon window as a number and names the first missing required field", () => {
    const c = get("feed_rule_create");
    const r = buildBody(c, { ...FULL, due_soon_days: "30" }, "e1");
    expect(r.ok && r.body.due_soon_days).toBe(30);
    expect(buildBody(c, { ...FULL, anchor_path: "" }, "e1")).toEqual({ ok: false, message: "Where the date is is required." });
    expect(buildBody(c, { ...FULL, reason: "" }, "e1")).toEqual({ ok: false, message: "Why this event should become a deadline is required." });
  });

  it("offers only the anchor kinds and clock classes the service accepts", () => {
    const c = get("feed_rule_create");
    const opts = (n: string) => c.fields.find((f) => f.name === n)!.options!.map((o) => o[0]);
    expect(opts("anchor_kind")).toEqual(["EVENT_DATE", "REGISTRATION_DATE", "ANNIVERSARY_DATE", "PERIOD_END"]);
    expect(opts("clock_class")).toEqual(["HARD_LEGAL", "REGULATORY", "CONTRACTUAL", "INTERNAL_SLA", "ADVISORY"]);
  });

  it("offers retire only on an active rule, and requires a reason", () => {
    expect(commandsFor("feedrule", "ACTIVE").map((c) => c.key)).toEqual(["feed_rule_retire"]);
    expect(commandsFor("feedrule", "RETIRED")).toHaveLength(0);
    const c = get("feed_rule_retire");
    expect(c.danger).toBe(true);
    expect(resolvePath(c, "r 1", "")).toBe("/v1/register-feed/rules/r%201/retire");
    expect(buildBody(c, { reason: "" }, "e1")).toEqual({ ok: false, message: "Why it is retired is required." });
    expect(buildBody(c, { reason: "Superseded by a new rule" }, "e1")).toEqual({ ok: true, body: { reason: "Superseded by a new rule" } });
  });

  it("re-evaluates one entity's gaps, with the entity and an optional limit", () => {
    const c = get("feed_reevaluate");
    expect(c.path).toBe("/v1/register-feed:reevaluate");
    expect(buildBody(c, { limit: "" }, "e1")).toEqual({ ok: true, body: { legal_entity_id: "e1" } });
    expect(buildBody(c, { limit: "50" }, "e1")).toEqual({ ok: true, body: { legal_entity_id: "e1", limit: 50 } });
    expect(buildBody(c, { limit: "" }, "")).toEqual({ ok: false, message: "No legal entity is selected." });
  });

  it("says what to do about the service's feed refusals and keeps its words", () => {
    expect(explainConflict("register_feed_rule_retired")).toContain("already retired");
    expect(explainConflict("register_feed_rule_retired")).toContain("register_feed_rule_retired");
    expect(explainConflict("obligation_definition_retired")).toContain("Choose an active one");
    expect(explainConflict("register_feed_refused: anchor_kind must be EVENT_DATE")).toContain("anchor_kind must be EVENT_DATE");
    expect(explainConflict("something else")).toBe("something else");
  });
});

describe("feed rule display", () => {
  it("derives the status from retirement", () => {
    expect(feedRuleStatus(rule())).toBe("ACTIVE");
    expect(feedRuleStatus(rule({ retired_at: "2026-12-05T00:00:00Z" }))).toBe("RETIRED");
  });

  it("describes what a rule maps in plain words", () => {
    const m = feedRuleMapping(rule());
    expect(m).toContain("filing-tracker-svc permit.issued");
    expect(m).toContain("any jurisdiction the event names");
    expect(m).toContain("PERMIT_RENEWAL");
    expect(m).toContain("the date of the event (payload.permit.issued_on)");
    expect(feedRuleMapping(rule({ jurisdiction_code: "GB", jurisdiction_path: "payload.permit.jurisdiction_id" }))).toContain("in GB");
    expect(feedRuleMapping(rule({ jurisdiction_path: "payload.x" }))).toContain("the jurisdiction is read from payload.x");
  });

  it("lists active rules before retired ones, newest first", () => {
    const a = rule({ rule_id: "old-active", created_at: "2026-11-01T00:00:00Z" });
    const b = rule({ rule_id: "new-active", created_at: "2026-12-01T00:00:00Z" });
    const c = rule({ rule_id: "retired", created_at: "2026-12-10T00:00:00Z", retired_at: "2026-12-11T00:00:00Z" });
    expect(orderFeedRules([c, a, b]).map((r) => r.rule_id)).toEqual(["new-active", "old-active", "retired"]);
  });
});
