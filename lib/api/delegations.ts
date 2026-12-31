// delegated-authority-svc (:8136) — the register of who may act for whom.
//
// A delegation grant is one principal handing another the ability to act as if
// authorized for a single action_type, on a single legal entity, between two
// timestamps. Per docs/architecture/03-microservices.md §9.3 the service
// "maintains time-bound, scope-bound, approval-bound delegated authority
// chains," under one hard constraint: delegated authority must never exceed
// the delegator's own.
//
// Five properties shape this page, and four of them were gaps until 18 Aug:
//
//  1. A PRINCIPAL MAY ONLY DELEGATE THEIR OWN AUTHORITY. The delegator is the
//     caller. Naming somebody else as delegator needs DELEGATION_ADMINISTER on
//     the entity — a separate grant, held by delegation administrators and
//     almost nobody else. Until this pass the delegator was simply a field in
//     the request body: the service checked that the NAMED delegator held the
//     authority, and never that the caller had any right to give it away, so
//     DELEGATION_CREATE alone let a principal name a colleague as delegator,
//     name themselves as delegate, and mint themselves that colleague's
//     authority.
//  2. AN ADMINISTRATOR MAY NOT BE THE BENEFICIARY. Even with the administer
//     grant, a delegation created for someone else may not name its creator as
//     the delegate. Administering delegations between other people is a real
//     administrative power; being the beneficiary of one you created is the
//     same escalation by a longer route.
//  3. A READ IS SCOPED ONE OF TWO WAYS. With a legal entity, the caller needs
//     DELEGATION_VIEW on it and sees that entity's register. Without one, the
//     answer is the delegations the caller is personally party to. There is no
//     third mode: an unscoped read used to skip authorization entirely and
//     return the tenant's complete map of who may act for whom.
//  4. EXPIRY IS ENFORCED, NOT OBSERVED. A background sweeper ends due grants in
//     every tenant within EXPIRY_SWEEP_INTERVAL (30s by default) and publishes
//     authority.expired then; the read paths also sweep their own tenant, so
//     the status shown here is current as of this request AND does not depend
//     on this request having been made.
//
//     This used to be the other way round — nothing swept in the background,
//     and a due grant flipped only when somebody read the register. A tenant
//     whose register nobody opened therefore expired nothing at all, and its
//     delegates kept authority indefinitely with no authority.expired ever
//     published to end their sessions.
//
//     For the same reason expired_at is the moment the authority ENDED (its
//     effective_to), not the moment the sweep noticed. A duration computed
//     from updated_at is the observation time, which is a different fact.
//  5. NOTHING IS EVER DELETED. ACTIVE goes to REVOKED (explicitly) or EXPIRED
//     (by time), both terminal. The history is the evidence of what authority
//     was held and when, which is the whole point of the register.

import { apiGet, apiPost, type ApiResult, type ApiWriteResult, type Identity } from "./client";

/** Wire shape. Field names match the Go json tags exactly. */
export type DelegationGrant = {
  delegation_id: string;
  tenant_id: string;
  legal_entity_id: string;
  delegator_principal_id: string;
  delegate_principal_id: string;
  action_type: string;
  effective_from: string;
  effective_to: string;
  status: DelegationStatus;
  created_by_principal_id: string;
  correlation_id: string;
  created_at: string;
  updated_at: string;
  revoked_by_principal_id?: string | null;
  revoked_at?: string | null;
  expired_at?: string | null;
  /** Optional monetary ceiling in minor units, with its ISO 4217 currency. */
  authority_limit_cents?: number | null;
  authority_limit_currency?: string | null;
  /** Optional ceiling on how many times the action may be taken. */
  authority_limit_quantity?: number | null;
  /** Optimistic-locking version; every change sends it back as expected_version. */
  version?: number;
  /** Why the authority was delegated (required on create; evidence). */
  reason?: string;
  approved_by_principal_id?: string | null;
  approved_at?: string | null;
  approval_method?: "DELEGATOR_SELF" | "DELEGATOR_APPROVAL" | "ADMINISTRATOR_APPROVAL" | "WORKFLOW_APPROVAL" | "LEGACY_UNRECORDED" | null;
  suspended_by_principal_id?: string | null;
  suspended_at?: string | null;
  suspension_reason?: string | null;
  revocation_reason?: string | null;
  /**
   * Approval-bound (30 Dec 2026): the action type was in the deployment's
   * APPROVAL_BOUND_ACTIONS at creation, so the grant becomes ACTIVE only
   * through an APPROVED workflow-svc approval.
   */
  workflow_bound?: boolean;
  /** The workflow-svc approval opened for it, and who it was sent to. */
  approval_workflow_id?: string | null;
  approval_workflow_approver_id?: string | null;
};

