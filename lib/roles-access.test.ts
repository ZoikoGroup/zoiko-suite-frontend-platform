import { describe, expect, it } from "vitest";
import {
  actionLabel,
  approvalModel,
  assignmentRows,
  boundaryOf,
  boundaryPreview,
  buildModel,
  categoryOf,
  codeFromName,
  csvFor,
  domainLabel,
  href,
  kpisOf,
  matrixRows,
  pairLabel,
  reviewRows,
  roleRows,
  severityOf,
  tabCounts,
  unreadOf,
  unreadOfAll,
  type Assignment,
  type Campaign,
  type Input,
  type Names,
  type Role,
} from "./roles-access";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-02T12:00:00Z");
const iso = (d: number) => new Date(NOW + d * DAY).toISOString();
const names: Names = { person: (id) => (id ? `P:${id}` : "—"), entity: (id) => (id ? `E:${id}` : "Tenant-wide") };

let n = 0;
function role(p: Partial<Role> & { actions?: string[] } = {}): Role {
  n++;
  const { actions, ...rest } = p;
  return {
    id: `r${n}`,
    code: `ROLE_${n}`,
    name: `Role ${n}`,
    scope: "LEGAL_ENTITY",
    active: true,
    source: "catalog",
    templateCode: null,
    templateVersion: null,
    createdBy: "admin",
    updatedBy: null,
    createdAt: iso(-30),
    updatedAt: iso(-30),
    version: 1,
    bundles: actions
      ? [{ id: `b${n}`, code: "CORE", actions, active: true, template: false, version: 1, createdAt: iso(-30), updatedAt: iso(-30), updatedBy: null }]
      : [],
    ...rest,
  };
}

function grant(principal: string, roleId: string, p: Partial<Assignment> = {}): Assignment {
  n++;
  return {
    id: `a${n}`,
    principal,
    roleId,
    entity: "e1",
    from: iso(-10),
    to: null,
    approval: "APPROVED",
    suspended: false,
    principalStatus: "ACTIVE",
    lastUsed: null,
    assignedBy: "admin",
    approvedBy: null,
    createdAt: iso(-10),
    ...p,
  };
}

const PERMS = [
  { action: "payment.create", risk: "STANDARD" as const, description: "Create a payment", protected: false },
  { action: "payment.release", risk: "CRITICAL" as const, description: "Release a payment", protected: false },
  { action: "journal.approve", risk: "HIGH" as const, description: "Approve a journal", protected: false },
  { action: "workpaper.read", risk: "STANDARD" as const, description: "Read a workpaper", protected: false },
  { action: "iam.role.manage", risk: "CRITICAL" as const, description: "Manage roles", protected: true },
];
const RULE = { id: "s1", domain: "TREASURY", a: "payment.create", b: "payment.release", type: "STATIC_CRITICAL", active: true };

function input(p: Partial<Input> = {}): Input {
  return { roles: [], perms: PERMS, assignments: [], sodRules: [RULE], sodExceptions: [], conditions: [], campaigns: [], ...p };
}

describe("words", () => {
  it("turns permission codes into short phrases", () => {
    expect(actionLabel("payment.release")).toBe("Release payment");
    expect(actionLabel("supplier.bank_details.edit")).toBe("Edit supplier bank details");
    expect(actionLabel("iam.assignment.grant")).toBe("Grant IAM assignment");
    expect(actionLabel("INVOICE_APPROVE")).toBe("Approve invoice");
    expect(actionLabel("PO_ISSUE")).toBe("Issue PO");
    expect(actionLabel("ROLE_MANAGE")).toBe("Manage role");
  });

  it("joins a duty pair into one phrase", () => {
    expect(pairLabel("payment.create", "payment.release")).toBe("Create payment + release payment");
  });

  it("names a role's area from most of its permissions", () => {
    expect(categoryOf(["payment.create", "payment.release", "workpaper.read"])).toBe("Finance");
    expect(categoryOf(["iam.role.manage"])).toBe("Platform");
    expect(categoryOf([])).toBe("No permissions");
    expect(categoryOf(["something.odd"])).toBe("General");
  });

  it("reads domain codes and severities", () => {
    expect(domainLabel("TREASURY")).toBe("Treasury");
    expect(domainLabel("GL")).toBe("GL");
    expect(severityOf("STATIC_CRITICAL")).toBe("critical");
    expect(severityOf("OWN_OBJECT_FORBIDDEN")).toBe("high");
    expect(severityOf("STATIC")).toBe("medium");
  });

  it("makes a role code from a name", () => {
    expect(codeFromName("Finance Approver")).toBe("FINANCE_APPROVER");
    expect(codeFromName("  AP clerk (UK) ")).toBe("AP_CLERK_UK");
  });

  it("names the approval model by risk", () => {
    expect(approvalModel("critical")).toBe("Security approver");
    expect(approvalModel("high")).toBe("Independent approver");
    expect(approvalModel("standard")).toBe("Granted on request");
  });
});

