import { describe, expect, it } from "vitest";
import { COMMANDS, COMMAND_BY_KEY, buildBody, commandsFor, resolvePath } from "./register-commands";

describe("register commands", () => {
  it("has unique keys, and paths that match what each command acts on", () => {
    expect(new Set(COMMANDS.map((c) => c.key)).size).toBe(COMMANDS.length);
    for (const c of COMMANDS) {
      expect(c.path.includes("{id}")).toBe(c.kind !== "entity");
      expect(c.path.includes("{sub}")).toBe(!!c.needsSub);
    }
  });

  it("builds a body, adding the entity and typing numbers and checkboxes", () => {
    const c = COMMAND_BY_KEY.get("share_class_create")!;
    expect(buildBody(c, { class_code: "ORD", name: "Ord", authorized_quantity: "100", voting_rights: "on" }, "E1")).toEqual({
      ok: true,
      body: { legal_entity_id: "E1", class_code: "ORD", name: "Ord", authorized_quantity: 100, voting_rights: true },
    });
  });

  it("refuses a missing required field, a non-number and a missing entity", () => {
    const c = COMMAND_BY_KEY.get("share_class_create")!;
    expect(buildBody(c, { class_code: "", name: "x", authorized_quantity: "1" }, "E1").ok).toBe(false);
    expect(buildBody(c, { class_code: "A", name: "x", authorized_quantity: "abc" }, "E1").ok).toBe(false);
    expect(buildBody(c, { class_code: "A", name: "x", authorized_quantity: "1" }, "").ok).toBe(false);
  });

  it("encodes ids so one cannot carry a path of its own", () => {
    expect(resolvePath(COMMAND_BY_KEY.get("ip_deadline_complete")!, "a/b", "d 1")).toBe("/v1/ip-assets/a%2Fb/deadlines/d%201/complete");
  });
});

// The statuses a drawer can show for each kind of record. A typo in a command's `when` would hide it for ever, so
// every status named must be one of these.
const KNOWN_STATUSES: Record<string, string[]> = {
  matter: ["INTAKE", "OPEN", "ACTIVE", "SETTLING", "ON_HOLD", "CLOSED", "ARCHIVED"],
  ip: ["UNREGISTERED", "PENDING", "REGISTERED", "EXPIRED", "ABANDONED", "ASSIGNED_OUT", "CANCELLED"],
  permit: ["APPLIED", "PENDING", "ACTIVE", "RENEWAL_PENDING", "EXPIRED", "SUSPENDED", "REVOKED", "SURRENDERED", "WITHDRAWN"],
  officer: ["PROPOSED", "APPROVED", "ACTIVE", "EXPIRED", "RESIGNED", "REMOVED"],
  owner: ["DECLARED", "CONFIRMED", "CEASED"],
};

const keys = (kind: Parameters<typeof commandsFor>[0], status: string) => commandsFor(kind, status).map((c) => c.key);

