// notification-svc's two status vocabularies, reconciled. No imports, so the
// pure inbox model and tests can use it without the API client.
//
// Since ZS-SVC-Y-001 §3.3 ("never one generic sent=true status") the service
// answers the PRECISE state in `status` — DELIVERED_TO_INBOX,
// PROVIDER_ACCEPTED, RETRY_SCHEDULED, DELIVERY_UNKNOWN, PENDING, FAILED — and
// keeps the stored column in `stored_status`. Older builds sent the stored
// value (PENDING / SENT / FAILED / PENDING_UNKNOWN / …) in `status`.

const STORED_FOR: Record<string, string> = {
  DELIVERED_TO_INBOX: "SENT",
  PROVIDER_ACCEPTED: "SENT",
  RETRY_SCHEDULED: "PENDING",
  DELIVERY_UNKNOWN: "PENDING_UNKNOWN",
};

/**
 * The stored status (PENDING / SENT / FAILED / PENDING_UNKNOWN / CANCELLED /
 * EXPIRED), whichever vocabulary the service answered in: `stored_status`
 * when present, else `status` mapped back from its precise word.
 */
export function storedStatusOf(n: { status?: string; stored_status?: string }): string {
  if (n.stored_status) return n.stored_status;
  const s = String(n.status ?? "");
  return STORED_FOR[s] ?? s;
}
