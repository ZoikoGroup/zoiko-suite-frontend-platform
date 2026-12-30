import { beforeEach, describe, expect, it, vi } from "vitest";

// One check per page view (16 Dec 2026, walkthrough step 11): a person the
// ledger refuses gets one refused read, not three.

const api = vi.hoisted(() => ({
  getDecisionSummary: vi.fn(),
  listDecisionRecords: vi.fn(),
  listAllReplays: vi.fn(),
  listPackages: vi.fn(),
  listReplayManifests: vi.fn(),
  getDecision: vi.fn(),
  getDecisionEvidence: vi.fn(),
}));
vi.mock("@/lib/api/governance", () => api);
vi.mock("@/lib/api/tenants", () => ({ listEntities: vi.fn(async () => ({ ok: true, data: [] })) }));

import { loadGovernance } from "./data";

const denied = { ok: false, error: { status: 403, message: "denied", body: { code: "AUTHORIZATION_DENIED" } } };
const okSummary = { ok: true, data: { totals: {}, facets: { domains: [] } } };
const emptyPage = { ok: true, data: { records: [], total_count: 0 } };

function identity(principalId: string) {
  return { principalId, tenantId: "11111111-1111-1111-1111-111111111111" } as never;
}

describe("loadGovernance", () => {
  beforeEach(() => {
    for (const f of Object.values(api)) f.mockReset();
    api.listDecisionRecords.mockResolvedValue(emptyPage);
    api.listPackages.mockResolvedValue(emptyPage);
  });

  it("a refused reader makes one ledger read and is marked denied", async () => {
    api.getDecisionSummary.mockResolvedValue(denied);
    const data = await loadGovernance(identity("p-refused"), {});
    expect(data.denied).toBe(true);
    expect(api.getDecisionSummary).toHaveBeenCalledTimes(1);
    expect(api.listDecisionRecords).not.toHaveBeenCalled();
    expect(api.listPackages).not.toHaveBeenCalled();
  });

  it("an allowed reader gets the whole page, and is remembered", async () => {
    api.getDecisionSummary.mockResolvedValue(okSummary);
    const first = await loadGovernance(identity("p-allowed"), {});
    expect(first.denied).toBe(false);
    expect(api.listDecisionRecords).toHaveBeenCalledTimes(1);
    expect(api.listPackages).toHaveBeenCalledTimes(1);

    // Remembered: the next view asks everything at once (no summary-first wait).
    let summaryDone = false;
    api.getDecisionSummary.mockImplementation(() => new Promise((r) => setTimeout(() => ((summaryDone = true), r(okSummary)), 20)));
    api.listDecisionRecords.mockImplementation(async () => {
      expect(summaryDone).toBe(false);
      return emptyPage;
    });
    const second = await loadGovernance(identity("p-allowed"), {});
    expect(second.denied).toBe(false);
  });

  it("an unavailable ledger is not a refusal: the page shows each read's own error", async () => {
    api.getDecisionSummary.mockResolvedValue({ ok: false, error: { status: 503, message: "down" } });
    const data = await loadGovernance(identity("p-down"), {});
    expect(data.denied).toBe(false);
    expect(api.listDecisionRecords).toHaveBeenCalledTimes(1);
  });
});
