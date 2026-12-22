"use server";

// Server Actions of the Obligation Catalogue. Each is one governed write to
// obligations-svc as the signed-in person: definitions and escalation policies
// are authorized at platform scope, an entity mapping at the entity it binds.
// Nothing is edited in place: a change is a new version, a removal an end date
// or a retirement.

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { SESSION_COOKIE, decodeSession, toIdentity, type SessionIdentity } from "@/lib/auth";
import type { ApiError } from "@/lib/api/client";
import * as O from "@/lib/api/obligations";
import { milestonesFromRows, type MilestoneRow } from "@/lib/obligation-catalogue";
import type { CommandState } from "../console-state";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^[A-Z0-9_]{2,64}$/;

class FormProblem extends Error {}

async function me(): Promise<SessionIdentity | null> {
  const session = decodeSession((await cookies()).get(SESSION_COOKIE)?.value);
  return session?.principalId && session.tenantId ? toIdentity(session) : null;
}

function need(fd: FormData, key: string, label: string): string {
  const v = String(fd.get(key) ?? "").trim();
  if (!v) throw new FormProblem(`${label} is required.`);
  return v;
}

function opt(fd: FormData, key: string): string | undefined {
  const v = String(fd.get(key) ?? "").trim();
  return v || undefined;
}

function explain(e: ApiError): string {
  const m = e.message;
  if (e.status === 403) return `Refused: your grants do not allow this. The catalogue is managed at platform scope; an entity is bound at that entity. (${m})`;
  if (e.status === 412 || m.includes("version_mismatch") || m.includes("version_conflict"))
    return "Someone changed this since you opened the page, so nothing was changed. Reload and try again.";
  if (e.status === 428) return "The service needs the version you read; reload the page and try again.";
  if (m.includes("jurisdiction_not_found")) return "That jurisdiction is not active in jurisdiction-rules-svc, so nothing was recorded.";
  if (m.includes("jurisdiction_service_unavailable")) return "jurisdiction-rules-svc could not check the jurisdiction, so the write was refused (fail closed). Try again shortly.";
  if (m.includes("definition_retired") || m.includes("already_retired")) return "It is already retired; a retired entry takes no further changes.";
  if (m.includes("mapping_exists") || m.includes("mapping_overlap") || m.includes("already_mapped")) return "That entity is already bound to this definition for that period.";
  if (m.includes("entity_not_found") || m.includes("legal_entity_not_found")) return "That legal entity is not in this tenant's registry.";
  if (m.includes("entity_registry_unavailable")) return "The entity registry could not be reached, so the binding was refused (fail closed). Try again shortly.";
  if (m.includes("idempotency_key_conflict")) return "This form's earlier submission was recorded with other details. Close the form, open it again and resubmit.";
  return m;
}

function fail(e: ApiError, what: string): CommandState {
  const refusal = e.kind === "http" && e.status !== undefined && e.status >= 400 && e.status < 500;
  return { status: refusal ? "refused" : "error", message: `${what}: ${explain(e)}` };
}

async function run(fn: (id: SessionIdentity) => Promise<CommandState>): Promise<CommandState> {
  const identity = await me();
  if (!identity) return { status: "error", message: "Your session has expired — sign in again." };
  try {
    const out = await fn(identity);
    if (out.status === "done") {
      revalidatePath("/admin/obligations/catalogue");
      revalidatePath("/admin/obligations", "layout");
    }
    return out;
  } catch (e) {
    if (e instanceof FormProblem) return { status: "refused", message: e.message };
    throw e;
  }
}

function contentOf(fd: FormData): O.DefinitionContent {
  const jurisdiction = need(fd, "jurisdiction_id", "The jurisdiction");
  if (!UUID.test(jurisdiction)) throw new FormProblem("Pick a jurisdiction from the list.");
  return {
    jurisdiction_id: jurisdiction,
    obligation_type: need(fd, "obligation_type", "The obligation type"),
    obligation_source_type: need(fd, "obligation_source_type", "The source type"),
    obligation_source_id: need(fd, "obligation_source_id", "The source id"),
    source_reference: need(fd, "source_reference", "The source document"),
    severity_level: need(fd, "severity_level", "The severity"),
    responsible_function: need(fd, "responsible_function", "The responsible function"),
    description: opt(fd, "description"),
  };
}

/**
 * Add a definition (no definition_id in the form) or write its next version
 * (definition_id + the version it was read at + a change reason).
 */
export async function saveDefinitionAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const content = contentOf(fd);
    const id = opt(fd, "definition_id");
    if (id) {
      const version = Number(need(fd, "version", "The version"));
      const r = await O.newDefinitionVersion({ id, version, content, reason: need(fd, "change_reason", "Why it changed"), identity });
      if (!r.ok) return fail(r.error, "obligations-svc did not record the new version");
      return {
        status: "done",
        message: `${r.data.definition_code} is now at version ${r.data.current_version}. Obligations raised earlier keep the version they were raised from.`,
        link: { href: `/admin/obligations/catalogue?id=${r.data.obligation_definition_id}`, label: `Show ${r.data.definition_code} v${r.data.current_version}` },
      };
    }
    const code = need(fd, "definition_code", "The definition code").toUpperCase();
    if (!CODE.test(code)) throw new FormProblem("The definition code is 2–64 characters of A–Z, 0–9 and _.");
    const r = await O.createDefinition({ code, content, identity });
    if (!r.ok) return fail(r.error, "obligations-svc did not add the definition");
    if (r.status === 200) return { status: "unchanged", message: `${r.data.definition_code} already exists (version ${r.data.current_version}); nothing new was written. Use New version to change it.` };
    return {
      status: "done",
      message: `${r.data.definition_code} is in the catalogue at version 1. Bind it to the legal entities it applies to.`,
      link: { href: `/admin/obligations/catalogue?id=${r.data.obligation_definition_id}`, label: `Open ${r.data.definition_code} to bind entities` },
    };
  });
}

