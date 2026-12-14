import { describe, expect, it } from "vitest";
import { SUPPORT_DURATIONS, SUPPORT_REASONS, canApproveSupport, endedBy, supportStatus, type SupportView } from "@/lib/support-access";

// Self-service support (11 Dec 2026): a person asks for help for themselves,
// picks a support agent, any administrator other than the two of them
// approves, and either of them can end it.

const NOW = Date.parse("2026-12-11T12:00:00Z");
const later = "2026-12-11T13:00:00Z";
const earlier = "2026-12-11T11:00:00Z";

function row(over: Partial<SupportView> = {}): SupportView {
  return {
    support_context_id: "sup-1",
    support_principal_id: "arjun",
    subject_principal_id: "priya",
    requested_by_principal_id: "priya",
    approver_principal_id: "",
    approval_status: "PENDING_APPROVAL",
    expires_at: later,
    revoked_at: null,
    revocation_reason: null,
    ...over,
  };
}

describe("supportStatus", () => {
  it("is awaiting approval until someone approves", () => {
    expect(supportStatus(row(), NOW)).toEqual({ key: "PENDING_APPROVAL", label: "Awaiting approval", tone: "warning" });
  });
  it("is active once approved and in its window", () => {
    expect(supportStatus(row({ approval_status: "APPROVED" }), NOW)).toEqual({ key: "ACTIVE", label: "Active", tone: "success" });
  });
  it("is expired after its window", () => {
    expect(supportStatus(row({ approval_status: "APPROVED", expires_at: earlier }), NOW).key).toBe("EXPIRED");
  });
  it("is ended when revoked, whatever the window", () => {
    expect(supportStatus(row({ approval_status: "APPROVED", revoked_at: earlier, revocation_reason: "ENDED_BY_SUBJECT" }), NOW)).toEqual({
      key: "ENDED",
      label: "Ended",
      tone: "neutral",
    });
  });
});

describe("endedBy", () => {
  it("names who ended it, from the viewer's side", () => {
    expect(endedBy(row({ revocation_reason: "ENDED_BY_SUBJECT" }), "priya")).toBe("Ended by you");
    expect(endedBy(row({ revocation_reason: "ENDED_BY_SUBJECT" }), "arjun")).toBe("Ended by the person you were helping");
    expect(endedBy(row({ revocation_reason: "ENDED_BY_HELPER" }), "priya")).toBe("Ended by your helper");
    expect(endedBy(row({ revocation_reason: "ENDED_BY_HELPER" }), "arjun")).toBe("Ended by you");
    expect(endedBy(row({ revocation_reason: "ACCESS_NO_LONGER_REQUIRED: done" }), "priya")).toBe("Ended by an administrator");
    expect(endedBy(row(), "priya")).toBe("");
  });
});

describe("canApproveSupport", () => {
  it("lets any other administrator approve a request that names no approver", () => {
    expect(canApproveSupport(row(), "admin")).toBe(true);
  });
  it("never lets the person who asked or the helper approve", () => {
    expect(canApproveSupport(row(), "priya")).toBe(false);
    expect(canApproveSupport(row(), "arjun")).toBe(false);
  });
  it("keeps a named approver's request for that approver", () => {
    expect(canApproveSupport(row({ approver_principal_id: "lead" }), "lead")).toBe(true);
    expect(canApproveSupport(row({ approver_principal_id: "lead" }), "admin")).toBe(false);
  });
  it("offers nothing once it is no longer pending", () => {
    expect(canApproveSupport(row({ approval_status: "APPROVED" }), "admin")).toBe(false);
    expect(canApproveSupport(row({ revoked_at: earlier }), "admin")).toBe(false);
  });
});

describe("request options", () => {
  it("offers windows of 30 minutes to the 4 hour maximum", () => {
    expect(SUPPORT_DURATIONS.map(([v]) => v)).toEqual(["1800", "3600", "7200", "14400"]);
  });
  it("offers the two reasons a person asking for help has", () => {
    expect(SUPPORT_REASONS.map(([v]) => v)).toEqual(["CUSTOMER_TICKET", "DATA_CORRECTION"]);
  });
});
