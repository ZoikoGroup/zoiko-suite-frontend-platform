// Everything the Evidence Requirements console shows, read once per request.
// Server-only. Each read keeps its own result, so one register that cannot be
// read says so in its own tab instead of showing as empty — an empty catalogue
// and an unreadable one mean very different things for an evidence gate.

import type { SessionIdentity } from "@/lib/auth";
import type { ApiError, ApiResult } from "@/lib/api/client";
import { authorize } from "@/lib/api/authorization";
import {
  getEvidenceSummary,
  listEvaluations,
  listEvidenceRequests,
  listEvidenceRequirements,
  readAll,
  type EvidenceEvaluation,
  type EvidenceRequest,
  type EvidenceRequirement,
  type EvidenceSummary,
} from "@/lib/api/evidence";
import { listManifestRecords, listManifests, listWorkflowHistory } from "@/lib/api/manifests";
import type { ManifestRecord, ManifestRow, WorkflowEvent } from "@/lib/api/manifest-summary";

/** A register's rows, or why there are none to show. `more` = cut at the limit. */
export type Read<T> = { rows: T[]; error: ApiError | null; more: boolean };

/** How many recent evaluations the console lists and summarises. */
export const EVALUATION_WINDOW = 1000;

export type EvidenceData = {
  summary: { value: EvidenceSummary | null; error: ApiError | null };
  requirements: Read<EvidenceRequirement>;
  evaluations: Read<EvidenceEvaluation>;
  requests: Read<EvidenceRequest>;
  myRequests: Read<EvidenceRequest>;
  /** Whether the signed-in person holds EVIDENCE_REQUEST_MANAGE at their entity
   *  (the scan-result command is shown only then). null = could not be asked. */
  canManageRequests: boolean | null;
  /** Manifests for the signed-in legal entity (the service lists them per entity). */
  manifests: { rows: ManifestRow[]; error: ApiError | null };
  /** Workflow transitions for that entity in the last WORKFLOW_DAYS days. */
  workflow: { rows: WorkflowEvent[]; error: ApiError | null };
};

/** How far back the workflow history tab reads. */
export const WORKFLOW_DAYS = 30;

function read<T>(r: ApiResult<{ rows: T[]; more: boolean }>): Read<T> {
  return r.ok ? { rows: r.data.rows, error: null, more: r.data.more } : { rows: [], error: r.error, more: false };
}

const NO_ENTITY: ApiError = { kind: "http", status: 400, message: "Your session names no legal entity, and these registers are read per legal entity." };

export async function loadEvidence(identity: SessionIdentity, now: number): Promise<EvidenceData> {
  const who = { ...identity, tenantId: identity.tenantId };
  const entity = identity.legalEntityId ?? "";
  const from = new Date(now - WORKFLOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const [summary, requirements, evaluations, requests, manage, manifests, workflow] = await Promise.all([
    getEvidenceSummary(who),
    readAll((p) => listEvidenceRequirements(who, {}, p)),
    readAll((p) => listEvaluations(who, {}, p), EVALUATION_WINDOW),
    readAll((p) => listEvidenceRequests(who, { open: false }, p)),
    authorize({ identity, principalId: identity.principalId, legalEntityId: identity.legalEntityId, actionType: "EVIDENCE_REQUEST_MANAGE" }),
    entity ? listManifests(identity, entity) : Promise.resolve({ ok: false as const, error: NO_ENTITY }),
    entity ? listWorkflowHistory(identity, entity, from, new Date(now).toISOString()) : Promise.resolve({ ok: false as const, error: NO_ENTITY }),
  ]);
  // "My evidence requests" are the register's rows addressed to the caller. The
  // service has no assignee filter (it refused filter[assigned_to] with 400
  // unknown_filter, so this tab never loaded), so the view is taken here.
  const myRequests = requests.ok
    ? { ok: true as const, data: { rows: requests.data.rows.filter((r) => r.assigned_to_principal_id === identity.principalId), more: requests.data.more } }
    : requests;
  return {
    summary: summary.ok ? { value: summary.data, error: null } : { value: null, error: summary.error },
    requirements: read(requirements),
    evaluations: read(evaluations),
    requests: read(requests),
    myRequests: read(myRequests),
    canManageRequests: manage.ok ? manage.data.decision_outcome === "GRANTED" : null,
    manifests: manifests.ok ? { rows: manifests.data, error: null } : { rows: [], error: manifests.error },
    workflow: workflow.ok ? { rows: workflow.data, error: null } : { rows: [], error: workflow.error },
  };
}

/** The records inside one manifest, read only when its inspector is open. */
export async function loadManifestRecords(
  identity: SessionIdentity,
  manifestId: string,
): Promise<{ rows: ManifestRecord[]; error: ApiError | null }> {
  const r = await listManifestRecords(identity, manifestId);
  return r.ok ? { rows: r.data, error: null } : { rows: [], error: r.error };
}

/** The first unreadable register among these, ignoring "you may not see this" (403). */
export function firstProblem(...reads: { error: ApiError | null }[]): ApiError | null {
  return reads.find((r) => r.error && r.error.status !== 403)?.error ?? null;
}
