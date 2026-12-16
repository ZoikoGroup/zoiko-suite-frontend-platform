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
