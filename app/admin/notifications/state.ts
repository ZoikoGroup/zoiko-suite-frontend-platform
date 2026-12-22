// Shared contract between the notification Server Actions and the forms that
// call them. Outside actions.ts because a "use server" file may only export
// async functions.

import type { Notification } from "@/lib/api/notifications";

/**
 * `sent` and `failed` are separate states on purpose: the service's critical
 * constraint is that delivery failure must not collapse the source workflow, so
 * it answers 201 for both. A form that reported both as "delivered" would
 * present a FAILED notice as proof it went out.
 *
 * `retrying` is the third of those, and it exists for the same reason. A
 * transient failure leaves the notification PENDING with another attempt
 * scheduled — the service answers 201, the status is not FAILED, and without
 * this state the form would fall through to the success branch and tell the
 * operator a notice was accepted by a provider that had just refused it.
 */
export type SendNotificationState = {
  status: "idle" | "sent" | "replayed" | "retrying" | "held" | "muted" | "failed" | "denied" | "error";
  message: string;
  notification?: Notification;
};

export const IDLE_SEND_STATE: SendNotificationState = { status: "idle", message: "" };

/** Result of marking inbox notices read (inbox-actions.ts). */
export type InboxActionState = { status: "idle" | "done" | "error"; message: string };

export const IDLE_INBOX_STATE: InboxActionState = { status: "idle", message: "" };

/** Result of saving the reader's own delivery preferences. */
export type PreferencesState = { status: "idle" | "saved" | "error"; message: string };

export const IDLE_PREFERENCES_STATE: PreferencesState = { status: "idle", message: "" };