"use server";

// Server Actions behind the Tenants & Entities console's dialogs
// (components/admin/tenants/console/actions-client.tsx). Each returns the
// shared AuthzResult, so ActionDialog shows a refusal beside the form and a
// success (or "submitted for approval") as a plain result.
//
// The registry decides everything: who may act, which lifecycle moves are
// legal, which changes need an independent approver (it answers 202 with an
// approval request), and whether the record changed underneath the page (the
// tenant command carries the version the page read). The console only catches
// the slips it can see before a round trip. Server Actions are reachable by
// direct POST, so the session is verified inside each one. No action refreshes
// the page itself: the dialog does that when the reader closes the result.

import { cookies } from "next/headers";
import { SESSION_COOKIE, decodeSession, toIdentity, type SessionIdentity } from "@/lib/auth";
import { apiPatch, apiPost, type ApiError, type ApiWriteResult } from "@/lib/api/client";
import { BILLING_CLASSIFICATIONS, ENTITY_STATUS_TRANSITIONS, ENTITY_TYPES, isUuid, type LegalEntity, type Workspace } from "@/lib/api/tenants";
import {
  COMMANDS_BY_STATE,
  TENANT_COMMAND_LABELS,
  approveApprovalRequest,
  changeDefaultLocale,
  changeLegalName,
  executeTenantCommand,
  rejectApprovalRequest,
} from "@/lib/api/tenants-org";
import { commandLabel, entityStatus, envLabel } from "@/lib/tenants-console";
import type { AuthzResult } from "@/app/admin/authorization/state";

const EXPIRED: AuthzResult = { status: "signin", message: "Your session has expired. Sign in again." };

async function requireIdentity(): Promise<SessionIdentity | null> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.email || !session.principalId || !session.tenantId) return null;
  return toIdentity(session);
}

function text(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

function plain(message: string): string {
  // The registry prefixes refusals with an error class ("invalid input: …").
  const m = message.replace(/^[a-z ]+:\s*/i, "");
  return m ? m[0].toUpperCase() + m.slice(1) : message;
}

function fail(error: ApiError, what: string): AuthzResult {
  if (error.status === 401) return { status: "signin", message: "The registry did not accept your sign-in. Sign in again, then repeat the change." };
  if (error.status === 403)
    return { status: "refused", message: `Your role is not allowed to ${what} here, or the tenant may not make changes in its current state. Nothing was changed.` };
  if (error.status === 409)
    return /version|changed|stale/i.test(error.message)
      ? { status: "refused", message: "This record changed while the page was open, so nothing was applied. Close this, reload, and try again." }
      : { status: "refused", message: `${plain(error.message)} Nothing was changed.` };
  if (error.status === 503)
    return { status: "error", message: "A service the registry checks with could not be reached, so it refused rather than guess. Nothing was changed. Try again in a minute." };
  if (error.status && error.status >= 400 && error.status < 500) return { status: "refused", message: `${plain(error.message)} Nothing was changed.` };
  if (error.kind === "unreachable" || error.kind === "timeout")
    return { status: "error", message: "The tenant registry could not be reached, so nothing was changed. Try again in a minute." };
  return { status: "error", message: plain(error.message) };
}

/** A 202 is a filed approval request, not an applied change. */
function pendingOrDone<T>(r: ApiWriteResult<T>, done: string, pending: string): AuthzResult {
  if (!r.ok) return { status: "error", message: "" };
  return r.status === 202 ? { status: "pending", message: pending } : { status: "done", message: done };
}

// ── add a legal entity ───────────────────────────────────────────────────────

export async function addEntityAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const legalName = text(fd, "legal_name");
  const code = text(fd, "entity_code").toUpperCase();
  const type = text(fd, "entity_type");
  const jurisdiction = text(fd, "primary_jurisdiction_id");
  const policy = text(fd, "data_residency_policy_id");
  const calendar = text(fd, "fiscal_calendar_id") || text(fd, "fiscal_calendar_other");
  const currency = text(fd, "default_currency_code").toUpperCase();
  const office = { line1: text(fd, "office_line1"), city: text(fd, "office_city"), postcode: text(fd, "office_postcode"), country: text(fd, "office_country").toUpperCase() };

  if (!legalName || !code) return { status: "refused", message: "Give the entity its legal name and a short code." };
  if (!(ENTITY_TYPES as readonly string[]).includes(type)) return { status: "refused", message: "Choose what kind of entity it is." };
  if (!isUuid(jurisdiction)) return { status: "refused", message: "Choose the country or jurisdiction it is registered in." };
  if (!isUuid(policy)) return { status: "refused", message: "Choose where its data must live (a residency policy)." };
  if (!isUuid(calendar)) return { status: "refused", message: "Choose its fiscal calendar, or paste a fiscal calendar ID." };
  if (!/^[A-Z]{3}$/.test(currency)) return { status: "refused", message: "The currency must be a 3-letter code, e.g. GBP." };
  if (!office.line1 || !office.city || !office.country) return { status: "refused", message: "Enter the registered office: street, city and country." };

  const r = await apiPost<LegalEntity>(
    "tenantRegistry",
    "/v1/entities",
    {
      tenant_id: identity.tenantId,
      entity_code: code,
      legal_name: legalName,
      trading_name: text(fd, "trading_name") || undefined,
      entity_type: type,
      registration_number: text(fd, "registration_number") || undefined,
      default_currency_code: currency,
      fiscal_calendar_id: calendar,
      primary_jurisdiction_id: jurisdiction,
      data_residency_policy_id: policy,
      registered_office: office,
      source_evidence_ref: text(fd, "source_evidence_ref") || undefined,
      correlation_id: text(fd, "correlation_id") || undefined,
    },
    { identity, correlationId: text(fd, "correlation_id") || undefined },
  );
  if (!r.ok) return fail(r.error, "add a legal entity");
  if (r.status === 202) return { status: "pending", message: `${legalName} was filed for approval. It is added once a second person approves it.` };
  return {
    status: "done",
    message: `${r.data.legal_name} was added as ${r.data.entity_code}. Its status is ${entityStatus(r.data.entity_status).label}.`,
    details: [
      { label: "Entity ID", value: r.data.legal_entity_id },
      { label: "Code", value: r.data.entity_code },
    ],
  };
}