/**
 * ORG-06: PROPOSED → ACTIVE → SUSPENDED ⇄ ACTIVE; REVOKED (explicit) and
 * EXPIRED (by time, from any non-terminal state) are terminal. A grant the
 * delegator makes of their own authority starts ACTIVE; one made on someone
 * else's behalf starts PROPOSED and confers nothing until approved.
 */
export const DELEGATION_STATUSES = ["PROPOSED", "ACTIVE", "SUSPENDED", "REVOKED", "EXPIRED"] as const;
export type DelegationStatus = (typeof DELEGATION_STATUSES)[number];

/**
 * Read the delegation register.
 *
 * Passing legalEntityId is what makes this an ENTITY read rather than a
 * personal one, and the two answer different questions:
 *
 *   - with it:    every delegation on that entity, requiring DELEGATION_VIEW.
 *   - without it: only the delegations the caller is delegator or delegate of.
 *
 * The second is not a degraded version of the first — it is the caller's own
 * involvement, and it is all an unprivileged principal is entitled to. Asking
 * for another principal's delegations without an entity scope is a 403, not an
 * empty list, because "you may not ask" and "there are none" are different
 * answers and only one of them is reassuring.
 */
export async function listDelegations(params: {
  identity: Identity;
  legalEntityId?: string;
  delegatorPrincipalId?: string;
  delegatePrincipalId?: string;
  status?: DelegationStatus;
  limit?: number;
  offset?: number;
  /** A next cursor this read returned (X-Next-Cursor); cannot be combined with offset or asOf. */
  cursor?: string;
  /** RFC 3339: the grants that were in force at that instant, from the append-only history. */
  asOf?: string;
  /** Receives the next page's cursor, or null when this was the last page. */
  onNextCursor?: (cursor: string | null) => void;
}): Promise<ApiResult<DelegationGrant[]>> {
  return apiGet<DelegationGrant[]>("delegatedAuthority", "/v1/delegations/", {
    identity: params.identity,
    query: {
      legal_entity_id: params.legalEntityId,
      delegator_principal_id: params.delegatorPrincipalId,
      delegate_principal_id: params.delegatePrincipalId,
      status: params.status,
      limit: params.limit,
      offset: params.offset,
      cursor: params.cursor,
      as_of: params.asOf,
    },
    onHeaders: params.onNextCursor ? (h) => params.onNextCursor!(h.get("X-Next-Cursor")) : undefined,
  });
}

/**
 * Read a whole register by following the keyset cursor (API-4), up to
 * `maxPages` pages of `limit` rows. `truncated` says rows were left unread,
 * so a caller can name that instead of showing a short register as complete.
 */
export async function listAllDelegations(params: {
  identity: Identity;
  legalEntityId?: string;
  limit?: number;
  maxPages?: number;
}): Promise<ApiResult<DelegationGrant[]> & { truncated?: boolean }> {
  const limit = params.limit ?? 500;
  const maxPages = params.maxPages ?? 5;
  const rows: DelegationGrant[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const box: { next: string | null } = { next: null };
    const r = await listDelegations({
      identity: params.identity,
      legalEntityId: params.legalEntityId,
      limit,
      cursor,
      onNextCursor: (c) => (box.next = c),
    });
    if (!r.ok) return page === 0 ? r : { ok: true, data: rows, truncated: true };
    rows.push(...r.data);
    if (!box.next || r.data.length < limit) return { ok: true, data: rows, truncated: false };
    cursor = box.next;
  }
  return { ok: true, data: rows, truncated: true };
}

