// Round 2 Legal console: how a refusal from a backend service is read.
//
// The services answer a refused command with a status and a stable machine code in `code` (or `error`). The console
// must never show a legal state as done when the service said no, so every refusal is mapped to a kind that tells
// the reader what actually happened and what, if anything, to do next. Pure: no I/O, safe to import anywhere.

import type { ApiError } from "@/lib/api/client";

export type RefusalKind =
  | "version_conflict" //          409 version_conflict: someone else changed the record; nothing was written
  | "expected_version_required" // 428: the command needs the version last read
  | "contained" //                 423 containment_active: an engaged switch blocks the command class
  | "containment_unavailable" //   503 containment_unavailable: switch state unreadable, default deny
  | "authz_unavailable" //         503 other: the authorization service could not be asked, fails closed
  | "permission" //                403: not allowed for the action
  | "segregation" //               403 segregation_of_duties / not independent
  | "evidence" //                  422 evidence_required
  | "unmet_requirements" //        422 containment_restore_requirements_unmet
  | "unprocessable" //             other 422
  | "invalid" //                   400
  | "not_found" //                 404
  | "expired" //                   410 (a redrive request that expired)
  | "conflict" //                  other 409 (state conflict, idempotency)
  | "session" //                   401
  | "unreachable"
  | "timeout"
  | "unknown";

export type Refusal = {
  kind: RefusalKind;
  status?: number;
  /** The service's stable reason code, when it sent one. */
  code?: string;
  headline: string;
  /** What this means for the reader and what to do. */
  detail: string;
  /** The record's current version, when the service sent it with a 409. */
  currentVersion?: number;
  /** True when the screen should offer a reload of the latest record. */
  reload: boolean;
  /** True when a retry with the same idempotency key is the right next step (outcome unknown). */
  outcomeUnknown: boolean;
};

function bodyOf(error: ApiError): { code?: string; error?: string; row_version?: number; detail?: string } {
  return error.body && typeof error.body === "object" ? (error.body as Record<string, never>) : {};
}

const has = (code: string | undefined, ...needles: string[]) => !!code && needles.some((n) => code.includes(n));