describe("roles", () => {
  it("rates risk, type and holders", () => {
    const pay = role({ actions: ["payment.create", "payment.release"] });
    const tmpl = role({ actions: ["workpaper.read"], templateCode: "AUDITOR", templateVersion: 2 });
    const prot = role({ actions: ["iam.role.manage"] });
    const plat = role({ actions: ["journal.approve"], source: "platform" });
    const empty = role();
    const retired = role({ actions: ["workpaper.read"], active: false });
    const m = buildModel(input({ roles: [pay, tmpl, prot, plat, empty, retired], assignments: [grant("ann", tmpl.id), grant("bob", tmpl.id), grant("ann", tmpl.id)] }), NOW);
    const by = (id: string) => m.byRole.get(id)!;
    expect(by(pay.id).risk).toBe("critical");
    expect(by(pay.id).type).toBe("Custom");
    expect(by(tmpl.id).type).toBe("System");
    expect(by(tmpl.id).holders).toBe(2);
    expect(by(prot.id).type).toBe("Protected");
    expect(by(plat.id).type).toBe("Platform");
    expect(by(empty.id).risk).toBe("none");
    expect(by(empty.id).state).toBe("empty");
    expect(by(retired.id).state).toBe("retired");
    // A role holding both halves of a duty pair is flagged even with no holder.
    expect(by(pay.id).state).toBe("sod");
    expect(by(tmpl.id).state).toBe("active");
  });

  it("does not call a platform role empty when its permissions were not read", () => {
    const unread = role({ source: "platform", bundlesRead: false });
    const empty = role({ source: "platform", bundlesRead: true });
    const m = buildModel(input({ roles: [unread, empty] }), NOW);
    expect(m.byRole.get(unread.id)!.state).toBe("active");
    expect(m.byRole.get(unread.id)!.category).toBe("Platform");
    expect(m.byRole.get(empty.id)!.state).toBe("empty");
  });

  it("filters the catalog", () => {
    const a = role({ name: "Finance Approver", actions: ["journal.approve"] });
    const b = role({ name: "Reader", actions: ["workpaper.read"] });
    const m = buildModel(input({ roles: [a, b], assignments: [grant("ann", a.id, { entity: "e2" })] }), NOW);
    expect(roleRows(m, { q: "finance" }, names).map((r) => r.id)).toEqual([a.id]);
    expect(roleRows(m, { q: "approve journal" }, names).map((r) => r.id)).toEqual([a.id]);
    expect(roleRows(m, { risk: "standard" }, names).map((r) => r.id)).toEqual([b.id]);
    expect(roleRows(m, { entity: "e2" }, names).map((r) => r.id)).toEqual([a.id]);
  });
});

describe("duty conflicts", () => {
  const maker = role({ name: "Maker", actions: ["payment.create"] });
  const releaser = role({ name: "Releaser", actions: ["payment.release"] });

  it("finds a person holding both halves through two roles", () => {
    const m = buildModel(
      input({ roles: [maker, releaser], assignments: [grant("ann", maker.id), grant("ann", releaser.id), grant("bob", maker.id)] }),
      NOW,
    );
    expect(m.conflicts).toHaveLength(1);
    expect(m.conflicts[0].people).toEqual(["ann"]);
    expect(m.conflicts[0].label).toBe("Create payment + release payment");
    expect(kpisOf(m).sodAlerts).toBe(1);
    expect(kpisOf(m).sodPeople).toBe(1);
    expect(m.byRole.get(maker.id)!.state).toBe("sod");
    // Ann's grants are excess privilege; Bob's is not.
    const ann = m.assignments.filter((a) => a.principal === "ann");
    expect(ann.every((a) => a.posture === "excess")).toBe(true);
    expect(m.assignments.find((a) => a.principal === "bob")!.posture).toBe("aligned");
  });

  it("does not count a pair under an approved, running exception", () => {
    const m = buildModel(
      input({
        roles: [maker, releaser],
        assignments: [grant("ann", maker.id), grant("ann", releaser.id)],
        sodExceptions: [{ rule: "s1", principal: "ann", status: "APPROVED", from: iso(-1), expires: iso(5) }],
      }),
      NOW,
    );
    expect(m.conflicts[0].people).toEqual([]);
    expect(m.conflicts[0].covered).toBe(1);
    expect(kpisOf(m).sodAlerts).toBe(0);
    expect(m.byRole.get(maker.id)!.state).toBe("active");
  });

  it("ignores pending, suspended and ended grants", () => {
    const m = buildModel(
      input({
        roles: [maker, releaser],
        assignments: [grant("ann", maker.id), grant("ann", releaser.id, { approval: "PENDING_APPROVAL" }), grant("bob", maker.id), grant("bob", releaser.id, { suspended: true }), grant("cy", maker.id), grant("cy", releaser.id, { to: iso(-1) })],
      }),
      NOW,
    );
    expect(kpisOf(m).sodAlerts).toBe(0);
  });
});

