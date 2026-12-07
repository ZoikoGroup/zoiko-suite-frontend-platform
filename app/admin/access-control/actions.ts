"use server";

// Server Actions for Roles & Access (access-control-svc, :8137).
//
// Server Actions are reachable by direct POST, not only through this UI, so the
// session is verified inside every action. Four commands, each through the
// shared ActionDialog (form → plain result):
//
//   proposeRoleAction    define a role (blank, optionally with permissions, or
//                        from a ZoikoSuite template)
//   changeRoleAction     rename, retire / reactivate, change or remove a
//                        permission set
//   decideReviewAction   keep / remove / escalate one access-review item
//   startReviewAction    open an access-review campaign
//
// The service decides everything: ROLE_MANAGE on the legal entity, duplicate
// codes, template rules, who may decide a review. Every role or bundle change
// is provisioned into authorization-svc BEFORE it is recorded and fails
// closed, and carries the version the page read (If-Match), so a change made
// on a stale screen is refused instead of overwriting someone else's. No
// action refreshes the page itself: the dialog does when the reader closes the
// result (refreshOnClose).

import { cookies } from "next/headers";
import { SESSION_COOKIE, decodeSession, toIdentity, type SessionIdentity } from "@/lib/auth";
import type { ApiError } from "@/lib/api/client";
import {
  createPermissionBundle,
  createReviewCampaign,
  createRoleDefinition,
  decideReviewItem,
  detachPermissionBundle,
  explainAccessControlError,
  instantiateRoleTemplate,
  updatePermissionBundle,
  updateRoleDefinition,
} from "@/lib/api/access-control";
import { actionLabel, codeFromName } from "@/lib/roles-access";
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

function list(fd: FormData, key: string): string[] {
  return [...new Set(fd.getAll(key).map((v) => String(v).trim()).filter(Boolean))].sort();
}

/** A refusal or failure in plain words. 4xx keeps the form open to correct; the rest is an error. */
function fail(error: ApiError, nothing = " Nothing was changed."): AuthzResult {
  const plain = explainAccessControlError(error.message);
  if (error.status === 401) return { status: "signin", message: "The role catalogue did not accept your sign-in. Sign in again." };
  if (error.status === 403) return { status: "refused", message: plain };
  if (error.status === 412 || error.status === 428) return { status: "refused", message: explainAccessControlError("stale_version") };
  if (error.status && error.status >= 400 && error.status < 500) return { status: "refused", message: `${plain}${plain.includes("Nothing") ? "" : nothing}` };
  if (error.kind === "unreachable" || error.kind === "timeout")
    return { status: "error", message: `The role catalogue could not be reached, so nothing was changed. Try again in a minute.` };
  return { status: "error", message: plain };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ── propose a new role ───────────────────────────────────────────────────────

export async function proposeRoleAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const entity = text(fd, "legal_entity_id") || identity.legalEntityId;
  const correlationId = text(fd, "correlation_id");
  const mode = text(fd, "mode") === "template" ? "template" : "blank";
  const name = text(fd, "role_name");
  const code = codeFromName(text(fd, "role_code") || name);

  if (!entity) return { status: "refused", message: "Choose the legal entity this change is authorised under." };
  if (!correlationId) return { status: "error", message: "The form is out of date. Close it and open it again." };

  if (mode === "template") {
    const template = text(fd, "template_code");
    if (!template) return { status: "refused", message: "Choose a template." };
    const r = await instantiateRoleTemplate({
      identity,
      templateCode: template,
      legalEntityId: entity,
      roleName: name || undefined,
      // As the form says: a blank code is made from the name. Left to the
      // service, a blank code is the template's own, so a second role from
      // the same template was refused as a duplicate code.
      roleCode: text(fd, "role_code") || name ? code : undefined,
      correlationId,
    });
    if (!r.ok) return fail(r.error);
    const { role, bundle } = r.data;
    return {
      status: "done",
      message:
        r.status === 200
          ? `This form already created ${role.role_name}. Nothing was created twice.`
          : `${role.role_name} is ready, with the template's ${plural(bundle.permitted_actions.length, "permission")}. It grants nothing until someone is assigned it.`,
      details: [
        { label: "Role code", value: role.role_code },
        { label: "Template", value: `${template} v${bundle.template_version ?? "—"}` },
      ],
    };
  }

  if (!name) return { status: "refused", message: "Give the role a name." };
  if (!code) return { status: "refused", message: "The role code must contain letters or numbers." };
  const scope = text(fd, "scope") === "TENANT" ? "TENANT" : "LEGAL_ENTITY";
  const actions = list(fd, "actions");

  const created = await createRoleDefinition({ identity, legalEntityId: entity, roleCode: code, roleName: name, roleScopeType: scope, correlationId });
  if (!created.ok) return fail(created.error);
  const role = created.data;
  const replay = created.status === 200;

  if (actions.length === 0) {
    return {
      status: "done",
      message: replay
        ? `This form already created ${role.role_name}. Nothing was created twice.`
        : `${role.role_name} is defined. It has no permissions yet, so it grants nothing: add them with “Propose change”.`,
      details: [
        { label: "Role code", value: role.role_code },
        { label: "Applies to", value: scope === "TENANT" ? "The whole tenant" : "One legal entity at a time" },
      ],
    };
  }

  // The same correlation id on a different record (the bundle), so a resubmit
  // of this form replays both halves instead of attaching a second set.
  const bundle = await createPermissionBundle({
    identity,
    legalEntityId: entity,
    roleDefinitionId: role.role_definition_id,
    bundleCode: "CORE",
    permittedActions: actions,
    correlationId,
  });
  if (!bundle.ok) {
    return {
      status: "pending",
      message: `${role.role_name} is defined, but its permissions were not attached: ${explainAccessControlError(bundle.error.message)} Open the role and use “Propose change” to add them.`,
      details: [{ label: "Role code", value: role.role_code }],
    };
  }
  return {
    status: "done",
    message: `${role.role_name} is defined with ${plural(bundle.data.permitted_actions.length, "permission")}. It grants nothing until someone is assigned it.`,
    details: [
      { label: "Role code", value: role.role_code },
      { label: "Permissions", value: bundle.data.permitted_actions.map(actionLabel).join(", ") },
    ],
  };
}

