"use server";

// Server Actions for the audit-events domain.
//
// The audit event store is read-only by design: events are immutable once
// written, and the only write-like operation is triggering a cryptographic
// chain verification (which is a POST to the service but changes nothing in
// the store). These actions expose:
//
//  1. verifyChainAction     — trigger SHA-256 chain verification on the log
//  2. filterAuditEventsAction — return a filtered slice of events (domain, dates)
//  3. exportAuditLogAction   — serialise events to JSON for download
//
// None of these actions are authorised decisions about the data — they surface
// what audit-event-store-svc returns without adding policy.

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { SESSION_COOKIE, decodeSession, toIdentity, type SessionIdentity } from "@/lib/auth";
import { needsAttention } from "@/lib/api/authorization";
import type { ApiError } from "@/lib/api/client";
import { createExport, exportCommand, sealArchive } from "@/lib/api/exports";
import { COMMAND_LABEL, explainExportError, type ExportCommand } from "@/lib/api/export-summary";
import { formatDateTime } from "@/lib/format";
import { getAuditEvents, verifyAuditChain } from "@/lib/api/audit-events";
import type { VerifyChainState, FilterState, ExportState, AuditDomain, ExportRequestResult } from "./state";

// audit-event-store-svc refuses reads without a principal and tenant, so these
// actions need the session's identity. They are also reachable by direct POST,
// so they check the session themselves rather than relying on the /admin proxy.
async function requireIdentity(): Promise<SessionIdentity | null> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.email) return null;
  return {
    principalId: session.principalId,
    tenantId: session.tenantId,
    legalEntityId: session.legalEntityId,
  };
}

const SESSION_EXPIRED = "Your session has expired — sign in again.";

/**
 * Trigger a cryptographic hash-chain verification on the audit event log.
 *
 * The service re-computes the SHA-256 chain from the first event and answers
 * whether every link is intact. A broken chain means at least one event has
 * been tampered with since it was written.
 */
export async function verifyChainAction(
  _previous: VerifyChainState,
  _formData: FormData,
): Promise<VerifyChainState> {
  const identity = await requireIdentity();
  if (!identity) return { status: "error", message: SESSION_EXPIRED };
  try {
    const result = await verifyAuditChain(identity);
    if (result.verified) {
      return {
        status: "verified",
        checkedEvents: result.checkedEvents,
        verifiedAt: result.timestamp,
        message: `Chain intact — ${result.checkedEvents} event${result.checkedEvents === 1 ? "" : "s"} verified at ${new Date(result.timestamp).toLocaleTimeString()}. Every hash link is valid; no tampering has been detected.`,
      };
    }
    return {
      status: "compromised",
      checkedEvents: result.checkedEvents,
      verifiedAt: result.timestamp,
      message: `⚠ Chain verification FAILED — a link in the hash chain is broken. This indicates that one or more audit events have been modified after they were written. Raise a security incident immediately.`,
    };
  } catch (err) {
    return {
      status: "error",
      message: `Chain verification could not be completed: ${err instanceof Error ? err.message : "unknown error"}. The audit event service may be unreachable.`,
    };
  }
}

/**
 * Filter audit events by domain and/or date range.
 *
 * Because the current API client has no server-side filtering parameters, the
 * full event list is fetched and filtered here. This is accurate but not
 * scalable to millions of events — add query parameters to the API client when
 * audit-event-store-svc exposes them.
 */
