"use server";

// Support Desk commands for a support agent (11 Dec 2026).
//
// Start working re-resolves the agent's envelope under an approved support grant
// (X-Support-Context-Id). identity-context-svc checks the grant is theirs, live
// and unrevoked, and names it in the envelope, so every read of the person they
// help is asked of authorization-svc under the grant. Stop re-resolves without
// it. Renewal (lib/oidc.ts) keeps the grant while identity accepts it and drops
// it once it ends.

import { cookies } from "next/headers";
import { SESSION_COOKIE, decodeSession, remainingSessionSeconds, sessionCookieOptions, toIdentity, type SessionPayload } from "@/lib/auth";
import { renewSession } from "@/lib/oidc";
import { endMySupport, refreshContextCacheAs } from "@/lib/api/identity";
import type { AuthzResult } from "@/app/admin/authorization/state";

async function current(): Promise<SessionPayload | null> {
  const s = decodeSession((await cookies()).get(SESSION_COOKIE)?.value);
  return s?.principalId && s.tenantId && s.envelopeJwt ? s : null;
}

/** Re-resolve the envelope for `next` (with or without a grant) and keep it. */
async function reresolve(next: SessionPayload): Promise<SessionPayload | null> {
  const outcome = await renewSession(next);
  if (!outcome.ok) return null;
  (await cookies()).set(SESSION_COOKIE, outcome.cookie, sessionCookieOptions(remainingSessionSeconds(outcome.session)));
  return outcome.session;
}

export async function supportWorkCommand(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const session = await current();
  if (!session) return { status: "signin", message: "Your session has ended. Sign in again to continue." };
  const command = String(fd.get("command") ?? "");
  const id = String(fd.get("id") ?? "");

  if (command === "start") {
    const subject = String(fd.get("subject") ?? "");
    const subjectName = String(fd.get("subject_name") ?? "");
    if (!id || !subject) return { status: "error", message: "Choose an active support request to work on." };
    if (!session.refreshToken) {
      return { status: "signin", message: "Sign in again through the sign-in page to work under a support request." };
    }
    const next = await reresolve({ ...session, supportContextId: id, supportSubjectId: subject, supportSubjectName: subjectName || undefined });
    if (!next) return { status: "signin", message: "Your session has ended. Sign in again to continue." };
    if (next.supportContextId !== id) {
      return { status: "refused", message: "This support access is not active: it has not been approved yet, or it has ended." };
    }
    return { status: "done", message: `You are now working on ${subjectName || "this person"}'s account. Every read is recorded against the request.` };
  }

  if (command === "stop") {
    if (!session.refreshToken) return { status: "signin", message: "Sign in again to continue." };
    const rest: SessionPayload = { ...session };
    delete rest.supportContextId;
    delete rest.supportSubjectId;
    delete rest.supportSubjectName;
    const next = await reresolve(rest);
    if (!next) return { status: "signin", message: "Your session has ended. Sign in again to continue." };
    return { status: "done", message: "Stopped. You are back to your own access." };
  }

  if (command === "end") {
    if (!id) return { status: "error", message: "Nothing to end." };
    const r = await endMySupport(toIdentity(session), id);
    if (!r.ok) return { status: "refused", message: r.error.message };
    if (session.supportContextId === id && session.refreshToken) {
      const rest: SessionPayload = { ...session };
      delete rest.supportContextId;
      delete rest.supportSubjectId;
      delete rest.supportSubjectName;
      await reresolve(rest);
    }
    return { status: "done", message: "Ended. You can no longer see this person's records." };
  }

  if (command === "refresh_cache") {
    if (!session.supportContextId) return { status: "error", message: "Start working on a support request first." };
    const r = await refreshContextCacheAs(toIdentity(session));
    if (!r.ok) return { status: "refused", message: r.error.status === 403 ? "Refused: your support access may have ended." : r.error.message };
    return { status: "done", message: "Refreshed. Their next sign-in or page load reads their access afresh." };
  }

  return { status: "error", message: "Unknown support command." };
}
