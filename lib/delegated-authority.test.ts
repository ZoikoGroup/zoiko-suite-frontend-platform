import { describe, expect, it } from "vitest";
import type { DelegationGrant, HistoryEntry, RefusedEscalation } from "@/lib/api/delegations";
import type { SoDException } from "@/lib/api/authorization";
import {
  actionLabel,
  auditEvents,
  canApprove,
  chainGrant,
  decisionOf,
  eventOfHistory,
  eventsFromHistory,
  eventsOf,
  filterEvents,
  formatAmount,
  grantRef,
  href,
  isApprovalBound,
  kpisOf,
  limitText,
  matrixOf,
  recentRefusals,
  refusalLabel,
  refusalRows,
  rowsFor,
  stateOf,
  tabCounts,
  toCsv,
  toMinorUnits,
  toReview,
  watchlist,
  workflowStage,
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

describe("service history as audit events (29 Dec 2026)", () => {
  let hid = 0;
  const h = (p: Partial<HistoryEntry>): HistoryEntry => ({
    history_id: ++hid,
    delegation_id: "aaaa1111-0000-0000-0000-000000000001",
    version: 1,
    transition: "ACTIVATED",
    status: "ACTIVE",
    effective_from: iso(-5),
    effective_to: iso(5),
    actor_principal_id: "alice",
    reason: null,
    recorded_at: iso(-5),
    legal_entity_id: "e1",
    delegator_principal_id: "alice",
    delegate_principal_id: "bob",
    action_type: "INVOICE_APPROVE",
    ...p,
  });

  it("reads ACTIVATED at v1 as a grant, later as an approval, and names resumes and extensions", () => {
    expect(eventOfHistory(h({ version: 1 })).kind).toBe("granted");
    expect(eventOfHistory(h({ version: 2 })).kind).toBe("approved");
    expect(eventOfHistory(h({ transition: "RESUMED", version: 4 })).label).toBe("Resumed");
    const ext = eventOfHistory(h({ transition: "EXTENDED", version: 5, effective_to: "2027-01-15T12:00:00Z", reason: "leave extended" }));
    expect(ext.kind).toBe("extended");
    expect(ext.detail).toBe("Now ends 15 Jan 2027 · leave extended");
    expect(ext.version).toBe(5);
    expect(ext.entityId).toBe("e1");
  });

  it("shows the sweeper as System and the migration seed in words", () => {
    const exp = eventOfHistory(h({ transition: "EXPIRED", actor_principal_id: "system:expiry", reason: "window ended" }));
    expect(exp.actor).toBeNull();
    expect(exp.detail).toBe("Its period ended");
    expect(eventOfHistory(h({ reason: "seeded by migration 000010" })).detail).toBe("Recorded before the history was kept");
  });

  it("orders the log newest first and filters it", () => {
    const rows = [
      h({ version: 1, recorded_at: iso(-3) }),
      h({ version: 2, transition: "SUSPENDED", recorded_at: iso(-2), reason: "audit hold" }),
      h({ version: 1, recorded_at: iso(-1), delegation_id: "bbbb2222-0000-0000-0000-000000000002", legal_entity_id: "e2", action_type: "PO_ISSUE" }),
    ];
    const ev = eventsFromHistory(rows);
    expect(ev.map((e) => e.at)).toEqual([iso(-1), iso(-2), iso(-3)]);
    expect(filterEvents(ev, { entity: "e2" }, names)).toHaveLength(1);
    expect(filterEvents(ev, { action: "INVOICE_APPROVE" }, names)).toHaveLength(2);
    expect(filterEvents(ev, { q: "audit hold" }, names).map((e) => e.kind)).toEqual(["suspended"]);
  });
});

describe("refused attempts (29 Dec 2026)", () => {
  const r = (p: Partial<RefusedEscalation>): RefusedEscalation => ({
    refused_id: Math.random().toString(16).slice(2),
    legal_entity_id: "e1",
    caller_principal_id: "mallory",
    delegator_principal_id: "alice",
    delegate_principal_id: "mallory",
    action_type: "PAYMENT_APPROVE",
    effective_from: iso(0),
    effective_to: iso(2),
    refusal_reason: "self_dealing",
    refused_at: iso(-1),
    ...p,
  });

  it("names every reason in words and falls back for an unknown one", () => {
    expect(refusalLabel("self_dealing").label).toBe("Self-dealing");
    expect(refusalLabel("delegator_authority_delegated").label).toBe("Onward delegation");
    expect(refusalLabel("brand_new_reason").label).toBe("brand new reason");
  });

  it("filters by entity, reason, action and search, newest first", () => {
    const all = [
      r({ refused_at: iso(-3) }),
      r({ refused_at: iso(-1), refusal_reason: "sod_conflict", legal_entity_id: "e2" }),
      r({ refused_at: iso(-2), action_type: "PO_ISSUE" }),
    ];
    expect(refusalRows(all, {}, names).map((x) => x.refused_at)).toEqual([iso(-1), iso(-2), iso(-3)]);
    expect(refusalRows(all, { entity: "e2" }, names)).toHaveLength(1);
    expect(refusalRows(all, { reason: "self_dealing" }, names)).toHaveLength(2);
    expect(refusalRows(all, { action: "PO_ISSUE" }, names)).toHaveLength(1);
    expect(refusalRows(all, { q: "duty conflict" }, names)).toHaveLength(1);
  });

  it("counts the last 30 days only", () => {
    expect(recentRefusals([r({ refused_at: iso(-1) }), r({ refused_at: iso(-29) }), r({ refused_at: iso(-31) })], NOW)).toBe(2);
  });
});

describe("approval-bound delegations (30 Dec 2026)", () => {
  it("reads the workflow approval and the two waiting stages", () => {
    expect(decisionOf(grant({ approval_method: "WORKFLOW_APPROVAL" })).label).toBe("Workflow approved");
    const waiting = grant({ status: "PROPOSED", approval_method: null, workflow_bound: true });
    expect(decisionOf(waiting).label).toBe("Needs workflow approval");
    expect(decisionOf({ ...waiting, approval_workflow_id: "wf-1" }).label).toBe("Awaiting workflow");
    expect(decisionOf(grant({ status: "PROPOSED", approval_method: null })).label).toBe("Awaiting approval");
  });

  it("knows where an approval-bound grant stands", () => {
    expect(workflowStage({ status: "PROPOSED", workflow_bound: true, approval_workflow_id: null })).toBe("request");
    expect(workflowStage({ status: "PROPOSED", workflow_bound: true, approval_workflow_id: "wf-1" })).toBe("awaiting");
    expect(workflowStage({ status: "ACTIVE", workflow_bound: true, approval_workflow_id: "wf-1" })).toBeNull();
    expect(workflowStage({ status: "PROPOSED", workflow_bound: false, approval_workflow_id: null })).toBeNull();
  });

  it("matches the policy whatever the reader types", () => {
    const bound = ["CONTRACT_ACTIVATE", "PAYMENT_RELEASE"];
    expect(isApprovalBound("contract activate", bound)).toBe(true);
    expect(isApprovalBound(" PAYMENT_RELEASE ", bound)).toBe(true);
    expect(isApprovalBound("CONTRACT_UPDATE", bound)).toBe(false);
    expect(isApprovalBound("", bound)).toBe(false);
  });

  it("names the approval request in the history and the new refusals", () => {
    const e = eventOfHistory({
      history_id: 9, delegation_id: "d1", version: 2, transition: "APPROVAL_REQUESTED", status: "PROPOSED",
      effective_from: iso(-1), effective_to: iso(5), actor_principal_id: "alice", reason: "needs a second approver",
      recorded_at: iso(-1), legal_entity_id: "e1", delegator_principal_id: "alice", delegate_principal_id: "bob", action_type: "CONTRACT_ACTIVATE",
    });
    expect(e.kind).toBe("approval_requested");
    expect(e.label).toBe("Approval requested");
    expect(e.detail).toBe("needs a second approver");
    expect(refusalLabel("workflow_approval_required").label).toBe("No workflow approval");
    expect(refusalLabel("approval_not_valid").label).toBe("Approval not valid");
  });
});