describe("assignments and posture", () => {
  const crit = role({ actions: ["payment.release"] });
  const std = role({ actions: ["workpaper.read"] });

  it("classifies each grant once, and the posture filter returns exactly the counted rows", () => {
    const m = buildModel(
      input({
        roles: [crit, std],
        assignments: [
          grant("a", crit.id), // privileged, no end → review
          grant("b", crit.id, { to: iso(60) }), // privileged, ends → aligned
          grant("c", std.id, { principalStatus: "SUSPENDED" }), // inactive holder → excess
          grant("d", std.id), // aligned
          grant("e", std.id, { to: iso(5) }), // ending soon, aligned
          grant("f", crit.id, { approval: "PENDING_APPROVAL" }), // not live
          grant("g", std.id, { from: iso(3) }), // scheduled, not live
        ],
      }),
      NOW,
    );
    expect(m.posture).toEqual({ aligned: 3, review: 1, excess: 1, total: 5 });
    for (const p of ["aligned", "review", "excess"] as const) {
      expect(assignmentRows(m, { posture: p }, names, false)).toHaveLength(m.posture[p]);
    }
    const state = (who: string) => m.assignments.find((a) => a.principal === who)!.state;
    expect(state("c")).toBe("inactive");
    expect(state("e")).toBe("ending");
    expect(state("f")).toBe("pending");
    expect(state("g")).toBe("scheduled");
    const k = kpisOf(m);
    expect(k.liveAssignments).toBe(5);
    expect(k.privileged).toBe(2);
    expect(k.pendingPrivileged).toBe(1);
    expect(assignmentRows(m, {}, names, true).filter((a) => a.live)).toHaveLength(k.privileged);
    expect(tabCounts(m).privileged).toBe(k.privileged);
  });

  it("shows a rejected or expired approval as not approved, never as active", () => {
    const m = buildModel(
      input({ roles: [crit], assignments: [grant("x", crit.id, { approval: "EXPIRED" }), grant("y", crit.id, { approval: "REJECTED" })] }),
      NOW,
    );
    expect(m.assignments.map((a) => [a.state, a.live])).toEqual([
      ["refused", false],
      ["refused", false],
    ]);
    expect(kpisOf(m).privileged).toBe(0);
  });

  it("does not count grants of a retired role as live", () => {
    const retired = role({ actions: ["payment.release"], active: false });
    const m = buildModel(input({ roles: [retired], assignments: [grant("a", retired.id)] }), NOW);
    expect(kpisOf(m).liveAssignments).toBe(0);
    expect(m.posture.total).toBe(0);
  });
});

describe("access reviews", () => {
  const r1 = role({ actions: ["journal.approve"] });
  function campaign(due: number, items: Partial<Campaign["items"][number]>[]): Campaign {
    n++;
    return {
      id: `c${n}`,
      name: `Review ${n}`,
      type: "PERIODIC",
      entity: "e1",
      reviewer: "rev",
      dueAt: iso(due),
      status: "OPEN",
      createdAt: iso(-5),
      items: items.map((it, i) => ({
        id: `i${n}-${i}`,
        campaignId: `c${n}`,
        assignmentId: `x${i}`,
        principal: `p${i}`,
        roleId: r1.id,
        roleCode: r1.code,
        entity: "e1",
        risk: "HIGH",
        flags: [],
        reviewer: "rev",
        status: "OPEN",
        decision: null,
        reason: null,
        decidedBy: null,
        decidedAt: null,
        ...it,
      })),
    };
  }

  it("certifies, counts what is due and finds the next deadline", () => {
    const soon = campaign(7, [{ status: "DECIDED", decision: "KEEP", decidedAt: iso(-1), decidedBy: "rev" }, {}, { status: "ESCALATED" }]);
    const late = campaign(-2, [{}]);
    const far = campaign(40, [{}, { status: "DECIDED", decision: "REVOKE", decidedAt: iso(-1) }]);
    const m = buildModel(input({ roles: [r1], campaigns: [soon, late, far] }), NOW);
    expect(m.certification.total).toBe(6);
    expect(m.certification.decided).toBe(2);
    expect(m.certification.certifiedPct).toBe(33);
    expect(m.certification.awaiting).toBe(4);
    expect(m.certification.pastDue).toBe(1);
    expect(m.certification.nextDue).toBe(soon.dueAt);
    expect(m.certification.nextOverdue).toBe(false);
    const k = kpisOf(m);
    expect(k.reviewsDue).toBe(3); // two in the 7-day campaign + the overdue one
    expect(k.reviewsOverdue).toBe(1);
    expect(reviewRows(m, { state: "due" }, names)).toHaveLength(k.reviewsDue);
    expect(reviewRows(m, { state: "overdue" }, names)).toHaveLength(1);
    expect(reviewRows(m, {}, names)).toHaveLength(tabCounts(m).reviews!);
    expect(reviewRows(m, { state: "decided" }, names)).toHaveLength(2);
    expect(m.byRole.get(r1.id)!.state).toBe("review");
  });

  it("puts a grant waiting in a review under review required", () => {
    const a = grant("p0", r1.id, { to: iso(90) });
    const c = campaign(10, [{ assignmentId: a.id }]);
    const m = buildModel(input({ roles: [r1], assignments: [a], campaigns: [c] }), NOW);
    expect(m.assignments[0].posture).toBe("review");
  });

  it("says when nothing is running", () => {
    const m = buildModel(input(), NOW);
    expect(m.certification.certifiedPct).toBeNull();
    expect(m.certification.nextDue).toBeNull();
  });

  it("reports overdue as the deadline when no future one is left", () => {
    const m = buildModel(input({ roles: [r1], campaigns: [campaign(-3, [{}])] }), NOW);
    expect(m.certification.nextOverdue).toBe(true);
  });
});

