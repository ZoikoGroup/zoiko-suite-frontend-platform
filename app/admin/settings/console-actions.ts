"use server";

// Server Actions behind the Feature Flags & Configuration console's dialogs
// (components/admin/settings/console/dialogs.tsx). Each returns the shared
// AuthzResult, so ActionDialog shows a refusal beside the form and a success as
// a plain result; the dialog refreshes the page when the result is closed.
//
// configuration-feature-flag-svc decides everything — the published
// declaration, the safety class, segregated approval, If-Match, the scope and
// every grant (CONFIGURATION_* / FEATURE_FLAG_* with authorization-svc). The
// console catches empty fields and explains refusals in words.

import { cookies } from "next/headers";
import { SESSION_COOKIE, decodeSession, toIdentity } from "@/lib/auth";
import type { Identity, ApiError } from "@/lib/api/client";
import { explainConfigurationError, upsertConfigEntry, upsertFeatureFlag } from "@/lib/api/configuration";
import {
  activateChange,
  activateEmergencyChange,
  activateKillSwitch,
  approveChange,
  closeRetrospective,
  createDefinition,
  createEmergencyChange,
  evaluateFlag,
  getChange,
  getDefinition,
  getEmergencyChange,
  listFlagRetirements,
  listReleasePlans,
  markFlagRemoved,
  proposeChange,
  publishDefinition,
  publishReleasePlan,
  resolveConfig,
  retireFlag,
  rollbackChange,
  setOverride,
  type ChangePart,
  type OverrideLayer,
} from "@/lib/api/configuration-console";
import { inMinutes, parseTypedValue, valueLine } from "@/lib/configuration-console";
import type { AuthzResult } from "@/app/admin/authorization/state";

const EXPIRED: AuthzResult = { status: "signin", message: "Your session has expired. Sign in again." };

type Who = { identity: Identity; me: string; tenant: string };

async function who(): Promise<Who | null> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.email || !session.principalId || !session.tenantId) return null;
  return { identity: toIdentity(session), me: session.principalId, tenant: session.tenantId };
}

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const now = () => Date.now();

/** The console's own explanations for the governed codes, then the shared ones. */
function explain(error: ApiError): string {
  const m = error.message;
  const codes: [string, string][] = [
    ["key_already_registered", "This name is already declared. Open it under Definitions to publish or change its lifecycle."],
    ["change_self_approval", "You proposed this change. A C2 or C3 change needs a second person to approve it. Nothing was changed."],
    ["change_not_approvable", "This change is no longer waiting for a decision (it was approved, activated or rolled back already)."],
    ["change_approval_required", "This change has not been approved yet, so it cannot be activated."],
    ["change_class_insufficient", "This key is material (S2/S3): propose it as class C2 or C3, which needs a second person's approval."],
    ["rollback_target_invalid", "Only a change that is in force and not already rolled back can be rolled back."],
    ["stale_version", "Someone changed this record after you opened it. Close this, reload the page and try again."],
    ["precondition_required", "The service needs the record's current version. Reload the page and try again."],
    ["emergency_scope_denied", "Break-glass is only for material (S2/S3) keys. An S0/S1 key has an ordinary path: set it directly or propose a change."],
    ["emergency_change_expiry_past", "The expiry must be in the future."],
    ["emergency_change_not_activatable", "This emergency change is no longer open, or its window has already passed."],
    ["retrospective_not_pending", "There is no retrospective to close yet: it opens when the emergency change expires and its value is reverted."],
    ["flag_key_retired", "This feature is retired: it keeps its final value and cannot be written until its removal is verified."],
    ["flag_not_retired", "This feature is not retired, so there is nothing to remove."],
    ["not_a_feature_flag", "This name is a setting, not a feature: it cannot be switched on/off or killed."],
    ["scope_not_allowed", "This key's declaration does not allow that layer or scope. Nothing was written."],
    ["environment_boundary_violation", "A change lives in one environment; every part must name the change's own environment."],
    ["no_attested_snapshot", "Nothing has been recorded in that environment yet, so there is nothing to resolve."],
    ["context_incomplete", "The release plan needs more context for this subject (for example the commercial plan or region)."],
    ["type_mismatch", "The value does not match the type this key was declared with."],
    ["workload_identity_missing", "Only a verified workload can attest its snapshot."],
  ];
  for (const [code, words] of codes) if (m.includes(code)) return words;
  return explainConfigurationError(m);
}

