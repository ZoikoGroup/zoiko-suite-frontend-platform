// Server-side calls for the Evidence & Audit console's manifest and workflow
// history tabs. Responses are checked by the pure parsers in manifest-summary.ts;
// a body in an unknown shape becomes a "malformed" error, never an empty list.

import { apiGet, apiPost, type ApiError, type ApiResult, type ApiWriteResult, type Identity } from "./client";
import { envelopeHeaders } from "./envelope";
import { REQUEST_TIMEOUT_MS, serviceUrl } from "./config";
import {
  parseManifest,
  parseManifestList,
  parseManifestRecords,
  parseVerify,
  parseWorkflowEvents,
  type ManifestRecord,
  type ManifestRow,
  type Parsed,
  type VerifyResult,
  type WorkflowEvent,
} from "./manifest-summary";

/** The most manifests one read returns (the service's own cap). */
export const MANIFEST_LIMIT = 200;

function checked<T>(res: ApiResult<unknown>, parse: (raw: unknown) => Parsed<T>): ApiResult<T> {
  if (!res.ok) return res;
  const parsed = parse(res.data);
  return parsed.ok ? { ok: true, data: parsed.value } : { ok: false, error: { kind: "malformed", message: parsed.error } };
}

export async function listManifests(identity: Identity, legalEntityId: string): Promise<ApiResult<ManifestRow[]>> {
  const res = await apiGet<unknown>("evidenceManifest", "/v1/evidence-manifests", {
    identity,
    query: { legal_entity_id: legalEntityId, limit: MANIFEST_LIMIT },
  });
  return checked(res, parseManifestList);
}

export async function listManifestRecords(identity: Identity, manifestId: string): Promise<ApiResult<ManifestRecord[]>> {
  const res = await apiGet<unknown>("evidenceManifest", `/v1/evidence-manifests/${encodeURIComponent(manifestId)}/records`, { identity });
  return checked(res, parseManifestRecords);
}

/** Recomputes the checksum over the stored records and compares it with the one sealed at generation. */
export async function verifyManifest(identity: Identity, manifestId: string): Promise<ApiWriteResult<VerifyResult>> {
  const res = await apiPost<unknown>("evidenceManifest", `/v1/evidence-manifests/${encodeURIComponent(manifestId)}/verify`, {}, { identity });
  if (!res.ok) return res;
  const parsed = parseVerify(res.data);
  return parsed.ok ? { ok: true, status: res.status, data: parsed.value } : { ok: false, error: { kind: "malformed", message: parsed.error } };
}

export async function generateManifest(input: {
  identity: Identity & { principalId: string; tenantId: string };
  legalEntityId: string;
  scenario: string;
  decisionsFrom?: string;
  decisionsTo?: string;
  idempotencyKey?: string;
}): Promise<ApiWriteResult<ManifestRow>> {
  const res = await apiPost<unknown>(
    "evidenceManifest",
    "/v1/evidence-manifests",
    {
      tenant_id: input.identity.tenantId,
      legal_entity_id: input.legalEntityId,
      scenario_type: input.scenario,
      requested_by: input.identity.principalId,
      ...(input.decisionsFrom ? { governance_decisions_from: input.decisionsFrom } : {}),
      ...(input.decisionsTo ? { governance_decisions_to: input.decisionsTo } : {}),
    },
    { identity: input.identity, idempotencyKey: input.idempotencyKey, purposeContext: "evidence.manifest.generation" },
  );
  if (!res.ok) return res;
  const parsed = parseManifest(res.data);
  return parsed.ok ? { ok: true, status: res.status, data: parsed.value } : { ok: false, error: { kind: "malformed", message: parsed.error } };
}

/** Workflow transitions recorded for one legal entity inside a time window. */
export async function listWorkflowHistory(identity: Identity, legalEntityId: string, from: string, to: string): Promise<ApiResult<WorkflowEvent[]>> {
  const res = await apiGet<unknown>("workflowHistory", "/v1/workflows/history", {
    identity,
    query: { legal_entity_id: legalEntityId, from, to },
  });
  return checked(res, parseWorkflowEvents);
}

/**
 * The sealed archive for one manifest, streamed as the service built it. The
 * route handler passes the bytes straight on; nothing is re-packaged here.
 */
export async function fetchManifestArchive(identity: Identity, manifestId: string): Promise<{ ok: true; response: Response } | { ok: false; error: ApiError }> {
  const url = `${serviceUrl("evidenceManifest")}/v1/evidence-manifests/${encodeURIComponent(manifestId)}/download`;
  try {
    const response = await fetch(url, {
      headers: { ...envelopeHeaders({ identity, materialWrite: false }) },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS * 4),
    });
    if (!response.ok) {
      return { ok: false, error: { kind: "http", status: response.status, message: `evidence-manifest-svc refused the download (${response.status})` } };
    }
    return { ok: true, response };
  } catch {
    return { ok: false, error: { kind: "unreachable", message: "evidence-manifest-svc could not be reached" } };
  }
}

/** Plain words for the refusals a manifest call can bring. */
export function explainManifestError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("not_authorized") || m.includes("403")) return "You do not hold permission to read or generate evidence manifests for this company.";
  if (m.includes("authorization_unavailable") || m.includes("503")) return "The authorization service could not answer, so nothing was done. Try again shortly.";
  if (m.includes("no_records_requested")) return "Nothing was asked for. Give the window the decisions were made in.";
  if (m.includes("invalid_manifest_state")) return "Only a generated manifest has a fixed checksum to verify.";
  if (m.includes("unreachable") || m.includes("did not respond")) return "The evidence manifest service could not be reached.";
  if (m.includes("malformed") || m.includes("unexpected shape")) return "The service answered in a form this console does not recognise, so nothing is shown rather than guessing.";
  return message;
}
