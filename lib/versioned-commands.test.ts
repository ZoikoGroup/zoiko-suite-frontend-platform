import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY } from "./register-commands";
import { VERSIONED_COMMANDS, isVersionConflict, versionOf, withExpectedVersion } from "./versioned-commands";

describe("expected_version", () => {
  it("lists only real commands that act on the drawer's own record", () => {
    for (const key of VERSIONED_COMMANDS) {
      const c = COMMAND_BY_KEY.get(key);
      expect(c !== undefined).toBe(true);
      // The evaluation of a permit sends the permit id in the body and the evaluation chain's own version. Commands on a picked child: checked against the parent's version, or (evidence links) the picked link's own, which is sent from the picked item.
      const parentChecked = key === "contract_execution_review" || key.startsWith("share_txn_filing_") || key.startsWith("evidence_link_");
      const linkChecked = key.startsWith("evidence_link_");
      expect((c!.path.includes("{id}") || linkChecked || c!.idAs !== undefined) && (parentChecked || !c!.path.includes("{sub}")) && c!.kind !== "entity").toBe(true);
    }
  });
  it("reads the version of a record, flat or wrapped", () => {
    expect(versionOf({ row_version: 3 })).toBe(3);
    expect(versionOf({ record: { row_version: 4 } })).toBe(4);
    expect(versionOf({ row_version: "3" })).toBe(undefined);
    expect(versionOf({ row_version: 0 })).toBe(undefined);
  });
  it("is sent only for a versioned command with a usable version", () => {
    expect(withExpectedVersion("contract_archive", { a: 1 }, "2").expected_version).toBe(2);
    expect(withExpectedVersion("contract_archive", { a: 1 }, "").expected_version).toBe(undefined);
    expect(withExpectedVersion("variation_propose", { a: 1 }, "2").expected_version).toBe(undefined);
  });
  it("tells a stale record from other conflicts", () => {
    expect(isVersionConflict(409, "record changed — version_conflict")).toBe(true);
    expect(isVersionConflict(409, "account_version_conflict")).toBe(false);
    expect(isVersionConflict(422, "version_conflict")).toBe(false);
  });
});
