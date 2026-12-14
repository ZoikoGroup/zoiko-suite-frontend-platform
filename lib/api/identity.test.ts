import { afterEach, describe, expect, it, vi } from "vitest";
import { getIdentityHealth } from "./identity";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

afterEach(() => vi.restoreAllMocks());

describe("identity health", () => {
  // 14 Dec 2026: identity answers 503 WITH its report when a dependency is down. The Diagnostics card showed
  // "could not be read (HTTP 503)" and hid which check failed, the one moment the card matters.
  it("reads a degraded report served with 503 as the report", async () => {
    const report = { status: "degraded", checks: { postgres: "ok", tenant_registry: "unreachable: no such host" }, checked_at: "2026-12-14T05:48:36Z" };
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(503, report));
    const got = await getIdentityHealth();
    expect(got.ok).toBe(true);
    if (got.ok) {
      expect(got.data.status).toBe("degraded");
      expect(got.data.checks?.tenant_registry).toMatch(/unreachable/);
    }
  });

  it("keeps a 503 without a report an error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(503, { code: "service_unavailable" }));
    const got = await getIdentityHealth();
    expect(got.ok).toBe(false);
  });
});