function fail(error: ApiError, what: string): AuthzResult {
  if (error.status === 401) return { status: "signin", message: "The service did not accept your sign-in. Sign in again, then repeat this." };
  if (error.message.includes("authorization_denied")) return { status: "refused", message: `Your role is not allowed to ${what}. Nothing was changed.` };
  if (error.kind === "unreachable" || error.kind === "timeout")
    return { status: "error", message: "The configuration service could not be reached, so nothing was changed. Try again in a minute." };
  return { status: error.status && error.status < 500 ? "refused" : "error", message: explain(error) };
}

const scopeTenant = (fd: FormData, w: Who) => (text(fd, "scope") === "global" ? undefined : w.tenant);

// ── Definitions ─────────────────────────────────────────────────────────────

export async function registerKeyAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const key = text(fd, "key");
  const kind = text(fd, "kind") === "flag" ? "flag" : "setting";
  const safety = text(fd, "safety_class") || "S1";
  const scopes = fd.getAll("allowed_scopes").map(String).filter(Boolean);
  if (!/^[a-z0-9_]+(\.[a-z0-9_]+)+$/.test(key)) return { status: "refused", message: "Use a dotted lower-case name such as payroll.cutoff_hour." };
  if (scopes.length === 0) return { status: "refused", message: "Choose at least one layer where the key may be set." };
  const valueType = kind === "flag" ? "BOOLEAN" : text(fd, "value_type") || "STRING";
  const flagClass = kind === "flag" ? text(fd, "flag_class") || "PERMANENT" : undefined;
  const deadline = text(fd, "retirement_deadline");
  let defaultValue: unknown;
  if (text(fd, "default_value")) {
    try {
      defaultValue = parseTypedValue(text(fd, "default_value"), valueType);
    } catch (e) {
      return { status: "refused", message: `Default value: ${(e as Error).message}` };
    }
  }
  const created = await createDefinition(
    {
      key,
      owner: text(fd, "owner") || "console",
      value_type: valueType,
      safety_class: safety,
      allowed_scopes: scopes,
      fallback_policy: text(fd, "fallback_policy") || "SAFE_DEFAULT",
      sensitivity: text(fd, "sensitivity") || "INTERNAL",
      default_value: defaultValue,
      flag_class: flagClass,
      retirement_deadline: deadline ? new Date(`${deadline}T00:00:00Z`).toISOString() : undefined,
    },
    w.identity,
  );
  if (!created.ok) return fail(created.error, "declare configuration keys");
  if (text(fd, "publish_now") !== "on")
    return { status: "done", message: `${key} is declared as a draft. Publish it from Definitions when it is ready; until then nothing can be written to it.` };
  const pub = await publishDefinition(key, "published", w.identity, text(fd, "approval_reference") || undefined);
  if (!pub.ok)
    return {
      status: "pending",
      message: `${key} is declared but not published: ${explain(pub.error)} Publish it from Definitions${safety === "S2" || safety === "S3" ? " with an approval reference" : ""}.`,
    };
  return {
    status: "done",
    message: `${key} is declared and published (version ${pub.data.version}). ${kind === "flag" ? "It can now be switched on or off." : "It can now be given values."}`,
  };
}

export async function publishAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const key = text(fd, "key");
  const lifecycle = (text(fd, "lifecycle") || "published") as "published" | "deprecated" | "retired";
  const r = await publishDefinition(key, lifecycle, w.identity, text(fd, "approval_reference") || undefined);
  if (!r.ok) return fail(r.error, "publish key declarations");
  const words = { published: "published", deprecated: "marked deprecated", retired: "retired" }[lifecycle];
  return { status: "done", message: `${key} is ${words}: version ${r.data.version}, digest ${r.data.digest.slice(0, 12)}…. The version is immutable.` };
}

// ── Values: direct (S0/S1) and overrides ────────────────────────────────────

export async function setFlagAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const key = text(fd, "key");
  const enabled = text(fd, "enabled") === "true";
  const rollout = Number(text(fd, "rollout") || "100");
  const r = await upsertFeatureFlag({
    key,
    enabled,
    environment: text(fd, "environment"),
    rolloutPercentage: rollout,
    principalId: w.me,
    tenantId: scopeTenant(fd, w),
    callerTenantId: w.identity,
  });
  if (!r.ok) return fail(r.error, "switch features");
  if (r.status === 200) return { status: "done", message: `${key} already was ${enabled ? `on at ${rollout}%` : "off"} there. Nothing new was recorded.` };
  return { status: "done", message: `${key} is now ${enabled ? `on for ${rollout}%` : "off"} (${text(fd, "environment")}). The previous state is kept as history.` };
}

