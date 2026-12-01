// Evidence manifests and workflow history for the Evidence & Audit console.
// Pure and import-free at runtime, so node tests load it directly.
//
// Parsers refuse an unknown shape: "no manifests" is a claim the service must
// make, never a fallback for a body this code could not read.

export type ManifestStatus = "PENDING" | "GENERATED" | "FAILED";

export type ManifestRow = {
  manifest_id: string;
  tenant_id: string;
  legal_entity_id: string;
  scenario_type: string;
  requested_by: string;
  status: ManifestStatus;
  checksum_sha256?: string;
  failure_reason?: string;
  requested_at: string;
  generated_at?: string;
};

export type ManifestRecord = {
  manifest_record_id: string;
  manifest_id: string;
  source_type: string;
  source_record_id: string;
  /** Decoded from the base64 the service sends; null when it is not JSON. */
  snapshot: unknown;
  fetched_at: string;
};

export type VerifyResult = {
  manifest_id: string;
  status: string;
  checksum_sha256: string;
  computed_checksum: string;
  valid: boolean;
  record_count: number;
  verified_at: string;
};

export type WorkflowEvent = {
  event_id: string;
  workflow_instance_id: string;
  event_type: string;
  correlation_id: string;
  legal_entity_id: string;
  payload: unknown;
  recorded_at: string;
};

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string";
const STATUSES = new Set(["PENDING", "GENERATED", "FAILED"]);

function bad(what: string, service = "evidence-manifest-svc"): { ok: false; error: string } {
  return { ok: false, error: `${service} returned ${what} in an unexpected shape` };
}

function toManifest(v: unknown): ManifestRow | null {
  if (!isObject(v)) return null;
  for (const k of ["manifest_id", "tenant_id", "legal_entity_id", "scenario_type", "requested_by", "requested_at"] as const) {
    if (!str(v[k])) return null;
  }
  if (!str(v.status) || !STATUSES.has(v.status)) return null;
  for (const k of ["checksum_sha256", "failure_reason", "generated_at"] as const) {
    if (v[k] !== undefined && v[k] !== null && !str(v[k])) return null;
  }
  return {
    manifest_id: v.manifest_id as string,
    tenant_id: v.tenant_id as string,
    legal_entity_id: v.legal_entity_id as string,
    scenario_type: v.scenario_type as string,
    requested_by: v.requested_by as string,
    status: v.status as ManifestStatus,
    checksum_sha256: (v.checksum_sha256 as string | null | undefined) ?? undefined,
    failure_reason: (v.failure_reason as string | null | undefined) ?? undefined,
    requested_at: v.requested_at as string,
    generated_at: (v.generated_at as string | null | undefined) ?? undefined,
  };
}

export function parseManifest(raw: unknown): Parsed<ManifestRow> {
  const m = toManifest(raw);
  return m ? { ok: true, value: m } : bad("a manifest");
}

export function parseManifestList(raw: unknown): Parsed<ManifestRow[]> {
  if (!Array.isArray(raw)) return bad("the manifest list");
  const rows: ManifestRow[] = [];
  for (const item of raw) {
    const m = toManifest(item);
    if (!m) return bad("the manifest list");
    rows.push(m);
  }
  return { ok: true, value: rows };
}

