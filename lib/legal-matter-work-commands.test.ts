import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, buildBody, commandsFor, resolvePath } from "./register-commands";
import { partyItem, spendItem, workstreamItem } from "./api/legal-registers";
import { VERSIONED_COMMANDS } from "./versioned-commands";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;
const KEYS = ["matter_party_add", "matter_party_end", "matter_workstream_add", "matter_workstream_status", "matter_workstream_note", "matter_spend_add", "matter_spend_end"];

describe("matter parties, workstreams and spend links", () => {
  it("offers them on a live matter and not on a closed or archived one", () => {
    const live = commandsFor("matter", "OPEN").map((c) => c.key);
    for (const k of KEYS) expect(live.includes(k)).toBe(true);
    for (const status of ["CLOSED", "ARCHIVED"]) {
      const offered = commandsFor("matter", status).map((c) => c.key);
      for (const k of KEYS) expect(offered.includes(k)).toBe(false);
    }
  });

  it("targets the child in the path, and none of them claims the matter's version", () => {
    expect(resolvePath(get("matter_party_end"), "mtr-1", "mpy-1")).toBe("/v1/legal-matters/mtr-1/parties/mpy-1/end");
    expect(resolvePath(get("matter_workstream_status"), "mtr-1", "wst-1")).toBe("/v1/legal-matters/mtr-1/workstreams/wst-1/status");
    expect(resolvePath(get("matter_spend_end"), "mtr-1", "spl-1")).toBe("/v1/legal-matters/mtr-1/spend-links/spl-1/end");
    for (const k of KEYS) expect(VERSIONED_COMMANDS.has(k)).toBe(false);
  });

  it("sends a spend amount as the text the service reads", () => {
    const built = buildBody(get("matter_spend_add"), { kind: "BUDGET", reference: "B-1", amount: "450.00", currency: "GBP", description: "" }, "e1");
    expect(built).toEqual({ ok: true, body: { kind: "BUDGET", reference: "B-1", amount: "450.00", currency: "GBP" } });
  });

  it("shows the service's markers verbatim", () => {
    const p = partyItem({ party_id: "mpy-1", display_name: "Acme", party_type: "ORGANISATION", role: "COUNTERPARTY", identity_verification: "UNVERIFIED" });
    expect(p.lines.includes("Identity: UNVERIFIED")).toBe(true);
    expect(p.actionable).toBe(true);
    const sp = spendItem({ link_id: "spl-1", kind: "AP_INVOICE", reference: "INV-1", amount: "10.50", currency: "GBP", verification: "NOT_CHECKED", ended_at: "2026-12-01T00:00:00Z", end_reason: "wrong" });
    expect(sp.title).toBe("AP_INVOICE INV-1: 10.50 GBP");
    expect(sp.lines.includes("Verification: NOT_CHECKED")).toBe(true);
    expect(sp.actionable).toBe(false);
  });

  it("shows a workstream's strategy and notes, and stops offering a finished one", () => {
    const w = workstreamItem({ workstream_id: "wst-1", title: "Defence", owner_principal_id: "gc", status: "ACTIVE", strategy: "Settle early", notes: [{ body: "Call held", added_by: "gc", added_at: "2026-12-02T09:00:00Z" }], history: [{ to_status: "PLANNED", changed_at: "2026-12-01T00:00:00Z" }] });
    expect(w.lines).toEqual(["owner gc", "Settle early", "note 2026-12-02 by gc: Call held"]);
    expect(w.actionable).toBe(true);
    expect(workstreamItem({ status: "COMPLETED" }).actionable).toBe(false);
  });
});
