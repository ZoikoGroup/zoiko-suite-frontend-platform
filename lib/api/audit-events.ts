import { apiGet, apiPost, type ApiError, type Identity } from "./client";
import {
  parseEventDetail,
  parseEventListResponse,
  parseEventPage,
  parseEventsSummary,
  parseVerifyResponse,
  type AuditEventCounts,
  type AuditEventRow,
  type EventDetail,
  type EventsSummary,
} from "./audit-event-summary";

export interface AuditEvent {
  id: string;
  correlation_id: string;
  tenant_id: string;
  principal_id: string;
  principal_name: string;
  action: string;
  domain: "tax" | "legal" | "commercial-ops" | "finance" | "payroll" | "hr" | "compliance";
  resource: string;
  resource_id: string;
  status: "AUTHORIZED" | "ESCALATED" | "DENIED" | "COMMITTED";
  timestamp: string;
  hash_signature: string;
  previous_hash: string;
  ip_address: string;
  metadata: Record<string, string | number | boolean>;
  /**
   * What the service actually stores for a platform domain event (consumer.go
   * handleGenericDomainEvent): the event's type ("obligation.created"), the
   * service that emitted it, and its entity. Events of that kind carry no
   * domain, resource, principal_name or status, so readers must not rely on
   * those fields being present.
   */
  event_type?: string;
  source_service?: string;
  legal_entity_id?: string;
  sequence_number?: number;
}

export type AuditEventSummary = AuditEventCounts;

// There used to be a FALLBACK_AUDIT_EVENTS list here: six invented events with
// named principals and synthetic SHA-256 hashes, returned whenever the service
// could not be read, with a summary claiming the chain was verified and a
// throughput of 142/min. On success the summary still hardcoded
// hashChainVerified: true and 180/min. None of it came from a service. A failed
// read is now an error, and every figure in the summary is the service's own.

/**
 * Read one page of audit events from audit-event-store-svc.
 *
 * The service requires X-Principal-Id and X-Tenant-Id and checks
 * AUDIT_EVENT_READ, so the caller's session identity is mandatory.
 */
export async function getAuditEvents(
  identity: Identity,
  /** Page size, newest first; the service defaults to 50 and caps at 200. */
  options: { limit?: number } = {},
): Promise<
  { ok: true; data: AuditEvent[]; summary: AuditEventSummary } | { ok: false; error: string }
> {
  const res = await apiGet<unknown>("auditEventStore", "/v1/events", { identity, query: { limit: options.limit } });
  if (!res.ok) return { ok: false, error: res.error.message };

  const parsed = parseEventListResponse<AuditEvent>(res.data);
  if (!parsed.ok) return parsed;
  return { ok: true, data: parsed.events, summary: parsed.summary };
}

/**
 * Ask the service to verify the audit hash chain.
 *
 * Throws when no verdict could be obtained. It used to answer `verified: true`
 * when the service was unreachable, and to treat any response that did not say
 * `false` as intact, so an outage read as "no tampering detected".
 */
export async function verifyAuditChain(identity: Identity): Promise<{
  verified: boolean;
  timestamp: string;
  checkedEvents: number;
}> {
  const res = await apiPost<unknown>("auditEventStore", "/v1/events/verify", {}, { identity });
  if (!res.ok) throw new Error(res.error.message);

  const parsed = parseVerifyResponse(res.data);
  if (!parsed.ok) throw new Error(parsed.error);
  return { verified: parsed.verified, timestamp: parsed.timestamp, checkedEvents: parsed.checkedEvents };
}

// ─── Write: Ingest Audit Event ────────────────────────────────────────────────

export type IngestAuditEventInput = {
  event_type?: string;
  source_module?: string;
  actor?: string;
  action: string;
  resource: string;
  outcome?: string;
  details?: string;
};

/**
 * POST a new audit event to audit-event-store-svc.
 *
 * Used by the service-inputs manual test console to record that a test run
 * was executed, leaving a tamper-evident trace in the audit log chain.
 */
