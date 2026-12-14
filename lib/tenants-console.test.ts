import { describe, expect, it } from "vitest";
import type { LegalEntity, Tenant, Workspace } from "@/lib/api/tenants";
import type { ApprovalRequest, EntityRegistryConflict } from "@/lib/api/tenants-org";
import {
  attentionOf,
  buildModel,
  entityRows,
  eventRows,
  hasRecord,
  href,
  keyOf,
  kpisOf,
  parseKey,
  regionBoxes,
  tenantRows,
  toCsv,
  treeOf,
  type Input,
  type Policy,
  type Region,
} from "./tenants-console";

const NOW = Date.parse("2026-12-02T10:00:00Z");
const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(NOW + offsetDays * DAY).toISOString();

const T = "11111111-1111-1111-1111-111111111111";
const P_UK = "aaaaaaaa-0000-0000-0000-000000000001";
const P_NONE = "aaaaaaaa-0000-0000-0000-000000000002";
const P_US = "aaaaaaaa-0000-0000-0000-000000000003";
const R_UK: Region = { id: "r-uk", code: "UK", name: "United Kingdom" };
const R_US: Region = { id: "r-us", code: "US", name: "United States" };

function tenant(over: Partial<Tenant> = {}): Tenant {
  return {
    tenant_id: T,
    tenant_code: "TEN-0001",
    legal_name: "Zoiko Group Ltd",
    trading_name: "Zoiko Group",
    status: "ACTIVE",
    default_currency_code: "GBP",
    primary_timezone: "Europe/London",
    primary_locale: "en-GB",
    default_data_residency_policy_id: P_UK,
    lifecycle_state: "ACTIVE",
    record_version: 3,
    created_at: iso(-100),
    updated_at: iso(-5),
    created_by_principal_id: "p1",
    updated_by_principal_id: "p1",
    ...over,
  };
}

function entity(id: string, over: Partial<LegalEntity> = {}): LegalEntity {
  return {
    legal_entity_id: id,
    tenant_id: T,
    entity_code: `LE-${id.slice(0, 2)}`,
    legal_name: `Entity ${id.slice(0, 2)}`,
    trading_name: null,
    registration_number: null,
    tax_identity_bundle_id: null,
    entity_type: "SUBSIDIARY",
    incorporation_date: null,
    default_currency_code: "GBP",
    fiscal_calendar_id: "cal-1",
    parent_legal_entity_id: null,
    entity_status: "ACTIVE",
    primary_jurisdiction_id: "j-gb",
    data_residency_policy_id: P_UK,
    created_at: iso(-50),
    updated_at: iso(-2),
    created_by_principal_id: "p1",
    updated_by_principal_id: "p1",
    ...over,
  } as LegalEntity;
}

function workspace(id: string, over: Partial<Workspace> = {}): Workspace {
  return {
    workspace_id: id,
    tenant_id: T,
    legal_entity_id: null,
    name: `Workspace ${id}`,
    business_unit: null,
    billing_classification: "SANDBOX",
    billing_source: "NONE",
    commercial_account_id: null,
    status: "ACTIVE",
    created_at: iso(-10),
    updated_at: iso(-1),
    created_by_principal_id: "p1",
    updated_by_principal_id: "p1",
    ...over,
  };
}

function policy(id: string, regionId: string | null, over: Partial<Policy> = {}): Policy {
  return { id, code: id.slice(-1), name: `Policy ${id.slice(-1)}`, mode: "STRICT_REGION", conflict: "FAIL_CLOSED", regionId, active: true, ...over };
}

function approval(id: string, subject: string, over: Partial<ApprovalRequest> = {}): ApprovalRequest {
  return {
    approval_request_id: id,
    tenant_id: T,
    subject_type: "LEGAL_ENTITY",
    subject_id: subject,
    command_name: "ChangeLegalName",
    payload_fingerprint: "fp",
    status: "PENDING",
    requested_by_principal_id: "maker",
    requested_at: iso(-1),
    expires_at: iso(3),
    ...over,
  };
}