export async function setValueAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const key = text(fd, "key");
  const def = await getDefinition(key, w.identity);
  if (!def.ok) return fail(def.error, "read key declarations");
  let value: unknown;
  try {
    value = parseTypedValue(text(fd, "value"), def.data.data.value_type);
  } catch (e) {
    return { status: "refused", message: (e as Error).message };
  }
  const r = await upsertConfigEntry({
    key,
    value,
    environment: text(fd, "environment"),
    principalId: w.me,
    tenantId: scopeTenant(fd, w),
    callerTenantId: w.identity,
  });
  if (!r.ok) return fail(r.error, "change settings");
  if (r.status === 200) return { status: "done", message: `${key} already held ${valueLine(value)} there. Nothing new was recorded.` };
  return { status: "done", message: `${key} is now ${valueLine(value)} (${text(fd, "environment")}). The previous value is kept as history.` };
}

export async function overrideAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const key = text(fd, "key");
  const layer = text(fd, "layer") as OverrideLayer;
  const def = await getDefinition(key, w.identity);
  if (!def.ok) return fail(def.error, "read key declarations");
  let value: unknown;
  try {
    value = parseTypedValue(text(fd, "value"), def.data.data.value_type);
  } catch (e) {
    return { status: "refused", message: (e as Error).message };
  }
  const scopeId = layer === "tenant" ? w.tenant : layer === "user_preference" ? w.me : text(fd, "scope_id") || undefined;
  if ((layer === "service" || layer === "org_unit") && !scopeId) return { status: "refused", message: `Name the ${layer === "service" ? "service" : "org unit"} this override is for.` };
  const r = await setOverride(layer, { key, environment: text(fd, "environment"), value, scope_id: layer === "environment" ? undefined : scopeId }, w.identity);
  if (!r.ok) return fail(r.error, "set overrides");
  return { status: "done", message: `${key} is ${valueLine(value)} at the ${layer.replace("_", " ")} layer${scopeId && layer !== "tenant" ? ` (${scopeId})` : ""} in ${text(fd, "environment")}.` };
}

// ── Governed change sets ────────────────────────────────────────────────────

export async function proposeChangeAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const key = text(fd, "key");
  const environment = text(fd, "environment");
  const tenant = scopeTenant(fd, w);
  const def = await getDefinition(key, w.identity);
  if (!def.ok) return fail(def.error, "read key declarations");
  const d = def.data.data;
  const part: ChangePart = { kind: d.flag_class ? "flag" : "config", key, scope: { environment, tenant_id: tenant ?? null } };
  try {
    if (d.flag_class) {
      part.new_enabled = text(fd, "enabled") === "true";
      part.rollout_percentage = Number(text(fd, "rollout") || "100");
    } else {
      part.new_value = parseTypedValue(text(fd, "value"), d.value_type);
    }
  } catch (e) {
    return { status: "refused", message: (e as Error).message };
  }
  const r = await proposeChange({ change_class: text(fd, "change_class") || "C1", environment, tenant_id: tenant, parts: [part] }, w.identity);
  if (!r.ok) return fail(r.error, "propose configuration changes");
  const c = r.data;
  return {
    status: "pending",
    message:
      c.change_class === "C2" || c.change_class === "C3"
        ? `Change ${c.change_id.slice(0, 8)} is proposed. A second person must approve it before it can be activated.`
        : `Change ${c.change_id.slice(0, 8)} is proposed. Approve it, then activate it from Change sets.`,
  };
}

export async function decideChangeAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const id = text(fd, "change_id");
  const approve = text(fd, "decision") !== "reject";
  const cur = await getChange(id, w.identity);
  if (!cur.ok) return fail(cur.error, "read change sets");
  const r = await approveChange(id, cur.data.etag ?? `"v${cur.data.data.record_version}"`, approve, w.identity, text(fd, "wfc_reference") || undefined);
  if (!r.ok) return fail(r.error, "decide configuration changes");
  return approve
    ? { status: "done", message: "Approved. It can now be activated." }
    : { status: "done", message: "Turned down. The change stays proposed and cannot be activated until someone approves it." };
}

export async function activateChangeAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const id = text(fd, "change_id");
  const cur = await getChange(id, w.identity);
  if (!cur.ok) return fail(cur.error, "read change sets");
  const r = await activateChange(id, cur.data.etag ?? `"v${cur.data.data.record_version}"`, w.identity);
  if (!r.ok) return fail(r.error, "activate configuration changes");
  return r.data.status === "APPLYING"
    ? { status: "done", message: "Activated. The new values are in force; the change verifies once every attesting runtime reports the new snapshot." }
    : { status: "done", message: "Activated and verified. The new values are in force, with the before and after snapshots recorded." };
}