describe("capability boundary", () => {
  it("lists allowed, conditional and denied permissions", () => {
    const r = role({ actions: ["payment.create", "workpaper.read"] });
    const m = buildModel(
      input({ roles: [r], conditions: [{ code: "BH", action: "workpaper.read", effect: "REQUIRE", attribute: "business_hours", operator: "EQUALS", value: "true" }] }),
      NOW,
    );
    const b = boundaryOf(m.byRole.get(r.id)!, m);
    expect(b.map((x) => [x.action, x.effect])).toEqual([
      ["payment.create", "allow"],
      ["workpaper.read", "conditional"],
      ["payment.release", "denied"],
    ]);
    expect(b[2].note).toContain("Create payment");
    expect(boundaryPreview(b, 2).map((x) => x.effect)).toEqual(["allow", "conditional"]);
  });
});

describe("matrix", () => {
  it("lists each granted permission with the roles that grant it", () => {
    const a = role({ name: "A", actions: ["payment.create"] });
    const b = role({ name: "B", actions: ["payment.create", "payment.release"] });
    const m = buildModel(input({ roles: [a, b], assignments: [grant("ann", b.id)] }), NOW);
    const rows = matrixRows(m, {});
    const create = rows.find((r) => r.action === "payment.create")!;
    expect(create.roles.map((r) => r.name)).toEqual(["A", "B"]);
    expect(create.people).toBe(1);
    expect(create.state).toBe("conflict");
    expect(matrixRows(m, { role: a.id }).map((r) => r.action)).toEqual(["payment.create"]);
  });
});

describe("links and CSV", () => {
  it("drops defaults from the URL", () => {
    expect(href({ tab: "roles", page: "1", pane: "overview" })).toBe("/admin/access-control");
    expect(href({}, { tab: "reviews", state: "due" })).toBe("/admin/access-control?tab=reviews&state=due");
  });

  it("neutralises spreadsheet formulas in the export", () => {
    const r = role({ name: "=HYPERLINK(\"x\")", actions: ["workpaper.read"] });
    const m = buildModel(input({ roles: [r] }), NOW);
    const { name, body } = csvFor("roles", m, {}, names);
    expect(name).toBe("role-catalog");
    expect(body).toContain(`"'=HYPERLINK(""x"")"`);
    expect(body.split("\r\n")[0]).toContain("Role ID");
  });
});

describe("unreadOf: why a figure could not be shown", () => {
  const ok = { ok: true as const };
  const fail = (status?: number) => ({ ok: false as const, error: { status } });

  it("blames the reader's role only for a 403", () => {
    expect(unreadOf(ok)).toBeNull();
    expect(unreadOf(fail(403))).toBe("denied");
  });

  it("calls a timeout, an outage or a 5xx unavailable, never a refusal", () => {
    expect(unreadOf(fail(undefined))).toBe("unavailable");
    expect(unreadOf(fail(503))).toBe("unavailable");
    expect(unreadOf(fail(500))).toBe("unavailable");
    expect(unreadOf(fail(401))).toBe("unavailable");
  });

  it("needs every read: one that did not answer wins over a refusal", () => {
    expect(unreadOfAll(ok, ok)).toBeNull();
    expect(unreadOfAll(ok, fail(403))).toBe("denied");
    expect(unreadOfAll(fail(403), fail(503))).toBe("unavailable");
  });
});
