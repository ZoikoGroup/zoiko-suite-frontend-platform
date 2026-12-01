// Server-side calls for the Audit Events console's evidence exports. The
// lifecycle lives in reporting-orchestration-svc; the archives an export is cut
// from live in audit-event-store-svc. Responses go through the pure parsers in
// export-summary.ts, so an unknown shape is an error, never an empty register.

import { apiGet, apiPost, type ApiResult, type ApiWriteResult, type Identity } from "./client";
import {
  ifMatchOf,
  parseArchiveList,
  parseExport,
  parseExportList,
  type ArchiveRow,
  type AuditExport,
  type ExportCommand,
  type Parsed,
} from "./export-summary";

/** The most exports / archives one read returns. */
export const EXPORT_LIMIT = 200;

function checked<T>(res: ApiResult<unknown>, parse: (raw: unknown) => Parsed<T>): ApiResult<T> {
  if (!res.ok) return res;
  const parsed = parse(res.data);
  return parsed.ok ? { ok: true, data: parsed.value } : { ok: false, error: { kind: "malformed", message: parsed.error } };
}

function checkedWrite<T>(res: ApiWriteResult<unknown>, parse: (raw: unknown) => Parsed<T>): ApiWriteResult<T> {
  if (!res.ok) return res;
  const parsed = parse(res.data);
  return parsed.ok ? { ok: true, status: res.status, data: parsed.value } : { ok: false, error: { kind: "malformed", message: parsed.error } };
}

export async function listExports(identity: Identity, legalEntityId: string): Promise<ApiResult<AuditExport[]>> {
  const res = await apiGet<unknown>("reportingOrchestration", "/v1/audit-exports", {
    identity,
    query: { legal_entity_id: legalEntityId, limit: EXPORT_LIMIT },
  });
  return checked(res, parseExportList);
}

/** The tenant's sealed archives, newest first: what an export can be cut from. */
export async function listArchives(identity: Identity): Promise<ApiResult<ArchiveRow[]>> {
  const res = await apiGet<unknown>("auditEventStore", "/v1/archives", { identity, query: { limit: EXPORT_LIMIT } });
  return checked(res, parseArchiveList);
}

export async function createExport(input: {
  identity: Identity & { principalId: string; tenantId: string };
  legalEntityId: string;
  archiveId: string;
  purpose: string;
  idempotencyKey?: string;
}): Promise<ApiWriteResult<AuditExport>> {
  const res = await apiPost<unknown>(
    "reportingOrchestration",
    "/v1/audit-exports",
    { tenant_id: input.identity.tenantId, legal_entity_id: input.legalEntityId, archive_id: input.archiveId, purpose: input.purpose },
    { identity: input.identity, idempotencyKey: input.idempotencyKey, purposeContext: "audit.evidence.export" },
  );
  return checkedWrite(res, parseExport);
}

/**
 * One lifecycle step. Conditional on the version the person saw (If-Match), so
 * an export someone else moved in the meantime is refused, not overwritten.
 */
export async function exportCommand(input: {
  identity: Identity & { principalId: string; tenantId: string };
  exportId: string;
  command: ExportCommand;
  version: number;
  body?: Record<string, string>;
}): Promise<ApiWriteResult<AuditExport>> {
  const res = await apiPost<unknown>(
    "reportingOrchestration",
    `/v1/audit-exports/${encodeURIComponent(input.exportId)}/${input.command}`,
    input.body ?? {},
    { identity: input.identity, ifMatch: ifMatchOf(input.version), purposeContext: "audit.evidence.export" },
  );
  return checkedWrite(res, parseExport);
}

/** Seals a range of the audit chain as an archive, the thing an export is cut from. */
export async function sealArchive(input: {
  identity: Identity & { principalId: string; tenantId: string };
  fromSequence: number;
  toSequence: number;
  idempotencyKey?: string;
}): Promise<ApiWriteResult<ArchiveRow>> {
  const res = await apiPost<unknown>(
    "auditEventStore",
    "/v1/archives",
    { from_sequence: input.fromSequence, to_sequence: input.toSequence },
    { identity: input.identity, idempotencyKey: input.idempotencyKey, purposeContext: "audit.evidence.archive" },
  );
  return checkedWrite(res, (raw) => {
    const p = parseArchiveList([raw]);
    return p.ok ? { ok: true, value: p.value[0] } : p;
  });
}