/** Retire a definition: no obligation may be raised from it any more. */
export async function retireDefinitionAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    if (fd.get("confirm") !== "on") throw new FormProblem("Tick the box to confirm the retirement.");
    const r = await O.retireDefinition({ id: need(fd, "definition_id", "The definition"), version: Number(need(fd, "version", "The version")), identity });
    if (!r.ok) return fail(r.error, "obligations-svc did not retire the definition");
    return { status: "done", message: `${r.data.definition_code} is retired. Its versions and bindings stay on record; no new obligation can be raised from it.` };
  });
}

/** Bind the definition to a legal entity from a date, or end one binding. */
export async function mappingAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const id = need(fd, "definition_id", "The definition");
    const entity = need(fd, "legal_entity_id", "The legal entity");
    if (!UUID.test(entity)) throw new FormProblem("Pick a legal entity from the list.");
    const mappingId = opt(fd, "mapping_id");
    if (mappingId) {
      const r = await O.endEntityMapping({ id, mappingId, legalEntityId: entity, identity });
      if (!r.ok) return fail(r.error, "obligations-svc did not end the binding");
      return { status: "done", message: "The binding is ended. It stays on record with its end date." };
    }
    const from = opt(fd, "effective_from");
    if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) throw new FormProblem("The start date must be a calendar date.");
    const r = await O.createEntityMapping({ id, legalEntityId: entity, effectiveFrom: from ? `${from}T00:00:00Z` : undefined, identity });
    if (!r.ok) return fail(r.error, "obligations-svc did not bind the entity");
    return { status: "done", message: `Bound from ${r.data.effective_from.slice(0, 10)}. Obligations can now be raised from this definition for that entity (Evaluate from Rule).` };
  });
}

function rowsOf(fd: FormData): MilestoneRow[] {
  const col = (k: string) => fd.getAll(k).map((v) => String(v));
  const kinds = col("m_kind");
  const amounts = col("m_amount");
  const units = col("m_unit");
  const sides = col("m_side");
  const actions = col("m_action");
  const params = col("m_param");
  return kinds.map((kind, i) => ({ kind, amount: amounts[i] ?? "", unit: units[i] ?? "days", side: sides[i] ?? "before", action: actions[i] ?? "", param: params[i] ?? "" }));
}

/**
 * Add an escalation policy: version 1 of a new code, or the next version of
 * an existing code. The service keeps the earlier version active; with
 * retire_previous ticked the version it replaces is retired right after.
 */
export async function savePolicyAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    const code = need(fd, "policy_code", "The policy code").toUpperCase();
    if (!CODE.test(code)) throw new FormProblem("The policy code is 2–64 characters of A–Z, 0–9 and _.");
    const parsed = milestonesFromRows(rowsOf(fd));
    if (!parsed.ok) throw new FormProblem(parsed.error);
    const r = await O.createEscalationPolicy({ code, milestones: parsed.milestones, identity, idempotencyKey: opt(fd, "draft_key") ?? crypto.randomUUID() });
    if (!r.ok) return fail(r.error, "obligations-svc did not record the policy");
    if (r.status === 200) return { status: "unchanged", message: `${r.data.policy_code} v${r.data.version} was already recorded by this form; nothing new was written.` };
    const saved = `${r.data.policy_code} v${r.data.version} is active with ${r.data.milestones.length} step${r.data.milestones.length === 1 ? "" : "s"}.`;
    const link = { href: `/admin/obligations/catalogue?tab=policies&id=${r.data.escalation_policy_id}`, label: `Show ${r.data.policy_code} v${r.data.version}` };
    // obligations-svc keeps the earlier version active; retire it when asked.
    const previous = opt(fd, "previous_id");
    if (previous && fd.get("retire_previous") === "on") {
      const old = await O.retireEscalationPolicy({
        id: previous,
        rowVersion: Number(need(fd, "previous_row_version", "The earlier version")),
        identity,
        idempotencyKey: crypto.randomUUID(),
      });
      if (!old.ok) return { status: "done", link, message: `${saved} The earlier version was NOT retired: ${explain(old.error)} Retire it from its own card.` };
      return { status: "done", link, message: `${saved} v${old.data.version} is retired; clocks already using it keep their schedule.` };
    }
    return { status: "done", link, message: `${saved} Clocks started from now on can pick it; running clocks keep their schedule.` };
  });
}

/** Retire one escalation policy version. */
export async function retirePolicyAction(_prev: CommandState, fd: FormData): Promise<CommandState> {
  return run(async (identity) => {
    if (fd.get("confirm") !== "on") throw new FormProblem("Tick the box to confirm the retirement.");
    const r = await O.retireEscalationPolicy({
      id: need(fd, "policy_id", "The policy"),
      rowVersion: Number(need(fd, "row_version", "The version")),
      identity,
      idempotencyKey: opt(fd, "draft_key") ?? crypto.randomUUID(),
    });
    if (!r.ok) return fail(r.error, "obligations-svc did not retire the policy");
    return { status: "done", message: `${r.data.policy_code} v${r.data.version} is retired. Clocks already using it keep their schedule.` };
  });
}