export async function rollbackChangeAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const id = text(fd, "change_id");
  const cur = await getChange(id, w.identity);
  if (!cur.ok) return fail(cur.error, "read change sets");
  const r = await rollbackChange(id, cur.data.etag ?? `"v${cur.data.data.record_version}"`, w.identity);
  if (!r.ok) return fail(r.error, "roll back configuration changes");
  return {
    status: "pending",
    message: `Rollback ${r.data.change_id.slice(0, 8)} is proposed: it restores every value this change wrote. It is approved and activated like any other change.`,
  };
}

// ── Emergency (break-glass) ─────────────────────────────────────────────────

export async function emergencyAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const key = text(fd, "key");
  const def = await getDefinition(key, w.identity);
  if (!def.ok) return fail(def.error, "read key declarations");
  const d = def.data.data;
  let value: unknown;
  try {
    value = d.flag_class
      ? { enabled: text(fd, "enabled") === "true", rollout_percentage: Number(text(fd, "rollout") || "100") }
      : parseTypedValue(text(fd, "value"), d.value_type);
  } catch (e) {
    return { status: "refused", message: (e as Error).message };
  }
  const minutes = Number(text(fd, "minutes") || "60");
  if (!text(fd, "reason") || !text(fd, "incident_id")) return { status: "refused", message: "A reason and an incident reference are required." };
  const r = await createEmergencyChange(
    {
      key,
      environment: text(fd, "environment"),
      tenant_id: scopeTenant(fd, w),
      new_value: value,
      reason: text(fd, "reason"),
      incident_id: text(fd, "incident_id"),
      expires_at: inMinutes(now(), minutes),
    },
    w.identity,
  );
  if (!r.ok) return fail(r.error, "record emergency changes");
  return {
    status: "pending",
    message: `Emergency change ${r.data.emergency_change_id.slice(0, 8)} is recorded (open). Activate it from Emergency changes; it reverts by itself after ${minutes} min and then needs a retrospective.`,
  };
}

export async function activateEmergencyAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const id = text(fd, "emergency_change_id");
  const cur = await getEmergencyChange(id, w.identity);
  if (!cur.ok) return fail(cur.error, "read emergency changes");
  const r = await activateEmergencyChange(id, cur.data.etag ?? `"v${cur.data.data.record_version}"`, w.identity);
  if (!r.ok) return fail(r.error, "activate emergency changes");
  return { status: "done", message: `In force now, until ${new Date(r.data.expires_at).toUTCString()}. It then reverts to the prior value and a retrospective is due.` };
}

export async function retrospectiveAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const reference = text(fd, "reference");
  if (!reference) return { status: "refused", message: "Name the review record (for example PIR-2026-117)." };
  const r = await closeRetrospective(text(fd, "emergency_change_id"), reference, w.identity);
  if (!r.ok) return fail(r.error, "close retrospectives");
  return { status: "done", message: `Retrospective ${reference} recorded; the emergency change is closed.` };
}

// ── Flags: kill switch, release plan, retire, removal, evaluate ─────────────

export async function killSwitchAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const key = text(fd, "key");
  const minutes = Number(text(fd, "minutes") || "60");
  if (!text(fd, "reason")) return { status: "refused", message: "A reason is required." };
  const behavior = text(fd, "safe_behavior") === "DEGRADE_ONLY" ? "DEGRADE_ONLY" : "DISABLE";
  const r = await activateKillSwitch(
    key,
    {
      environment: text(fd, "environment"),
      tenant_id: scopeTenant(fd, w),
      reason: text(fd, "reason"),
      incident_id: text(fd, "incident_id") || undefined,
      safe_behavior: behavior,
      expires_at: inMinutes(now(), minutes),
    },
    w.identity,
  );
  if (!r.ok) return fail(r.error, "use kill switches");
  return { status: "done", message: `${key} is ${behavior === "DISABLE" ? "switched off" : "held at 0%"} now, for ${minutes} min. It lifts by itself at expiry.` };
}