function conflict(id: string, existing: string, over: Partial<EntityRegistryConflict> = {}): EntityRegistryConflict {
  return {
    conflict_id: id,
    tenant_id: T,
    registration_number: "12345678",
    jurisdiction_id: "j-gb",
    existing_legal_entity_id: existing,
    attempted_payload: {},
    status: "OPEN",
    resolution_note: null,
    resolved_by_principal_id: null,
    resolved_at: null,
    detected_at: iso(-3),
    detected_by_principal_id: "p2",
    correlation_id: null,
    ...over,
  };
}

const E1 = "e1000000-0000-0000-0000-000000000000";
const E2 = "e2000000-0000-0000-0000-000000000000";
const E3 = "e3000000-0000-0000-0000-000000000000";

function input(over: Partial<Input> = {}): Input {
  return {
    now: NOW,
    tenant: tenant(),
    tenantRegion: null,
    entities: [entity(E1), entity(E2, { data_residency_policy_id: P_US }), entity(E3, { data_residency_policy_id: P_NONE })],
    workspaces: [workspace("w1"), workspace("w2", { legal_entity_id: E2, billing_classification: "COMMERCIAL_STANDALONE" })],
    policies: new Map([
      [P_UK, policy(P_UK, R_UK.id)],
      [P_US, policy(P_US, R_US.id)],
      [P_NONE, policy(P_NONE, null)],
    ]),
    regions: new Map([
      [R_UK.id, R_UK],
      [R_US.id, R_US],
    ]),
    jurisdictions: new Map([["j-gb", { id: "j-gb", code: "GB", name: "United Kingdom" }]]),
    assignments: new Map(),
    hierarchies: [],
    approvals: [],
    conflicts: [],
    lifecycle: [],
    hosts: [],
    people: { count: 12, more: false },
    ...over,
  };
}

describe("URL state", () => {
  it("drops default values from links", () => {
    expect(href({ tab: "tenants", page: "1", rows: "7", pane: "overview" })).toBe("/admin/tenants");
    expect(href({ tab: "entities" }, { status: "review" })).toBe("/admin/tenants?tab=entities&status=review");
  });

  it("round-trips selection keys and rejects junk", () => {
    expect(parseKey(keyOf("entity", E1))).toEqual({ kind: "entity", id: E1 });
    expect(parseKey(keyOf("workspace", "w1"))).toEqual({ kind: "workspace", id: "w1" });
    expect(parseKey("x:abc")).toBeNull();
    expect(parseKey(undefined)).toBeNull();
  });
});

