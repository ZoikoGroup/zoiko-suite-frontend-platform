import { describe, expect, it } from "vitest";
import { COMMANDS, COMMAND_BY_KEY, buildBody, resolvePath } from "./register-commands";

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
