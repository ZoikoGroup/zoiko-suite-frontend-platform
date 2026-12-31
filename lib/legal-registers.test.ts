import { describe, expect, it } from "vitest";
import { expiringWithin, openMatterCount, permitsNeedingAttention, explainRegisterError, type LegalMatter, type Permit } from "@/lib/api/legal-registers";

const permit = (o: Partial<Permit>): Permit => ({
  permit_id: "p", permit_type: "OTHER", title: "t", authority: "a", jurisdiction_id: "GB", status: "ACTIVE", effective_status: "ACTIVE",
  authority_verified: false, ...o,
});

describe("expiringWithin", () => {
  const a = (o: object) => ({ status: "REGISTERED", effective_status: "REGISTERED", ...o });
  it("counts live assets inside the window and nothing already expired", () => {
    expect(expiringWithin([a({ days_to_expiry: 10 }), a({ days_to_expiry: 90 }), a({ days_to_expiry: 91 }), a({ days_to_expiry: -1, effective_status: "EXPIRED" })], 90)).toBe(2);
  });
  it("ignores assets that are not registered or have no expiry", () => {
    expect(expiringWithin([{ status: "PENDING", effective_status: "PENDING", days_to_expiry: 5 }, a({})], 90)).toBe(0);
  });
});

describe("permitsNeedingAttention", () => {
  it("counts expired permits and active ones expiring within 90 days", () => {
    const list = [
      permit({ effective_status: "EXPIRED", days_to_expiry: -3 }),
      permit({ days_to_expiry: 30 }),
      permit({ effective_status: "RENEWAL_PENDING", days_to_expiry: 20 }),
      permit({ days_to_expiry: 200 }),
      permit({ status: "REVOKED", effective_status: "REVOKED" }),
      permit({}),
    ];
    expect(permitsNeedingAttention(list)).toBe(3);
  });
});

describe("openMatterCount", () => {
  it("leaves out closed matters", () => {
    const m = (status: string) => ({ status }) as LegalMatter;
    expect(openMatterCount([m("OPEN"), m("ACTIVE"), m("SETTLING"), m("CLOSED")])).toBe(3);
  });
});

describe("explainRegisterError", () => {
  it("explains a denial and an authorization outage, and passes anything else through", () => {
    expect(explainRegisterError("not authorized to perform this action")).toMatch(/no grant/);
    expect(explainRegisterError("authorization service unavailable")).toMatch(/fails closed|rather than guessing/);
    expect(explainRegisterError("boom")).toBe("boom");
  });
});