describe("buildModel", () => {
  it("lists the tenant first, then its workspaces, with the home region from the default policy", () => {
    const m = buildModel(input());
    expect(m.tenants.map((r) => r.kind)).toEqual(["tenant", "workspace", "workspace"]);
    expect(m.homeRegion?.code).toBe("UK");
    expect(m.tenant?.users).toBe(12);
    expect(m.tenant?.entities).toBe(3);
    // A workspace scoped to an entity takes that entity's region and counts one entity.
    const w2 = m.tenants.find((r) => r.id === "w2")!;
    expect(w2.region?.code).toBe("US");
    expect(w2.entities).toBe(1);
    expect(w2.env).toBe("Production");
    expect(w2.users).toBeNull();
  });

  it("prefers the resolved hosting region over the default policy", () => {
    const m = buildModel(input({ tenantRegion: R_US }));
    expect(m.homeRegion?.code).toBe("US");
  });

  it("flags entities for review with a plain reason, and only active ones change status", () => {
    const m = buildModel(
      input({
        conflicts: [conflict("c1", E1)],
        approvals: [approval("a1", E2)],
        entities: [entity(E1), entity(E2, { data_residency_policy_id: P_US }), entity(E3, { data_residency_policy_id: P_NONE, entity_status: "DORMANT" })],
      }),
    );
    expect(m.byEntity.get(E1)!.review[0]).toMatch(/registry number 12345678/);
    expect(m.byEntity.get(E1)!.status.label).toBe("Review due");
    expect(m.byEntity.get(E2)!.review[0]).toMatch(/second approver/);
    // Dormant with no region: needs review, but keeps its own status word.
    expect(m.byEntity.get(E3)!.review[0]).toMatch(/no region/);
    expect(m.byEntity.get(E3)!.status.label).toBe("Dormant");
  });

  it("ignores expired approvals and resolved conflicts", () => {
    const m = buildModel(input({ approvals: [approval("a1", E1, { expires_at: iso(-1) })], conflicts: [conflict("c1", E1, { status: "RESOLVED_DISTINCT" })] }));
    expect(m.byEntity.get(E1)!.review).toEqual([]);
    expect(m.pendingApprovals).toEqual([]);
  });

  it("builds links from live hierarchy records, falling back to the parent field", () => {
    const m = buildModel(
      input({
        entities: [entity(E1), entity(E2), entity(E3, { parent_legal_entity_id: E1 })],
        hierarchies: [
          { hierarchy_id: "h1", tenant_id: T, parent_legal_entity_id: E1, child_legal_entity_id: E2, relationship_type: "OWNERSHIP", effective_from: iso(-30), effective_to: null, created_at: iso(-30), updated_at: iso(-30), created_by_principal_id: "p", updated_by_principal_id: "p" },
          { hierarchy_id: "h2", tenant_id: T, parent_legal_entity_id: E2, child_legal_entity_id: E3, relationship_type: "OWNERSHIP", effective_from: iso(-30), effective_to: iso(-1), created_at: iso(-30), updated_at: iso(-30), created_by_principal_id: "p", updated_by_principal_id: "p" },
        ],
      }),
    );
    expect(m.links).toEqual([
      { parent: E1, child: E2, type: "OWNERSHIP" },
      { parent: E1, child: E3, type: "OWNERSHIP" },
    ]);
    expect(m.byEntity.get(E3)!.parent?.key).toBe(keyOf("entity", E1));
  });

  it("orders change history newest first and marks open items", () => {
    const m = buildModel(
      input({
        approvals: [approval("a1", E1, { requested_at: iso(-1) }), approval("a2", T, { status: "APPROVED", decided_at: iso(-4), command_name: "InitiateTermination" })],
        conflicts: [conflict("c1", E2, { detected_at: iso(-2) })],
        lifecycle: [{ lifecycle_event_id: "l1", tenant_id: T, from_state: "ONBOARDING", to_state: "ACTIVE", command_name: "ActivateTenant", reason: "", actor_principal_id: "p", approved_by_principal_id: null, correlation_id: null, occurred_at: iso(-9) }],
      }),
    );
    expect(m.events.map((e) => e.key)).toEqual(["a:a1", "c:c1", "a:a2", "l:l1"]);
    expect(m.events.filter((e) => e.open).map((e) => e.key)).toEqual(["a:a1", "c:c1"]);
    expect(m.events.find((e) => e.key === "a:a2")!.subject?.key).toBe(keyOf("tenant", T));
    expect(m.events.find((e) => e.key === "l:l1")!.label).toBe("Tenant activated");
  });
});

