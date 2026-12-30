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

type Row = { status?: string; stored_status?: string; failure_reason?: string; next_attempt_at?: string };

/**
 * A routine (A1) notice the recipient's own preference stopped: they muted the
 * channel, and the service recorded it FAILED with NCD-010. That is the
 * person's choice working, not a delivery fault, so the console neither shows
 * it as a failure nor counts it as a delivery exception. NCD-010 is also the
 * code for a suppression-list or policy refusal (a hard bounce, a complaint),
 * which IS worth an operator's attention, so only the recipient-mute wording
 * matches here.
 */
export function isRecipientMute(n: Row): boolean {
  return storedStatusOf(n) === "FAILED" && /^NCD-010 CHANNEL_SUPPRESSED: the recipient muted /.test(n.failure_reason ?? "");
}

/**
 * A routine notice held until the recipient's quiet hours end (NCD-012). The
 * service keeps it PENDING with next_attempt_at at the end of the window, the
 * same shape as a transient-failure retry, but nothing failed: it is waiting on
 * purpose.
 */
export function isQuietHold(n: Row): boolean {
  return storedStatusOf(n) === "PENDING" && !!n.next_attempt_at && /^NCD-012 QUIET_HOUR_DEFERRED\b/.test(n.failure_reason ?? "");
}
