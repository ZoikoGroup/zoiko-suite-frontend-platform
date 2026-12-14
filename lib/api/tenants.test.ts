import { afterEach, describe, expect, it, vi } from "vitest";
import { listEntities, listWorkspaces, readAllPages } from "./tenants";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const identity = { principalId: "p-1", tenantId: "t-1", legalEntityId: "e-1" };

afterEach(() => vi.restoreAllMocks());

describe("registry list reads", () => {
  it("unwraps the paged {items, next_cursor} answer into a plain array", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, { items: [{ legal_entity_id: "e-1" }], next_cursor: "" }));
    const r = await listEntities("t-1", identity);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Array.isArray(r.data)).toBe(true);
      expect(r.data.map((e) => e.legal_entity_id)).toEqual(["e-1"]);
    }
  });

  it("follows next_cursor until the last page", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json(200, { items: [{ workspace_id: "w-1" }], next_cursor: "c-2" }))
      .mockResolvedValueOnce(json(200, { items: [{ workspace_id: "w-2" }], next_cursor: "" }));
    const r = await listWorkspaces("t-1", identity);
    expect(r.ok && r.data.map((w) => w.workspace_id)).toEqual(["w-1", "w-2"]);
    expect(fetch).toHaveBeenCalledTimes(2);
    const second = String((fetch.mock.calls[1] as [URL | string])[0]);
    expect(second).toContain("cursor=c-2");
    expect(second).toContain("limit=200");
  });

  it("still accepts an older build's bare array", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, [{ legal_entity_id: "e-9" }]));
    const r = await listEntities("t-1", identity);
    expect(r.ok && r.data.map((e) => e.legal_entity_id)).toEqual(["e-9"]);
  });

  it("reports an unexpected shape as malformed instead of handing back an object", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, { entities: "nope" }));
    const r = await readAllPages("/v1/tenants/t-1/entities", identity);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe("malformed");
  });

  it("passes a refusal through unchanged", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(403, { error: "forbidden" }));
    const r = await listEntities("t-1", identity);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.status).toBe(403);
  });
});