describe("KPIs and filters", () => {
  it("counts distinct jurisdictions from primaries plus live assignments, and shows unread sources as null", () => {
    const i = input({
      assignments: new Map([
        [E1, [{ assignment_id: "x1", tenant_id: T, legal_entity_id: E1, jurisdiction_id: "j-us", assignment_type: "TAX_ONLY", effective_from: iso(-5), effective_to: null, source_basis: "", created_at: iso(-5), created_by_principal_id: "p" }]],
        [E2, [{ assignment_id: "x2", tenant_id: T, legal_entity_id: E2, jurisdiction_id: "j-fr", assignment_type: "FILING_ONLY", effective_from: iso(-5), effective_to: iso(-1), source_basis: "", created_at: iso(-5), created_by_principal_id: "p" }]],
      ]),
    });
    const k = kpisOf(i, buildModel(i), { tenant: true, entities: true });
    expect(k.jurisdictions).toBe(2); // j-gb + j-us; j-fr ended
    expect(k.jurisdictionsPartial).toBe(true); // E3 was not read
    expect(k.tenants).toBe(3);
    expect(kpisOf(i, buildModel(i), { tenant: false, entities: false })).toMatchObject({ tenants: null, entities: null, jurisdictions: null, flags: null });
  });

  it("filters entities by review, region and type", () => {
    const m = buildModel(input({ entities: [entity(E1), entity(E2, { entity_type: "BRANCH", data_residency_policy_id: P_US }), entity(E3, { data_residency_policy_id: P_NONE })] }));
    expect(entityRows(m, { status: "review" }).map((r) => r.id)).toEqual([E3]);
    expect(entityRows(m, { region: "none" }).map((r) => r.id)).toEqual([E3]);
    expect(entityRows(m, { region: "US" }).map((r) => r.id)).toEqual([E2]);
    expect(entityRows(m, { kind: "BRANCH" }).map((r) => r.id)).toEqual([E2]);
    expect(entityRows(m, { q: "le-e1" }).map((r) => r.id)).toEqual([E1]);
  });

  it("filters the tenants view to the tenant or a workspace environment", () => {
    const m = buildModel(input());
    expect(tenantRows(m, { kind: "TENANT" }).map((r) => r.kind)).toEqual(["tenant"]);
    expect(tenantRows(m, { kind: "SANDBOX" }).map((r) => r.id)).toEqual(["w1"]);
  });

  it("filters history to open items", () => {
    const m = buildModel(input({ approvals: [approval("a1", E1), approval("a2", E1, { status: "REJECTED" })] }));
    expect(eventRows(m, { status: "open" }).map((r) => r.key)).toEqual(["a:a1"]);
    expect(eventRows(m, { status: "done" }).map((r) => r.key)).toEqual(["a:a2"]);
  });
});

describe("panels", () => {
  it("puts the home region first and always shows the unpinned box", () => {
    const m = buildModel(input());
    const { boxes } = regionBoxes(m, 2);
    expect(boxes.map((b) => b.key)).toEqual(["UK", "none"]);
    expect(boxes[1].entities).toBe(1);
  });

  it("roots the tree at the entity with most descendants, else at the tenant", () => {
    const linked = buildModel(input({ entities: [entity(E1), entity(E2, { parent_legal_entity_id: E1 }), entity(E3, { parent_legal_entity_id: E1 })] }));
    const t = treeOf(linked)!;
    expect(t.root.key).toBe(keyOf("entity", E1));
    expect(t.children).toHaveLength(2);
    expect(t.linked).toBe(true);

    const flat = treeOf(buildModel(input()), 2)!;
    expect(flat.root.tenant).toBe(true);
    expect(flat.children).toHaveLength(2);
    expect(flat.more).toBe(1);
    expect(flat.linked).toBe(false);
  });

  it("lists attention items most urgent first", () => {
    const i = input({
      tenant: tenant({ lifecycle_state: "ONBOARDING" }),
      conflicts: [conflict("c1", E1)],
      approvals: [approval("late", E1, { expires_at: iso(5) }), approval("soon", E2, { expires_at: iso(0.5) })],
    });
    const items = attentionOf(i, buildModel(i));
    expect(items.map((a) => a.key)).toEqual(["c:c1", "a:soon", "a:late", `r:${E3}`, "t:activate"]);
    expect(items[1]).toMatchObject({ tag: "1 day", tone: "red" });
    expect(items[2]).toMatchObject({ tag: "5 days", tone: "amber" });
  });
});

describe("misc", () => {
  it("knows which records exist", () => {
    const m = buildModel(input());
    expect(hasRecord(m, { kind: "tenant", id: T })).toBe(true);
    expect(hasRecord(m, { kind: "entity", id: "nope" })).toBe(false);
    expect(hasRecord(m, { kind: "policy", id: P_NONE })).toBe(true);
  });

  it("neutralises spreadsheet formulas in the CSV", () => {
    expect(toCsv(["a", "b"], [["=SUM(1)", 'say "hi"']])).toBe('a,b\r\n\'=SUM(1),"say ""hi"""\r\n');
  });
});
