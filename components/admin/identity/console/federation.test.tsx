import { describe, expect, it } from "vitest";
import { connectionState, nameOf } from "./federation";
import { dimensionSource } from "./diagnostics";

const conn = (status: string, active: number | null, latest: number, latestStatus?: string) => ({
  status,
  active_version: active,
  latest_version: latest,
  latest_version_status: latestStatus,
});

describe("federation connection state", () => {
  // 14 Dec 2026: a connection whose only version was rejected showed "Awaiting approval" for ever.
  it("calls a connection whose only version was rejected Rejected, not Awaiting approval", () => {
    expect(connectionState(conn("PENDING_APPROVAL", null, 1, "REJECTED"))).toMatchObject({ label: "Rejected" });
    expect(connectionState(conn("PENDING_APPROVAL", null, 1, "PENDING_APPROVAL"))).toMatchObject({ label: "Awaiting approval" });
  });

  // ... and an active connection with a change waiting looked unchanged.
  it("names a change awaiting approval or rejected on a connection in service", () => {
    expect(connectionState(conn("ACTIVE", 1, 2, "PENDING_APPROVAL"))).toMatchObject({ label: "Active", change: "v2 awaiting approval" });
    expect(connectionState(conn("ACTIVE", 2, 3, "REJECTED"))).toMatchObject({ label: "Active", change: "v3 rejected" });
    expect(connectionState(conn("ACTIVE", 2, 2, "APPROVED")).change).toBeUndefined();
    expect(connectionState(conn("DEGRADED", 1, 1, "APPROVED"))).toMatchObject({ label: "Keys stale" });
  });

  it("names a person instead of showing a raw id, and keeps the id when unknown", () => {
    const people = new Map([["33333333-3333-3333-3333-333333333333", "Lingaraj (Super Admin)"]]);
    expect(nameOf(people, "33333333-3333-3333-3333-333333333333")).toBe("Lingaraj (Super Admin)");
    expect(nameOf(people, "svc-identity-context")).toBe("svc-identity-context");
    expect(nameOf(people, undefined)).toBe("—");
  });
});

describe("explain a session", () => {
  // "MFA_VERIFIED · from UNAVAILABLE" read like a failure; it means no risk-signal source is configured.
  it("words a missing risk-signal source plainly", () => {
    expect(dimensionSource("UNAVAILABLE")).toBe("no risk-signal source configured");
    expect(dimensionSource("tenant_registry")).toBe("tenant_registry");
  });
});