export async function filterAuditEventsAction(
  _previous: FilterState,
  formData: FormData,
): Promise<FilterState> {
  const domain = (String(formData.get("filter_domain") ?? "").trim() as AuditDomain) || "";
  const dateFrom = String(formData.get("filter_date_from") ?? "").trim();
  const dateTo = String(formData.get("filter_date_to") ?? "").trim();

  if (!domain && !dateFrom && !dateTo) {
    return {
      status: "error",
      message: "Provide at least one filter — domain, start date, or end date.",
    };
  }

  const identity = await requireIdentity();
  if (!identity) return { status: "error", message: SESSION_EXPIRED };

  const result = await getAuditEvents(identity);
  if (!result.ok) {
    return { status: "error", message: `Audit events could not be read: ${result.error}` };
  }

  let events = result.data;

  if (domain) {
    events = events.filter((e) => e.domain === domain);
  }
  if (dateFrom) {
    const from = new Date(dateFrom).getTime();
    if (isNaN(from)) {
      return { status: "error", message: "Start date is not a valid date." };
    }
    events = events.filter((e) => new Date(e.timestamp).getTime() >= from);
  }
  if (dateTo) {
    const to = new Date(dateTo).getTime();
    if (isNaN(to)) {
      return { status: "error", message: "End date is not a valid date." };
    }
    // Add 24 hours to include the full end day.
    events = events.filter((e) => new Date(e.timestamp).getTime() <= to + 86_400_000);
  }

  if (events.length === 0) {
    const parts = [domain && `domain "${domain}"`, dateFrom && `from ${dateFrom}`, dateTo && `to ${dateTo}`]
      .filter(Boolean)
      .join(", ");
    return {
      status: "empty",
      message: `No events match these filters (${parts}). The current log may not contain any events for that selection.`,
    };
  }

  const parts = [
    domain && `domain "${domain}"`,
    dateFrom && `from ${dateFrom}`,
    dateTo && `to ${dateTo}`,
  ]
    .filter(Boolean)
    .join(", ");

  return {
    status: "filtered",
    message: `${events.length} event${events.length === 1 ? "" : "s"} match ${parts}. The table above has been updated.`,
  };
}

/**
 * Export the current audit event log as a JSON file.
 *
 * Returns the serialised payload in the action state so the client component
 * can trigger a download via a blob URL. This is not a streaming download —
 * it is bounded by the event log size that fits in a single response.
 */
export async function exportAuditLogAction(
  _previous: ExportState,
  _formData: FormData,
): Promise<ExportState> {
  const identity = await requireIdentity();
  if (!identity) return { status: "error", message: SESSION_EXPIRED };

  const result = await getAuditEvents(identity);
  if (!result.ok) {
    return { status: "error", message: `Nothing was exported — audit events could not be read: ${result.error}` };
  }

  if (result.data.length === 0) {
    return {
      status: "empty",
      message: "The audit log is empty — there is nothing to export.",
    };
  }

  const exportData = {
    exported_at: new Date().toISOString(),
    event_count: result.data.length,
    total_matching_events: result.summary.totalEvents,
    // The service's verdict for the events in this export, not the whole log.
    hash_chain_verified: result.summary.hashChainVerified,
    events: result.data,
  };

  const filename = `audit-log-${new Date().toISOString().split("T")[0]}.json`;

  return {
    status: "exported",
    payload: JSON.stringify(exportData, null, 2),
    filename,
    message: `${result.data.length} of ${result.summary.totalEvents} events exported (one page from audit-event-store-svc). Click the download link to save the file.`,
  };
}

// ═══ Evidence exports (reporting-orchestration-svc) ══════════════════════════
//
// A person requests an export; a DIFFERENT person approves it; then it is built,
// sealed and delivered. The service enforces the two-person rule, so these
// actions never try to: they pass the session's identity and report what the
// service decided. 401 / 403 / 409 / 412 / 422 / 428 are refusals (the service
// decided); anything else is an error (nothing was decided).


const EXPORT_EXPIRED: ExportRequestResult = { status: "signin", message: "Your session has expired — sign in again." };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ARCHIVE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

async function requireWriter() {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.email || !session.principalId || !session.tenantId) return null;
  return { ...toIdentity(session), principalId: session.principalId, tenantId: session.tenantId };
}

