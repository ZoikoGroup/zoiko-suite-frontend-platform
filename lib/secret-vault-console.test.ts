import { describe, expect, it } from "vitest";
import { SECRET_CLASSES, explainSecretVaultError, type ApplicableSecretPolicyVersion, type SecretAuditEntry, type SecretLease, type SecretPolicyVersion, type SharedSecretException } from "@/lib/api/secret-vault";
import {
  DAY,
  attentionOf,
  auditCsv,
  auditRows,
  buildModel,
  chartOf,
  dayEnds,
  envOf,
  href,
  kpisOf,
  openException,
  periodOf,
  reasonOf,
  refOf,
  refusalGroups,
  requestRows,
  secretRows,
  tabCounts,
  versionRows,
  type Input,
} from "./secret-vault-console";

const NOW = Date.parse("2026-12-03T12:00:00Z");
const iso = (days: number) => new Date(NOW + days * DAY).toISOString();
const T = "11111111-1111-1111-1111-111111111111";

let n = 0;
function version(path: string, cls: string, o: Partial<ApplicableSecretPolicyVersion> = {}): ApplicableSecretPolicyVersion {
  n += 1;
  return {
    secret_policy_version_id: `v-${n}`,
    secret_policy_id: `aaaaaaaa-0000-0000-0000-${String(n).padStart(12, "0")}`,
    tenant_id: T,
    legal_entity_id: null,
    allowed_workload_ids: ["payments-svc"],
    max_lease_duration_seconds: 900,
    effective_from: iso(-30),
    effective_to: null,
    version_status: "ACTIVE",
    created_at: iso(-30),
    created_by_principal_id: "ops-admin",
    secret_class: cls,
    secret_path: path,
    ...o,
  };
}

function audit(type: string, path: string, at: string, o: Partial<SecretAuditEntry> = {}): SecretAuditEntry {
  n += 1;
  return {
    audit_log_id: `a-${n}`,
    event_type: type,
    secret_class: "INTEGRATION_TOKEN",
    secret_path: path,
    requested_by_principal_id: "payments-svc",
    acted_by_principal_id: "payments-svc",
    tenant_id: T,
    legal_entity_id: null,
    lease_id: null,
    secret_policy_version_id: null,
    request_id: null,
    outcome_detail: "",
    correlation_id: "c",
    recorded_at: at,
    ...o,
  };
}

function lease(path: string, o: Partial<SecretLease> = {}): SecretLease {
  n += 1;
  return {
    lease_id: `l-${n}`,
    request_id: `r-${n}`,
    secret_policy_version_id: "v",
    secret_class: "INTEGRATION_TOKEN",
    secret_path: path,
    requested_by_principal_id: "payments-svc",
    tenant_id: T,
    legal_entity_id: null,
    status: "GRANTED",
    granted_at: iso(0),
    expires_at: new Date(NOW + 600_000).toISOString(),
    revoked_at: null,
    correlation_id: "c",
    created_at: iso(0),
    ...o,
  };
}

function input(o: Partial<Input> = {}): Input {
  return { now: NOW, versions: [], leases: [], audit: [], rotations: [], exceptions: [], health: { state: "ready", latencyMs: 12 }, ...o };
}

describe("secret types", () => {
  // The register reads the vault one type at a time, so a type missing from
  // SECRET_CLASSES is a secret that never appears on the page.
  it("covers the types the vault's sign and use routes work with", () => {
    for (const cls of ["WEBHOOK_SIGNING", "PROVIDER_CREDENTIAL", "CALLBACK_SECRET"]) {
      expect(SECRET_CLASSES).toContain(cls);
    }
  });

  it("shows those secrets in the register with a plain-language type", () => {
    const m = buildModel(
      input({
        versions: [
          version("notify/prod/webhook", "WEBHOOK_SIGNING"),
          version("billing/prod/provider", "PROVIDER_CREDENTIAL"),
          version("billing/prod/callback", "CALLBACK_SECRET"),
        ],
      }),
    );
    expect(m.byPath.get("notify/prod/webhook")!.type).toBe("Webhook signing key");
    expect(m.byPath.get("billing/prod/provider")!.type).toBe("Provider credential");
    expect(m.byPath.get("billing/prod/callback")!.type).toBe("Callback secret");
    expect(m.byPath.get("notify/prod/webhook")!.targetDays).toBe(90); // the default target
  });
});