// ── evidence reads (29 Dec 2026) ──────────────────────────────────────────────
//
// Three facts the service always recorded and, until 29 Dec, never served:
// every transition of a grant, every refused attempt, and the register in
// figures. Scoped like the register: with legalEntityId the reader needs
// DELEGATION_VIEW there; without it the answer is their own.

export type HistoryTransition = "PROPOSED" | "APPROVAL_REQUESTED" | "ACTIVATED" | "SUSPENDED" | "RESUMED" | "EXTENDED" | "REVOKED" | "EXPIRED";

/** One row of the append-only delegation_history, with the grant's scope. */
export type HistoryEntry = {
  history_id: number;
  delegation_id: string;
  version: number;
  transition: HistoryTransition;
  status: DelegationStatus;
  effective_from: string;
  effective_to: string;
  /** Who made the change; `system:expiry` for the expiry sweeper. */
  actor_principal_id: string;
  reason?: string | null;
  recorded_at: string;
  legal_entity_id: string;
  delegator_principal_id: string;
  delegate_principal_id: string;
  action_type: string;
};

/** One refused attempt to grant or widen authority. */
export type RefusedEscalation = {
  refused_id: string;
  legal_entity_id: string;
  caller_principal_id: string;
  delegator_principal_id: string;
  delegate_principal_id: string;
  action_type: string;
  effective_from: string;
  effective_to: string;
  refusal_reason: string;
  correlation_id?: string;
  request_id?: string;
  source_channel?: string;
  refused_at: string;
};

export type DelegationSummary = {
  scope: "entity" | "self";
  legal_entity_id?: string;
  as_at: string;
  total: number;
  by_status: Record<string, number>;
  in_force: number;
  scheduled: number;
  expiring_soon: number;
  expiring_within_days: number;
  awaiting_approval: number;
  on_behalf_live: number;
  capped_live: number;
  refusals_30d: number;
  by_action: { action_type: string; in_force: number; live: number }[];
};

/** Every transition of one grant, oldest first (a party, or DELEGATION_VIEW on its entity). */
export async function getDelegationHistory(params: { identity: Identity; delegationId: string }): Promise<ApiResult<HistoryEntry[]>> {
  return apiGet<HistoryEntry[]>("delegatedAuthority", `/v1/delegations/${encodeURIComponent(params.delegationId)}/history`, {
    identity: params.identity,
  });
}

/** Follow a cursor-paged evidence read up to maxPages. */
async function followPages<T>(
  path: string,
  identity: Identity,
  query: Record<string, string | number | undefined>,
  maxPages: number,
): Promise<ApiResult<T[]> & { truncated?: boolean }> {
  const out: T[] = [];
  let cursor: string | undefined;
  const limit = Number(query.limit ?? 500);
  for (let page = 0; page < maxPages; page++) {
    const box: { next: string | null } = { next: null };
    const r = await apiGet<T[]>("delegatedAuthority", path, {
      identity,
      query: { ...query, limit, cursor },
      onHeaders: (h) => (box.next = h.get("X-Next-Cursor")),
    });
    if (!r.ok) return page === 0 ? r : { ok: true, data: out, truncated: true };
    out.push(...r.data);
    if (!box.next || r.data.length < limit) return { ok: true, data: out, truncated: false };
    cursor = box.next;
  }
  return { ok: true, data: out, truncated: true };
}

/** The register's lifecycle event log, newest first. */
export async function listDelegationHistory(params: {
  identity: Identity;
  legalEntityId?: string;
  transition?: HistoryTransition;
  limit?: number;
  maxPages?: number;
}): Promise<ApiResult<HistoryEntry[]> & { truncated?: boolean }> {
  return followPages<HistoryEntry>(
    "/v1/delegations/history",
    params.identity,
    { legal_entity_id: params.legalEntityId, transition: params.transition, limit: params.limit ?? 500 },
    params.maxPages ?? 2,
  );
}

