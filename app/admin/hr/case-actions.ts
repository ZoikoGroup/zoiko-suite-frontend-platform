"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import {
  SESSION_COOKIE,
  decodeSession,
  type SessionIdentity,
} from "@/lib/auth";
import {
  openHrCase,
  transitionHrCase,
  type HrCaseSeverity,
  type HrCaseState,
} from "@/lib/api/hr";

export type CaseActionState = { ok: boolean; message: string };

const SEVERITIES = new Set(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
const CONFIDENTIALITY = new Set(["INTERNAL", "RESTRICTED", "PRIVILEGED"]);
/** workflow-svc wants a reason when a case is resolved, closed or reopened. */
const NEEDS_REASON = new Set<HrCaseState>(["RESOLVED", "CLOSED", "REOPENED"]);

async function identityOrNull(): Promise<SessionIdentity | null> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.email) return null;
  return {
    principalId: session.principalId,
    tenantId: session.tenantId,
    legalEntityId: session.legalEntityId,
  };
}

const EXPIRED: CaseActionState = {
  ok: false,
  message: "Your session has expired — sign in again.",
};

export async function openCaseAction(input: {
  caseType: string;
  title: string;
  description: string;
  severity: string;
  confidentiality: string;
}): Promise<CaseActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!identity.legalEntityId)
    return { ok: false, message: "No legal entity in your session." };
  const title = input.title.trim();
  const caseType = input.caseType.trim().toUpperCase().replace(/\s+/g, "_");
  if (!title || !caseType)
    return { ok: false, message: "Case type and title are required." };
  if (!SEVERITIES.has(input.severity))
    return { ok: false, message: "Choose a severity." };
  if (!CONFIDENTIALITY.has(input.confidentiality))
    return { ok: false, message: "Choose a confidentiality level." };

  const res = await openHrCase(
    {
      legal_entity_id: identity.legalEntityId,
      case_type: caseType,
      title,
      description: input.description.trim(),
      severity: input.severity as HrCaseSeverity,
      confidentiality: input.confidentiality as
        "INTERNAL" | "RESTRICTED" | "PRIVILEGED",
    },
    identity,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return { ok: true, message: `HR case "${title}" opened.` };
}

export async function transitionCaseAction(
  caseId: string,
  state: HrCaseState,
  expectedVersion: number,
  reason: string,
): Promise<CaseActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (NEEDS_REASON.has(state) && !reason.trim()) {
    return {
      ok: false,
      message: `A reason is required to move a case to ${state.toLowerCase()}.`,
    };
  }
  const res = await transitionHrCase(
    caseId,
    {
      case_state: state,
      expected_version: expectedVersion,
      reason: reason.trim() || undefined,
    },
    identity,
  );
  if (!res.ok) {
    // 409 means someone else changed the case since this page loaded.
    if (res.error.status === 409) {
      refresh();
      return {
        ok: false,
        message:
          "This case changed since you loaded it. The list was refreshed — try again.",
      };
    }
    return { ok: false, message: res.error.message };
  }
  refresh();
  return {
    ok: true,
    message: `Case moved to ${state.toLowerCase().replace(/_/g, " ")}.`,
  };
}
