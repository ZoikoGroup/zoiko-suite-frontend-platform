import { describe, expect, it } from "vitest";
import { COMMAND_BY_KEY, buildBody, resolvePath } from "./register-commands";
import { VERSIONED_COMMANDS, withExpectedVersion } from "./versioned-commands";

const get = (k: string) => COMMAND_BY_KEY.get(k)!;

describe("proxy verification and execution review", () => {
  it("act on a picked child item", () => {
    expect(resolvePath(get("resolution_proxy_verify"), "R1", "P7")).toBe("/v1/resolutions/R1/proxy-delegations/P7/verify");
    expect(resolvePath(get("contract_execution_review"), "C1", "S3")).toBe("/v1/contracts/C1/execution-evidence/S3/review");
    expect(get("resolution_proxy_verify").needsSub).toBe(true);
    expect(get("contract_execution_review").needsSub).toBe(true);
  });

  it("verify sends no body field of its own and is a confirmed step", () => {
    expect(buildBody(get("resolution_proxy_verify"), {}, "e1")).toEqual({ ok: true, body: {} });
    expect(get("resolution_proxy_verify").danger).toBe(true);
  });

  it("review acts as the signed-in reviewer and needs a decision", () => {
    const c = get("contract_execution_review");
    expect(c.actor).toBe("reviewed_by");
    expect(buildBody(c, { decision: "" }, "e1", "p1")).toEqual({ ok: false, message: "Decision is required." });
    expect(buildBody(c, { decision: "REJECT", note: "Scan is illegible" }, "e1", "p1")).toEqual({ ok: true, body: { reviewed_by: "p1", decision: "REJECT", note: "Scan is illegible" } });
  });

  it("review sends the contract's version, which the service requires", () => {
    expect(VERSIONED_COMMANDS.has("contract_execution_review")).toBe(true);
    expect(withExpectedVersion("contract_execution_review", { decision: "ACCEPT" }, "4")).toEqual({ decision: "ACCEPT", expected_version: 4 });
  });
});