/** Refused attempts, newest first: the entity's (DELEGATION_VIEW), or the reader's own and those naming them as delegator. */
export async function listDelegationRefusals(params: {
  identity: Identity;
  legalEntityId?: string;
  refusalReason?: string;
  limit?: number;
  maxPages?: number;
}): Promise<ApiResult<RefusedEscalation[]> & { truncated?: boolean }> {
  return followPages<RefusedEscalation>(
    "/v1/delegations/refusals",
    params.identity,
    { legal_entity_id: params.legalEntityId, refusal_reason: params.refusalReason, limit: params.limit ?? 500 },
    params.maxPages ?? 2,
  );
}

export async function getDelegationSummary(params: {
  identity: Identity;
  legalEntityId?: string;
  expiringWithinDays?: number;
}): Promise<ApiResult<DelegationSummary>> {
  return apiGet<DelegationSummary>("delegatedAuthority", "/v1/delegations/summary", {
    identity: params.identity,
    query: { legal_entity_id: params.legalEntityId, expiring_within_days: params.expiringWithinDays },
  });
}

export type DelegationChainStep = {
  step_number: number;
  delegation_id: string;
  delegator_principal_id: string;
  delegate_principal_id: string;
  action_type: string;
  effective_from: string;
  effective_to: string;
  status: DelegationStatus;
};

/** ExplainDelegationChain: every link by which authority flows from one person to another now (DELEGATION_VIEW). */
export async function explainDelegationChain(params: {
  identity: Identity;
  legalEntityId: string;
  startPrincipalId: string;
  targetPrincipalId: string;
  actionType: string;
}): Promise<ApiResult<{ found: boolean; chain: DelegationChainStep[] }>> {
  return apiGet<{ found: boolean; chain: DelegationChainStep[] }>("delegatedAuthority", "/v1/delegations/explain", {
    identity: { ...params.identity, legalEntityId: params.legalEntityId },
    query: {
      legal_entity_id: params.legalEntityId,
      start_principal_id: params.startPrincipalId,
      target_principal_id: params.targetPrincipalId,
      action_type: params.actionType,
    },
  });
}

export async function getDelegation(params: {
  identity: Identity;
  delegationId: string;
}): Promise<ApiResult<DelegationGrant>> {
  return apiGet<DelegationGrant>(
    "delegatedAuthority",
    `/v1/delegations/${encodeURIComponent(params.delegationId)}`,
    { identity: params.identity },
  );
}

/**
 * Grant a delegation.
 *
 * correlationId is the idempotency key: the service is idempotent on
 * (tenant_id, correlation_id), so a retried submission resolves to the original
 * grant rather than a second one. Generate it once per submission, never per
 * attempt.
 *
 * delegatorPrincipalId is sent explicitly even though the service now requires
 * it to be the caller for an ordinary grant. It is in the wire contract, an
 * administrator legitimately sets it to someone else, and a client that
 * silently substituted the caller would hide the 403 that tells an operator
 * they lack DELEGATION_ADMINISTER.
 */
export async function createDelegation(params: {
  identity: Identity;
  legalEntityId: string;
  delegatorPrincipalId: string;
  delegatePrincipalId: string;
  actionType: string;
  effectiveFrom: string;
  effectiveTo: string;
  correlationId: string;
  /** Required by the service (ORG-06 evidence): why the authority is delegated. */
  reason: string;
  /** Ask for a PROPOSED grant even when delegating your own authority. */
  propose?: boolean;
  authorityLimitCents?: number;
  authorityLimitCurrency?: string;
  authorityLimitQuantity?: number;
}): Promise<ApiWriteResult<DelegationGrant>> {
  return apiPost<DelegationGrant>(
    "delegatedAuthority",
    "/v1/delegations/",
    {
      legal_entity_id: params.legalEntityId,
      delegator_principal_id: params.delegatorPrincipalId,
      delegate_principal_id: params.delegatePrincipalId,
      action_type: params.actionType,
      effective_from: params.effectiveFrom,
      effective_to: params.effectiveTo,
      correlation_id: params.correlationId,
      reason: params.reason,
      propose: params.propose || undefined,
      authority_limit_cents: params.authorityLimitCents,
      authority_limit_currency: params.authorityLimitCurrency,
      authority_limit_quantity: params.authorityLimitQuantity,
    },
    // The write is checked against the grant's own entity, so the envelope
    // names that entity rather than whichever one the session defaults to.
    { identity: { ...params.identity, legalEntityId: params.legalEntityId }, correlationId: params.correlationId },
  );
}