// ── propose a change to a role ───────────────────────────────────────────────

export async function changeRoleAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const entity = text(fd, "legal_entity_id") || identity.legalEntityId;
  const roleId = text(fd, "role_id");
  const roleVersion = Number(text(fd, "role_version"));
  if (!entity) return { status: "refused", message: "Choose the legal entity this change is authorised under." };
  if (!roleId || !Number.isFinite(roleVersion)) return { status: "error", message: "It is not clear which role this is. Reload the page and try again." };

  const name = text(fd, "role_name");
  const rename = !!name && name !== text(fd, "current_name");
  const status = text(fd, "status");
  const restatus = (status === "ACTIVE" || status === "RETIRED") && status !== text(fd, "current_status") ? (status as "ACTIVE" | "RETIRED") : undefined;

  const bundleId = text(fd, "bundle_id");
  const bundleVersion = Number(text(fd, "bundle_version"));
  const editable = text(fd, "bundle_editable") === "1";
  const remove = editable && !!bundleId && fd.get("remove_bundle") === "on";
  const actions = list(fd, "actions");
  const before = text(fd, "current_actions").split(" ").filter(Boolean).sort();
  const reshape = editable && !remove && fd.get("actions_touched") === "1" && actions.join(" ") !== before.join(" ");

  if (!rename && !restatus && !remove && !reshape) return { status: "refused", message: "Nothing to change: edit the name, the status or the permissions first." };
  if (reshape && actions.length === 0) {
    return {
      status: "refused",
      message: bundleId
        ? "A permission set needs at least one permission. To take them all away, tick “Remove this permission set” instead."
        : "Pick at least one permission to add.",
    };
  }

  const done: { label: string; value: string }[] = [];
  if (rename || restatus) {
    const r = await updateRoleDefinition({ identity, legalEntityId: entity, roleDefinitionId: roleId, roleName: rename ? name : undefined, status: restatus, expectedVersion: roleVersion });
    if (!r.ok) {
      if (r.error.status === 503 && restatus) {
        return { status: "error", message: `${explainAccessControlError(r.error.message)} The role is unchanged and still ${restatus === "RETIRED" ? "grants its permissions" : "retired"}.` };
      }
      return fail(r.error);
    }
    if (rename) done.push({ label: "Name", value: r.data.role_name });
    if (restatus) done.push({ label: "Status", value: restatus === "RETIRED" ? "Retired: grants nothing now; holders keep their assignment" : "Active again: holders have their access back" });
  }

  if (remove || reshape) {
    const r = remove
      ? await detachPermissionBundle({ identity, legalEntityId: entity, roleDefinitionId: roleId, bundleId, expectedVersion: bundleVersion, correlationId: crypto.randomUUID() })
      : bundleId
        ? await updatePermissionBundle({ identity, legalEntityId: entity, roleDefinitionId: roleId, bundleId, permittedActions: actions, expectedVersion: bundleVersion, correlationId: crypto.randomUUID() })
        : await createPermissionBundle({ identity, legalEntityId: entity, roleDefinitionId: roleId, bundleCode: "CORE", permittedActions: actions, correlationId: crypto.randomUUID() });
    if (!r.ok) {
      if (done.length) {
        return {
          status: "pending",
          message: `The role was changed, but its permissions were not: ${explainAccessControlError(r.error.message)}`,
          details: done,
        };
      }
      if (r.error.status === 503) {
        return { status: "error", message: `${explainAccessControlError(r.error.message)} The permissions are unchanged and still enforced as before.` };
      }
      return fail(r.error);
    }
    if (remove) done.push({ label: "Permission set", value: `${r.data.bundle_code} removed: it grants nothing now` });
    else {
      const added = actions.filter((a) => !before.includes(a));
      const removed = before.filter((a) => !actions.includes(a));
      done.push({ label: "Permissions", value: `${plural(actions.length, "permission")} now` });
      if (added.length) done.push({ label: "Added", value: added.map(actionLabel).join(", ") });
      if (removed.length) done.push({ label: "Taken away", value: removed.map(actionLabel).join(", ") });
    }
  }

  return {
    status: "done",
    message: "Saved. The authorization service is already enforcing the change, so it applies from the next decision.",
    details: done,
  };
}

