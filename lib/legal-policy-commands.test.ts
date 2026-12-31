import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, buildBody, commandsFor, resolvePath } from "./register-commands";
import { LEGAL_POLICY_COMMANDS } from "./legal-policy-commands";
import { VERSIONED_COMMANDS } from "./versioned-commands";
import { isPolicyKind } from "./api/legal-policies";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;

describe("policy and binding commands", () => {
  it("are all registered", () => {
    const keys = LEGAL_POLICY_COMMANDS.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(COMMAND_BY_KEY.get(k)).toBeDefined();
    expect(isPolicyKind("voting_policy")).toBe(true);
    expect(isPolicyKind("contract")).toBe(false);
  });

  it("offers approve only on a draft and retire only on an approved policy", () => {
    for (const kind of ["voting_policy", "execution_policy", "ip_review_policy"] as const) {
      expect(commandsFor(kind, "DRAFT").map((c) => c.key.split("_").pop())).toEqual(["approve"]);
      expect(commandsFor(kind, "RETIRED")).toEqual([]);
    }
    expect(commandsFor("ip_review_policy", "APPROVED").map((c) => c.key)).toEqual(["ip_review_policy_retire", "ip_review_policy_backfill"]);
    expect(commandsFor("identity_binding", "UNVERIFIED").map((c) => c.key)).toEqual(["identity_binding_verify", "identity_binding_revoke"]);
    expect(commandsFor("identity_binding", "REVOKED")).toEqual([]);
  });

  it("sends the expected version on every approve, retire, verify and revoke", () => {
    for (const k of ["voting_policy_approve", "voting_policy_retire", "identity_binding_verify", "identity_binding_revoke", "execution_policy_approve", "execution_policy_retire", "ip_review_policy_approve", "ip_review_policy_retire"]) {
      expect(VERSIONED_COMMANDS.has(k)).toBe(true);
      expect(get(k).danger).toBe(true);
    }
  });

  it("drafts a voting policy for the selected entity with the rules as stated", () => {
    const c = get("voting_policy_create");
    const v = { policy_key: "BOARD", decision_type: "Board", jurisdiction: "XX", instrument_ref: "Articles", instrument_version: "3", effective_from: "2026-12-01", rules: '{"voting_method":"HEADCOUNT"}' };
    const r = buildBody(c, v, "e1");
    expect(r.ok && r.body.legal_entity_id === "e1" && (r.body.rules as { voting_method: string }).voting_method === "HEADCOUNT").toBe(true);
    expect(buildBody(c, { ...v, rules: "" }, "e1")).toEqual({ ok: false, message: "Rules is required." });
    expect(buildBody(c, { ...v, rules: "{bad" }, "e1")).toEqual({ ok: false, message: "Rules must be valid JSON." });
  });

  it("never offers a default for a policy's content", () => {
    for (const k of ["voting_policy_create", "execution_policy_create", "ip_review_policy_create"]) {
      for (const f of get(k).fields) expect(f.placeholder ?? "").not.toMatch(/default/i);
    }
  });

  it("names the entity on the query for the contract-service policies and the path for the open record", () => {
    expect(get("execution_policy_create").entityQuery).toBe(true);
    expect(get("ip_review_policy_approve").entityQuery).toBe(true);
    expect(resolvePath(get("execution_policy_approve"), "P1", "")).toBe("/v1/execution-policies/P1/approve");
    expect(resolvePath(get("identity_binding_verify"), "B1", "")).toBe("/v1/identity-bindings/B1/verify");
  });

  it("sends a dry-run backfill as a flag and the cadence as numbers", () => {
    expect(buildBody(get("ip_review_policy_backfill"), { reason: "Roll out", dry_run: "on", limit: "100" }, "e1")).toEqual({ ok: true, body: { reason: "Roll out", dry_run: true, limit: 100 } });
    expect(buildBody(get("ip_review_policy_create"), { policy_key: "K", cadence_unit: "MONTHS", cadence_value: "6", effective_from: "2026-12-01", reason: "Risk" }, "e1")).toEqual({ ok: true, body: { policy_key: "K", cadence_unit: "MONTHS", cadence_value: 6, effective_from: "2026-12-01", reason: "Risk" } });
  });
});
