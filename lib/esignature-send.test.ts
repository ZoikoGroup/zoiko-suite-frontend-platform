import { describe, expect, it } from "vitest";
import { explainDraftSendRefusal, isSignerAuthorityRefusal } from "./esignature-send";

const AUTH = "every signer, including the primary signer added as a participant, needs validated signing authority before the envelope is sent";

describe("draft send refusal", () => {
  it("recognises the signer authority 409 from the message or the body", () => {
    expect(isSignerAuthorityRefusal({ status: 409, message: AUTH })).toBe(true);
    expect(isSignerAuthorityRefusal({ status: 409, message: "conflict", body: { error: AUTH } })).toBe(true);
    expect(isSignerAuthorityRefusal({ status: 409, message: "contract_not_approved" })).toBe(false);
    expect(isSignerAuthorityRefusal({ status: 503, message: AUTH })).toBe(false);
  });

  it("says the draft exists, was not sent, and what is needed, with the service's words", () => {
    const m = explainDraftSendRefusal("env-1", { status: 409, message: AUTH });
    expect(m).toContain("env-1");
    expect(m).toContain("NOT sent");
    expect(m).toContain("validate");
    expect(m).toContain(AUTH);
  });

  it("does not claim an authority problem for other refusals", () => {
    const other = explainDraftSendRefusal("env-2", { status: 409, message: "contract_not_approved" });
    expect(other).toContain("refused the send");
    expect(other).not.toContain("signing authority is not validated");
    expect(explainDraftSendRefusal("env-3", { status: 503, message: "no provider" })).toContain("NOT sent");
  });
});
