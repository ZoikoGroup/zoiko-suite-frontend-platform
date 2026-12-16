// Parked outbox events of corporate-actions-svc (GET /v1/admin/outbox/parked). After ten failed deliveries the relay
// parks an event; it stays listed here until an operator requeues it. Authorization is per legal entity.

import { apiGet, type ApiResult, type Identity } from "./client";

export type ParkedEvent = {
  outbox_event_id: string;
  aggregate_type: string;
  aggregate_id: string;
  event_type: string;
  legal_entity_id: string;
  publish_attempts: number;
  last_error: string | null;
  created_at: string;
  /** Null for an event parked before the time was recorded: shown as unrecorded, never as a guessed time. */
  parked_at: string | null;
  /** The age of the event itself, from when it was committed. */
  age_seconds: number;
  /** How many times an operator has already put it back. */
  requeues: number;
};

export type ParkedEvents = { parked: ParkedEvent[]; count: number };

export function listParkedEvents(identity: Identity, entityId: string): Promise<ApiResult<ParkedEvents>> {
  return apiGet("corporateActions", "/v1/admin/outbox/parked", { identity, query: { legal_entity_id: entityId, limit: 100 } });
}

/** "3 days", "5 hours", "12 minutes": the age of an event in the largest whole unit. */
export function ageText(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "unknown age";
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (seconds >= 86400) return unit(Math.floor(seconds / 86400), "day");
  if (seconds >= 3600) return unit(Math.floor(seconds / 3600), "hour");
  if (seconds >= 60) return unit(Math.floor(seconds / 60), "minute");
  return "under a minute";
}

/** When it was parked, or the plain statement that the time was not recorded. */
export function parkedText(e: Pick<ParkedEvent, "parked_at">): string {
  return e.parked_at ? `parked ${e.parked_at.slice(0, 10)}` : "parked before the time was recorded";
}

/** How many times it has been put back already, so a repeat offender stands out. */
export function requeueText(n: number): string {
  return n <= 0 ? "never requeued" : n === 1 ? "requeued once before" : `requeued ${n} times before`;
}
