"use server";

// Server Actions for delegated-authority-svc (:8136).
//
// Server Actions are reachable by direct POST, not only through this UI, so the
// session is verified inside every action rather than relying on the proxy's
// /admin matcher. That matters more here than on most pages: this register is
// the one that hands one principal another's authority.
//
// The service decides everything that matters — whether the delegator holds
// the authority, the limit, SoD, overlap, who may approve — and its refusal is
// shown in plain words (explainDelegationCode). The console only catches the
// slips it can see before a round trip.
//
// Every change to an existing grant carries the version the page read, so a
// change made on a stale screen fails (409 version_mismatch) instead of
// overwriting someone else's. No action refreshes the page itself: the button
// that started it often exists only in the old status, and the dialog refreshes
// the page when the reader closes the result (ActionDialog refreshOnClose).

import { cookies } from "next/headers";
import { SESSION_COOKIE, decodeSession, toIdentity, type SessionIdentity } from "@/lib/auth";
import type { ApiError } from "@/lib/api/client";
import {
  createDelegation,
  delegationErrorCode,
  explainDelegationChain,
  explainDelegationCode,
  explainDelegationError,
  extendDelegation,
  listDelegations,
  requestDelegationApproval,
  transitionDelegation,
  type DelegationTransition,
} from "@/lib/api/delegations";
import { listPrincipals } from "@/lib/api/identity";
import { person } from "@/lib/directory";
import { actionLabel, grantRef, toMinorUnits } from "@/lib/delegated-authority";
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

/** An ISO instant from the browser (DateTimeField converts local time before submit). */
function instant(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function when(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(iso));
}

function fail(error: ApiError): AuthzResult {
  const code = delegationErrorCode(error.body);
  const plain = explainDelegationCode(code) ?? explainDelegationError(error.message);
  if (error.status === 401) return { status: "signin", message: "The delegation register did not accept your sign-in." };
  if (error.status && error.status >= 400 && error.status < 500) return { status: "refused", message: `${plain} Nothing was changed.` };
  if (error.kind === "unreachable" || error.kind === "timeout")
    return { status: "error", message: "The delegation register could not be reached, so nothing was changed. Try again in a minute." };
  return { status: "error", message: plain };
}

// ── request (create) ─────────────────────────────────────────────────────────

export async function requestDelegationAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const me = identity.principalId;
  const entity = text(fd, "legal_entity_id") || identity.legalEntityId;
  const delegator = text(fd, "delegator_principal_id") || me;
  const delegate = text(fd, "delegate_principal_id");
  const action = text(fd, "action_type").toUpperCase().replace(/\s+/g, "_");
  const from = instant(text(fd, "effective_from"));
  const to = instant(text(fd, "effective_to"));
  const reason = text(fd, "reason");
  const correlationId = text(fd, "correlation_id");
  const amount = text(fd, "limit_amount");
  const currency = text(fd, "limit_currency").toUpperCase();
  const quantity = text(fd, "limit_quantity");

  if (!entity) return { status: "error", message: "Choose the legal entity. A delegation covers one entity." };
  if (!delegate) return { status: "error", message: "Choose who receives the authority." };
  if (delegate === delegator) return { status: "error", message: "The delegator and the delegate are the same person. A delegation to yourself grants nothing." };
  if (delegator !== me && delegate === me)
    return { status: "refused", message: "You cannot route another person's authority to yourself, even as an administrator. Nothing was sent." };
  if (!action) return { status: "error", message: "Choose the action being delegated." };
  if (!from || !to) return { status: "error", message: "Set when the authority starts and ends. Every delegation is time-bound." };
  if (to <= from) return { status: "error", message: "The end must be after the start." };
  if (!reason) return { status: "error", message: "Give a reason. It is kept as evidence with the grant." };
  if (!correlationId) return { status: "error", message: "The form is missing its request key. Close it and open it again." };

  let cents: number | undefined;
  if (amount) {
    if (!/^[A-Z]{3}$/.test(currency)) return { status: "error", message: "Choose the currency of the limit." };
    const n = toMinorUnits(amount, currency);
    if (n === null) return { status: "error", message: "The limit must be a positive amount, e.g. 25000 or 25000.50." };
    cents = n;
  }
  let qty: number | undefined;
  if (quantity) {
    const n = Number(quantity);
    if (!Number.isInteger(n) || n <= 0) return { status: "error", message: "The number of uses must be a whole number above zero." };
    qty = n;
  }

  const result = await createDelegation({
    identity,
    legalEntityId: entity,
    delegatorPrincipalId: delegator,
    delegatePrincipalId: delegate,
    actionType: action,
    effectiveFrom: from,
    effectiveTo: to,
    correlationId,
    reason,
    propose: fd.get("propose") === "on",
    authorityLimitCents: cents,
    authorityLimitCurrency: cents ? currency : undefined,
    authorityLimitQuantity: qty,
  });
  if (!result.ok) return fail(result.error);

  const g = result.data;
  const details = [
    { label: "Grant ID", value: g.delegation_id },
    { label: "Action", value: actionLabel(g.action_type) },
    { label: "Period", value: `${when(g.effective_from)} → ${when(g.effective_to)}` },
  ];
  // 200 is a replay of this same form: nothing new was written.
  if (result.status === 200) {
    return { status: "done", message: "This request was already recorded, so nothing new was written.", details };
  }
  // Approval-bound action (30 Dec 2026): the grant is PROPOSED whoever made it,
  // and its approval is opened in the workflow, addressed to the approver.
  if (g.status === "PROPOSED" && g.workflow_bound) {
    const approver = text(fd, "workflow_approver_principal_id");
    if (!approver) {
      return {
        status: "pending",
        message: "Recorded. This action needs a workflow approval: open the delegation and request one from a person who holds the action.",
        details,
      };
    }
    const asked = await requestDelegationApproval({
      identity,
      delegationId: g.delegation_id,
      legalEntityId: g.legal_entity_id,
      expectedVersion: g.version ?? 1,
      approverPrincipalId: approver,
      reason,
    });
    if (!asked.ok) {
      const code = delegationErrorCode(asked.error.body);
      const plain = explainDelegationCode(code) ?? explainDelegationError(asked.error.message);
      return {
        status: "pending",
        message: `Recorded as a proposal, but the approval request was not sent: ${plain} Open the delegation to request it again.`,
        details,
      };
    }
    const name = await nameOf(identity);
    return {
      status: "pending",
      message: `Recorded and sent to ${name(approver)} for approval in the workflow. It confers nothing until they approve it and the approval is recorded on the delegation.`,
      details: [...details, { label: "Workflow", value: asked.data.approval_workflow_id ?? "" }],
    };
  }
  if (g.status === "PROPOSED") {
    return {
      status: "pending",
      message:
        "Recorded as a proposal. It confers nothing until the delegator — or an administrator who is neither you nor the delegate — approves it in the Approval queue.",
      details,
    };
  }
  return {
    status: "done",
    message: `The delegate can act on ${actionLabel(g.action_type).toLowerCase()} from ${when(g.effective_from)} until ${when(g.effective_to)}. It ends on its own then.`,
    details,
  };
}

