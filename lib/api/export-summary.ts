// Evidence exports (AUD-10) for the Audit Events console. Pure and import-free
// at runtime, so node tests load it directly.
//
// An export is requested by one person and must be approved by a different one
// before it can be built, sealed and delivered. The service enforces that
// (SELF_APPROVAL_FORBIDDEN, and a database CHECK); this module only decides what
// the console offers and says, and it refuses response shapes it does not know
// rather than turning them into an empty register.

export type ExportStatus = "REQUESTED" | "APPROVED" | "BUILDING" | "VALIDATING" | "SEALED" | "DELIVERED" | "REVOKED" | "FAILED";

export const EXPORT_STATUSES: ExportStatus[] = ["REQUESTED", "APPROVED", "BUILDING", "VALIDATING", "SEALED", "DELIVERED", "REVOKED", "FAILED"];

export type AuditExport = {
  export_id: string;
  tenant_id: string;
  legal_entity_id: string;
  archive_id: string;
  purpose: string;
  status: ExportStatus;
  version: number;
  requested_by_principal_id: string;
  approved_by_principal_id?: string;
  sealed_by_principal_id?: string;
  delivered_to_principal_id?: string;
  revoked_by_principal_id?: string;
  revocation_reason?: string;
  seal_digest?: string;
  failure_reason?: string;
  created_at: string;
  approved_at?: string;
  sealed_at?: string;
  delivered_at?: string;
  revoked_at?: string;
};

export type ArchiveRow = {
  archive_id: string;
  from_sequence: number;
  to_sequence: number;
  event_count: number;
  archive_digest: string;
  created_by_principal_id: string;
  created_at: string;
};

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string";
const optStr = (v: unknown): string | undefined => (str(v) && v !== "" ? v : undefined);
const SET = new Set<string>(EXPORT_STATUSES);

function toExport(v: unknown): AuditExport | null {
  if (!isObject(v)) return null;
  for (const k of ["export_id", "tenant_id", "legal_entity_id", "archive_id", "purpose", "requested_by_principal_id", "created_at"] as const) {
    if (!str(v[k])) return null;
  }
  if (!str(v.status) || !SET.has(v.status) || typeof v.version !== "number") return null;
  for (const k of [
    "approved_by_principal_id", "sealed_by_principal_id", "delivered_to_principal_id", "revoked_by_principal_id", "revocation_reason",
    "seal_digest", "failure_reason", "approved_at", "sealed_at", "delivered_at", "revoked_at",
  ] as const) {
    if (v[k] !== undefined && v[k] !== null && !str(v[k])) return null;
  }
  return {
    export_id: v.export_id as string,
    tenant_id: v.tenant_id as string,
    legal_entity_id: v.legal_entity_id as string,
    archive_id: v.archive_id as string,
    purpose: v.purpose as string,
    status: v.status as ExportStatus,
    version: v.version,
    requested_by_principal_id: v.requested_by_principal_id as string,
    approved_by_principal_id: optStr(v.approved_by_principal_id),
    sealed_by_principal_id: optStr(v.sealed_by_principal_id),
    delivered_to_principal_id: optStr(v.delivered_to_principal_id),
    revoked_by_principal_id: optStr(v.revoked_by_principal_id),
    revocation_reason: optStr(v.revocation_reason),
    seal_digest: optStr(v.seal_digest),
    failure_reason: optStr(v.failure_reason),
    created_at: v.created_at as string,
    approved_at: optStr(v.approved_at),
    sealed_at: optStr(v.sealed_at),
    delivered_at: optStr(v.delivered_at),
    revoked_at: optStr(v.revoked_at),
  };
}

export function parseExport(raw: unknown): Parsed<AuditExport> {
  const e = toExport(raw);
  return e ? { ok: true, value: e } : { ok: false, error: "reporting-orchestration-svc returned an export in an unexpected shape" };
}

