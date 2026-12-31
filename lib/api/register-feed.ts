// LEG-12 register feed: register events (permits, IP, officers) that are NOT deadlines yet, and why.
// obligations-svc GET /v1/obligation-calendar/register-feed. A gap has no due date; it is never read as "nothing due".

import { apiGet, type ApiResult, type Identity } from "./client";

export type FeedOutcome =
  | "NO_MAPPING"
  | "NO_JURISDICTION"
  | "NO_ANCHOR"
  | "BASIS_NOT_AUTHORITATIVE"
  | "NO_RULE"
  | "RULE_NOT_CERTIFIED"
  | "CALCULATION_REFUSED"
  | "EVALUATION_REFUSED"
  | "CLOCK_STARTED"
  | "SUPERSEDED";

export type FeedGap = {
  intake_id: string;
  event_type: string;
  source_object_type: string;
  source_object_id: string;
  jurisdiction_code?: string;
  anchor_date?: string;
  outcome: FeedOutcome;
  detail?: { why?: string };
  attempts: number;
  evaluated_at: string;
};

export type FeedGaps = {
  legal_entity_id: string;
  gaps: FeedGap[];
  gap_count: number;
  outcome_counts: Record<string, number>;
};

export function listRegisterFeedGaps(identity: Identity, entityId: string): Promise<ApiResult<FeedGaps>> {
  return apiGet("obligations", "/v1/obligation-calendar/register-feed", { identity, query: { legal_entity_id: entityId, limit: 100 } });
}

/** The plain words for each outcome: what is missing, not an internal code. */
export const FEED_OUTCOME_TEXT: Record<string, string> = {
  NO_MAPPING: "No deadline rule is configured for this register event",
  NO_JURISDICTION: "The event names no jurisdiction, so no rule can be asked",
  NO_ANCHOR: "The event has no usable date for a rule to count from",
  BASIS_NOT_AUTHORITATIVE: "A date the register calculated, not one the authority or office found",
  NO_RULE: "No jurisdiction rule exists for this obligation",
  RULE_NOT_CERTIFIED: "A rule exists but its released pack is not verified",
  CALCULATION_REFUSED: "The jurisdiction service could not calculate a due date",
  EVALUATION_REFUSED: "The obligation or clock could not be raised",
};

export function feedOutcomeText(outcome: string): string {
  return FEED_OUTCOME_TEXT[outcome] ?? outcome.replaceAll("_", " ").toLowerCase();
}

// ── feed rules and the intake log ───────────────────────────────────────────

/**
 * A rule that maps one register event type to one jurisdiction obligation code (obligations-svc
 * GET /v1/register-feed/rules). Rules are platform-scope: they apply to every legal entity of the tenant.
 */
export type FeedRule = {
  rule_id: string;
  source_service: string;
  event_type: string;
  jurisdiction_code: string;
  jurisdiction_path?: string;
  anchor_path: string;
  anchor_kind: string;
  rule_obligation_code: string;
  obligation_definition_id: string;
  clock_class: string;
  due_soon_days?: number;
  reason: string;
  created_by: string;
  created_at: string;
  retired_at?: string;
  retired_by?: string;
  retire_reason?: string;
};

export type FeedRules = { rules: FeedRule[]; count: number };

/** Active and retired rules, so a retired one is still seen with who retired it and why. */
export function listFeedRules(identity: Identity): Promise<ApiResult<FeedRules>> {
  return apiGet("obligations", "/v1/register-feed/rules", { identity, query: { include_retired: "true" } });
}

/** What became of one register event against one rule. CLOCK_STARTED is the only outcome that made a clock. */
export type FeedIntakeRow = {
  intake_id: string;
  source_event_id: string;
  source_service: string;
  event_type: string;
  source_object_type: string;
  source_object_id: string;
  jurisdiction_code?: string;
  rule_id?: string;
  anchor_date?: string;
  event_basis?: string;
  outcome: FeedOutcome;
  detail?: { why?: string };
  clock_id?: string;
  attempts: number;
  evaluated_at: string;
};

export type FeedIntakeLog = { intake: FeedIntakeRow[]; count: number };

export function listFeedIntake(identity: Identity, entityId: string): Promise<ApiResult<FeedIntakeLog>> {
  return apiGet("obligations", "/v1/register-feed/intake", { identity, query: { legal_entity_id: entityId, limit: 50 } });
}

export const ANCHOR_KIND_TEXT: Record<string, string> = {
  EVENT_DATE: "the date of the event",
  REGISTRATION_DATE: "the registration date",
  ANNIVERSARY_DATE: "the anniversary date",
  PERIOD_END: "the end of the period",
};

export type FeedRuleStatus = "ACTIVE" | "RETIRED";

export function feedRuleStatus(r: Pick<FeedRule, "retired_at">): FeedRuleStatus {
  return r.retired_at ? "RETIRED" : "ACTIVE";
}

/** One sentence of what a rule maps: the register event, the date it counts from, and the jurisdiction rule it asks. */
export function feedRuleMapping(r: FeedRule): string {
  const where = r.jurisdiction_code === "*" ? "in any jurisdiction the event names" : `in ${r.jurisdiction_code}`;
  const from = r.anchor_path ? `${ANCHOR_KIND_TEXT[r.anchor_kind] ?? r.anchor_kind} (${r.anchor_path})` : (ANCHOR_KIND_TEXT[r.anchor_kind] ?? r.anchor_kind);
  const via = r.jurisdiction_path ? `; the jurisdiction is read from ${r.jurisdiction_path}` : "";
  return `${r.source_service} ${r.event_type} ${where} → jurisdiction obligation ${r.rule_obligation_code}, counted from ${from}${via}`;
}

/** Active rules first, then retired ones; newest first within each. */
export function orderFeedRules(rules: readonly FeedRule[]): FeedRule[] {
  return [...rules].sort((a, b) => {
    const s = Number(!!a.retired_at) - Number(!!b.retired_at);
    return s !== 0 ? s : b.created_at.localeCompare(a.created_at);
  });
}
