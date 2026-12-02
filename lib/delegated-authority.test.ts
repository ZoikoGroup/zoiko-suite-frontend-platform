import { describe, expect, it } from "vitest";
import type { DelegationGrant } from "@/lib/api/delegations";
import type { SoDException } from "@/lib/api/authorization";
import {
  actionLabel,
  auditEvents,
  canApprove,
  chainGrant,
  decisionOf,
  eventsOf,
  formatAmount,
  grantRef,
  href,
  kpisOf,
  limitText,
  matrixOf,
  rowsFor,
  stateOf,
  tabCounts,
  toCsv,
  toMinorUnits,
  toReview,
  watchlist,
  type Names,
} from "./delegated-authority";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-02T12:00:00Z");
const iso = (offsetDays: number) => new Date(NOW + offsetDays * DAY).toISOString();
const ME = "me-1";

let n = 0;
function grant(p: Partial<DelegationGrant> = {}): DelegationGrant {
  n++;
  return {
    delegation_id: `${String(n).padStart(4, "0")}abcd-aaaa-bbbb-cccc-dddddddddddd`,
    tenant_id: "t1",
    legal_entity_id: "e1",
    delegator_principal_id: "alice",
    delegate_principal_id: "bob",
    action_type: "INVOICE_APPROVE",
    effective_from: iso(-5),
    effective_to: iso(30),
    status: "ACTIVE",
    created_by_principal_id: "alice",
    correlation_id: `corr-${n}`,
    created_at: iso(-5 + n / 1000),
    updated_at: iso(-5),
    version: 1,
    approval_method: "DELEGATOR_SELF",
    reason: "cover",
    ...p,
  };
}

const names: Names = {
  person: (id) => ({ alice: "Alice Adams", bob: "Bob Brown", [ME]: "Me Myself" })[id ?? ""] ?? String(id),
  entity: (id) => ({ e1: "Zoiko US Inc.", e2: "Zoiko UK Ltd" })[id ?? ""] ?? String(id),
};

describe("stateOf", () => {
  it("reads the stored status and the clock together", () => {
    expect(stateOf(grant(), NOW)).toBe("active");
    expect(stateOf(grant({ effective_to: iso(3) }), NOW)).toBe("expiring");
    expect(stateOf(grant({ effective_from: iso(2) }), NOW)).toBe("scheduled");
    expect(stateOf(grant({ status: "PROPOSED" }), NOW)).toBe("pending");
    expect(stateOf(grant({ status: "SUSPENDED" }), NOW)).toBe("suspended");
    expect(stateOf(grant({ status: "REVOKED" }), NOW)).toBe("revoked");
    expect(stateOf(grant({ status: "EXPIRED" }), NOW)).toBe("expired");
  });
  it("shows a due grant as expired before the sweep flips its stored status", () => {
    expect(stateOf(grant({ status: "ACTIVE", effective_to: iso(-0.001) }), NOW)).toBe("expired");
    expect(stateOf(grant({ status: "PROPOSED", effective_to: iso(-1) }), NOW)).toBe("expired");
  });
});

describe("actionLabel", () => {
  it("reads action codes as words, keeping short or numbered prefixes as codes", () => {
    expect(actionLabel("INVOICE_APPROVE")).toBe("Invoice approval");
    expect(actionLabel("VENDOR_ONBOARD")).toBe("Vendor onboard");
    expect(actionLabel("AR02_QUOTE_APPROVE")).toBe("AR02 quote approval");
    expect(actionLabel("AP_INVOICE_APPROVE")).toBe("AP invoice approval");
    expect(actionLabel("PERIOD_CLOSE_VIEW")).toBe("Period close view");
    expect(actionLabel("APPROVE")).toBe("Approve");
  });
});

describe("limits and money", () => {
  it("converts amounts to minor units per currency exponent", () => {
    expect(toMinorUnits("25000", "USD")).toBe(2_500_000);
    expect(toMinorUnits("25,000.5", "USD")).toBe(2_500_050);
    expect(toMinorUnits("500", "JPY")).toBe(500);
    expect(toMinorUnits("1.234", "KWD")).toBe(1234);
    expect(toMinorUnits("1.234", "USD")).toBeNull();
    expect(toMinorUnits("0", "USD")).toBeNull();
    expect(toMinorUnits("-5", "USD")).toBeNull();
    expect(toMinorUnits("abc", "USD")).toBeNull();
  });
  it("renders the ceiling in words", () => {
    expect(formatAmount(2_500_000, "USD")).toBe("$25,000");
    expect(limitText(grant({ authority_limit_cents: 1_000_000, authority_limit_currency: "GBP" }))).toBe("≤ £10,000");
    expect(limitText(grant({ authority_limit_quantity: 3 }))).toBe("max 3 uses");
    expect(limitText(grant())).toBe("Within delegator's limit");
  });
});

