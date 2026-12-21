import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, buildBody, commandsFor, resolvePath } from "./register-commands";
import { VERSIONED_COMMANDS } from "./versioned-commands";
import { describeRosterResult } from "./legal-roster-commands";
import { rosterSnapshotItem } from "./api/contract-governance";

const c = COMMAND_BY_KEY.get("resolution_roster_sync")!;

describe("roster sync", () => {
  it("acts on the open resolution, only before voting opens", () => {
    expect(resolvePath(c, "R1", "")).toBe("/v1/resolutions/R1/roster-sync");
    expect(commandsFor("resolution", "DRAFT").map((x) => x.key)).toContain("resolution_roster_sync");
    expect(commandsFor("resolution", "PROPOSED").map((x) => x.key)).toContain("resolution_roster_sync");
    expect(commandsFor("resolution", "OPEN").map((x) => x.key)).not.toContain("resolution_roster_sync");
  });

  it("sends nothing when left empty, and a list of registers when given", () => {
    expect(buildBody(c, {}, "e1")).toEqual({ ok: true, body: {} });
    expect(buildBody(c, { include: "DIRECTORS, VOTING_SHAREHOLDERS", as_of: "2026-12-01" }, "e1")).toEqual({ ok: true, body: { include: ["DIRECTORS", "VOTING_SHAREHOLDERS"], as_of: "2026-12-01" } });
  });

  it("does not send a version, which the service does not check here", () => {
    expect(VERSIONED_COMMANDS.has("resolution_roster_sync")).toBe(false);
  });

  it("says plainly when no register is connected, and when entries were read", () => {
    expect(describeRosterResult("resolution_roster_sync", { status: "NOT_CONFIGURED", message: "no register is configured" })).toMatchObject({ status: "error" });
    expect(describeRosterResult("resolution_roster_sync", { status: "NOT_CONFIGURED" })?.message).toContain("nothing was recorded");
    expect(describeRosterResult("resolution_roster_sync", { status: "REGISTER", snapshot: { entries: [{}, {}] } })?.message).toContain("2 entries");
    expect(describeRosterResult("resolution_roster_sync", { status: "REGISTER", snapshot: { entries: [{}] } })?.message).toContain("UNVERIFIED");
    expect(describeRosterResult("other", { status: "REGISTER" })).toBeNull();
  });

  it("lists a failed read as NOT_CHECKED with its reason and never as usable", () => {
    const i = rosterSnapshotItem({ snapshot_id: "S1", status: "NOT_CHECKED", as_of: "2026-12-01", include: ["DIRECTORS"], fetched_by: "u1", failure_reason: "register could not be read", entries: [], identity_mapping: "UNVERIFIED" });
    expect(i.status).toBe("NOT_CHECKED");
    expect(i.lines.join(" ")).toContain("register could not be read");
    expect(i.lines.join(" ")).toContain("cannot be used to open voting");
  });

  it("lists a read snapshot with its hash and counts, identity still UNVERIFIED", () => {
    const i = rosterSnapshotItem({ snapshot_id: "S2", status: "REGISTER", as_of: "2026-12-01", include: ["DIRECTORS", "VOTING_SHAREHOLDERS"], fetched_by: "u1", roster_hash: "abc", entries: [{ voter_id: "p1" }, { voter_id: "p1" }, { voter_id: "p2" }], identity_mapping: "UNVERIFIED" });
    expect(i.title).toContain("2 voters");
    expect(i.lines.join(" ")).toContain("abc");
    expect(i.lines.join(" ")).toContain("identity mapping UNVERIFIED");
  });
});