// ── approve / suspend / resume / revoke ──────────────────────────────────────

const TRANSITIONS: Record<string, { t: DelegationTransition; done: string; needsReason: boolean }> = {
  approve: { t: "activate", done: "Approved. The delegation is now in force for its period.", needsReason: false },
  record: { t: "activate", done: "The workflow approval is recorded. The delegation is now in force for its period.", needsReason: false },
  reject: { t: "revoke", done: "Rejected. The proposal is closed and conferred nothing.", needsReason: true },
  suspend: { t: "suspend", done: "Suspended. It confers nothing until resumed, and the delegate's sessions using it are ended.", needsReason: true },
  resume: { t: "resume", done: "Resumed. The delegation is in force again for the rest of its period.", needsReason: false },
  revoke: { t: "revoke", done: "Revoked. This is final — the delegate's sessions using it are ended, and a new grant is needed to restore it.", needsReason: true },
};

export async function changeDelegationAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const step = TRANSITIONS[text(fd, "step")];
  const id = text(fd, "delegation_id");
  const entity = text(fd, "legal_entity_id");
  const version = Number(text(fd, "version"));
  const reason = text(fd, "reason");
  if (!step || !id || !entity) return { status: "error", message: "The request was incomplete. Reload the page and try again." };
  if (!Number.isInteger(version) || version < 1) return { status: "error", message: "The page did not read this grant's version. Reload the page and try again." };
  if (step.needsReason && !reason) return { status: "error", message: "Give a reason. It is kept as evidence with the change." };

  const result = await transitionDelegation({
    identity,
    delegationId: id,
    legalEntityId: entity,
    transition: step.t,
    expectedVersion: version,
    reason: reason || undefined,
  });
  if (!result.ok) return fail(result.error);
  return { status: "done", message: step.done, details: [{ label: "Version", value: String(result.data.version ?? "") }] };
}

// ── request a workflow approval (approval-bound grants) ──────────────────────

export async function requestApprovalAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const id = text(fd, "delegation_id");
  const entity = text(fd, "legal_entity_id");
  const version = Number(text(fd, "version"));
  const approver = text(fd, "approver_principal_id");
  const reason = text(fd, "reason");
  if (!id || !entity) return { status: "error", message: "The request was incomplete. Reload the page and try again." };
  if (!Number.isInteger(version) || version < 1) return { status: "error", message: "The page did not read this grant's version. Reload the page and try again." };
  if (!approver) return { status: "error", message: "Choose who approves it." };
  if (!reason) return { status: "error", message: "Give a reason. It is kept as evidence with the request." };

  const result = await requestDelegationApproval({ identity, delegationId: id, legalEntityId: entity, expectedVersion: version, approverPrincipalId: approver, reason });
  if (!result.ok) return fail(result.error);
  const name = await nameOf(identity);
  return {
    status: "pending",
    message: `Sent to ${name(approver)} for approval in the workflow. Once they approve it, record the approval here to bring the delegation into force.`,
    details: [{ label: "Workflow", value: result.data.approval_workflow_id ?? "" }],
  };
}