/**
 * The four state changes on an existing grant. Each carries the version the
 * caller read (409 version_mismatch if the grant moved since; 428 without it),
 * so a change made on a stale screen fails instead of overwriting.
 *
 *  - activate: PROPOSED → ACTIVE (the delegator, or an administrator who is
 *    neither maker nor delegate);
 *  - suspend:  ACTIVE → SUSPENDED, reason required; confers nothing until resumed;
 *  - resume:   SUSPENDED → ACTIVE, after the same re-checks as activation;
 *  - revoke:   any non-terminal → REVOKED, reason required. Terminal.
 */
export type DelegationTransition = "activate" | "suspend" | "resume" | "revoke";

export async function transitionDelegation(params: {
  identity: Identity;
  delegationId: string;
  /** The grant's own legal entity: the write is authorized against it. */
  legalEntityId: string;
  transition: DelegationTransition;
  expectedVersion: number;
  reason?: string;
}): Promise<ApiWriteResult<DelegationGrant>> {
  return apiPost<DelegationGrant>(
    "delegatedAuthority",
    `/v1/delegations/${encodeURIComponent(params.delegationId)}/${params.transition}?expected_version=${params.expectedVersion}`,
    params.reason ? { reason: params.reason } : {},
    { identity: { ...params.identity, legalEntityId: params.legalEntityId } },
  );
}

/** GET /v1/delegations/approval-policy: the action types that need a workflow approval. */
export type ApprovalPolicy = {
  approval_bound_actions: string[];
  approver_rule: string;
  workflow_type: string;
  workflow_available: boolean;
};

export async function getApprovalPolicy(params: { identity: Identity }): Promise<ApiResult<ApprovalPolicy>> {
  return apiGet<ApprovalPolicy>("delegatedAuthority", "/v1/delegations/approval-policy", { identity: params.identity });
}

/**
 * Open the workflow-svc approval of an approval-bound PROPOSED grant, addressed
 * to a person who is not its maker, delegator or delegate and who holds the
 * action in their own right. The grant stays PROPOSED; activate records the
 * approval once it is APPROVED.
 */
export async function requestDelegationApproval(params: {
  identity: Identity;
  delegationId: string;
  legalEntityId: string;
  expectedVersion: number;
  approverPrincipalId: string;
  reason: string;
}): Promise<ApiWriteResult<DelegationGrant>> {
  return apiPost<DelegationGrant>(
    "delegatedAuthority",
    `/v1/delegations/${encodeURIComponent(params.delegationId)}/request-approval?expected_version=${params.expectedVersion}`,
    { approver_principal_id: params.approverPrincipalId, reason: params.reason },
    { identity: { ...params.identity, legalEntityId: params.legalEntityId } },
  );
}

/** Revoke a delegation. Terminal; a revoked grant cannot be reinstated. */
export async function revokeDelegation(params: {
  identity: Identity;
  delegationId: string;
  legalEntityId: string;
  expectedVersion: number;
  reason: string;
}): Promise<ApiWriteResult<DelegationGrant>> {
  return transitionDelegation({ ...params, transition: "revoke" });
}

/**
 * Move an ACTIVE grant's end later. The delegator or a DELEGATION_ADMINISTER
 * holder; re-checks the delegator's authority, limit and SoD. A grant whose
 * window already ended is not revived (409 lapsed).
 */