// ── add a workspace ──────────────────────────────────────────────────────────

export async function addWorkspaceAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const name = text(fd, "name");
  const env = text(fd, "billing_classification");
  const entity = text(fd, "legal_entity_id");
  if (!name) return { status: "refused", message: "Give the workspace a name." };
  if (!(BILLING_CLASSIFICATIONS as readonly string[]).includes(env)) return { status: "refused", message: "Choose what the workspace is for (its environment)." };
  if (entity && !isUuid(entity)) return { status: "refused", message: "That legal entity is not valid." };

  const r = await apiPost<Workspace>(
    "tenantRegistry",
    "/v1/workspaces",
    {
      tenant_id: identity.tenantId,
      legal_entity_id: entity || undefined,
      name,
      business_unit: text(fd, "business_unit") || undefined,
      billing_classification: env,
      correlation_id: text(fd, "correlation_id") || undefined,
    },
    { identity, correlationId: text(fd, "correlation_id") || undefined },
  );
  if (!r.ok) return fail(r.error, "add a workspace");
  return {
    status: "done",
    message: `Workspace “${r.data.name}” was added (${envLabel(r.data.billing_classification)}).`,
    details: [{ label: "Workspace ID", value: r.data.workspace_id }],
  };
}

// ── change the tenant ────────────────────────────────────────────────────────

export async function changeTenantAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const tenantId = text(fd, "tenant_id");
  const change = text(fd, "change");
  const reason = text(fd, "reason");
  const state = text(fd, "lifecycle_state");
  const version = Number(text(fd, "version"));
  const correlationId = text(fd, "correlation_id") || undefined;
  if (tenantId !== identity.tenantId) return { status: "refused", message: "You can only change your own tenant." };
  if (!reason) return { status: "refused", message: "Say why. The reason is kept in the tenant's lifecycle history." };

  if (change === "locale") {
    const locale = text(fd, "primary_locale");
    const tz = text(fd, "primary_timezone");
    if (!locale && !tz) return { status: "refused", message: "Change the language or the time zone (or both)." };
    const r = await changeDefaultLocale(
      tenantId,
      { primary_locale: locale || undefined, primary_timezone: tz || undefined, reason, expected_version: Number.isFinite(version) ? version : undefined, correlation_id: correlationId },
      identity,
      correlationId,
    );
    if (!r.ok) return fail(r.error, "change the tenant's defaults");
    return { status: "done", message: `Defaults changed: language ${r.data.primary_locale}, time zone ${r.data.primary_timezone}.` };
  }

  const allowed = COMMANDS_BY_STATE[state] ?? [];
  if (!(allowed as readonly string[]).includes(change))
    return { status: "refused", message: `That change is not possible while the tenant is ${state.toLowerCase() || "in this state"}.` };
  const r = await executeTenantCommand(
    tenantId,
    change,
    { reason, expected_version: Number.isFinite(version) ? version : undefined, correlation_id: correlationId },
    identity,
    correlationId,
  );
  if (!r.ok) return fail(r.error, `${(TENANT_COMMAND_LABELS[change] ?? change).toLowerCase()} the tenant`);
  if (r.status === 202)
    return {
      status: "pending",
      message: `${commandLabel(change)} was filed. It needs a second person to approve it; nothing changes until they do. It is listed under Change history › Open.`,
    };
  return {
    status: "done",
    message: `${commandLabel(change)}: the tenant moved from ${r.data.from_state.toLowerCase()} to ${r.data.to_state.toLowerCase()}.`,
  };
}

// ── change an entity ─────────────────────────────────────────────────────────