// ── extend ───────────────────────────────────────────────────────────────────

export async function extendDelegationAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const id = text(fd, "delegation_id");
  const entity = text(fd, "legal_entity_id");
  const version = Number(text(fd, "version"));
  const current = text(fd, "current_to");
  const to = instant(text(fd, "new_effective_to"));
  const reason = text(fd, "reason");
  const correlationId = text(fd, "correlation_id");
  if (!id || !entity || !correlationId) return { status: "error", message: "The request was incomplete. Reload the page and try again." };
  if (!Number.isInteger(version) || version < 1) return { status: "error", message: "The page did not read this grant's version. Reload the page and try again." };
  if (!to) return { status: "error", message: "Choose the new end date." };
  if (current && to <= current) return { status: "error", message: "The new end must be later than the current one." };
  if (!reason) return { status: "error", message: "Give a reason. It is kept as evidence with the change." };

  const result = await extendDelegation({
    identity,
    delegationId: id,
    legalEntityId: entity,
    expectedVersion: version,
    newEffectiveTo: to,
    correlationId,
    reason,
  });
  if (!result.ok) return fail(result.error);
  return { status: "done", message: `Extended. The authority now ends on ${when(result.data.effective_to)}.` };
}

// ── explain a chain / who held it on a date ──────────────────────────────────

/** Names for the lookup's answer: the identity directory, else the console's known people. */
async function nameOf(identity: SessionIdentity): Promise<(id: string) => string> {
  const r = await listPrincipals(identity, { pageSize: 200 });
  const m = new Map<string, string>();
  if (r.ok) for (const p of r.data.items ?? []) m.set(p.principal_id, p.display_name || p.email || p.principal_id);
  return (id: string) => m.get(id) ?? person(id).name;
}

/**
 * Two read-only questions about the register, answered by the service:
 *  - now:  through which delegations (if any) does one person's authority for
 *          an action reach another on an entity (ExplainDelegationChain);
 *  - date: which delegations gave a person authority on an entity at a past
 *          instant (GetEffectiveDelegations as_of, from the append-only history).
 * Both need DELEGATION_VIEW on the entity.
 */
export async function explainChainAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;
  const mode = text(fd, "mode") === "date" ? "date" : "now";
  const entity = text(fd, "legal_entity_id") || identity.legalEntityId;
  const from = text(fd, "from_principal_id");
  const to = text(fd, "to_principal_id");
  const action = text(fd, "action_type").toUpperCase().replace(/\s+/g, "_");
  if (!entity) return { status: "error", message: "Choose the legal entity." };
  if (!to) return { status: "error", message: "Choose whose authority to look up." };
  const name = await nameOf(identity);

  if (mode === "now") {
    if (!from) return { status: "error", message: "Choose whose authority it would come from." };
    if (!action) return { status: "error", message: "Choose the action." };
    if (from === to) return { status: "error", message: "Choose two different people." };
    const r = await explainDelegationChain({ identity, legalEntityId: entity, startPrincipalId: from, targetPrincipalId: to, actionType: action });
    if (!r.ok) return fail(r.error);
    if (!r.data.found) {
      return {
        status: "done",
        message: `No delegation in force passes ${actionLabel(action).toLowerCase()} from ${name(from)} to ${name(to)} on this entity right now. ${name(to)} may still hold it through their own role — authorization decides that.`,
      };
    }
    return {
      status: "done",
      message: `${name(to)} holds ${actionLabel(action).toLowerCase()} from ${name(from)} through ${r.data.chain.length} delegation${r.data.chain.length === 1 ? "" : "s"} in force now.`,
      table: {
        headers: ["Step", "From", "To", "Until", "Grant"],
        rows: r.data.chain.map((c) => [String(c.step_number), name(c.delegator_principal_id), name(c.delegate_principal_id), when(c.effective_to), grantRef(c.delegation_id)]),
      },
    };
  }

  const at = instant(text(fd, "as_of"));
  if (!at) return { status: "error", message: "Choose the date and time to look at." };
  const r = await listDelegations({ identity: { ...identity, legalEntityId: entity }, legalEntityId: entity, delegatePrincipalId: to, asOf: at, limit: 500 });
  if (!r.ok) return fail(r.error);
  const rows = r.data.filter((g) => !action || g.action_type === action);
  const stamp = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(at));
  if (rows.length === 0) {
    return { status: "done", message: `No delegation gave ${name(to)} ${action ? actionLabel(action).toLowerCase() : "any authority"} on this entity at ${stamp}.` };
  }
  return {
    status: "done",
    message: `At ${stamp}, ${name(to)} held ${rows.length} delegation${rows.length === 1 ? "" : "s"} on this entity (as recorded then, even if changed since).`,
    table: {
      headers: ["Action", "From", "Period then", "Grant"],
      rows: rows.map((g) => [actionLabel(g.action_type), name(g.delegator_principal_id), `${when(g.effective_from)} → ${when(g.effective_to)}`, grantRef(g.delegation_id)]),
    },
  };
}
