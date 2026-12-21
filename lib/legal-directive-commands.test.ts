import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, buildBody, commandsFor, resolvePath } from "./register-commands";
import { LEGAL_DIRECTIVE_COMMANDS } from "./legal-directive-commands";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;

describe("directive commands", () => {
  it("are all registered, with unique keys", () => {
    const keys = LEGAL_DIRECTIVE_COMMANDS.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(COMMAND_BY_KEY.get(k)).toBeDefined();
  });

  it("sends a JSON list as the structure it states, and refuses text that is not JSON", () => {
    const c = get("resolution_snapshot_create");
    const ok = buildBody(c, { record_date: "2026-12-01", source_register_version: "v7", entitlements: '[{"party_id":"p1","capacity_kind":"SEAT","voting_rights":"VOTING","weight":"1"}]' }, "e1");
    expect(ok).toEqual({ ok: true, body: { record_date: "2026-12-01", source_register_version: "v7", entitlements: [{ party_id: "p1", capacity_kind: "SEAT", voting_rights: "VOTING", weight: "1" }] } });
    expect(buildBody(c, { record_date: "2026-12-01", source_register_version: "v7", entitlements: "not json" }, "e1")).toEqual({ ok: false, message: "Entitlements must be valid JSON." });
    expect(buildBody(c, { record_date: "2026-12-01", source_register_version: "v7", entitlements: "5" }, "e1")).toEqual({ ok: false, message: "Entitlements must be a JSON list or object." });
    expect(buildBody(c, { record_date: "2026-12-01", source_register_version: "v7", entitlements: "" }, "e1")).toEqual({ ok: false, message: "Entitlements is required." });
  });

  it("offers the voting evidence commands only where they can apply", () => {
    expect(commandsFor("resolution", "PROPOSED").map((c) => c.key)).toContain("resolution_snapshot_create");
    expect(commandsFor("resolution", "PASSED").map((c) => c.key)).not.toContain("resolution_snapshot_create");
  });

  it("acts as the signed-in principal when submitting execution evidence", () => {
    const c = get("contract_execution_evidence_submit");
    expect(c.actor).toBe("submitted_by");
    const r = buildBody(c, { execution_form: "WET_INK_EVIDENCE", execution_date: "2026-12-10", evidence_artefacts: '[{"kind":"SCAN"}]' }, "e1", "p1");
    expect(r.ok && r.body.submitted_by === "p1" && Array.isArray(r.body.evidence_artefacts)).toBe(true);
  });

  it("waives a condition only against evidence, as a confirmed final step", () => {
    const c = get("permit_condition_waive");
    expect(c.danger).toBe(true);
    expect(resolvePath(c, "P1", "C1")).toBe("/v1/permits/P1/conditions/C1/waive");
    expect(buildBody(c, { reason: "Authority removed it", evidence_ref: "" }, "e1")).toEqual({ ok: false, message: "Authority's evidence is required." });
    expect(buildBody(c, { reason: "Authority removed it", evidence_ref: "DOC-1" }, "e1")).toEqual({ ok: true, body: { reason: "Authority removed it", evidence_ref: "DOC-1" } });
  });
});
