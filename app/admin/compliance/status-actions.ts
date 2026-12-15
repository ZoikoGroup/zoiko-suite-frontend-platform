"use server";

// Record a compliance domain's status in compliance-status-svc (Doc 04 §13.1).
//
// The legal entity and author are the session's. The domain, status, reason,
// evidence state and evaluation time are the reader's; nothing is defaulted.
// A refusal is returned as the service gave it.

import { refresh } from "next/cache";
import {
  COMPLIANCE_DOMAIN_CODES,
  COMPLIANCE_STATUS_CODES,
  EVIDENCE_SUFFICIENCY_STATES,
  createComplianceStatusRecord,
} from "@/lib/api/compliance";
import type { CreateState } from "@/components/admin/intelligence/create-state";
import { sessionIdentity, expired, missing, invalid, text, toState, show } from "@/app/admin/intelligence/create-support";

/** "YYYY-MM-DDTHH:mm" from a datetime-local input, read as UTC, to RFC 3339. */
function utcFromLocalInput(v: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(v)) return null;
  const d = new Date(`${v.length === 16 ? `${v}:00` : v}Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export async function createComplianceStatusAction(previous: CreateState, fd: FormData): Promise<CreateState> {
  const identity = await sessionIdentity();
  if (!identity) return expired(previous, fd);

  const absent = missing(previous, fd, [
    ["domain_code", "Compliance domain"],
    ["status_code", "Status"],
    ["status_reason", "Reason"],
    ["evidence_sufficiency_state", "Evidence"],
    ["evaluated_at", "Evaluated at"],
  ]);
  if (absent) return absent;
  const domainCode = text(fd, "domain_code");
  const statusCode = text(fd, "status_code");
  const evidence = text(fd, "evidence_sufficiency_state");
  if (!(COMPLIANCE_DOMAIN_CODES as readonly string[]).includes(domainCode)) return invalid(previous, fd, "Choose a compliance domain.");
  if (!(COMPLIANCE_STATUS_CODES as readonly string[]).includes(statusCode)) return invalid(previous, fd, "Choose a status.");
  if (!(EVIDENCE_SUFFICIENCY_STATES as readonly string[]).includes(evidence)) return invalid(previous, fd, "Choose an evidence state.");
  const evaluatedAt = utcFromLocalInput(text(fd, "evaluated_at"));
  if (!evaluatedAt) return invalid(previous, fd, "Enter when the status was evaluated.");

  const res = await createComplianceStatusRecord({
    identity: { ...identity, legalEntityId: identity.legalEntityId! },
    domainCode,
    statusCode,
    statusReason: text(fd, "status_reason"),
    evidenceSufficiencyState: evidence,
    evaluatedAt,
  });
  if (res.ok) refresh();
  return toState(previous, fd, res, "compliance-status-svc", (s) => [
    ["Status record", show(s.compliance_status_id)],
    ["Domain", show(s.domain_code)],
    ["Status", show(s.status_code)],
    ["Evidence", show(s.evidence_sufficiency_state)],
    ["Version", show(s.version)],
  ]);
}