describe("rotation status", () => {
  it("counts from the last rotation, else from when the rule took effect", () => {
    const rotated = version("payments/prod/api", "INTEGRATION_TOKEN", { effective_from: iso(-200) });
    const never = version("hr/prod/token", "INTEGRATION_TOKEN", { effective_from: iso(-100) });
    const m = buildModel(
      input({
        versions: [rotated, never],
        rotations: [audit("ROTATED", "payments/prod/api", iso(-10)), audit("ROTATED", "payments/prod/api", iso(-50))],
      }),
    );
    const a = m.byPath.get("payments/prod/api")!;
    expect(a.lastRotated).toBe(iso(-10));
    expect(a.nextDue).toBe(iso(80)); // 90-day target from the newest rotation
    expect(a.status).toBe("healthy");
    const b = m.byPath.get("hr/prod/token")!;
    expect(b.lastRotated).toBeNull();
    expect(b.status).toBe("overdue"); // 100 days since the rule took effect > 90
    expect(b.daysToDue).toBe(-10);
  });

  it("marks due soon inside 14 days and uses the longer target for keys", () => {
    const due = version("finance/prod/db", "DATABASE_CREDENTIAL", { effective_from: iso(-80) });
    const key = version("legal/prod/doc-key", "ENCRYPTION_MATERIAL_REFERENCE", { effective_from: iso(-300) });
    const m = buildModel(input({ versions: [due, key] }));
    expect(m.byPath.get("finance/prod/db")!.status).toBe("due");
    expect(m.byPath.get("legal/prod/doc-key")!.status).toBe("healthy"); // 365-day target
    expect(m.byPath.get("legal/prod/doc-key")!.targetDays).toBe(365);
  });

  // 28 Dec 2026: the vault's own schedule, when the rule has one, beats the console's target.
  it("uses the vault's rotation schedule when the rule has one", () => {
    const sched = version("billing/prod/webhook", "WEBHOOK_SIGNING", { effective_from: iso(-400), rotation_interval_seconds: 30 * 86_400, next_rotation_at: iso(5) });
    const late = version("billing/prod/old", "WEBHOOK_SIGNING", { rotation_interval_seconds: 7 * 86_400, next_rotation_at: iso(-2) });
    const plain = version("billing/prod/plain", "WEBHOOK_SIGNING", { effective_from: iso(-10) });
    const m = buildModel(input({ versions: [sched, late, plain] }));
    const a = m.byPath.get("billing/prod/webhook")!;
    expect(a.scheduled).toBe(true);
    expect(a.targetDays).toBe(30);
    expect(a.nextDue).toBe(iso(5));
    expect(a.status).toBe("due"); // 5 days out, inside 14 — not overdue from its 400-day-old rule
    expect(m.byPath.get("billing/prod/old")!.status).toBe("overdue");
    expect(m.byPath.get("billing/prod/plain")!.scheduled).toBe(false);
  });

  it("gives each secret its own break-glass windows and finds the open one", () => {
    const ex = (path: string, status: string, expires: string, created: string): SharedSecretException => ({
      exception_id: `${path}-${status}-${created}`,
      secret_path: path,
      reason: "incident",
      evidence_reference: "INC-1",
      approved_by_principal_id: "ops-a",
      tenant_id: T,
      expires_at: expires,
      status,
      created_at: created,
      revoked_at: null,
      revoked_by: null,
      record_version: 1,
    });
    const v = version("payments/prod/key", "PRIVATE_KEY");
    const m = buildModel(
      input({
        versions: [v],
        exceptions: [ex("payments/prod/key", "REVOKED", iso(1), iso(-3)), ex("payments/prod/key", "ACTIVE", iso(1), iso(-1)), ex("other/prod/x", "ACTIVE", iso(1), iso(-1))],
      }),
    );
    const s = m.byPath.get("payments/prod/key")!;
    expect(s.exceptions!.map((e) => e.status)).toEqual(["ACTIVE", "REVOKED"]);
    expect(openException(s.exceptions, NOW)!.status).toBe("ACTIVE");
    expect(openException([ex("p", "ACTIVE", iso(-1), iso(-2))], NOW)).toBeNull(); // expired
    expect(buildModel(input({ versions: [v], exceptions: null })).secrets[0].exceptions).toBeNull();
  });

  it("calls a secret with an empty allow list locked, whatever its rotation", () => {
    const m = buildModel(input({ versions: [version("platform/prod/legacy", "API_SIGNING_SECRET", { allowed_workload_ids: [], effective_from: iso(-400) })] }));
    expect(m.secrets[0].status).toBe("locked");
  });

  it("keeps the most specific rule when a path appears twice", () => {
    const tenant = version("payments/prod/api", "INTEGRATION_TOKEN", { allowed_workload_ids: ["a", "b"] });
    const global = version("payments/prod/api", "INTEGRATION_TOKEN", { tenant_id: null, allowed_workload_ids: [] });
    const m = buildModel(input({ versions: [tenant, global] }));
    expect(m.secrets).toHaveLength(1);
    expect(m.secrets[0].scope).toBe("tenant");
    expect(m.secrets[0].workloads).toEqual(["a", "b"]);
  });

  it("orders overdue first, then due soon, healthy, locked", () => {
    const m = buildModel(
      input({
        versions: [
          version("z/healthy", "INTEGRATION_TOKEN", { effective_from: iso(-1) }),
          version("y/locked", "INTEGRATION_TOKEN", { allowed_workload_ids: [] }),
          version("x/due", "INTEGRATION_TOKEN", { effective_from: iso(-80) }),
          version("w/overdue", "INTEGRATION_TOKEN", { effective_from: iso(-120) }),
        ],
      }),
    );
    expect(m.secrets.map((s) => s.status)).toEqual(["overdue", "due", "healthy", "locked"]);
  });
});

