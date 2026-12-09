// Pure response handling for audit-event-store-svc, kept free of imports so
// tests/audit-event-summary.test.mjs can load it with node --test directly.
//
// Contracts, from services/audit-event-store-svc/internal (zoiko-suite-backend):
//   GET  /v1/events        -> { events: AuditEventRecord[], total, hash_chain_valid }
//   POST /v1/events/verify -> { verified, checkedEvents, checked_events, timestamp }

export type AuditEventCounts = {
  /** The service's `total` for the query, which can exceed the page returned. */
  totalEvents: number;
  /** Events actually returned in this page; the per-status counts cover these only. */
  returnedEvents: number;
  /** The service's hash_chain_valid. It verifies the returned page, not the whole log. */
  hashChainVerified: boolean;
  authorizedCount: number;
  escalatedCount: number;
  deniedCount: number;
};

export type ParsedEventList<E> =
  | { ok: true; events: E[]; summary: AuditEventCounts }
  | { ok: false; error: string };

/**
 * Read a GET /v1/events body. Anything that is not the documented shape is an
 * error, never an empty log and never a verified chain.
 */
export function parseEventListResponse<E extends { status?: string }>(raw: unknown): ParsedEventList<E> {
  const body = raw as { events?: unknown; total?: unknown; hash_chain_valid?: unknown } | null;
  if (!body || typeof body !== "object" || !Array.isArray(body.events)) {
    return { ok: false, error: "audit-event-store-svc returned an event list in an unexpected shape" };
  }
  if (typeof body.hash_chain_valid !== "boolean") {
    return { ok: false, error: "audit-event-store-svc did not report hash_chain_valid" };
  }
  const events = body.events as E[];
  const count = (status: string) => events.filter((e) => e.status === status).length;
  return {
    ok: true,
    events,
    summary: {
      totalEvents: typeof body.total === "number" ? body.total : events.length,
      returnedEvents: events.length,
      hashChainVerified: body.hash_chain_valid,
      authorizedCount: count("AUTHORIZED"),
      escalatedCount: count("ESCALATED"),
      deniedCount: count("DENIED"),
    },
  };
}

export type ParsedVerification =
  | { ok: true; verified: boolean; checkedEvents: number; timestamp: string }
  | { ok: false; error: string };

/**
 * Read a POST /v1/events/verify body. The chain is intact only when the service
 * says `verified: true`; a missing or non-boolean verdict is an error, not a pass.
 */
export function parseVerifyResponse(raw: unknown): ParsedVerification {
  const body = raw as {
    verified?: unknown;
    checkedEvents?: unknown;
    checked_events?: unknown;
    timestamp?: unknown;
  } | null;
  if (!body || typeof body !== "object" || typeof body.verified !== "boolean") {
    return { ok: false, error: "audit-event-store-svc returned no verification verdict" };
  }
  const checked =
    typeof body.checkedEvents === "number"
      ? body.checkedEvents
      : typeof body.checked_events === "number"
        ? body.checked_events
        : null;
  if (checked === null || typeof body.timestamp !== "string") {
    return { ok: false, error: "audit-event-store-svc returned an incomplete verification result" };
  }
  return { ok: true, verified: body.verified, checkedEvents: checked, timestamp: body.timestamp };
}

// ─── The audit console: per-event integrity, one event, and the summary ───────
//
// Contracts, from services/audit-event-store-svc (zoiko-suite-backend):
//   GET /v1/events              -> { events: AuditEventRow[], total, hash_chain_valid }
//   GET /v1/events/{event_id}   -> AuditEventRow & { integrity: EventIntegrity }
//   GET /v1/events/summary      -> EventsSummary
//
// Every parser here refuses anything that is not the documented shape. None of
// them ever turns an unreadable response into an empty log or a passing check.

export type IntegrityStatus = "VERIFIED" | "LINKED_ONLY" | "FAILED";

/** One stored event as GET /v1/events returns it. Optional fields are absent when the producer's payload did not carry them. */
export type AuditEventRow = {
  event_id: string;
  event_type: string;
  tenant_id: string;
  legal_entity_id: string;
  principal_id: string;
  principal_name?: string;
  domain?: string;
  resource?: string;
  resource_id?: string;
  status?: string;
  source_service: string;
  schema_version: string;
  payload: Record<string, unknown>;
  stored_at: string;
  correlation_id: string;
  causation_id?: string;
  sequence_number: number;
  payload_hash: string;
  previous_hash: string;
  /** This event's own verdict; absent for an event that predates the hash chain. */
  integrity_status?: IntegrityStatus;
};

export type EventIntegrity = {
  status: IntegrityStatus;
  payload_hash_scheme?: string;
  /** null when the row's hash scheme does not allow the payload to be re-derived. */
  payload_hash_matches: boolean | null;
  previous_link_matches: boolean;
  predecessor_sequence: number | null;
  checked_at: string;
};

export type EventDetail = AuditEventRow & { integrity: EventIntegrity };

export type EventsSummary = {
  from: string;
  to: string;
  legal_entity_id?: string;
  total: number;
  first_stored_at: string | null;
  last_stored_at: string | null;
  by_day: { date: string; count: number }[];
  by_source_service: { source_service: string; count: number }[];
  by_event_type: { event_type: string; count: number }[];
  integrity: { checked: number; verified: number; linked_only: number; failed: number; truncated: boolean };
};

