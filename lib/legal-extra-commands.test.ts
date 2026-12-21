import { describe, expect, it } from "vitest";
import { COMMANDS, COMMAND_BY_KEY, buildBody, commandsFor } from "./register-commands";
import { LEGAL_OPS_COMMANDS } from "./legal-ops-commands";
import { LEGAL_EXTRA_COMMANDS, explainConflict } from "./legal-extra-commands";
import { LEGAL_RESOLUTION_COMMANDS } from "./legal-resolution-commands";
import { GOVERNANCE_COMMANDS } from "./legal-governance-commands";
import { SIGNATURE_COMMANDS } from "./legal-signature-commands";
import { LEGAL_DIRECTIVE_COMMANDS } from "./legal-directive-commands";
import { LEGAL_POLICY_COMMANDS } from "./legal-policy-commands";
import { LEGAL_DISPUTE_COMMANDS } from "./legal-dispute-commands";
import { LEGAL_EVIDENCE_REVIEW_COMMANDS } from "./legal-evidence-review-commands";
import { LEGAL_SHARE_FILING_COMMANDS } from "./legal-share-filing-commands";
import { LEGAL_EVIDENCE_LINK_COMMANDS } from "./legal-evidence-link-commands";
import { LEGAL_ROSTER_COMMANDS } from "./legal-roster-commands";
import { LEGAL_LICENCE_COMMANDS } from "./legal-licence-commands";
import { ipFacts } from "./api/legal-registers";
import { particularItems, recordFacts, transitionItem } from "./api/legal-ops";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;
const keys = (kind: Parameters<typeof commandsFor>[0], status: string) => commandsFor(kind, status).map((c) => c.key);

describe("IP model, meeting and corporate record commands", () => {
  it("share no key with the other tables, and paths match what each acts on", () => {
    expect(COMMAND_BY_KEY.size).toBe(COMMANDS.length + LEGAL_OPS_COMMANDS.length + LEGAL_EXTRA_COMMANDS.length + GOVERNANCE_COMMANDS.length + LEGAL_RESOLUTION_COMMANDS.length + SIGNATURE_COMMANDS.length + LEGAL_DIRECTIVE_COMMANDS.length + LEGAL_POLICY_COMMANDS.length + LEGAL_DISPUTE_COMMANDS.length + LEGAL_EVIDENCE_REVIEW_COMMANDS.length + LEGAL_SHARE_FILING_COMMANDS.length + LEGAL_EVIDENCE_LINK_COMMANDS.length + LEGAL_ROSTER_COMMANDS.length + LEGAL_LICENCE_COMMANDS.length);
    for (const c of LEGAL_EXTRA_COMMANDS) {
      expect(c.path.includes("{id}")).toBe(c.kind !== "entity");
      expect(c.path.includes("{sub}")).toBe(!!c.needsSub);
    }
  });

  it("offers a meeting only the steps its status allows", () => {
    expect(keys("meeting", "SCHEDULED")).toEqual(["meeting_start", "meeting_cancel"]);
    expect(keys("meeting", "IN_PROGRESS")).toEqual(["meeting_adjourn", "meeting_complete"]);
    expect(keys("meeting", "ADJOURNED")).toEqual(["meeting_resume", "meeting_cancel"]);
    expect(keys("meeting", "COMPLETED")).toHaveLength(0);
    expect(keys("meeting", "CANCELLED")).toHaveLength(0);
  });

  it("requires a reason to cancel and sends none of the optional ones empty", () => {
    expect(buildBody(get("meeting_cancel"), { reason: "" }, "e1")).toEqual({ ok: false, message: "Why it is cancelled is required." });
    expect(buildBody(get("meeting_cancel"), { reason: "Quorum not possible" }, "e1")).toEqual({ ok: true, body: { reason: "Quorum not possible" } });
    expect(buildBody(get("meeting_start"), {}, "e1")).toEqual({ ok: true, body: {} });
    expect(buildBody(get("meeting_complete"), { minutes_summary: "" }, "e1")).toEqual({ ok: true, body: {} });
  });

  it("offers a corporate record only the steps its status allows", () => {
    expect(keys("crecord", "DRAFT")).toEqual(["crecord_approve", "crecord_withdraw"]);
    expect(keys("crecord", "APPROVED")).toEqual(["crecord_file", "crecord_effective", "crecord_withdraw"]);
    expect(keys("crecord", "FILED")).toEqual(["crecord_ack"]);
    expect(keys("crecord", "ACCEPTED")).toEqual(["crecord_effective", "crecord_withdraw"]);
    expect(keys("crecord", "EFFECTIVE")).toEqual(["crecord_supersede"]);
    expect(keys("crecord", "SUPERSEDED")).toEqual(["crecord_archive"]);
    expect(keys("crecord", "ARCHIVED")).toHaveLength(0);
  });

  it("nests registry particulars and leaves the object out when none is given", () => {
    const base = { record_type: "REGISTRY_PARTICULARS", title: "Particulars 2026", document_ref: "vault://doc/1" };
    const withP = buildBody(get("crecord_create"), { ...base, registered_name: "Acme Ltd", registration_number: "123", filing_required: "on" }, "e1");
    expect(withP).toEqual({ ok: true, body: { legal_entity_id: "e1", record_type: "REGISTRY_PARTICULARS", title: "Particulars 2026", document_ref: "vault://doc/1", particulars: { registered_name: "Acme Ltd", registration_number: "123" }, filing_required: true } });
    const without = buildBody(get("crecord_create"), base, "e1");
    expect(without.ok && "particulars" in without.body).toBe(false);
    expect(buildBody(get("crecord_create"), { ...base, document_ref: "" }, "e1").ok).toBe(false);
  });

  it("offers IP model commands on live assets only, and the item commands only against an item", () => {
    expect(keys("ip", "REGISTERED")).toEqual(expect.arrayContaining(["ip_priority_set", "ip_owner_record", "ip_class_add", "ip_territory_add", "ip_encumbrance_add"]));
    expect(keys("ip", "ASSIGNED")).not.toContain("ip_owner_record");
    expect(keys("ip", "ABANDONED")).not.toContain("ip_encumbrance_add");
    for (const k of ["ip_class_withdraw", "ip_territory_status", "ip_encumbrance_release"]) {
      expect(get(k).needsSub).toBe(true);
      expect(get(k).danger === true || k === "ip_territory_status").toBe(true);
    }
  });

  it("needs evidence for each IP fact, and a contract for an assignment is left to the service", () => {
    expect(buildBody(get("ip_owner_record"), { owner_name: "Zoiko Ltd", basis: "ASSIGNMENT", effective_from: "2026-01-01", evidence_ref: "" }, "e1")).toEqual({ ok: false, message: "Evidence reference is required." });
    expect(buildBody(get("ip_encumbrance_release"), { reason: "Repaid", evidence_ref: "" }, "e1").ok).toBe(false);
    expect(buildBody(get("ip_priority_set"), { priority_date: "2025-01-01", priority_country: "GB", priority_application_no: "GB123", evidence_ref: "doc-1" }, "e1").ok).toBe(true);
  });
});