export async function releasePlanAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const key = text(fd, "key");
  const environment = text(fd, "environment");
  const tenant = scopeTenant(fd, w);
  const plans = await listReleasePlans(w.identity, { key });
  if (!plans.ok) return fail(plans.error, "read release plans");
  const latest = plans.data
    .filter((p) => p.environment === environment && (p.tenant_id ?? null) === (tenant ?? null))
    .sort((a, b) => b.version - a.version)[0];
  const strategy = text(fd, "strategy") || "PERCENTAGE";
  const rules: Record<string, unknown> = { percentage: Number(text(fd, "percentage") || "100") };
  const eligible = text(fd, "plans").split(",").map((s) => s.trim()).filter(Boolean);
  if (eligible.length) rules.eligibility = { plans: eligible };
  const r = await publishReleasePlan(
    key,
    { environment, tenant_id: tenant, strategy, targeting_rules: rules },
    latest ? { ifMatch: `"v${latest.version}"` } : { first: true },
    w.identity,
  );
  if (!r.ok) return fail(r.error, "publish release plans");
  return { status: "done", message: `Release plan v${r.data.version} for ${key} is published: ${strategy.toLowerCase().replaceAll("_", " ")}, ${rules.percentage}%${eligible.length ? `, plans ${eligible.join(", ")}` : ""}.` };
}

export async function retireAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const key = text(fd, "key");
  const r = await retireFlag(
    key,
    { environment: text(fd, "environment"), tenant_id: scopeTenant(fd, w), final_enabled: text(fd, "final_enabled") === "true", final_rollout: Number(text(fd, "final_rollout") || "100") },
    w.identity,
  );
  if (!r.ok) {
    if (r.error.message.includes("scope_race_conflict")) return { status: "refused", message: `${key} is already retired.` };
    return fail(r.error, "retire features");
  }
  return { status: "done", message: `${key} is retired, pinned ${r.data.final_enabled ? "on" : "off"} at ${r.data.final_rollout}%. The name stays reserved until removal is verified.` };
}

export async function removalAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const key = text(fd, "key");
  const environment = text(fd, "environment");
  const scan = text(fd, "scan");
  if (!scan) return { status: "refused", message: "Describe the consumer scan that shows no code still reads this feature." };
  const list = await listFlagRetirements(w.identity);
  if (!list.ok) return fail(list.error, "read retirements");
  const ret = list.data.find((x) => x.key === key && x.environment === environment && !x.reusable);
  if (!ret) return { status: "refused", message: `${key} has no open retirement in ${environment}.` };
  const r = await markFlagRemoved(key, `"v${ret.record_version}"`, { environment, consumer_scan_evidence: { scan, hits: Number(text(fd, "hits") || "0"), recorded_by: w.me } }, w.identity);
  if (!r.ok) return fail(r.error, "record flag removal");
  return { status: "done", message: `${key}'s removal is verified. The name can be reused.` };
}

export async function evaluateAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const key = text(fd, "key");
  const subject = text(fd, "subject") || w.me;
  const r = await evaluateFlag(key, { environment: text(fd, "environment"), tenant_id: scopeTenant(fd, w), subject_key: subject }, w.identity, text(fd, "plan") || undefined);
  if (!r.ok) return fail(r.error, "evaluate features");
  const e = r.data;
  return {
    status: "done",
    message: `${key} is ${e.enabled ? "ON" : "OFF"} for ${subject}.`,
    details: [
      { label: "Reason", value: e.reason },
      { label: "Rollout", value: `${e.rollout_percentage}%` },
      { label: "Snapshot", value: `${e.snapshot_id.slice(0, 8)} · epoch ${e.epoch}` },
      ...(e.kill_switch_id ? [{ label: "Kill switch", value: e.kill_switch_id.slice(0, 8) }] : []),
      ...(e.release_plan_id ? [{ label: "Release plan", value: e.release_plan_id.slice(0, 8) }] : []),
    ],
  };
}

export async function resolveAction(_prev: AuthzResult, fd: FormData): Promise<AuthzResult> {
  const w = await who();
  if (!w) return EXPIRED;
  const keys = text(fd, "keys").split(",").map((s) => s.trim()).filter(Boolean);
  const r = await resolveConfig({ environment: text(fd, "environment"), tenant_id: scopeTenant(fd, w), keys: keys.length ? keys : undefined }, w.identity);
  if (!r.ok) return fail(r.error, "resolve configuration");
  const s = r.data;
  return {
    status: "done",
    message: `Snapshot ${s.snapshot_id.slice(0, 8)} (epoch ${s.epoch})${s.stale ? " — STALE: material values are withheld" : ""}. What a service in ${s.environment} reads for you:`,
    table: {
      headers: ["Key", "Value", "Layer", "Outcome"],
      rows: s.values.map((v) => [v.key, valueLine(v.value), v.layer || "—", `${v.outcome} · ${v.reason}`]),
    },
  };
}