/** The service wraps a list as {data, count, limit, offset}. */
export function parseExportList(raw: unknown): Parsed<AuditExport[]> {
  const bad = { ok: false as const, error: "reporting-orchestration-svc returned the export list in an unexpected shape" };
  if (!isObject(raw) || !Array.isArray(raw.data)) return bad;
  const rows: AuditExport[] = [];
  for (const item of raw.data) {
    const e = toExport(item);
    if (!e) return bad;
    rows.push(e);
  }
  return { ok: true, value: rows };
}

export function parseArchiveList(raw: unknown): Parsed<ArchiveRow[]> {
  const bad = { ok: false as const, error: "audit-event-store-svc returned the archive list in an unexpected shape" };
  if (!Array.isArray(raw)) return bad;
  const out: ArchiveRow[] = [];
  for (const a of raw) {
    if (!isObject(a)) return bad;
    for (const k of ["archive_id", "archive_digest", "created_by_principal_id", "created_at"] as const) if (!str(a[k])) return bad;
    for (const k of ["from_sequence", "to_sequence", "event_count"] as const) if (typeof a[k] !== "number") return bad;
    out.push({
      archive_id: a.archive_id as string,
      from_sequence: a.from_sequence as number,
      to_sequence: a.to_sequence as number,
      event_count: a.event_count as number,
      archive_digest: a.archive_digest as string,
      created_by_principal_id: a.created_by_principal_id as string,
      created_at: a.created_at as string,
    });
  }
  return { ok: true, value: out };
}

export type ExportSummary = {
  total: number;
  awaiting_approval: number;
  in_progress: number;
  sealed: number;
  delivered: number;
  revoked: number;
  failed: number;
};

/** Counts only the rows given; `awaiting_approval` is what needs a second person. */
export function summariseExports(rows: AuditExport[]): ExportSummary {
  const n = (...s: ExportStatus[]) => rows.filter((r) => s.includes(r.status)).length;
  return {
    total: rows.length,
    awaiting_approval: n("REQUESTED"),
    in_progress: n("APPROVED", "BUILDING", "VALIDATING"),
    sealed: n("SEALED"),
    delivered: n("DELIVERED"),
    revoked: n("REVOKED"),
    failed: n("FAILED"),
  };
}

export type ExportCommand = "approve" | "build" | "seal" | "deliver" | "revoke";

export type ExportStep = {
  /** The next lifecycle command, or null when nothing can move it forward. */
  next: ExportCommand | null;
  /** Whether this person may take it. False = a different person must. */
  allowed: boolean;
  /** Plain words for the state, including why it is waiting. */
  say: string;
  /** Revoke is open in these states, as a second option. */
  canRevoke: boolean;
};

/**
 * What can happen to this export next, for this person. Approval is the only
 * step with a people rule: the requester may not approve their own export.
 */
export function nextStep(e: AuditExport, me: string): ExportStep {
  const canRevoke = e.status === "SEALED" || e.status === "DELIVERED";
  switch (e.status) {
    case "REQUESTED":
      return e.requested_by_principal_id === me
        ? { next: "approve", allowed: false, canRevoke, say: "Waiting for a different person to approve. You requested it, so you cannot approve it." }
        : { next: "approve", allowed: true, canRevoke, say: "Waiting for approval. You did not request it, so you may approve it." };
    case "APPROVED":
      return { next: "build", allowed: true, canRevoke, say: "Approved. Build the package from the archive." };
    case "BUILDING":
      return { next: null, allowed: false, canRevoke, say: "The package is being built. If a build was interrupted, building again retries it." };
    case "VALIDATING":
      return { next: "seal", allowed: true, canRevoke, say: "Built and checked. Seal it to fix the package; it cannot change afterwards." };
    case "SEALED":
      return { next: "deliver", allowed: true, canRevoke, say: "Sealed. Deliver it to the person who asked for it." };
    case "DELIVERED":
      return { next: null, allowed: false, canRevoke, say: "Delivered. It can still be revoked, with a reason." };
    case "REVOKED":
      return { next: null, allowed: false, canRevoke, say: "Revoked. This is final." };
    case "FAILED":
      return { next: null, allowed: false, canRevoke, say: "The build failed, so nothing was sealed. Request a new export." };
  }
}