export async function ingestAuditEvent(
  body: IngestAuditEventInput,
): Promise<{ ok: boolean; eventId?: string; error?: string }> {
  const res = await apiPost<{ event_id?: string; id?: string }>(
    "auditEventStore",
    "/v1/events",
    body,
  );

  if (!res.ok) {
    return { ok: false, error: res.error.message };
  }

  return { ok: true, eventId: res.data.event_id ?? res.data.id };
}

// ─── The audit console: filtered reads, one event, and the summary ────────────

/** The filters GET /v1/events accepts. Every one is applied by the service, never by the console. */
export type AuditEventQuery = {
  /** Legal entity id. */
  entity?: string;
  /** Principal id of the actor. */
  actor?: string;
  /** Exact event type, e.g. "authorization.denied". */
  eventType?: string;
  /** Exact correlation id. */
  correlationId?: string;
  /** RFC 3339. */
  from?: string;
  /** RFC 3339. */
  to?: string;
  limit?: number;
  offset?: number;
};

/** An unreadable response in words a reader can act on: a denial is not an outage. */
export function explainAuditError(error: Pick<ApiError, "kind" | "status" | "message">): string {
  if (error.kind === "http" && error.status === 403) {
    return "You are not permitted to read the audit log. It needs the AUDIT_EVENT_READ permission, granted at platform scope.";
  }
  if (error.kind === "http" && error.status === 404) return "That event was not found for your tenant.";
  if (error.kind === "http" && error.status === 401) return "Your session is missing its tenant or principal — sign in again.";
  if (error.kind === "timeout" || error.kind === "unreachable") {
    return `${error.message} The audit event store may be down or its port unpublished.`;
  }
  return error.message;
}

/** One filtered, paged read of the audit log. */
export async function listAuditEvents(
  q: AuditEventQuery,
  identity: Identity,
): Promise<{ ok: true; events: AuditEventRow[]; total: number; hashChainValid: boolean } | { ok: false; error: ApiError }> {
  const res = await apiGet<unknown>("auditEventStore", "/v1/events", {
    identity,
    query: {
      entity: q.entity,
      actor: q.actor,
      event_type: q.eventType,
      correlation_id: q.correlationId,
      from: q.from,
      to: q.to,
      limit: q.limit,
      offset: q.offset,
    },
  });
  if (!res.ok) return { ok: false, error: res.error };
  const parsed = parseEventPage(res.data);
  if (!parsed.ok) return { ok: false, error: { kind: "malformed", message: parsed.error } };
  return parsed;
}

/** One event with the result of each integrity check behind it. */
export async function getAuditEvent(
  eventId: string,
  identity: Identity,
): Promise<{ ok: true; detail: EventDetail } | { ok: false; error: ApiError }> {
  const res = await apiGet<unknown>("auditEventStore", `/v1/events/${encodeURIComponent(eventId)}`, { identity });
  if (!res.ok) return { ok: false, error: res.error };
  const parsed = parseEventDetail(res.data);
  if (!parsed.ok) return { ok: false, error: { kind: "malformed", message: parsed.error } };
  return parsed;
}

/** Tenant-scoped aggregates over a stored_at window (the service defaults to the last 14 days). */
export async function getAuditSummary(
  q: { from?: string; to?: string; entity?: string },
  identity: Identity,
): Promise<{ ok: true; summary: EventsSummary } | { ok: false; error: ApiError }> {
  const res = await apiGet<unknown>("auditEventStore", "/v1/events/summary", {
    identity,
    query: { from: q.from, to: q.to, entity: q.entity },
  });
  if (!res.ok) return { ok: false, error: res.error };
  const parsed = parseEventsSummary(res.data);
  if (!parsed.ok) return { ok: false, error: { kind: "malformed", message: parsed.error } };
  return parsed;
}
