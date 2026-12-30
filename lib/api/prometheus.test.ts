import { describe, expect, it } from "vitest";
import { priorityOf } from "./prometheus";

describe("priorityOf", () => {
  it("maps every severity the backend's alert rules use", () => {
    expect(priorityOf("page")).toBe("P1");
    expect(priorityOf("critical")).toBe("P1");
    expect(priorityOf("ticket")).toBe("P2");
    expect(priorityOf("warning")).toBe("P2");
    // access-control-svc's outbox-publish and duplicate-code alerts say "warn".
    expect(priorityOf("warn")).toBe("P2");
    expect(priorityOf("info")).toBe("P3");
    expect(priorityOf("none")).toBe("P3");
  });
});