describe("environment and references", () => {
  it("reads the environment from the path words", () => {
    expect(envOf("payments/prod/processor-credential")).toBe("production");
    expect(envOf("access/stage/integration")).toBe("staging");
    expect(envOf("tax/dev/sandbox")).toBe("development");
    expect(envOf("productivity/tool")).toBeNull(); // "productivity" is not "prod"
  });

  it("gives every secret a short stable reference", () => {
    expect(refOf("ab12cd34-0000-0000-0000-000000000000")).toBe("SEC-AB12CD");
  });
});

describe("register views", () => {
  const m = buildModel(
    input({
      versions: [
        version("payments/prod/api", "INTEGRATION_TOKEN", { effective_from: iso(-120) }),
        version("hr/dev/token", "DATABASE_CREDENTIAL", { effective_from: iso(-1), allowed_workload_ids: ["payroll-svc"] }),
        version("legal/prod/key", "PRIVATE_KEY", { allowed_workload_ids: [], tenant_id: null }),
      ],
      audit: [audit("GRANTED", "payments/prod/api", iso(-1)), audit("DENIED", "hr/dev/token", iso(-2), { requested_by_principal_id: "intruder-svc" }), audit("REQUESTED", "x", iso(-2))],
    }),
  );

  it("counts each tab from the same rows the tab lists", () => {
    const counts = tabCounts(m);
    expect(counts).toEqual({ all: 3, overdue: 1, due: 0, locked: 1, emergency: 0, healthy: 1, requests: 2, audit: 3 });
    expect(secretRows(m, { tab: "overdue" })).toHaveLength(counts.overdue);
    expect(secretRows(m, { tab: "locked" })).toHaveLength(counts.locked);
  });

  it("filters by search, environment, type and scope", () => {
    expect(secretRows(m, { q: "PAYROLL" }).map((s) => s.path)).toEqual(["hr/dev/token"]);
    expect(secretRows(m, { env: "production" })).toHaveLength(2);
    expect(secretRows(m, { type: "PRIVATE_KEY" })).toHaveLength(1);
    expect(secretRows(m, { scope: "global" }).map((s) => s.path)).toEqual(["legal/prod/key"]);
  });

  it("lists decided requests only, newest first, filterable by outcome", () => {
    expect(m.requests.map((r) => r.outcome)).toEqual(["granted", "refused"]);
    expect(requestRows(m, { outcome: "refused" }).map((r) => r.who)).toEqual(["intruder-svc"]);
    expect(m.requests[0].secretId).toBe(m.byPath.get("payments/prod/api")!.id);
  });

  it("drops default values from links", () => {
    expect(href({}, { tab: "all", rows: "10", page: "1", pane: "details" })).toBe("/admin/secrets");
    expect(href({ tab: "overdue" }, { id: "x" })).toBe("/admin/secrets?tab=overdue&id=x");
  });
});