export function classifyRefusal(error: ApiError): Refusal {
  if (error.kind === "timeout") {
    return {
      kind: "timeout",
      headline: "No confirmation received",
      detail:
        "The service did not confirm in time. The command may or may not have been applied: check the record below before sending it again. Nothing is shown as done.",
      reload: true,
      outcomeUnknown: true,
    };
  }
  if (error.kind === "unreachable" || error.kind === "malformed") {
    return {
      kind: "unreachable",
      headline: error.kind === "malformed" ? "The service answered in an unreadable form" : "The service could not be reached",
      detail: "Nothing was recorded. Try again shortly; the screen shows only what the service has confirmed.",
      reload: false,
      outcomeUnknown: error.kind === "malformed",
    };
  }

  const status = error.status;
  const body = bodyOf(error);
  const code = body.code ?? body.error;
  const base = { status, code, reload: false, outcomeUnknown: false } as const;

  if (status === 409 && (has(code, "version_conflict") || typeof body.row_version === "number")) {
    const currentVersion = typeof body.row_version === "number" ? body.row_version : undefined;
    return {
      ...base,
      kind: "version_conflict",
      headline: "Someone else changed this record first",
      detail:
        (currentVersion ? `The record is now at version ${currentVersion}. ` : "") +
        "Nothing was changed. Reload, read the latest state, and decide again: your command was not applied.",
      currentVersion,
      reload: true,
    };
  }
  if (status === 428) {
    return {
      ...base,
      kind: "expected_version_required",
      headline: "The version you last read is required",
      detail: "The service will not accept this command without the version of the record you read. Reload the record and send it again.",
      reload: true,
    };
  }
  if (status === 423) {
    return {
      ...base,
      kind: "contained",
      headline: "Blocked by an engaged containment switch",
      detail:
        "An emergency containment switch is engaged for this legal entity and command class, so the service refused the command (containment_active). Nothing changed. It can be sent again only after the switch is restored.",
    };
  }
  if (status === 503 && has(code, "containment_unavailable")) {
    return {
      ...base,
      kind: "containment_unavailable",
      headline: "Containment state could not be read",
      detail:
        "The service could not read its containment configuration and denies the command by default (containment_unavailable). Nothing changed. Try again when the service reports healthy.",
    };
  }
  if (status === 503) {
    return {
      ...base,
      kind: "authz_unavailable",
      headline: "Authorization could not be checked",
      detail: "The authorization service is unavailable and the service fails closed. Nothing changed.",
    };
  }
  if (status === 403) {
    if (has(code, "segregation_of_duties", "not_independent", "requester") || /independen|segregation|requester/i.test(error.message)) {
      return {
        ...base,
        kind: "segregation",
        headline: "A different person must do this step",
        detail:
          "Separation of duties: this step must be done by someone independent of the people who raised, proposed or decided earlier steps, checked on identity and not on role. Nothing changed.",
      };
    }
    return {
      ...base,
      kind: "permission",
      headline: "You are not permitted to do this",
      detail: "The service refused this principal for this action. Ask a role holder with the permission named on the form. Nothing changed.",
    };
  }
  if (status === 401) {
    return { ...base, kind: "session", headline: "Sign in again", detail: "Your session is missing or has expired, or the tenant scope could not be established. Nothing changed." };
  }
  if (status === 404) {
    return { ...base, kind: "not_found", headline: "Record not found", detail: "The record does not exist in your tenant, or it is out of your scope. Reload the list.", reload: true };
  }
  if (status === 410) {
    return { ...base, kind: "expired", headline: "This request has expired", detail: "The request passed its expiry and can no longer be decided. Make a new request." };
  }
  if (status === 422) {
    if (has(code, "evidence_required")) {
      return { ...base, kind: "evidence", headline: "Evidence is required", detail: "Give at least one evidence reference. Nothing changed." };
    }
    if (has(code, "containment_restore_requirements_unmet")) {
      return {
        ...base,
        kind: "unmet_requirements",
        headline: "Restore requirements are not met",
        detail: "A restore needs the evidence and independent review on record first, and a reconciliation reference. Nothing changed.",
      };
    }
    return { ...base, kind: "unprocessable", headline: "The request is not legally supportable as given", detail: "The service understood the request and refused it on the merits. Nothing changed." };
  }
  if (status === 400) {
    return { ...base, kind: "invalid", headline: "The request was not valid", detail: "Correct the fields named below and send it again. Nothing changed." };
  }
  if (status === 409) {
    return {
      ...base,
      kind: "conflict",
      headline: "The record is not in a state that allows this",
      detail: "The service refused the command because of the record's current state, or an identical command is still in flight. Reload to see where it stands. Nothing changed.",
      reload: true,
    };
  }
  return { ...base, kind: "unknown", headline: "The service refused the command", detail: "Nothing is shown as done." };
}

/** Whether a refusal means the screen should drop its old idempotency key (the answer was definitive). */
export function isDefinitive(refusal: Refusal): boolean {
  return !refusal.outcomeUnknown;
}

/** The permission a read refusal points at, in plain words, for the panel that could not load. */
export function describeReadFailure(error: ApiError, what: string, action?: string): { title: string; detail: string; tone: "warning" | "danger" } {
  const r = classifyRefusal(error);
  switch (r.kind) {
    case "permission":
      return { title: `You are not permitted to view ${what}`, detail: action ? `This list needs the permission ${action}.` : "The service refused this principal.", tone: "warning" };
    case "authz_unavailable":
    case "containment_unavailable":
      return { title: `${what} is unavailable`, detail: "The authorization or containment check could not be made and the service fails closed. This is not an empty list.", tone: "danger" };
    case "session":
      return { title: "Sign in again", detail: r.detail, tone: "warning" };
    case "not_found":
      return { title: `${what} not found`, detail: r.detail, tone: "warning" };
    default:
      return { title: `${what} could not be loaded`, detail: `${error.message}. This is not an empty list: nothing is shown until the service answers.`, tone: "danger" };
  }
}