export async function extendDelegation(params: {
  identity: Identity;
  delegationId: string;
  legalEntityId: string;
  expectedVersion: number;
  newEffectiveTo: string;
  correlationId: string;
  reason: string;
}): Promise<ApiWriteResult<DelegationGrant>> {
  return apiPost<DelegationGrant>(
    "delegatedAuthority",
    `/v1/delegations/${encodeURIComponent(params.delegationId)}/extend?expected_version=${params.expectedVersion}`,
    {
      delegation_id: params.delegationId,
      new_effective_to: params.newEffectiveTo,
      correlation_id: params.correlationId,
      reason: params.reason,
    },
    { identity: { ...params.identity, legalEntityId: params.legalEntityId }, correlationId: params.correlationId },
  );
}

/** The machine code of a refusal (problem+json `code`), when the service sent one. */
export function delegationErrorCode(body: unknown): string | undefined {
  if (body && typeof body === "object" && "code" in body && typeof (body as { code: unknown }).code === "string") {
    return (body as { code: string }).code;
  }
  return undefined;
}

/** Plain sentences for the service's refusal codes (openapi.yaml), checked before the message text. */
const CODE_TEXT: Record<string, string> = {
  delegator_mismatch:
    "You can only delegate authority that is your own. Delegating on someone else's behalf needs DELEGATION_ADMINISTER on this legal entity.",
  self_dealing:
    "You cannot be the person who receives this authority, because you are arranging or changing it yourself.",
  delegator_lacks_authority:
    "The delegator does not hold this authority, so it cannot be delegated. A delegation may never exceed the delegator's own authority.",
  delegator_authority_delegated:
    "The delegator holds this authority only through another delegation, so it cannot be passed on (no onward delegation).",
  delegator_exceeds_limit: "The limit is higher than the delegator's own authority limit for this action. Lower it and try again.",
  sod_conflict: "The delegate would then hold duties that conflict (separation of duties). Choose a different delegate or action.",
  approval_not_segregated:
    "Only the delegator, or an administrator who neither made this grant nor receives it, can approve or resume it.",
  overlap_conflict: "The delegate already holds this action on this entity for an overlapping period.",
  correlation_reused: "This form was already used for a different grant. Close it and open it again.",
  version_mismatch: "Someone changed this delegation after you opened it. Reload the page and try again.",
  // What the service actually answers to a stale expected_version (412, the
  // API-3 If-Match convention); openapi.yaml still documents 409 version_mismatch.
  stale_version: "Someone changed this delegation after you opened it. Reload the page and try again.",
  version_required: "The page did not send the version it read. Reload the page and try again.",
  invalid_transition: "This delegation has already moved on (for example it was revoked or expired), so that step no longer applies.",
  cannot_extend: "Only an active delegation can be extended.",
  lapsed: "Its period has already ended, so it cannot be brought back. Create a new delegation instead.",
  reason_required: "Give a reason. It is kept as evidence with the change.",
  invalid_limit: "The limit is not valid: it must be a positive amount with a 3-letter currency, or a positive count.",
  delegate_is_delegator: "The delegator and the delegate are the same person. A delegation to yourself grants nothing.",
  invalid_time_window: "The end must be after the start.",
  missing_fields: "Some required details are missing.",
  idempotency_mismatch: "This form was already sent with different details. Close it and open it again.",
  invalid_cursor: "The page position was not one the register gave out. Reload the page.",
  invalid_as_of: "The date is not valid.",
  invalid_filter: "A date look-up cannot be combined with a status filter.",
  unknown_transition: "That is not a lifecycle event the register records.",
  unknown_reason: "That is not a refusal reason the register records.",
  invalid_horizon: "The expiry horizon must be between 1 and 90 days.",
  workflow_approval_required:
    "This action needs a workflow approval by a second person before the delegation is in force. Request the approval, then record it once it is approved.",
  approval_not_valid:
    "The workflow approval is not a valid approval of this delegation yet: it must be approved, for this delegation, by someone who is not its maker, delegator or delegate and who holds the action.",
  approver_not_independent: "The approver cannot be the person who made, gives or receives this delegation.",
  approver_lacks_authority: "The approver does not hold this action in their own right on this entity, so they cannot approve delegating it.",
  not_approval_bound: "This delegation does not need a workflow approval; its delegator or an administrator approves it.",
  approval_already_requested: "An approval of this delegation is already open in the workflow. Wait for the approver's decision.",
  approval_already_given: "The approval was already given. Record it to bring the delegation into force.",
  workflow_refused: "The workflow service refused the approval request (for example the approver may not approve on this entity).",
  approval_service_unavailable: "The workflow service could not be reached, so nothing was checked and nothing changed. Try again in a minute.",
  identity_mismatch: "Your sign-in does not match the request. Sign in again.",
  tenant_scope_mismatch: "Your sign-in belongs to a different organisation. Sign in again.",
  not_found: "This delegation is not in your organisation, or you may not read it.",
  forbidden: "Your role is not granted this on this legal entity, so nothing was changed.",
  authz_unavailable: "authorization-svc could not be reached, so nothing was checked and nothing was written. Try again in a minute.",
  store_unavailable: "The delegation register could not be reached, so nothing was written. Try again in a minute.",
};