// ── access reviews ───────────────────────────────────────────────────────────

export async function decideReviewAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const decision = text(fd, "decision");
  const reason = text(fd, "reason");
  if (decision !== "KEEP" && decision !== "REVOKE" && decision !== "ESCALATE") return { status: "refused", message: "Choose keep, remove or escalate." };
  if (!reason) return { status: "refused", message: "Say why. The reason is kept as evidence with the decision." };

  const r = await decideReviewItem({
    identity,
    campaignId: text(fd, "campaign_id"),
    itemId: text(fd, "item_id"),
    legalEntityId: text(fd, "legal_entity_id"),
    decision,
    reason,
    correlationId: text(fd, "correlation_id") || crypto.randomUUID(),
  });
  if (!r.ok) return fail(r.error);
  return {
    status: "done",
    message:
      decision === "REVOKE"
        ? r.data.revocation_applied
          ? "Access removed. The grant was revoked in the authorization service before the decision was recorded."
          : "Recorded as removed. The grant had already ended."
        : decision === "KEEP"
          ? "Access kept. Your decision is recorded as evidence for this review."
          : "Escalated. The item waits for the campaign owner to reassign it.",
  };
}

export async function startReviewAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const identity = await requireIdentity();
  if (!identity) return EXPIRED;

  const name = text(fd, "name");
  const entity = text(fd, "legal_entity_id");
  const reviewer = text(fd, "reviewer");
  const backup = text(fd, "backup_reviewer");
  const due = text(fd, "due");
  const correlationId = text(fd, "correlation_id");
  if (!name) return { status: "refused", message: "Give the review a name." };
  if (!entity) return { status: "refused", message: "Choose the legal entity to review." };
  if (!reviewer) return { status: "refused", message: "Choose who reviews." };
  if (backup && backup === reviewer) return { status: "refused", message: "The backup reviewer must be someone other than the reviewer." };
  const dueAt = /^\d{4}-\d{2}-\d{2}$/.test(due) ? new Date(`${due}T23:59:00Z`) : null;
  if (!dueAt || dueAt.getTime() <= Date.now()) return { status: "refused", message: "Pick a due date in the future." };
  if (!correlationId) return { status: "error", message: "The form is out of date. Close it and open it again." };
  const scope = text(fd, "review_type");
  const roleId = text(fd, "role_id");
  if (scope === "ROLE" && !roleId) return { status: "refused", message: "Choose the role whose holders should be reviewed." };

  const r = await createReviewCampaign({
    identity,
    legalEntityId: entity,
    name,
    reviewType: scope === "PRIVILEGED" ? "PRIVILEGED" : "PERIODIC",
    reviewerId: reviewer,
    escalationReviewerId: backup || undefined,
    roleDefinitionIds: scope === "ROLE" ? [roleId] : undefined,
    dueAt: dueAt.toISOString(),
    correlationId,
  });
  if (!r.ok) return fail(r.error);
  const items = r.data.summary?.total ?? r.data.items?.length;
  return {
    status: "done",
    message:
      r.status === 200
        ? "This form already started that review. Nothing was started twice."
        : `Review started${items !== undefined ? ` with ${plural(items, "grant")} to confirm` : ""}. Each reviewer sees their items in the Access reviews tab.`,
    details: [
      { label: "Review", value: r.data.campaign_name },
      { label: "Due", value: new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(dueAt) },
    ],
  };
}
