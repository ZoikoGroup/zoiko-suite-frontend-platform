import { describe, expect, it } from "vitest";
import { COMMANDS, COMMAND_BY_KEY, buildBody, commandsFor, resolvePath } from "./register-commands";
import { LEGAL_OPS_COMMANDS } from "./legal-ops-commands";
import { LEGAL_EXTRA_COMMANDS } from "./legal-extra-commands";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;

describe("legal operations commands", () => {
  it("share no key with the register commands, and paths match what each acts on", () => {
    expect(new Set([...COMMANDS, ...LEGAL_OPS_COMMANDS, ...LEGAL_EXTRA_COMMANDS].map((c) => c.key)).size).toBe(COMMANDS.length + LEGAL_OPS_COMMANDS.length + LEGAL_EXTRA_COMMANDS.length);
    for (const c of LEGAL_OPS_COMMANDS) {
      expect(c.path.includes("{id}")).toBe(c.kind !== "entity");
      expect(c.path.includes("{sub}")).toBe(!!c.needsSub);
    }
  });

  it("send an edit as a PUT and name the actor the service checks", () => {
    for (const k of ["clause_update", "template_update", "caction_update", "obligation_update"]) {
      expect(get(k).method).toBe("PUT");
      expect(get(k).actor!.endsWith("_by")).toBe(true);
    }
    expect(get("variation_propose").actor).toBe("proposed_by");
    expect(get("variation_approve").actor).toBe("decided_by");
    expect(get("variation_apply").actor).toBe("applied_by");
  });

  it("set the actor from the session, never the form, and refuse without one", () => {
    const c = get("variation_propose");
    expect(buildBody(c, { reason: "Price change", total_value: "1500.5", proposed_by: "someone-else" }, "E1", "P1")).toEqual({
      ok: true,
      body: { proposed_by: "P1", reason: "Price change", total_value: 1500.5 },
    });
    expect(buildBody(c, { reason: "x" }, "E1").ok).toBe(false);
  });

  it("sends a list field as an array", () => {
    const c = get("template_create");
    const r = buildBody(c, { title: "MSA", contract_type: "MSA", clause_ids: "a, b\nc", jurisdiction_id: "J1", effective_from: "2026-01-01" }, "E1", "P1");
    expect(r).toEqual({ ok: true, body: { created_by: "P1", legal_entity_id: "E1", title: "MSA", contract_type: "MSA", clause_ids: ["a", "b", "c"], jurisdiction_id: "J1", effective_from: "2026-01-01" } });
    expect(buildBody(c, { title: "MSA", contract_type: "MSA", clause_ids: " ", jurisdiction_id: "J1", effective_from: "2026-01-01" }, "E1", "P1").ok).toBe(false);
  });

  it("leaves blank fields of an edit out, so the service keeps what it holds", () => {
    const r = buildBody(get("obligation_update"), { title: "", risk_level: "HIGH", due_date: "" }, "E1", "P1");
    expect(r).toEqual({ ok: true, body: { updated_by: "P1", risk_level: "HIGH" } });
  });

  it("require a change summary on a clause edit and offer it only while the clause is editable", () => {
    expect(buildBody(get("clause_update"), { title: "New" }, "E1", "P1").ok).toBe(false);
    expect(commandsFor("clause", "DRAFT").map((c) => c.key)).toContain("clause_update");
    expect(commandsFor("clause", "LEGAL_REVIEW").map((c) => c.key)).toContain("clause_update");
    expect(commandsFor("clause", "ACTIVE").map((c) => c.key)).not.toContain("clause_update");
  });

  it("offer variation steps by the contract's status, and resolve a variation's path", () => {
    expect(commandsFor("contract", "EFFECTIVE").map((c) => c.key)).toContain("variation_propose");
    expect(commandsFor("contract", "DRAFT").map((c) => c.key)).not.toContain("variation_propose");
    expect(resolvePath(get("variation_apply"), "C 1", "V/2")).toBe("/v1/contracts/C%201/variations/V%2F2/apply");
  });

  it("walk a share transaction through its steps, and send counterparty writes with a purpose", () => {
    expect(commandsFor("share_txn", "PROPOSED").map((c) => c.key)).toEqual(["share_txn_approve", "share_txn_evidence_attach", "evidence_link_supersede", "evidence_link_supersession_approve", "evidence_link_restrict"]);
    expect(commandsFor("share_txn", "APPROVED").map((c) => c.key)).toEqual(["share_txn_effect", "share_txn_evidence_attach", "evidence_link_supersede", "evidence_link_supersession_approve", "evidence_link_restrict"]);
    expect(commandsFor("share_txn", "EFFECTIVE").map((c) => c.key)).toEqual(["share_txn_register", "share_txn_reverse", "share_txn_filing_submit", "share_txn_filing_review", "share_txn_filing_ack", "share_txn_filing_resolve", "share_txn_evidence_attach", "evidence_link_supersede", "evidence_link_supersession_approve", "evidence_link_restrict"]);
    for (const c of LEGAL_OPS_COMMANDS.filter((x) => x.service === "counterparty")) expect(c.purpose).toBe("legal.counterparty.maintenance");
  });

  it("move an opportunity only while it is open, and send won as a boolean", () => {
    expect(commandsFor("opportunity", "CLOSED")).toHaveLength(0);
    expect(buildBody(get("opportunity_close"), { won: "on", reason: "Signed" }, "E1")).toEqual({ ok: true, body: { won: true, reason: "Signed" } });
  });
});