export function explainDelegationCode(code: string | undefined): string | undefined {
  return code ? CODE_TEXT[code] : undefined;
}

/**
 * Turn a service refusal into something an operator can act on.
 *
 * Most of these are rules the console cannot check for itself, because they
 * depend on grants only authorization-svc knows about — which is exactly when a
 * bare error string leaves the reader with nothing to do next.
 */
export function explainDelegationError(message: string): string {
  if (message.includes("caller may only delegate their own authority")) {
    return "You can only delegate authority that is your own. Creating a delegation on someone else's behalf needs the DELEGATION_ADMINISTER grant on this legal entity — ask a delegation administrator, or set yourself as the delegator.";
  }
  if (message.includes("may not name the caller as delegate")) {
    return "A delegation you create for someone else cannot name you as the delegate. Administering delegations between other people is allowed; routing another principal's authority to yourself is not, however the grant is worded.";
  }
  if (message.includes("delegator does not hold the authority")) {
    return "The delegator does not hold this authority, so it cannot be delegated — a delegation may never exceed the delegator's own authority. Check the action type, or grant it to the delegator first.";
  }
  if (message.includes("delegate_principal_id must differ")) {
    return "The delegator and the delegate are the same principal. A delegation to yourself grants nothing.";
  }
  if (message.includes("effective_to must be after effective_from")) {
    return "The end of the window must be after its start. A delegation with no positive duration is not time-bound at all.";
  }
  if (message.includes("status must be one of")) {
    return "That is not a delegation status. Use PROPOSED, ACTIVE, SUSPENDED, REVOKED or EXPIRED — a misspelled filter would otherwise report that nobody holds any delegated authority.";
  }
  if (message.includes("limit must be between")) {
    return "The register read asked for an out-of-range page. limit must be 1–500 and offset must not be negative.";
  }
  if (message.includes("requires legal_entity_id")) {
    return "Reading another principal's delegations needs a legal entity and DELEGATION_VIEW on it. Without one, you can only see delegations you are party to.";
  }
  if (message.includes("invalid delegation status transition")) {
    return "This delegation is no longer active — it has already been revoked, or it expired. Both are terminal, so there is nothing left to revoke.";
  }
  if (message.includes("delegation not found")) {
    return "No delegation with that id in this tenant.";
  }
  if (message.includes("tenant context missing")) {
    return "The request carried no tenant. Sign in again.";
  }
  if (message.includes("caller identity missing")) {
    return "The register received no verified principal. Sign in again.";
  }
  if (message.includes("authorization-svc unavailable")) {
    return "authorization-svc could not be reached, so no delegation could be checked. Nothing was written — this service fails closed rather than guessing.";
  }
  return message;
}