describe("commands offered by record status", () => {
  it("names only statuses that exist for the record kind, and never an empty list", () => {
    for (const c of COMMANDS) {
      if (!c.when) continue;
      expect(c.when.length, c.key).toBeGreaterThan(0);
      for (const st of c.when) expect(KNOWN_STATUSES[c.kind], c.key).toContain(st);
    }
  });

  it("offers a paused matter resume, not pause, and a closed one reopen and archive, not new work", () => {
    expect(keys("matter", "ON_HOLD")).toContain("matter_resume");
    expect(keys("matter", "ON_HOLD")).not.toContain("matter_pause");
    expect(keys("matter", "ON_HOLD")).not.toContain("matter_settlement");
    expect(keys("matter", "ACTIVE")).toContain("matter_pause");
    expect(keys("matter", "ACTIVE")).not.toContain("matter_resume");
    const closed = keys("matter", "CLOSED");
    expect(closed).toEqual(expect.arrayContaining(["matter_reopen", "matter_archive"]));
    for (const k of ["matter_counsel", "matter_issue", "matter_deadline", "matter_close", "matter_access_grant"]) expect(closed).not.toContain(k);
    const archived = keys("matter", "ARCHIVED");
    expect(archived).toContain("matter_unarchive");
    expect(archived).not.toContain("matter_reopen");
    expect(archived).not.toContain("matter_privilege");
    // fully read-only: no new work, no completing, no hold, no new access
    for (const k of ["matter_counsel", "matter_issue", "matter_deadline", "matter_deadline_complete", "matter_evidence", "matter_hold", "matter_settlement", "matter_close", "matter_pause", "matter_access_grant"]) expect(archived, k).not.toContain(k);
    // the one exception: taking access away
    expect(archived).toContain("matter_access_revoke");
    expect(keys("matter", "CLOSED")).toContain("matter_hold");
  });

  it("holds an intake matter to accept or decline, not to pause, settle or close", () => {
    expect(keys("matter", "INTAKE")).toEqual(expect.arrayContaining(["matter_accept_intake", "matter_decline_intake", "matter_issue", "matter_evidence"]));
    for (const k of ["matter_pause", "matter_settlement", "matter_close"]) expect(keys("matter", "INTAKE"), k).not.toContain(k);
    for (const st of ["OPEN", "ACTIVE", "CLOSED", "ON_HOLD"]) expect(keys("matter", st), st).not.toContain("matter_accept_intake");
  });

  it("follows the permit lifecycle", () => {
    expect(keys("permit", "APPLIED")).toContain("permit_submit");
    expect(keys("permit", "PENDING")).toEqual(expect.arrayContaining(["permit_issue", "permit_withdraw"]));
    expect(keys("permit", "PENDING")).not.toContain("permit_submit");
    expect(keys("permit", "ACTIVE")).toContain("permit_record_expiry");
    expect(keys("permit", "ACTIVE")).not.toContain("permit_submit");
    expect(keys("permit", "APPLIED")).toEqual(expect.arrayContaining(["permit_issue", "permit_withdraw"]));
    expect(keys("permit", "APPLIED")).not.toContain("permit_renew");
    expect(keys("permit", "ACTIVE")).toEqual(expect.arrayContaining(["permit_renew", "permit_suspend", "permit_revoke", "permit_surrender"]));
    expect(keys("permit", "ACTIVE")).not.toContain("permit_issue");
    expect(keys("permit", "SUSPENDED")).toContain("permit_reinstate");
    expect(keys("permit", "SUSPENDED")).not.toContain("permit_suspend");
    expect(keys("permit", "EXPIRED")).toContain("permit_renew");
    for (const final of ["REVOKED", "SURRENDERED", "WITHDRAWN"]) {
      const offered = keys("permit", final);
      for (const k of ["permit_issue", "permit_renew", "permit_suspend", "permit_condition", "permit_scope_add", "permit_withdraw"]) expect(offered, final).not.toContain(k);
    }
  });

  it("offers registration only to an asset that is not registered, and nothing new to a finished one", () => {
    expect(keys("ip", "UNREGISTERED")).toContain("ip_register");
    expect(keys("ip", "REGISTERED")).not.toContain("ip_register");
    expect(keys("ip", "REGISTERED")).toEqual(expect.arrayContaining(["ip_deadline", "ip_licence", "ip_fee_add", "ip_assign", "ip_abandon"]));
    expect(keys("ip", "REGISTERED")).toEqual(expect.arrayContaining(["ip_record_expiry", "ip_cancel"]));
    expect(keys("ip", "PENDING")).toContain("ip_cancel");
    expect(keys("ip", "PENDING")).not.toContain("ip_record_expiry");
    for (const final of ["ABANDONED", "ASSIGNED_OUT", "CANCELLED"]) {
      const offered = keys("ip", final);
      for (const k of ["ip_deadline", "ip_licence", "ip_fee_add", "ip_assign", "ip_abandon", "ip_register"]) expect(offered, final).not.toContain(k);
      // a payment already owed can still be recorded
      expect(offered, final).toContain("ip_fee_pay");
    }
  });

  it("follows officers and beneficial owners", () => {
    expect(keys("officer", "PROPOSED")).toEqual(["officer_approve"]);
    expect(keys("officer", "APPROVED")).toEqual(["officer_appoint"]);
    expect(keys("officer", "ACTIVE")).toEqual(expect.arrayContaining(["officer_resign", "officer_remove"]));
    expect(keys("officer", "REMOVED")).toEqual([]);
    expect(keys("owner", "DECLARED")).toEqual(["bo_confirm", "bo_cease"]);
    expect(keys("owner", "CONFIRMED")).toEqual(["bo_cease"]);
    expect(keys("owner", "CEASED")).toEqual([]);
  });

it("has the three notice-lead commands, entity level, each sending its own days field and a reason", () => {
    for (const [key, field] of [["permit_set_lead", "renewal_lead_days"], ["ip_set_lead", "renewal_lead_days"], ["officer_set_lead", "term_notice_lead_days"]] as const) {
      const c = COMMAND_BY_KEY.get(key)!;
      expect(c.kind).toBe("entity");
      expect(c.withEntity).toBe(true);
      const built = buildBody(c, { jurisdiction_id: "*", [field]: "45", reason: "policy" }, "E1");
      expect(built.ok).toBe(true);
      if (built.ok) expect(built.body[field]).toBe(45);
      expect(buildBody(c, { jurisdiction_id: "*", [field]: "", reason: "policy" }, "E1").ok).toBe(false);
      expect(buildBody(c, { jurisdiction_id: "*", [field]: "45", reason: "" }, "E1").ok).toBe(false);
    }
  });

  it("offers every command of the kind when no status is given", () => {
    expect(commandsFor("matter").length).toBe(COMMANDS.filter((c) => c.kind === "matter").length);
  });
});
