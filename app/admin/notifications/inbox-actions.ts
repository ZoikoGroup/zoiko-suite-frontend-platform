"use server";

// Server Actions behind the Notifications & Communications inbox: the reader
// marking their OWN notices read, and saving their OWN delivery preferences.
// Neither needs a grant, and notification-svc refuses both for anyone else's
// notices or profile, so a forged id from the client is refused there.
//
// The session is decoded here rather than trusted from the client: Server
// Actions are reachable by direct POST, not only through this page.

import { refresh } from "next/cache";
import { currentSession } from "@/lib/authz-inbox";
import { markNotificationRead, saveMyPreferences } from "@/lib/api/notifications";
import type { InboxActionState, PreferencesState } from "./state";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IDS = 50;

/** Mark one or more of the reader's in-app notices read (form fields named "id"). */
export async function markReadAction(_prev: InboxActionState, fd: FormData): Promise<InboxActionState> {
  const current = await currentSession();
  if (!current) return { status: "error", message: "Your session has ended — sign in again." };

  const ids = [...new Set(fd.getAll("id").map(String))].filter((id) => UUID.test(id)).slice(0, MAX_IDS);
  if (ids.length === 0) return { status: "error", message: "There is nothing unread here to mark." };

  const results = await Promise.all(ids.map((id) => markNotificationRead(id, current.identity)));
  const failed = results.filter((r) => !r.ok);
  refresh();
  if (failed.length === 0) {
    return { status: "done", message: ids.length === 1 ? "Marked as read." : `${ids.length} notices marked as read.` };
  }
  const first = failed[0];
  const reason =
    !first.ok && first.error.status === 403
      ? "only the person a notice was sent to can mark it read"
      : !first.ok && first.error.kind !== "http"
        ? "notification-svc did not answer"
        : "the service refused it";
  return {
    status: "error",
    message: `${failed.length} of ${ids.length} could not be marked read: ${reason}.`,
  };
}

const CLOCK = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

/** Save the reader's own preferences: muted channels and quiet hours. */
export async function savePreferencesAction(_prev: PreferencesState, fd: FormData): Promise<PreferencesState> {
  const current = await currentSession();
  if (!current) return { status: "error", message: "Your session has ended — sign in again." };

  const muted = ["EMAIL", "IN_APP"].filter((c) => fd.get(`mute_${c}`) === "on");
  const quiet = fd.get("quiet") === "on";
  const start = String(fd.get("quiet_start") ?? "").trim();
  const end = String(fd.get("quiet_end") ?? "").trim();
  const timeZone = String(fd.get("time_zone") ?? "").trim();
  const version = Number(fd.get("version") ?? 0);
  let channelOrder: string[] = [];
  try {
    const parsed = JSON.parse(String(fd.get("channel_order") ?? "[]"));
    if (Array.isArray(parsed)) channelOrder = parsed.filter((c): c is string => typeof c === "string");
  } catch {
    channelOrder = [];
  }
  const locale = String(fd.get("locale") ?? "").trim() || undefined;

  if (muted.length === 2) {
    return { status: "error", message: "Keep at least one channel on, or routine notices would reach you nowhere." };
  }
  if (quiet) {
    if (!CLOCK.test(start) || !CLOCK.test(end)) return { status: "error", message: "Enter quiet hours as two times, for example 20:00 and 07:00." };
    if (start === end) return { status: "error", message: "Quiet hours must start and end at different times." };
    if (!timeZone) return { status: "error", message: "Choose the time zone your quiet hours are in." };
  }

  const result = await saveMyPreferences(current.identity, {
    mutedChannels: muted,
    channelOrder,
    ...(quiet ? { quietHoursStart: start, quietHoursEnd: end } : {}),
    ...(timeZone ? { timeZone } : {}),
    locale,
    expectedVersion: Number.isFinite(version) ? version : 0,
  });

  if (!result.ok) {
    const e = result.error;
    if (e.status === 409) {
      return { status: "error", message: "Your preferences were changed somewhere else. Close this window and open it again to see the latest." };
    }
    if (e.status === 400) return { status: "error", message: `The service refused these settings: ${e.message}` };
    if (e.kind !== "http") return { status: "error", message: "notification-svc did not answer, so nothing was saved. Try again in a minute." };
    return { status: "error", message: `Nothing was saved: ${e.message}` };
  }
  refresh();
  return { status: "saved", message: "Saved. Your preferences apply to routine notices from now on." };
}
