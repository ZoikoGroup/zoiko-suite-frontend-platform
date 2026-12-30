import { describe, expect, it } from "vitest";
import { jurisdictionName, whoOf } from "./who";

const ADMIN = "33333333-3333-3333-3333-333333333333";
const CFO = "55555555-5555-5555-5555-555555555555";
const LEGAL = "66666666-6666-6666-6666-666666666666";

describe("whoOf", () => {
  it("a person who recorded the decision themselves", () => {
    const w = whoOf({ actor_id: ADMIN, evaluation_context: {} });
    expect(w.person?.principalId).toBe(ADMIN);
    expect(w.person?.known).toBe(true);
    expect(w.service).toBeNull();
  });

  it("a service deciding for a person (authorization, jurisdiction, evidence): on_behalf_of", () => {
    const w = whoOf({ actor_id: "svc-authorization", evaluation_context: { on_behalf_of: CFO, decision: "DENY" } });
    expect(w.person?.principalId).toBe(CFO);
    expect(w.service).toBe("svc-authorization");
  });

  it("a workflow step: the person who acted, not the requester", () => {
    const w = whoOf({ actor_id: "svc-workflow", evaluation_context: { actor_principal_id: LEGAL, initiated_by: CFO } });
    expect(w.person?.principalId).toBe(LEGAL);
  });

  it("a policy evaluation: the person who asked", () => {
    const w = whoOf({ actor_id: "svc-policy", evaluation_context: { requested_by_principal_id: ADMIN } });
    expect(w.person?.principalId).toBe(ADMIN);
  });

  it("on_behalf_of wins over the other fields", () => {
    expect(whoOf({ actor_id: "svc-x", evaluation_context: { on_behalf_of: CFO, actor_principal_id: ADMIN } }).person?.principalId).toBe(CFO);
  });

  it("no person when the service acted on its own (system actor, nothing recorded, not an object)", () => {
    expect(whoOf({ actor_id: "svc-workflow", evaluation_context: { actor_principal_id: "system:workflow-svc" } }).person).toBeNull();
    expect(whoOf({ actor_id: "svc-policy", evaluation_context: {} }).person).toBeNull();
    expect(whoOf({ actor_id: "svc-policy", evaluation_context: "text" }).person).toBeNull();
    expect(whoOf({ actor_id: "svc-policy" }).person).toBeNull();
  });

  it("an unknown person is still a person, by a short id", () => {
    const w = whoOf({ actor_id: "svc-authorization", evaluation_context: { on_behalf_of: "01M9HRKCBXJ4RNBR2BNQPEPKXT" } });
    expect(w.person?.known).toBe(false);
    expect(w.person?.name).toBe("01M9HRKC…");
  });

  it("label: name, then the service it came through", () => {
    expect(whoOf({ actor_id: "svc-authorization", evaluation_context: { on_behalf_of: CFO } }).label).toMatch(/ via svc-authorization$/);
    expect(whoOf({ actor_id: "svc-policy", evaluation_context: {} }).label).toBe("svc-policy");
  });
});

describe("jurisdictionName", () => {
  it("names a region and keeps anything else as recorded", () => {
    expect(jurisdictionName("GB")).toBe("United Kingdom");
    expect(jurisdictionName("uk")).toBe("United Kingdom");
    expect(jurisdictionName("EU")).toBe("European Union");
    expect(jurisdictionName("US-CA")).toBe("US-CA");
    expect(jurisdictionName("")).toBe("—");
    expect(jurisdictionName(null)).toBe("—");
  });
});