describe("decisionOf / canApprove", () => {
  it("names how the grant was approved", () => {
    expect(decisionOf(grant()).label).toBe("Own authority");
    expect(decisionOf(grant({ approval_method: "ADMINISTRATOR_APPROVAL" })).label).toBe("Admin approved");
    expect(decisionOf(grant({ status: "PROPOSED", approval_method: null })).label).toBe("Awaiting approval");
  });
  it("counts a proposal as mine to approve when I am its delegator (as the service rules)", () => {
    const p = grant({ status: "PROPOSED", delegator_principal_id: ME, created_by_principal_id: "admin" });
    expect(canApprove(p, ME)).toBe(true);
    // The delegator may approve a proposal of their own authority they made themselves.
    expect(canApprove({ ...p, created_by_principal_id: ME }, ME)).toBe(true);
    expect(canApprove({ ...p, delegator_principal_id: "someone" }, ME)).toBe(false);
    expect(canApprove({ ...p, status: "ACTIVE" }, ME)).toBe(false);
  });
});

describe("rowsFor", () => {
  const a = grant({ action_type: "PAYMENT_APPROVE", legal_entity_id: "e2" });
  const b = grant({ status: "PROPOSED", effective_from: iso(1) });
  const c = grant({ effective_to: iso(2), delegate_principal_id: ME });
  const d = grant({ status: "REVOKED" });
  const all = [a, b, c, d];
  it("filters by tab", () => {
    expect(rowsFor(all, {}, "register", NOW, ME, names)).toHaveLength(4);
    expect(rowsFor(all, {}, "queue", NOW, ME, names)).toEqual([b]);
    expect(rowsFor(all, {}, "expiring", NOW, ME, names)).toEqual([c]);
  });
  it("filters by search, entity, status, action and party", () => {
    expect(rowsFor(all, { q: "payment" }, "register", NOW, ME, names)).toEqual([a]);
    expect(rowsFor(all, { q: "uk ltd" }, "register", NOW, ME, names)).toEqual([a]);
    expect(rowsFor(all, { q: grantRef(d.delegation_id).toLowerCase() }, "register", NOW, ME, names)).toEqual([d]);
    expect(rowsFor(all, { entity: "e2" }, "register", NOW, ME, names)).toEqual([a]);
    expect(rowsFor(all, { status: "revoked" }, "register", NOW, ME, names)).toEqual([d]);
    expect(rowsFor(all, { action: "PAYMENT_APPROVE" }, "register", NOW, ME, names)).toEqual([a]);
    expect(rowsFor(all, { party: "received" }, "register", NOW, ME, names)).toEqual([c]);
  });
  it("lists newest first", () => {
    expect(rowsFor(all, {}, "register", NOW, ME, names).map((g) => g.delegation_id)).toEqual([d, c, b, a].map((g) => g.delegation_id));
  });
});

describe("KPIs equal the rows their tab lists", () => {
  const all = [
    grant(),
    grant({ effective_to: iso(2) }),
    grant({ effective_from: iso(3) }),
    grant({ status: "PROPOSED", delegator_principal_id: ME, created_by_principal_id: "admin" }),
    grant({ status: "PROPOSED" }),
    grant({ status: "SUSPENDED" }),
    grant({ status: "EXPIRED" }),
  ];
  const sod = [
    { status: "REQUESTED", expires_at: iso(10) },
    { status: "APPROVED", expires_at: iso(10) },
    { status: "APPROVED", expires_at: iso(-1) },
    { status: "REJECTED", expires_at: iso(10) },
  ] as SoDException[];
  it("counts", () => {
    const k = kpisOf(all, NOW, ME, sod, 2);
    expect(k).toEqual({ active: 3, pending: 2, pendingForMe: 1, expiring: 1, sod: 2, sodRequested: 1, elevated: 2 });
    const t = tabCounts(all, NOW, sod);
    expect(t.queue).toBe(rowsFor(all, {}, "queue", NOW, ME, names).length);
    expect(t.expiring).toBe(rowsFor(all, {}, "expiring", NOW, ME, names).length);
    expect(t.exceptions).toBe(k.sod);
    expect(toReview(all, NOW)).toBe(3);
  });
  it("reports an unreadable source as null, not zero", () => {
    const k = kpisOf(all, NOW, ME, null, null);
    expect(k.sod).toBeNull();
    expect(k.elevated).toBeNull();
    expect(tabCounts(all, NOW, null).exceptions).toBeUndefined();
  });
});