/** The service stores a snapshot as bytes, so JSON carries it as base64. */
export function decodeSnapshot(raw: unknown): unknown {
  if (!str(raw) || raw === "") return null;
  try {
    const text = typeof atob === "function" ? atob(raw) : Buffer.from(raw, "base64").toString("binary");
    const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

export function parseManifestRecords(raw: unknown): Parsed<ManifestRecord[]> {
  // A Go nil slice encodes as JSON null, and the records route sends it as is for
  // a manifest sealed with no records. That is an empty list, not an unknown shape.
  if (raw === null) return { ok: true, value: [] };
  if (!Array.isArray(raw)) return bad("the manifest records");
  const out: ManifestRecord[] = [];
  for (const r of raw) {
    if (!isObject(r)) return bad("the manifest records");
    for (const k of ["manifest_record_id", "manifest_id", "source_type", "source_record_id", "fetched_at"] as const) {
      if (!str(r[k])) return bad("the manifest records");
    }
    out.push({
      manifest_record_id: r.manifest_record_id as string,
      manifest_id: r.manifest_id as string,
      source_type: r.source_type as string,
      source_record_id: r.source_record_id as string,
      snapshot: decodeSnapshot(r.record_snapshot),
      fetched_at: r.fetched_at as string,
    });
  }
  return { ok: true, value: out };
}

export function parseVerify(raw: unknown): Parsed<VerifyResult> {
  if (!isObject(raw)) return bad("a verification");
  for (const k of ["manifest_id", "status", "checksum_sha256", "computed_checksum", "verified_at"] as const) {
    if (!str(raw[k])) return bad("a verification");
  }
  if (typeof raw.valid !== "boolean" || typeof raw.record_count !== "number") return bad("a verification");
  return { ok: true, value: raw as unknown as VerifyResult };
}

export function parseWorkflowEvents(raw: unknown): Parsed<WorkflowEvent[]> {
  const svc = "workflow-history-svc";
  if (!Array.isArray(raw)) return bad("the workflow history", svc);
  const out: WorkflowEvent[] = [];
  for (const e of raw) {
    if (!isObject(e)) return bad("the workflow history", svc);
    for (const k of ["event_id", "workflow_instance_id", "event_type", "legal_entity_id", "recorded_at"] as const) {
      if (!str(e[k])) return bad("the workflow history", svc);
    }
    out.push({
      event_id: e.event_id as string,
      workflow_instance_id: e.workflow_instance_id as string,
      event_type: e.event_type as string,
      correlation_id: str(e.correlation_id) ? e.correlation_id : "",
      legal_entity_id: e.legal_entity_id as string,
      payload: e.payload ?? null,
      recorded_at: e.recorded_at as string,
    });
  }
  return { ok: true, value: out };
}

export type ManifestSummary = {
  total: number;
  generated: number;
  failed: number;
  pending: number;
  by_scenario: { key: string; count: number }[];
  last_generated_at?: string;
};

/** Counts only what the rows say. `rows` is what the service returned, not necessarily everything. */
export function summariseManifests(rows: ManifestRow[]): ManifestSummary {
  const by = new Map<string, number>();
  let last: string | undefined;
  for (const r of rows) {
    by.set(r.scenario_type, (by.get(r.scenario_type) ?? 0) + 1);
    if (r.generated_at && (!last || r.generated_at > last)) last = r.generated_at;
  }
  const count = (s: ManifestStatus) => rows.filter((r) => r.status === s).length;
  return {
    total: rows.length,
    generated: count("GENERATED"),
    failed: count("FAILED"),
    pending: count("PENDING"),
    by_scenario: [...by.entries()].map(([key, n]) => ({ key, count: n })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key)),
    last_generated_at: last,
  };
}

const SCENARIOS: Record<string, string> = {
  AUDIT: "Audit",
  REGULATOR: "Regulator",
  LEGAL_DISCOVERY: "Legal discovery",
  COMPLIANCE_REVIEW: "Compliance review",
};

export const SCENARIO_CODES = Object.keys(SCENARIOS);

export function scenarioLabel(code: string): string {
  return SCENARIOS[code] ?? humanise(code);
}

const SOURCES: Record<string, string> = {
  GOVERNANCE_DECISION: "Governance decision",
  ACCESS_DECISION: "Access decision",
  WORKFLOW_INSTANCE: "Workflow instance",
  WORKFLOW_HISTORY: "Workflow history",
};

export function sourceLabel(code: string): string {
  return SOURCES[code] ?? humanise(code);
}

export function manifestStatusLabel(status: string): string {
  return humanise(status);
}

/** "WORKFLOW_STEP_DONE" -> "Workflow step done". */
export function humanise(code: string): string {
  const s = code.toLowerCase().replace(/[._]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Records grouped by where they came from, for the inspector. */
export function countBySource(records: ManifestRecord[]): { key: string; count: number }[] {
  const by = new Map<string, number>();
  for (const r of records) by.set(r.source_type, (by.get(r.source_type) ?? 0) + 1);
  return [...by.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}
