import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, buildBody, commandsFor, resolvePath } from "./register-commands";
import { LEGAL_DISPUTE_COMMANDS, OUTCOME_NOTE } from "./legal-dispute-commands";
import { VERSIONED_COMMANDS } from "./versioned-commands";
import { disputeActions } from "./api/contract-governance";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;

describe("dispute commands", () => {
  it("are registered, unique and all on the obligation drawer", () => {
    const keys = LEGAL_DISPUTE_COMMANDS.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const c of LEGAL_DISPUTE_COMMANDS) {
      expect(COMMAND_BY_KEY.get(c.key)).toBeDefined();
      expect(c.kind).toBe("obligation");
      expect(c.service).toBe("obligationTracking");
    }
  });

  it("raise acts on the obligation, with its version, only while a case can open", () => {
    const c = get("obligation_dispute_raise");
    expect(VERSIONED_COMMANDS.has(c.key)).toBe(true);
    expect(commandsFor("obligation", "BREACHED").map((x) => x.key)).toContain(c.key);
    expect(commandsFor("obligation", "SATISFIED").map((x) => x.key)).not.toContain(c.key);
    expect(commandsFor("obligation", "WAIVED").map((x) => x.key)).not.toContain(c.key);
    expect(resolvePath(c, "O1", "")).toBe("/v1/obligations/O1/disputes");
  });

  it("raise needs a reason and at least one evidence reference, and sends the references as a list", () => {
    const c = get("obligation_dispute_raise");
    expect(buildBody(c, { reason: "Supplier says delivered", evidence_refs: "" }, "e1")).toEqual({ ok: false, message: "Evidence references is required." });
    expect(buildBody(c, { reason: "", evidence_refs: "doc-1" }, "e1")).toEqual({ ok: false, message: "Reason is required." });
    expect(buildBody(c, { reason: "Supplier says delivered", evidence_refs: "doc-1, doc-2", disputed_scope: "BREACH" }, "e1")).toEqual({ ok: true, body: { disputed_scope: "BREACH", reason: "Supplier says delivered", evidence_refs: ["doc-1", "doc-2"] } });
  });

  it("case commands act on a picked dispute and never carry the obligation's version", () => {
    for (const k of ["start_review", "escalate", "resolve", "withdraw", "deadline_override", "reconcile"]) {
      const c = get(`obligation_dispute_${k}`);
      expect(c.needsSub).toBe(true);
      expect(VERSIONED_COMMANDS.has(c.key)).toBe(false);
      expect(resolvePath(c, "O1", "D9").startsWith("/v1/obligation-disputes/D9/")).toBe(true);
    }
  });

  it("resolve needs an outcome, a reason, a policy version and evidence, and is final and confirmed", () => {
    const c = get("obligation_dispute_resolve");
    expect(c.danger).toBe(true);
    expect(c.description).toContain(OUTCOME_NOTE);
    const v = { outcome_code: "UPHELD", resolution: "Delivery receipt shows late", policy_version: "p1", evidence_refs: "doc-3" };
    expect(buildBody(c, v, "e1")).toEqual({ ok: true, body: { outcome_code: "UPHELD", resolution: "Delivery receipt shows late", policy_version: "p1", evidence_refs: ["doc-3"] } });
    expect(buildBody(c, { ...v, policy_version: "" }, "e1")).toEqual({ ok: false, message: "Dispute policy version is required." });
    expect(buildBody(c, { ...v, outcome_code: "" }, "e1").ok).toBe(false);
  });

  it("never claims a resolution changes the obligation", () => {
    expect(get("obligation_dispute_resolve").done).toContain("obligation was not changed");
    expect(get("obligation_dispute_raise").done).toContain("keeps its own status");
  });

  it("a deadline exception keeps the original date and needs the authority", () => {
    const c = get("obligation_dispute_deadline_override");
    expect(c.done).toContain("not rewritten");
    expect(buildBody(c, { revised_due_date: "2027-01-31", authority_reference: "", evidence_refs: "d" }, "e1")).toEqual({ ok: false, message: "Authority for the exception is required." });
  });
});

describe("which case commands to offer", () => {
  it("follows the case's status", () => {
    expect(disputeActions("RAISED", "NONE")).toEqual(["obligation_dispute_start_review", "obligation_dispute_escalate", "obligation_dispute_withdraw", "obligation_dispute_deadline_override"]);
    expect(disputeActions("UNDER_REVIEW", "NONE")).toEqual(["obligation_dispute_escalate", "obligation_dispute_resolve", "obligation_dispute_withdraw", "obligation_dispute_deadline_override"]);
    expect(disputeActions("ESCALATED", "NONE")).toEqual(["obligation_dispute_resolve", "obligation_dispute_withdraw", "obligation_dispute_deadline_override"]);
  });
  it("offers nothing on a closed case, and reconcile only on a legacy case that needs it", () => {
    expect(disputeActions("RESOLVED", "NONE")).toEqual([]);
    expect(disputeActions("WITHDRAWN", "NEEDS_RECONCILIATION")).toEqual([]);
    expect(disputeActions("UNDER_REVIEW", "NEEDS_RECONCILIATION")).toContain("obligation_dispute_reconcile");
    expect(disputeActions("UNDER_REVIEW", "RECONCILED")).not.toContain("obligation_dispute_reconcile");
  });
});