describe("explaining a refusal", () => {
  it("adds a fix for an encumbered asset and an out-of-order ownership date, keeping the service's words", () => {
    const enc = "the asset has an active encumbrance: release it before the asset is assigned out or abandoned";
    expect(explainConflict(enc)).toContain("Release it in the Encumbrances section");
    expect(explainConflict(enc).endsWith(enc)).toBe(true);
    const ord = "an ownership change must take effect after the latest recorded change";
    expect(explainConflict(ord)).toContain("later date");
    expect(explainConflict(ord).endsWith(ord)).toBe(true);
    expect(explainConflict("something else")).toBe("something else");
  });
});

describe("what the drawers state", () => {
  it("states the basis of an IP expiry, the owner source and what was not checked", () => {
    const f = Object.fromEntries(ipFacts({ ip_type: "PATENT", expires_on: "2030-01-01", expiry_basis: "DATE_ONLY", current_owner: { owner_name: "Zoiko Ltd", source: "LEGAL_ENTITY_DEFAULT" }, priority_date: "2025-01-01", priority_country: "GB", priority_application_no: "GB1", priority_period_check: "NOT_CHECKED", active_encumbrances: 2 }));
    expect(f["Expiry basis"]).toContain("not the office's own finding");
    expect(f["Owner"]).toContain("no change of owner recorded");
    expect(f["Priority"]).toContain("period not checked");
    expect(f["Active encumbrances"]).toBe("2");
    expect(f["Registry check"]).toBe("Not verified");
    expect(Object.fromEntries(ipFacts({ ip_type: "PATENT" }))["Priority"]).toBe("None recorded");
  });

  it("states the unverified markers of a corporate record and never invents a connected registry", () => {
    const f = Object.fromEntries(recordFacts({ record_type: "REGISTRY_PARTICULARS", document_ref: "d1", created_by: "p1" }, ""));
    expect(f["Entity identity"]).toBe("UNVERIFIED");
    expect(f["Document check"]).toBe("NOT_CHECKED");
    expect(f["Legal hold"]).toBe("NOT_CHECKED");
    expect(f["Registry adapter"]).toBe("NOT_CONNECTED");
    expect(f["Effective"]).toBe("Not in force");
    expect(particularItems({ registered_name: "Acme", other: "x" }).map((i) => i.id)).toEqual(["registered_name"]);
    expect(particularItems(null)).toHaveLength(0);
  });

  it("shows a meeting transition as from, to, reason and who", () => {
    const t = transitionItem({ transition_id: "t1", from_status: "SCHEDULED", to_status: "CANCELLED", action: "CANCEL", reason: "No quorum", actor_id: "p1", occurred_at: "2026-12-01T10:00:00Z" });
    expect(t.title).toBe("Scheduled → Cancelled");
    expect(t.lines).toContain("reason: No quorum");
    expect(t.lines.join(" ")).toContain("2026-12-01 by p1");
  });
});
