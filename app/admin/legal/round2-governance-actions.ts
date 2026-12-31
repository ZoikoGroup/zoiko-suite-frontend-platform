"use server";

// One Server Action for every Round 2 Legal console command (disputes, quarantine reconciliation, containment,
// proxy revoke, outbox redrive). Only a command in lib/legal-round2/commands.ts can be sent. The legal entity and
// actor are the session's. The state returned is "confirmed" only when the service answered 2xx: nothing is
// optimistic, and a refusal is returned as the service gave it, classified for the reader.

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { SESSION_COOKIE, decodeSession, type SessionIdentity } from "@/lib/auth";
import { apiPost } from "@/lib/api/client";
import { COMMAND_BY_KEY, buildBody, resolvePath } from "@/lib/legal-round2/commands";
import { classifyRefusal, isDefinitive } from "@/lib/legal-round2/errors";
import { factsOf, type Round2State } from "@/lib/legal-round2/state";

const refused = (message: string): Round2State => ({
  status: "refused",
  message,
  refusal: { kind: "invalid", headline: "Not sent", detail: message, reload: false, outcomeUnknown: false },
});

export async function runRound2Command(_prev: Round2State, fd: FormData): Promise<Round2State> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.email) return refused("Your session has expired. Sign in again.");
  const identity: SessionIdentity = {
    principalId: session.principalId,
    tenantId: session.tenantId,
    legalEntityId: session.legalEntityId,
    envelopeJwt: session.envelopeJwt,
  };

  const cmd = COMMAND_BY_KEY.get(String(fd.get("command") ?? ""));
  if (!cmd) return refused("That command is not available.");

  const path = resolvePath(cmd, { id: String(fd.get("target_id") ?? ""), sub: String(fd.get("target_sub") ?? "") });
  if (!path) return refused("The record this command acts on is missing or malformed. Reload the page.");

  const values: Record<string, string> = {};
  for (const f of cmd.fields) values[f.name] = String(fd.get(f.name) ?? "");
  const versionRaw = String(fd.get("version") ?? "");
  const built = buildBody(cmd, values, {
    legalEntityId: session.legalEntityId,
    version: /^\d+$/.test(versionRaw) ? Number(versionRaw) : undefined,
  });
  if (!built.ok) return refused(built.message);

  const idem = String(fd.get("idem") ?? "");
  const res = await apiPost<Record<string, unknown>>(cmd.service, path, built.body, {
    identity,
    ...(/^[A-Za-z0-9-]{8,80}$/.test(idem) ? { idempotencyKey: idem } : {}),
  });

  if (!res.ok) {
    const refusal = classifyRefusal(res.error);
    return {
      status: "refused",
      message: `${refusal.headline}. ${refusal.detail}`,
      httpStatus: res.error.status,
      refusal,
      rotateKey: isDefinitive(refusal),
    };
  }

  // A version conflict keeps its message on screen, so only a confirmed write re-reads the page.
  refresh();
  if (res.status === 202) {
    return {
      status: "accepted",
      httpStatus: 202,
      message: "The service recorded the request and it is waiting for a different person to approve it. It has NOT been executed.",
      facts: factsOf(res.data),
      rotateKey: true,
    };
  }
  return { status: "confirmed", httpStatus: res.status, message: cmd.done, facts: factsOf(res.data), rotateKey: true };
}