describe("KPIs, chart and panels", () => {
  it("shows dashes, never zero, when the vault could not be read", () => {
    const i = input({ versions: null, audit: null, leases: null });
    const k = kpisOf(i, buildModel(i));
    expect(k.managed).toBeNull();
    expect(k.overdue).toBeNull();
    expect(k.compliance).toBeNull();
    expect(k.requests).toBeNull();
    expect(chartOf(i)).toBeNull();
  });

  it("computes compliance over unlocked secrets and live leases by expiry", () => {
    const i = input({
      versions: [
        version("a/prod/x", "INTEGRATION_TOKEN", { effective_from: iso(-120) }),
        version("b/prod/y", "INTEGRATION_TOKEN", { effective_from: iso(-5) }),
        version("c/prod/z", "INTEGRATION_TOKEN", { effective_from: iso(-5) }),
        version("d/prod/w", "INTEGRATION_TOKEN", { allowed_workload_ids: [] }),
      ],
      leases: [lease("b/prod/y"), lease("b/prod/y", { expires_at: iso(-1) }), lease("c/prod/z", { status: "REVOKED" })],
    });
    const m = buildModel(i);
    const k = kpisOf(i, m);
    expect(k.tracked).toBe(3);
    expect(k.overdue).toBe(1);
    expect(k.compliance).toBe(66.7);
    expect(k.liveLeases).toBe(1);
    expect(m.byPath.get("b/prod/y")!.liveLeases).toHaveLength(1);
    expect(k.spark.managed).toHaveLength(30);
    expect(k.spark.managed.at(-1)).toBe(4);
  });

  it("rebuilds overdue history: a secret rotated 3 days ago was overdue before that", () => {
    const i = input({
      versions: [version("a/prod/x", "INTEGRATION_TOKEN", { effective_from: iso(-200) })],
      rotations: [audit("ROTATED", "a/prod/x", iso(-3))],
    });
    const k = kpisOf(i, buildModel(i));
    expect(k.overdue).toBe(0);
    expect(k.spark.overdue.at(-1)).toBe(0);
    expect(k.spark.overdue[0]).toBe(1);
  });

  it("charts rotations and refusals per UTC day for 14 days", () => {
    const i = input({ audit: [audit("ROTATED", "a", iso(0)), audit("DENIED", "a", iso(0)), audit("DENIED", "a", iso(-1)), audit("GRANTED", "a", iso(0))] });
    const days = chartOf(i)!;
    expect(days).toHaveLength(14);
    expect(days.at(-1)).toEqual({ day: "2026-12-03", rotations: 1, refused: 1 });
    expect(days.at(-2)).toEqual({ day: "2026-12-02", rotations: 0, refused: 1 });
  });

  it("day ends are consecutive and end at now", () => {
    const ends = dayEnds(NOW, 3);
    expect(ends[2]).toBe(NOW);
    expect(new Date(ends[1]).toISOString()).toBe("2026-12-02T23:59:59.999Z");
    expect(new Date(ends[0]).toISOString()).toBe("2026-12-01T23:59:59.999Z");
  });

  it("lists what needs attention: open emergency windows, overdue (production first), due soon, then locked", () => {
    const open: SharedSecretException = {
      exception_id: "e",
      secret_path: "a/dev/old",
      reason: "incident",
      evidence_reference: "INC-1",
      approved_by_principal_id: "x",
      tenant_id: T,
      expires_at: iso(1),
      status: "ACTIVE",
      created_at: iso(0),
      revoked_at: null,
      revoked_by: null,
    };
    const i = input({
      versions: [
        version("a/dev/old", "INTEGRATION_TOKEN", { effective_from: iso(-200) }),
        version("a/prod/late", "INTEGRATION_TOKEN", { effective_from: iso(-100) }),
        version("a/dev/soon", "INTEGRATION_TOKEN", { effective_from: iso(-80) }),
        version("a/dev/locked", "INTEGRATION_TOKEN", { allowed_workload_ids: [] }),
        version("a/dev/fine", "INTEGRATION_TOKEN"),
      ],
      exceptions: [open, { ...open, exception_id: "closed", status: "REVOKED" }, { ...open, exception_id: "expired", expires_at: iso(-1) }],
    });
    const att = attentionOf(i, buildModel(i));
    expect(att.items.map((x) => [x.kind, x.secret.path])).toEqual([
      ["emergency", "a/dev/old"],
      ["overdue", "a/prod/late"],
      ["overdue", "a/dev/old"],
      ["due", "a/dev/soon"],
      ["locked", "a/dev/locked"],
    ]);
    expect(att.items[0].exception?.exception_id).toBe("e");
    expect(att.counts).toEqual({ emergency: 1, overdue: 2, due: 1, locked: 1 });
    // Each count equals the register tab it opens.
    const m = buildModel(i);
    const tabs = tabCounts(m);
    for (const k of ["emergency", "overdue", "due", "locked"] as const) expect(att.counts[k], k).toBe(tabs[k]);
    expect(secretRows(m, { tab: "emergency" }).map((x) => x.path)).toEqual(["a/dev/old"]);
  });

  it("leaves emergency windows out, and counts them as unknown, when the register is not visible", () => {
    const i = input({ versions: [version("a/dev/locked", "INTEGRATION_TOKEN", { allowed_workload_ids: [] })], exceptions: null });
    const att = attentionOf(i, buildModel(i));
    expect(att.counts.emergency).toBeNull();
    expect(att.items.map((x) => x.kind)).toEqual(["locked"]);
  });

  it("groups refused requests by caller and secret, newest first, with the newest reason in plain words", () => {
    const m = buildModel(
      input({
        versions: [version("a/prod/x", "INTEGRATION_TOKEN")],
        audit: [
          audit("DENIED", "a/prod/x", iso(-3), { requested_by_principal_id: "billing-svc", outcome_detail: "no applicable secret policy for this path/scope" }),
          audit("DENIED", "a/prod/x", iso(-1), { requested_by_principal_id: "billing-svc", outcome_detail: "requesting principal not in allowed_workload_ids" }),
          audit("DENIED", "b/dev/y", iso(0), { requested_by_principal_id: "probe", outcome_detail: "something new" }),
          audit("GRANTED", "a/prod/x", iso(0), { requested_by_principal_id: "billing-svc" }),
        ],
      }),
    );
    const g = refusalGroups(m);
    expect(g.map((x) => [x.who, x.path, x.count, x.reason])).toEqual([
      ["probe", "b/dev/y", 1, "something new"],
      ["billing-svc", "a/prod/x", 2, "Not on the allow list"],
    ]);
    expect(g[1].lastAt).toBe(iso(-1));
    expect(g[1].secretId).toBe(m.byPath.get("a/prod/x")?.id);
    expect(g[0].secretId).toBeNull();
  });

  it("puts the vault's refusal details in plain words", () => {
    expect(reasonOf("requesting principal not in allowed_workload_ids")).toBe("Not on the allow list");
    expect(reasonOf("no applicable secret policy for this path/scope")).toBe("No access rule for this path");
    expect(reasonOf("secret class is not a signing class")).toBe("This kind of secret cannot sign");
    expect(reasonOf("secret class may not be returned by the use operation")).toBe("This kind of secret is never handed out");
    expect(reasonOf("requested_by_principal_id does not match the gateway-verified envelope")).toBe("Caller identity did not match");
    expect(reasonOf("  ")).toBe("No reason given");
  });
});

