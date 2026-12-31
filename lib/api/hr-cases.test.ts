import { afterEach, describe, expect, it, vi } from "vitest";
import { HR_CASE_PAGE_LIMIT, listHrCases } from "./hr";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const identity = { principalId: "p-1", tenantId: "t-1", legalEntityId: "e-1" };
const hrCase = (id: string, family = "PAYROLL_HR") => ({ case_id: id, case_family: family, case_state: "OPEN", row_version: 1 });

// workflow-svc's GET /v1/cases answers {records, next_cursor} since 28 Dec
// 2026; it answered a bare array before.
describe("listHrCases", () => {
  afterEach(() => vi.restoreAllMocks());

  it("reads {records} and follows next_cursor to the last page", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json(200, { records: [hrCase("c1"), hrCase("c2")], next_cursor: "cur-2" }))
      .mockResolvedValueOnce(json(200, { records: [hrCase("c3"), hrCase("x", "FINANCIAL")] }));
    const res = await listHrCases(identity);
    expect(res.ok && res.data.map((c) => c.case_id)).toEqual(["c1", "c2", "c3"]);
    expect(fetch).toHaveBeenCalledTimes(2);
    const first = new URL(String(fetch.mock.calls[0][0]));
    const second = new URL(String(fetch.mock.calls[1][0]));
    expect(first.searchParams.get("cursor")).toBeNull();
    expect(first.searchParams.get("case_family")).toBe("PAYROLL_HR");
    expect(second.searchParams.get("cursor")).toBe("cur-2");
  });

  it("still reads an older build's bare array as one page", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json(200, [hrCase("c1"), hrCase("c2", "OPERATIONAL")]));
    const res = await listHrCases(identity);
    expect(res.ok && res.data.map((c) => c.case_id)).toEqual(["c1"]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("stops after the page limit", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(200, { records: [hrCase("c")], next_cursor: "more" }));
    const res = await listHrCases(identity);
    expect(fetch).toHaveBeenCalledTimes(HR_CASE_PAGE_LIMIT);
    expect(res.ok && res.data.length).toBe(HR_CASE_PAGE_LIMIT);
  });

  it("fails the whole read when a later page fails, rather than showing part of the list", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json(200, { records: [hrCase("c1")], next_cursor: "cur-2" }))
      .mockResolvedValueOnce(json(503, { error: "store_unavailable" }));
    const res = await listHrCases(identity);
    expect(res.ok).toBe(false);
  });
});
