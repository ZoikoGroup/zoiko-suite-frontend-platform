import { describe, expect, it } from "vitest";
import { carried, href, queryOf } from "./state";

const E = "22222222-2222-2222-2222-222222222222";

describe("general ledger query state", () => {
  it("defaults to the journals tab", () => {
    expect(queryOf({}).tab).toBe("journals");
    expect(queryOf({ tab: "nope" }).tab).toBe("journals");
  });

  it("keeps valid values and reports malformed ones instead of sending them", () => {
    const q = queryOf({ tab: "ledger", entity: "not-a-uuid", period: "2026-13", account: "1000", from: "2026-02-30", after: "-1" });
    expect(q).toMatchObject({ tab: "ledger", account: "1000" });
    expect(q.entity).toBeUndefined();
    expect(q.period).toBeUndefined();
    expect(q.from).toBeUndefined();
    expect(q.after).toBeUndefined();
    expect(q.rejected.sort()).toEqual(["after", "entity", "from", "period"]);
  });

  it("rejects a date window that runs backwards", () => {
    const q = queryOf({ from: "2026-07-31", to: "2026-07-01" });
    expect(q.from).toBe("2026-07-31");
    expect(q.to).toBeUndefined();
    expect(q.rejected).toEqual(["to"]);
  });

  it("builds links that keep other filters and can clear one", () => {
    const q = queryOf({ tab: "ledger", entity: E, account: "1000", after: "50" });
    expect(href(q, { after: undefined })).toBe(`/admin/finance/general-ledger?tab=ledger&entity=${E}&account=1000`);
    expect(href({ tab: "journals" })).toBe("/admin/finance/general-ledger");
  });

  it("carries hidden inputs except the ones the form owns", () => {
    const q = queryOf({ tab: "accounts", q: "cash", type: "ASSET", entity: E });
    expect(carried(q, ["q", "type", "inactive"])).toEqual([["tab", "accounts"], ["entity", E]]);
  });
});