describe("audit report", () => {
  it("quotes fields and neutralises spreadsheet formulas", () => {
    const csv = auditCsv([audit("DENIED", "a/b", "2026-12-03T00:00:00Z", { outcome_detail: '=HYPERLINK("x"), denied' })]);
    const [head, row] = csv.trim().split("\n");
    expect(head.split(",")[0]).toBe("recorded_at");
    expect(row).toContain(`"'=HYPERLINK(""x""), denied"`);
  });
});

describe("moved from the tools page", () => {
  const leaseA = lease("payments/prod/api", { lease_id: "lease-find-me", status: "REVOKED", granted_at: iso(-2), revoked_at: iso(-2) });
  const m = buildModel(
    input({
      versions: [
        version("payments/prod/api", "INTEGRATION_TOKEN", { rotation_interval_seconds: 30 * 86_400, next_rotation_at: iso(20) }),
        version("legal/prod/key", "PRIVATE_KEY", { tenant_id: null }),
        version("hr/prod/entity-key", "PRIVATE_KEY", { legal_entity_id: "ent-1" }),
      ],
      leases: [
        leaseA,
        ...[3, 4, 5, 6, 7, 8].map((d) => lease("payments/prod/api", { status: "EXPIRED", granted_at: iso(-d), expires_at: iso(-d) })),
        lease("payments/prod/api"),
      ],
      audit: [
        audit("GRANTED", "payments/prod/api", iso(-2), { lease_id: "lease-find-me" }),
        audit("REVOKED", "payments/prod/api", iso(-2), { lease_id: "lease-find-me", acted_by_principal_id: "ops-admin" }),
        audit("ROTATED", "legal/prod/key", iso(-10), { secret_class: "PRIVATE_KEY" }),
        audit("DENIED", "hr/prod/entity-key", iso(-20), { requested_by_principal_id: "intruder-svc", secret_class: "PRIVATE_KEY" }),
        audit("USED", "payments/prod/api", iso(-1)),
      ],
    }),
  );
  const pay = m.byPath.get("payments/prod/api")!;

  it("keeps each rule's scope and rotation schedule, for changing who can use it", () => {
    expect(pay.tenantId).toBe(T);
    expect(pay.rotationSeconds).toBe(30 * 86_400);
    expect(m.byPath.get("legal/prod/key")!.tenantId).toBeNull();
    expect(m.byPath.get("hr/prod/entity-key")!.legalEntityId).toBe("ent-1");
    expect(m.byPath.get("legal/prod/key")!.rotationSeconds).toBeNull();
  });

  it("keeps the 5 newest ended leases of a secret, apart from its live ones", () => {
    expect(pay.liveLeases).toHaveLength(1);
    expect(pay.recentLeases.map((l) => l.lease_id)).toEqual(["lease-find-me", ...pay.recentLeases.slice(1).map((l) => l.lease_id)]);
    expect(pay.recentLeases).toHaveLength(5);
    expect(pay.recentLeases.every((l) => l.status !== "GRANTED")).toBe(true);
  });

  it("finds a lease by its id in the requests and the audit log", () => {
    expect(requestRows(m, { q: "lease-find-me" })).toHaveLength(1);
    expect(auditRows(m.events, { q: "LEASE-FIND-ME" }, NOW).map((r) => r.type)).toEqual(["GRANTED", "REVOKED"]);
  });

  it("lists every event type in the audit log, newest first, in plain words", () => {
    expect(m.events.map((e) => e.type)).toEqual(["USED", "GRANTED", "REVOKED", "ROTATED", "DENIED"]);
    expect(m.events.find((e) => e.type === "DENIED")!.label).toBe("Refused");
    expect(m.events.find((e) => e.type === "REVOKED")!.label).toBe("Lease ended");
    expect(m.events[0].secretId).toBe(pay.id);
  });

  it("filters the audit log by event, period and actor", () => {
    expect(auditRows(m.events, { ev: "ROTATED" }, NOW)).toHaveLength(1);
    expect(auditRows(m.events, { days: "7" }, NOW)).toHaveLength(3);
    expect(auditRows(m.events, { q: "ops-admin" }, NOW).map((r) => r.type)).toEqual(["REVOKED"]);
    expect(auditRows(m.events, { type: "PRIVATE_KEY", env: "production" }, NOW)).toHaveLength(2);
  });

  it("reads the period from the URL, 30 days unless 7 or 90 is asked for", () => {
    expect(periodOf({})).toBe(30);
    expect(periodOf({ days: "90" })).toBe(90);
    expect(periodOf({ days: "7" })).toBe(7);
    expect(periodOf({ days: "365" })).toBe(30);
  });

  it("counts the audit tab from the rows it lists by default", () => {
    expect(tabCounts(m).audit).toBe(auditRows(m.events, { tab: "audit" }, NOW).length);
  });

  it("names each rule version in plain words, newest first", () => {
    const base = { secret_policy_id: "p", tenant_id: T, legal_entity_id: null, effective_to: null, created_by_principal_id: "ops-admin", max_lease_duration_seconds: 900 };
    const rows = versionRows([
      { ...base, secret_policy_version_id: "v1", allowed_workload_ids: [], effective_from: iso(-30), created_at: iso(-30), version_status: "SUPERSEDED" },
      { ...base, secret_policy_version_id: "v2", allowed_workload_ids: ["a-svc", "b-svc"], effective_from: iso(-1), created_at: iso(-1), version_status: "ACTIVE" },
      { ...base, secret_policy_version_id: "v0", allowed_workload_ids: ["a-svc"], effective_from: iso(-40), created_at: iso(-40), version_status: "DRAFT" },
    ] as SecretPolicyVersion[]);
    expect(rows.map((r) => [r.id, r.status, r.workloads.length])).toEqual([
      ["v2", "Active", 2],
      ["v1", "Replaced", 0],
      ["v0", "Draft", 1],
    ]);
  });
});

describe("explainSecretVaultError", () => {
  it("says a rotate of a secret with no value needs a value first, not that the database is down", () => {
    const m = explainSecretVaultError("409 secret_material_not_found: store a value for this path before rotating it");
    expect(m).toContain("no stored value");
    expect(m).toContain("Store a value");
    expect(m).not.toMatch(/database/i);
  });
  it("names a vault backend failure as the backend, for any operation", () => {
    expect(explainSecretVaultError("503 vault_backend_unavailable")).toContain("vault backend could not be reached");
  });
});
