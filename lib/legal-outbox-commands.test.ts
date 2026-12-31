import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, buildBody, commandsFor, resolvePath } from "./register-commands";
import { explainConflict } from "./legal-extra-commands";
import { ageText, parkedText, requeueText } from "./api/outbox";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;

describe("parked outbox event requeue", () => {
  it("is one command on a parked event, sent to corporate-actions-svc with the event id in the path", () => {
    expect(commandsFor("outbox").map((c) => c.key)).toEqual(["outbox_requeue"]);
    const c = get("outbox_requeue");
    expect(c.service).toBe("corporateActions");
    expect(c.danger).toBe(true);
    expect(c.withEntity).toBeUndefined();
    expect(resolvePath(c, "7b0f1c1e-0000-4000-8000-000000000001", "")).toBe("/v1/admin/outbox/7b0f1c1e-0000-4000-8000-000000000001/requeue");
  });

  it("needs a reason, and sends the evidence only when given", () => {
    const c = get("outbox_requeue");
    expect(buildBody(c, { reason: "", evidence_ref: "" }, "e1")).toEqual({ ok: false, message: "Why it is safe to send again is required." });
    expect(buildBody(c, { reason: "Broker restored", evidence_ref: "" }, "e1")).toEqual({ ok: true, body: { reason: "Broker restored" } });
    expect(buildBody(c, { reason: "Broker restored", evidence_ref: "INC-7" }, "e1")).toEqual({ ok: true, body: { reason: "Broker restored", evidence_ref: "INC-7" } });
  });

  it("says what to do about a refusal and keeps the service's words", () => {
    const notParked = explainConflict("outbox event is not parked: it is already published or is still being retried");
    expect(notParked).toContain("Reload the list");
    expect(notParked).toContain("already published");
    expect(explainConflict("outbox event names no legal entity, so it cannot be authorized")).toContain("platform operator");
  });

  it("states ages plainly and never invents a parked time", () => {
    expect(ageText(30)).toBe("under a minute");
    expect(ageText(60)).toBe("1 minute");
    expect(ageText(7200)).toBe("2 hours");
    expect(ageText(86400 * 3 + 5)).toBe("3 days");
    expect(ageText(-1)).toBe("unknown age");
    expect(parkedText({ parked_at: "2026-12-01T10:00:00Z" })).toBe("parked 2026-12-01");
    expect(parkedText({ parked_at: null })).toBe("parked before the time was recorded");
    expect(requeueText(0)).toBe("never requeued");
    expect(requeueText(1)).toBe("requeued once before");
    expect(requeueText(3)).toBe("requeued 3 times before");
  });
});