describe("panels", () => {
  it("watchlist: live grants ending soonest", () => {
    const soon = grant({ effective_to: iso(1) });
    const later = grant({ effective_to: iso(5), status: "PROPOSED" });
    const gone = grant({ status: "REVOKED", effective_to: iso(0.5) });
    expect(watchlist([grant(), later, gone, soon], NOW, 2)).toEqual([soon, later]);
  });
  it("chain: the selected grant, else the newest in force", () => {
    const old = grant({ created_at: iso(-20) });
    const fresh = grant({ created_at: iso(-1) });
    const pending = grant({ status: "PROPOSED", created_at: iso(0) });
    expect(chainGrant([old, fresh, pending], undefined, NOW)).toBe(fresh);
    expect(chainGrant([old, fresh], old, NOW)).toBe(old);
    expect(chainGrant([pending], undefined, NOW)).toBeUndefined();
  });
  it("matrix groups live grants by action", () => {
    const m = matrixOf(
      [
        grant({ authority_limit_cents: 100_00, authority_limit_currency: "USD" }),
        grant({ authority_limit_cents: 500_00, authority_limit_currency: "USD", delegate_principal_id: "carol" }),
        grant({ status: "PROPOSED" }),
        grant({ action_type: "PO_ISSUE", status: "SUSPENDED" }),
        grant({ status: "REVOKED" }),
      ],
      NOW,
    );
    expect(m.map((r) => [r.action, r.inForce, r.pending, r.suspended, r.delegates])).toEqual([
      ["INVOICE_APPROVE", 2, 1, 0, 2],
      ["PO_ISSUE", 0, 0, 1, 0],
    ]);
    expect(m[0].ceilings).toEqual(["≤ $500"]);
  });
});

describe("audit events", () => {
  it("lists a grant's recorded lifecycle facts in order", () => {
    const g = grant({
      approval_method: "ADMINISTRATOR_APPROVAL",
      created_by_principal_id: "admin",
      created_at: iso(-10),
      approved_at: iso(-9),
      approved_by_principal_id: "checker",
      suspended_at: iso(-3),
      suspended_by_principal_id: "alice",
      suspension_reason: "review",
      revoked_at: iso(-1),
      revoked_by_principal_id: "alice",
      revocation_reason: "done",
      status: "REVOKED",
    });
    expect(eventsOf(g).map((e) => e.kind)).toEqual(["proposed", "approved", "suspended", "revoked"]);
    expect(eventsOf(grant()).map((e) => e.kind)).toEqual(["granted"]);
    expect(eventsOf(grant({ status: "EXPIRED", expired_at: iso(-1) })).map((e) => e.kind)).toEqual(["granted", "expired"]);
    const all = auditEvents([g, grant({ created_at: iso(0) })]);
    expect(all[0].at >= all[1].at).toBe(true);
  });
});

describe("href and csv", () => {
  it("drops defaults from the URL", () => {
    expect(href({ tab: "register", pane: "authority", rows: "10", page: "1" })).toBe("/admin/delegations");
    expect(href({ tab: "queue" }, { q: "x", id: "abc" })).toBe("/admin/delegations?tab=queue&q=x&id=abc");
  });
  it("exports the rows with injection-safe cells", () => {
    const csv = toCsv([grant({ reason: "=HYPERLINK(1)" })], NOW, names);
    const [head, row] = csv.trim().split("\r\n");
    expect(head.split(",")[0]).toBe("Grant ID");
    expect(row).toContain("'=HYPERLINK(1)");
    expect(row).toContain("Bob Brown");
  });
});
