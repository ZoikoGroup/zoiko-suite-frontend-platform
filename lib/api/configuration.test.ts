import { afterEach, describe, expect, it, vi } from "vitest";
import { createConfigDefinition, explainConfigurationError, listFeatureFlags, publishConfigDefinition } from "./configuration";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

afterEach(() => vi.restoreAllMocks());

describe("configuration console client", () => {
  it("explains an unregistered key as a step to take, not a bare refusal", () => {
    expect(explainConfigurationError("configuration-feature-flag-svc rejected the write (400) — key_not_registered: no published definition")).toMatch(
      /has not been registered yet.*Register a new feature or setting/,
    );
    expect(explainConfigurationError("material_key_requires_change: an S2/S3 key")).toMatch(/approved change set/);
    expect(explainConfigurationError("targeting_not_permitted")).toMatch(/partial share is not allowed/);
  });

  it("sends the caller's envelope when given a full identity", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, []));
    await listFeatureFlags({ principalId: "p-1", tenantId: "t-1", envelopeJwt: "eyJ.envelope.sig" });
    const init = fetch.mock.calls[0][1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get("X-Tenant-Id")).toBe("t-1");
    expect([...headers.values()].some((v) => v.includes("eyJ.envelope.sig"))).toBe(true);
  });

  it("declares a feature as a PERMANENT boolean and publishes it", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json(201, { definition_id: "d-1", key: "payroll.x", value_type: "BOOLEAN", safety_class: "S1" }))
      .mockResolvedValueOnce(json(201, { lifecycle: "PUBLISHED" }));
    const identity = { principalId: "p-1", tenantId: "t-1" };
    const created = await createConfigDefinition({ key: "payroll.x", kind: "flag", valueType: "STRING", safetyClass: "S1", owner: "payroll" }, identity);
    expect(created.ok).toBe(true);
    const body = JSON.parse(String((fetch.mock.calls[0][1] as RequestInit).body));
    expect(body).toMatchObject({ key: "payroll.x", value_type: "BOOLEAN", flag_class: "PERMANENT", safety_class: "S1", allowed_scopes: ["ENVIRONMENT", "TENANT"] });
    const published = await publishConfigDefinition("payroll.x", identity);
    expect(published.ok).toBe(true);
    expect(String(fetch.mock.calls[1][0])).toContain("/v1/config/definitions/payroll.x/publish");
    expect(JSON.parse(String((fetch.mock.calls[1][1] as RequestInit).body))).toEqual({ lifecycle: "PUBLISHED" });
  });

  it("declares a setting with its own value type and no flag class", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(201, { definition_id: "d-2", key: "payroll.cutoff_hour", value_type: "INTEGER", safety_class: "S0" }));
    await createConfigDefinition({ key: "payroll.cutoff_hour", kind: "setting", valueType: "INTEGER", safetyClass: "S0", owner: "payroll" }, { principalId: "p-1", tenantId: "t-1" });
    const body = JSON.parse(String((fetch.mock.calls[0][1] as RequestInit).body));
    expect(body.value_type).toBe("INTEGER");
    expect(body.flag_class).toBeUndefined();
  });
});