const STATUSES: readonly string[] = ["VERIFIED", "LINKED_ONLY", "FAILED"];

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isRow(v: unknown): v is AuditEventRow {
  if (!isObject(v)) return false;
  return (
    typeof v.event_id === "string" &&
    typeof v.event_type === "string" &&
    typeof v.stored_at === "string" &&
    typeof v.source_service === "string" &&
    typeof v.sequence_number === "number" &&
    (v.integrity_status === undefined || STATUSES.includes(v.integrity_status as string))
  );
}

export type ParsedEventPage =
  | { ok: true; events: AuditEventRow[]; total: number; hashChainValid: boolean }
  | { ok: false; error: string };

/** GET /v1/events. */
export function parseEventPage(raw: unknown): ParsedEventPage {
  if (!isObject(raw) || !Array.isArray(raw.events) || !raw.events.every(isRow)) {
    return { ok: false, error: "audit-event-store-svc returned an event list in an unexpected shape" };
  }
  if (typeof raw.hash_chain_valid !== "boolean") {
    return { ok: false, error: "audit-event-store-svc did not report hash_chain_valid" };
  }
  const events = raw.events as AuditEventRow[];
  return {
    ok: true,
    events,
    total: typeof raw.total === "number" ? raw.total : events.length,
    hashChainValid: raw.hash_chain_valid,
  };
}

export type ParsedEventDetail = { ok: true; detail: EventDetail } | { ok: false; error: string };

/** GET /v1/events/{event_id}. */
export function parseEventDetail(raw: unknown): ParsedEventDetail {
  if (!isRow(raw) || !isObject((raw as Record<string, unknown>).integrity)) {
    return { ok: false, error: "audit-event-store-svc returned an event in an unexpected shape" };
  }
  const integrity = (raw as unknown as { integrity: Record<string, unknown> }).integrity;
  if (
    !STATUSES.includes(integrity.status as string) ||
    typeof integrity.previous_link_matches !== "boolean" ||
    typeof integrity.checked_at !== "string" ||
    !(integrity.payload_hash_matches === null || typeof integrity.payload_hash_matches === "boolean")
  ) {
    return { ok: false, error: "audit-event-store-svc returned an incomplete integrity result" };
  }
  return { ok: true, detail: raw as EventDetail };
}

export type ParsedSummary = { ok: true; summary: EventsSummary } | { ok: false; error: string };

/** GET /v1/events/summary. */
export function parseEventsSummary(raw: unknown): ParsedSummary {
  const bad = { ok: false as const, error: "audit-event-store-svc returned a summary in an unexpected shape" };
  if (!isObject(raw) || typeof raw.total !== "number") return bad;
  if (!Array.isArray(raw.by_day) || !Array.isArray(raw.by_source_service) || !Array.isArray(raw.by_event_type)) return bad;
  if (!raw.by_day.every((d) => isObject(d) && typeof d.date === "string" && typeof d.count === "number")) return bad;
  const i = raw.integrity;
  if (
    !isObject(i) ||
    typeof i.checked !== "number" ||
    typeof i.verified !== "number" ||
    typeof i.linked_only !== "number" ||
    typeof i.failed !== "number" ||
    typeof i.truncated !== "boolean"
  ) {
    return bad;
  }
  return { ok: true, summary: raw as unknown as EventsSummary };
}

/**
 * The area an event belongs to. The payload's own `domain` when the producer
 * set one; otherwise the first segment of the event type ("authorization.denied"
 * -> "Authorization"). Derived, never invented: an event type with no segment
 * yields "—".
 */
export function domainOf(e: Pick<AuditEventRow, "domain" | "event_type">): string {
  const raw = e.domain?.trim() || e.event_type.split(".")[0]?.trim() || "";
  if (!raw) return "—";
  return raw.charAt(0).toUpperCase() + raw.slice(1).replace(/[-_]/g, " ");
}

/** "28 Nov 2026, 08:52:02 UTC" — the console shows audit time in UTC, never the reader's zone. */
export function formatUtc(iso: string | null | undefined, withDate = true): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const time = d.toISOString().slice(11, 19);
  if (!withDate) return `${time} UTC`;
  const date = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
  return `${date}, ${time} UTC`;
}

/** What a verdict means in words, for the badge and the drawer. */
export function integrityLabel(status: IntegrityStatus | undefined): { label: string; detail: string } {
  switch (status) {
    case "VERIFIED":
      return { label: "Verified", detail: "The stored payload still hashes to its recorded hash, and the event links to the one before it." };
    case "LINKED_ONLY":
      return {
        label: "Linked only",
        detail:
          "The event links to the one before it, but its payload cannot be re-hashed: it was stored before the payload hash scheme was recorded. This is not a failure.",
      };
    case "FAILED":
      return { label: "Failed", detail: "The payload no longer matches its hash, or the link to the previous event is broken. Treat as possible alteration." };
    default:
      return { label: "Not chained", detail: "This event has no sequence number, so it is outside the hash chain and nothing is claimed about it." };
  }
}