export async function changeEntityAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const id = text(fd, "legal_entity_id");
  const change = text(fd, "change");
  const current = text(fd, "entity_status");
  const correlationId = text(fd, "correlation_id") || undefined;
  if (!isUuid(id)) return { status: "refused", message: "That entity is not valid." };

  if (change === "status") {
    const to = text(fd, "new_status");
    if (!(ENTITY_STATUS_TRANSITIONS[current] ?? []).includes(to))
      return { status: "refused", message: `A ${current.toLowerCase()} entity cannot become ${to.toLowerCase() || "that"}.` };
    const r = await apiPost<void>("tenantRegistry", `/v1/entities/${id}/status`, { new_status: to, correlation_id: correlationId ?? "" }, { identity, correlationId, ifMatch: versionTag(fd) });
    if (!r.ok) return fail(r.error, "change this entity's status");
    return pendingOrDone(r, `The entity is now ${entityStatus(to).label.toLowerCase()}.`, "The status change was filed for approval. Nothing changes until a second person approves it.");
  }

  if (change === "trading_name") {
    const name = text(fd, "trading_name");
    const r = await apiPatch<LegalEntity>("tenantRegistry", `/v1/entities/${id}`, { trading_name: name || null, correlation_id: correlationId ?? "" }, { identity, correlationId, ifMatch: versionTag(fd) });
    if (!r.ok) return fail(r.error, "change the trading name");
    return { status: "done", message: name ? `Trading name set to “${name}”.` : "Trading name cleared." };
  }

  if (change === "legal_name") {
    const name = text(fd, "legal_name");
    const evidence = text(fd, "source_evidence_ref");
    if (!name) return { status: "refused", message: "Enter the new legal name." };
    if (!evidence) return { status: "refused", message: "Give the evidence for the new name (for example the registry filing reference)." };
    const version = Number(text(fd, "version"));
    const r = await changeLegalName(
      id,
      {
        legal_name: name,
        source_evidence_ref: evidence,
        effective_from: text(fd, "effective_from") ? `${text(fd, "effective_from")}T00:00:00Z` : undefined,
        expected_version: Number.isFinite(version) && version > 0 ? version : undefined,
        correlation_id: correlationId,
      },
      identity,
      correlationId,
    );
    if (!r.ok) return fail(r.error, "rename this entity");
    return pendingOrDone(
      r,
      `The legal name is now “${name}”. The old name stays on record for the dates it applied.`,
      `The rename to “${name}” was filed. A second person must approve it; until then the current name stays.`,
    );
  }

  return { status: "refused", message: "Choose what to change." };
}

// tenant-entity-registry-svc refuses a change to an existing workspace or
// entity without If-Match (428 precondition_required), and a stale one with
// 412, so a change made on a screen someone else has since changed is never
// applied over theirs. The version is the one the dialog was opened with.
function versionTag(fd: FormData): string | undefined {
  const v = Number(text(fd, "version"));
  return Number.isFinite(v) && v > 0 ? `"v${v}"` : undefined;
}

// ── change a workspace ───────────────────────────────────────────────────────

export async function changeWorkspaceAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;
  const id = text(fd, "workspace_id");
  const name = text(fd, "name");
  const env = text(fd, "billing_classification");
  const correlationId = text(fd, "correlation_id") || undefined;
  if (!isUuid(id)) return { status: "refused", message: "That workspace is not valid." };
  if (!name) return { status: "refused", message: "A workspace needs a name." };
  if (!(BILLING_CLASSIFICATIONS as readonly string[]).includes(env)) return { status: "refused", message: "Choose what the workspace is for." };
  const r = await apiPatch<Workspace>(
    "tenantRegistry",
    `/v1/workspaces/${id}`,
    { name, business_unit: text(fd, "business_unit"), billing_classification: env, correlation_id: correlationId ?? "" },
    { identity, correlationId, ifMatch: versionTag(fd) },
  );
  if (!r.ok) return fail(r.error, "change this workspace");
  return { status: "done", message: `Workspace “${r.data.name}” saved (${envLabel(r.data.billing_classification)}).` };
}

// ── decide a change request ──────────────────────────────────────────────────

export async function decideApprovalAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;
  const id = text(fd, "approval_request_id");
  const decision = text(fd, "decision");
  const fingerprint = text(fd, "payload_fingerprint");
  const note = text(fd, "decision_note");
  const correlationId = text(fd, "correlation_id") || undefined;
  if (!isUuid(id) || !fingerprint) return { status: "refused", message: "That request is not valid." };
  if (decision === "reject" && !note) return { status: "refused", message: "Say why you are turning it down. The requester will see it." };

  const body = { payload_fingerprint: fingerprint, decision_note: note || undefined, correlation_id: correlationId };
  const r = decision === "approve" ? await approveApprovalRequest(id, body, identity, correlationId) : await rejectApprovalRequest(id, body, identity, correlationId);
  if (!r.ok) {
    if (r.error.status === 403 || /self|same principal|maker/i.test(r.error.message))
      return { status: "refused", message: "You cannot decide this request: the person who asked for a change may not approve it, and your role must allow approving it." };
    return fail(r.error, "decide this request");
  }
  return decision === "approve"
    ? { status: "done", message: "Approved. The change has been applied." }
    : { status: "done", message: "Turned down. Nothing was changed." };
}