const LABELS: Record<ExportStatus, string> = {
  REQUESTED: "Awaiting approval",
  APPROVED: "Approved",
  BUILDING: "Building",
  VALIDATING: "Ready to seal",
  SEALED: "Sealed",
  DELIVERED: "Delivered",
  REVOKED: "Revoked",
  FAILED: "Failed",
};

export function exportStatusLabel(s: string): string {
  return LABELS[s as ExportStatus] ?? s.charAt(0) + s.slice(1).toLowerCase();
}

export function exportStatusTone(s: string): "success" | "warning" | "danger" | "neutral" | "info" {
  switch (s) {
    case "SEALED":
    case "DELIVERED":
      return "success";
    case "REQUESTED":
    case "APPROVED":
    case "BUILDING":
    case "VALIDATING":
      return "warning";
    case "FAILED":
    case "REVOKED":
      return "danger";
    default:
      return "neutral";
  }
}

export const COMMAND_LABEL: Record<ExportCommand, string> = {
  approve: "Approve",
  build: "Build package",
  seal: "Seal package",
  deliver: "Deliver",
  revoke: "Revoke",
};

/** An ETag for If-Match from the version on screen. */
export function ifMatchOf(version: number): string {
  return `"${version}"`;
}

/** Plain words for the export service's refusals; the code comes from the problem body. */
export function explainExportError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("self_approval_forbidden")) return "You requested this export, so a different person has to approve it. That is the control, not a fault.";
  if (m.includes("authorization_denied") || m.includes("403")) return "You do not hold permission for this export step.";
  if (m.includes("412") || m.includes("precondition")) return "Someone changed this export since you opened it. Reload to see where it stands now.";
  if (m.includes("409") || m.includes("invalid_state") || m.includes("conflict")) return "The export is no longer in the state this step needs. Reload to see where it stands now.";
  if (m.includes("424") || m.includes("archive")) return "The archive could not be read from the audit store, so nothing was sealed.";
  if (m.includes("503") || m.includes("unavailable")) return "A service this step depends on could not answer, so nothing was recorded. Try again shortly.";
  if (m.includes("unreachable") || m.includes("did not respond")) return "The export service could not be reached.";
  if (m.includes("unexpected shape")) return "The service answered in a form this console does not recognise, so nothing is shown rather than guessing.";
  return message;
}

// ── Redactions ───────────────────────────────────────────────────────────────
// Before a package is sealed, a person may record that a field or scope is held
// back from it, with a reason. Each decision is append-only and kept with the export.

export type Redaction = {
  decision_id: string;
  export_id: string;
  field_or_scope: string;
  reason: string;
  decided_by_principal_id: string;
  decided_at: string;
};

/** The states in which the service accepts a redaction: everything before the seal. */
export function canRedact(status: string): boolean {
  return status === "REQUESTED" || status === "APPROVED" || status === "VALIDATING";
}

function toRedaction(v: unknown): Redaction | null {
  if (!isObject(v)) return null;
  for (const k of ["decision_id", "export_id", "field_or_scope", "reason", "decided_by_principal_id", "decided_at"] as const) {
    if (!str(v[k])) return null;
  }
  return v as unknown as Redaction;
}

export function parseRedaction(raw: unknown): Parsed<Redaction> {
  const r = toRedaction(raw);
  return r ? { ok: true, value: r } : { ok: false, error: "reporting-orchestration-svc returned a redaction in an unexpected shape" };
}

/** {data, count}. A Go nil slice encodes as `data: null`, which means no redactions. */
export function parseRedactionList(raw: unknown): Parsed<Redaction[]> {
  const bad = { ok: false as const, error: "reporting-orchestration-svc returned the redaction log in an unexpected shape" };
  if (!isObject(raw) || !("data" in raw)) return bad;
  if (raw.data === null) return { ok: true, value: [] };
  if (!Array.isArray(raw.data)) return bad;
  const out: Redaction[] = [];
  for (const item of raw.data) {
    const r = toRedaction(item);
    if (!r) return bad;
    out.push(r);
  }
  return { ok: true, value: out };
}