function field(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

function exportBad(message: string): ExportRequestResult {
  return { status: "error", message };
}

function exportFail(error: ApiError): ExportRequestResult {
  const attention = needsAttention(error);
  if (attention === "step_up") return { status: "step_up", message: "Verify it's you to continue." };
  if (attention === "signin") return { status: "signin", message: "Your secure session has ended — sign in again." };
  const code = typeof (error.body as { code?: unknown } | undefined)?.code === "string" ? (error.body as { code: string }).code : "";
  const refused = [401, 403, 409, 412, 422, 424, 428].includes(error.status ?? 0);
  return {
    status: refused ? "refused" : "error",
    message: explainExportError(`${code} ${error.status ?? ""} ${error.message}`.trim()),
    details: code ? [{ label: "Service code", value: code }] : undefined,
  };
}

export async function requestExportAction(_prev: ExportRequestResult, fd: FormData): Promise<ExportRequestResult> {
  const identity = await requireWriter();
  if (!identity) return EXPORT_EXPIRED;
  const entity = field(fd, "legal_entity_id");
  const archive = field(fd, "archive_id");
  const purpose = field(fd, "purpose");
  if (!UUID.test(entity)) return exportBad("The company must be a legal entity ID.");
  if (!ARCHIVE_ID.test(archive)) return exportBad("Choose the archive to export.");
  if (!purpose) return exportBad("State the purpose. An export must say why it is needed.");
  if (purpose.length > 1000) return exportBad("The purpose is limited to 1,000 characters.");

  const result = await createExport({ identity, legalEntityId: entity, archiveId: archive, purpose, idempotencyKey: field(fd, "idempotency_key") || undefined });
  if (!result.ok) return exportFail(result.error);
  refresh();
  const e = result.data;
  return {
    status: "done",
    message: "Export requested. A different person must approve it before anything is built.",
    details: [
      { label: "Reference", value: e.export_id },
      { label: "Archive", value: e.archive_id },
      { label: "Purpose", value: e.purpose },
      { label: "Requested", value: formatDateTime(e.created_at) },
    ],
  };
}

const COMMANDS: ExportCommand[] = ["approve", "build", "seal", "deliver", "revoke"];

const DONE: Record<ExportCommand, string> = {
  approve: "Approved. It can now be built.",
  build: "Package built from the archive. Seal it to fix it.",
  seal: "Sealed. The package can no longer change.",
  deliver: "Delivered, and the delivery is on record.",
  revoke: "Revoked. The package is withdrawn and this is final.",
};

export async function exportCommandAction(_prev: ExportRequestResult, fd: FormData): Promise<ExportRequestResult> {
  const identity = await requireWriter();
  if (!identity) return EXPORT_EXPIRED;
  const id = field(fd, "id");
  const command = field(fd, "command") as ExportCommand;
  const version = Number(field(fd, "version"));
  if (!UUID.test(id) || !COMMANDS.includes(command)) return exportBad("Nothing was selected.");
  if (!Number.isInteger(version) || version < 1) return exportBad("The export's version is missing. Reload the page and try again.");

  let body: Record<string, string> | undefined;
  if (command === "deliver") {
    const to = field(fd, "delivered_to_principal_id");
    const channel = field(fd, "delivery_channel");
    if (!to) return exportBad("Name the person it is delivered to.");
    if (!channel) return exportBad("Say how it is delivered.");
    if (channel.length > 256) return exportBad("The delivery channel is limited to 256 characters.");
    body = { delivered_to_principal_id: to, delivery_channel: channel };
  }
  if (command === "revoke") {
    const reason = field(fd, "reason");
    if (!reason) return exportBad("A revocation needs a reason.");
    if (reason.length > 2000) return exportBad("The reason is limited to 2,000 characters.");
    body = { reason };
  }

  const result = await exportCommand({ identity, exportId: id, command, version, body });
  if (!result.ok) return exportFail(result.error);
  refresh();
  const e = result.data;
  return {
    status: "done",
    message: DONE[command],
    details: [
      { label: "Step", value: COMMAND_LABEL[command] },
      { label: "Now", value: e.status },
      ...(e.seal_digest ? [{ label: "Seal digest (SHA-256)", value: e.seal_digest }] : []),
      { label: "Version", value: `v${e.version}` },
    ],
  };
}

export async function sealArchiveAction(_prev: ExportRequestResult, fd: FormData): Promise<ExportRequestResult> {
  const identity = await requireWriter();
  if (!identity) return EXPORT_EXPIRED;
  const from = Number(field(fd, "from_sequence"));
  const to = Number(field(fd, "to_sequence"));
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < 1) return exportBad("Give the first and last event number as whole numbers from 1.");
  if (to < from) return exportBad("The last event number must not be before the first.");

  const result = await sealArchive({ identity, fromSequence: from, toSequence: to, idempotencyKey: field(fd, "idempotency_key") || undefined });
  if (!result.ok) {
    const code = typeof (result.error.body as { code?: unknown } | undefined)?.code === "string" ? (result.error.body as { code: string }).code : "";
    if (code === "chain_broken") return { status: "refused", message: "The hash chain is broken inside that range, so no archive was made. Investigate the chain first." };
    if (code === "empty_range") return { status: "refused", message: "No events exist in that range." };
    return exportFail(result.error);
  }
  refresh();
  const a = result.data;
  return {
    status: "done",
    message: "Archive sealed. An export can now be requested from it.",
    details: [
      { label: "Reference", value: a.archive_id },
      { label: "Events", value: `${a.from_sequence}–${a.to_sequence} (${a.event_count})` },
      { label: "Digest (SHA-256)", value: a.archive_digest },
    ],
  };
}
