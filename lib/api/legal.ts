// Server-side API clients for all 6 Legal & Contracts domain microservices:
// - contract-lifecycle-svc (8119)
// - clause-template-svc (8120)
// - obligation-tracking-svc (8121)
// - board-resolutions-svc (8122)
// - corporate-actions-svc (8123)
// - counterparty-management-svc (8124)

import { type ApiResult, type ApiWriteResult, type Identity, apiGet, apiPost, apiPut } from "./client";
import { serviceUrl, type ServiceName } from "./config";

// Each of these previously built its own URL from a raw env var, bypassing the
// central registry in config.ts — so ZOIKO_USE_GATEWAY had no effect on this
// file's calls even though it did for every other domain's client. Routing
// through serviceUrl() keeps behavior identical in the default (direct, no
// gateway) mode this app runs in today, while making gateway mode work here
// too instead of silently skipping it.

function contractLifecycleUrl(): string {
  return serviceUrl("contracts");
}

function clauseTemplateUrl(): string {
  return serviceUrl("clauseTemplate");
}

function obligationTrackingUrl(): string {
  return serviceUrl("obligationTracking");
}

function boardResolutionsUrl(): string {
  return serviceUrl("boardResolutions");
}

function corporateActionsUrl(): string {
  return serviceUrl("corporateActions");
}

function counterpartyManagementUrl(): string {
  return serviceUrl("counterparty");
}

// ─── 1. Contract Lifecycle ───────────────────────────────────────────────────

// One wire type for contracts, owned by contracts.ts, so the two readers of
// contract-lifecycle-svc cannot disagree about its statuses again.
import type { Contract } from "./contracts";
export type { Contract, ContractStatus, ContractType } from "./contracts";

type ContractsResponse = { contracts: Contract[]; total: number };

// The service pages its list (default 50), so read every page.
const CONTRACT_PAGE_SIZE = 200;

export async function listContracts(
  identity?: Identity,
  options?: { legalEntityId?: string }
): Promise<ApiResult<Contract[]>> {
  const base = contractLifecycleUrl();
  const all: Contract[] = [];
  for (let offset = 0; ; offset += CONTRACT_PAGE_SIZE) {
    const url = new URL(`${base}/v1/contracts`);
    if (options?.legalEntityId) url.searchParams.set("legal_entity_id", options.legalEntityId);
    url.searchParams.set("limit", String(CONTRACT_PAGE_SIZE));
    url.searchParams.set("offset", String(offset));

    const page = await fetchDomainService<ContractsResponse | Contract[], Contract[]>(
      url.toString(),
      base,
      "contract-lifecycle-svc",
      identity,
      (body) => (Array.isArray(body) ? body : body.contracts ?? []),
    );
    if (!page.ok) return page;
    all.push(...page.data);
    if (page.data.length < CONTRACT_PAGE_SIZE) break;
  }
  return { ok: true, data: all };
}

// ─── 2. Clause & Template ────────────────────────────────────────────────────

export type Clause = {
  clause_id: string;
  tenant_id: string;
  title: string;
  category: string;
  body: string;
  version: number;
  jurisdiction_id: string;
  effective_from: string;
  authored_by_ai: boolean;
  status: string;
  created_by: string;
  created_at: string;
};

export type ContractTemplate = {
  template_id: string;
  tenant_id: string;
  title: string;
  contract_type: string;
  description?: string;
  jurisdiction_id: string;
  version: number;
  status: string;
  created_by: string;
  created_at: string;
};

type ClausesResponse = { clauses: Clause[]; total: number };
type TemplatesResponse = { templates: ContractTemplate[]; total: number };

/**
 * The caller's legal entity, when the identity carries one, narrows a list to it. The services take it as an optional
 * filter and otherwise answer for the whole tenant, so a list that does not send it shows every entity's records.
 */
function entityQuery(identity: Identity | undefined, legalEntityId?: string): string {
  const id = legalEntityId ?? identity?.legalEntityId;
  return id ? `?legal_entity_id=${encodeURIComponent(id)}` : "";
}

export async function listClauses(identity?: Identity, options?: { legalEntityId?: string }): Promise<ApiResult<Clause[]>> {
  const base = clauseTemplateUrl();
  const url = `${base}/v1/clauses${entityQuery(identity, options?.legalEntityId)}`;
  return fetchDomainService<ClausesResponse, Clause[]>(
    url,
    base,
    "clause-template-svc",
    identity,
    (d) => d.clauses ?? [],
  );
}

export async function listTemplates(identity?: Identity, options?: { legalEntityId?: string }): Promise<ApiResult<ContractTemplate[]>> {
  const base = clauseTemplateUrl();
  const url = `${base}/v1/templates${entityQuery(identity, options?.legalEntityId)}`;
  return fetchDomainService<TemplatesResponse, ContractTemplate[]>(
    url,
    base,
    "clause-template-svc",
    identity,
    (d) => d.templates ?? [],
  );
}


// ─── 3. Obligation Tracking ──────────────────────────────────────────────────

/** obligation-tracking-svc only accepts CONTRACTUAL; it answers 400 for anything else. */
export type ObligationType = "CONTRACTUAL";
/** obligation-tracking-svc's lifecycle (domain/types.go). */
export type ObligationStatus =
  | "CANDIDATE" | "PLANNED" | "ACTIVE" | "DUE" | "IN_PROGRESS"
  | "SATISFIED" | "WAIVED" | "BREACHED" | "DISPUTED" | "SUPERSEDED";
export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type Obligation = {
  obligation_id: string;
  tenant_id: string;
  legal_entity_id: string;
  source_type: string;
  source_id: string;
  title: string;
  description?: string;
  obligation_type: ObligationType;
  risk_level: RiskLevel;
  status: ObligationStatus;
  due_date: string;
  assigned_to?: string;
  source_clause_id?: string;
  trigger_description?: string;
  calculation_method?: string;
  extracted_by_ai?: boolean;
  // Lifecycle stamps the service sets (domain/types.go). Each pair is present
  // only once the obligation has passed through that state.
  validated_at?: string;
  validated_by?: string;
  scheduled_at?: string;
  scheduled_by?: string;
  due_marked_at?: string;
  due_marked_by?: string;
  in_progress_at?: string;
  in_progress_by?: string;
  satisfied_at?: string;
  satisfied_by?: string;
  waived_at?: string;
  waived_by?: string;
  waiver_authority_reference?: string;
  breached_at?: string;
  breached_by?: string;
  breach_note?: string;
  disputed_at?: string;
  disputed_by?: string;
  dispute_reason?: string;
  superseded_by?: string;
  effective_from: string;
  effective_to?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

type ObligationsResponse = { obligations: Obligation[] | null; total: number; limit?: number; offset?: number };

export type ObligationFilters = {
  legalEntityId?: string;
  /** One status, or several (sent comma-separated). */
  status?: ObligationStatus | ObligationStatus[];
  sourceType?: "CONTRACT" | "CLAUSE";
  /** The contract (or clause) the obligation was extracted from. */
  sourceId?: string;
  riskLevel?: RiskLevel;
  /** "YYYY-MM-DD", inclusive. */
  dueBefore?: string;
  dueAfter?: string;
  /** Past due and not in a final status. */
  overdue?: boolean;
  /** Not in a final status. */
  open?: boolean;
};

const OBLIGATION_PAGE_SIZE = 200;

function obligationUrl(base: string, path: string, f: ObligationFilters, extra?: Record<string, string>): string {
  const url = new URL(`${base}${path}`);
  const set = (k: string, v: string | undefined) => {
    if (v) url.searchParams.set(k, v);
  };
  set("legal_entity_id", f.legalEntityId);
  set("status", Array.isArray(f.status) ? f.status.join(",") : f.status);
  set("source_type", f.sourceType);
  set("source_id", f.sourceId);
  set("risk_level", f.riskLevel);
  set("due_before", f.dueBefore);
  set("due_after", f.dueAfter);
  if (f.overdue) url.searchParams.set("overdue", "true");
  if (f.open) url.searchParams.set("open", "true");
  for (const [k, v] of Object.entries(extra ?? {})) url.searchParams.set(k, v);
  return url.toString();
}

export type ObligationPage = { obligations: Obligation[]; total: number };

/** One filtered page, soonest due first. `total` is the number matching the filters. */
export async function listObligationsPage(
  identity: Identity | undefined,
  filters: ObligationFilters & { limit?: number; offset?: number },
): Promise<ApiResult<ObligationPage>> {
  const base = obligationTrackingUrl();
  const extra: Record<string, string> = {};
  if (filters.limit !== undefined) extra.limit = String(filters.limit);
  if (filters.offset !== undefined) extra.offset = String(filters.offset);
  return fetchDomainService<ObligationsResponse, ObligationPage>(
    obligationUrl(base, "/v1/obligations", filters, extra),
    base,
    "obligation-tracking-svc",
    identity,
    (d) => ({ obligations: d.obligations ?? [], total: d.total ?? d.obligations?.length ?? 0 }),
  );
}

/** Every obligation matching the filters. The service pages its list, so this reads all pages. */
export async function listObligations(
  identity?: Identity,
  options?: ObligationFilters,
): Promise<ApiResult<Obligation[]>> {
  const all: Obligation[] = [];
  for (let offset = 0; ; offset += OBLIGATION_PAGE_SIZE) {
    const page = await listObligationsPage(identity, { ...options, limit: OBLIGATION_PAGE_SIZE, offset });
    if (!page.ok) return page;
    all.push(...page.data.obligations);
    if (page.data.obligations.length < OBLIGATION_PAGE_SIZE || all.length >= page.data.total) break;
  }
  return { ok: true, data: all };
}

/** Aggregate behind the obligations tiles. Counts other than total/by_status cover open obligations only. */
export type ObligationSummary = {
  total: number;
  by_status: Partial<Record<ObligationStatus, number>>;
  open: number;
  overdue: number;
  due_soon: number;
  due_window_days: number;
  open_by_risk: Partial<Record<RiskLevel, number>>;
  awaiting_validation: number;
  as_of: string;
};

export async function getObligationSummary(
  identity: Identity | undefined,
  options?: { legalEntityId?: string; sourceId?: string; dueWindowDays?: number },
): Promise<ApiResult<ObligationSummary>> {
  const base = obligationTrackingUrl();
  const url = new URL(`${base}/v1/obligations/summary`);
  if (options?.legalEntityId) url.searchParams.set("legal_entity_id", options.legalEntityId);
  if (options?.sourceId) url.searchParams.set("source_id", options.sourceId);
  if (options?.dueWindowDays) url.searchParams.set("due_window_days", String(options.dueWindowDays));
  return fetchDomainService<ObligationSummary, ObligationSummary>(
    url.toString(), base, "obligation-tracking-svc", identity, (d) => d,
  );
}

/** One source's (usually one contract's) obligation position. */
export type ObligationRollupRow = {
  source_type: string;
  source_id: string;
  total: number;
  open: number;
  overdue: number;
  next_due_date?: string;
  highest_open_risk?: RiskLevel;
};

/** One row per source, most overdue and highest risk first. Pass sourceType "CONTRACT" for the per-contract view. */
export async function getObligationRollup(
  identity: Identity | undefined,
  options?: { legalEntityId?: string; sourceType?: "CONTRACT" | "CLAUSE" },
): Promise<ApiResult<ObligationRollupRow[]>> {
  const base = obligationTrackingUrl();
  const url = new URL(`${base}/v1/obligations/rollup`);
  if (options?.legalEntityId) url.searchParams.set("legal_entity_id", options.legalEntityId);
  if (options?.sourceType) url.searchParams.set("source_type", options.sourceType);
  return fetchDomainService<{ rollup: ObligationRollupRow[] | null }, ObligationRollupRow[]>(
    url.toString(), base, "obligation-tracking-svc", identity, (d) => d.rollup ?? [],
  );
}

// ─── 4. Board Resolutions & Meetings ─────────────────────────────────────────

export type MeetingStatus = "SCHEDULED" | "IN_PROGRESS" | "ADJOURNED" | "CANCELLED" | "COMPLETED";

export type BoardMeeting = {
  meeting_id: string;
  tenant_id: string;
  legal_entity_id: string;
  title: string;
  scheduled_at: string;
  location?: string;
  status: MeetingStatus;
  minutes_summary?: string;
  effective_from: string;
  effective_to?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type ResolutionCategory = "GOVERNANCE" | "FINANCIAL" | "OPERATIONAL" | "EXECUTIVE" | "STATUTORY";
/** domain.ResolutionStatus: PROPOSED → OPEN (voting) → PASSED | FAILED;
 *  PASSED → SUPERSEDED. */
export type ResolutionStatus = "PROPOSED" | "OPEN" | "PASSED" | "FAILED" | "SUPERSEDED";

export type VoteChoice = "FOR" | "AGAINST" | "ABSTAIN";

export type BoardResolution = {
  resolution_id: string;
  meeting_id: string;
  tenant_id: string;
  legal_entity_id: string;
  resolution_number: string;
  title: string;
  content: string;
  category: ResolutionCategory;
  status: ResolutionStatus;
  votes_for: number;
  votes_against: number;
  abstentions: number;
  passed_at?: string;
  passed_by?: string;
  document_vault_id?: string;
  /** Frozen at open-voting: how many roster votes must be cast. */
  quorum_threshold?: number;
  voting_opened_at?: string;
  voting_closed_at?: string;
  superseded_by?: string;
  effective_from: string;
  effective_to?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

/** One principal entitled to vote, frozen when voting opened. */
export type VoterRosterEntry = {
  resolution_id: string;
  voter_principal_id: string;
  frozen_at: string;
};

/** One voter's vote. Append-only: a second vote from the same voter is 409. */
export type CastVoteRecord = {
  resolution_id: string;
  voter_principal_id: string;
  vote: VoteChoice;
  cast_at: string;
  cast_by: string;
};

/** The service's computed quorum position for an open or closed resolution. */
export type QuorumEvidence = {
  resolution_id: string;
  roster_size: number;
  quorum_threshold: number;
  votes_cast: number;
  votes_for: number;
  votes_against: number;
  abstentions: number;
  quorum_met: boolean;
};

type MeetingsResponse = { meetings: BoardMeeting[]; total: number };
type ResolutionsResponse = { resolutions: BoardResolution[]; total: number };

// board-resolutions-svc pages its lists: limit 1..500, default 100, and `total`
// is the size of the page, not a count of all rows. Without paging the registers
// silently stop at 100, so read pages until one comes back short.
const BOARD_PAGE_SIZE = 500;
const BOARD_MAX_PAGES = 20;

async function fetchAllBoardPages<T>(
  buildUrl: (limit: number, offset: number) => string,
  base: string,
  identity: Identity | undefined,
  pick: (d: unknown) => T[],
): Promise<ApiResult<T[]>> {
  const all: T[] = [];
  for (let page = 0; page < BOARD_MAX_PAGES; page++) {
    const res = await fetchDomainService<unknown, T[]>(
      buildUrl(BOARD_PAGE_SIZE, page * BOARD_PAGE_SIZE),
      base,
      "board-resolutions-svc",
      identity,
      pick,
    );
    if (!res.ok) return res;
    all.push(...res.data);
    if (res.data.length < BOARD_PAGE_SIZE) break;
  }
  return { ok: true, data: all };
}

export async function listBoardMeetings(identity?: Identity, legalEntityId?: string): Promise<ApiResult<BoardMeeting[]>> {
  const base = boardResolutionsUrl();
  return fetchAllBoardPages<BoardMeeting>(
    (limit, offset) => {
      const url = new URL(`${base}/v1/meetings`);
      if (legalEntityId) url.searchParams.set("legal_entity_id", legalEntityId);
      url.searchParams.set("limit", String(limit));
      url.searchParams.set("offset", String(offset));
      return url.toString();
    },
    base,
    identity,
    (d) => (d as MeetingsResponse).meetings ?? [],
  );
}

export async function listBoardResolutions(
  identity?: Identity,
  options?: { legalEntityId?: string; meetingId?: string; status?: ResolutionStatus }
): Promise<ApiResult<BoardResolution[]>> {
  const base = boardResolutionsUrl();
  return fetchAllBoardPages<BoardResolution>(
    (limit, offset) => {
      const url = new URL(`${base}/v1/resolutions`);
      if (options?.legalEntityId) url.searchParams.set("legal_entity_id", options.legalEntityId);
      if (options?.meetingId) url.searchParams.set("meeting_id", options.meetingId);
      if (options?.status) url.searchParams.set("status", options.status);
      url.searchParams.set("limit", String(limit));
      url.searchParams.set("offset", String(offset));
      return url.toString();
    },
    base,
    identity,
    (d) => (d as ResolutionsResponse).resolutions ?? [],
  );
}

export type CreateBoardMeetingInput = {
  identity: Identity & { principalId: string; tenantId: string; legalEntityId: string };
  title: string;
  scheduledAt: string;
  location?: string;
  effectiveFrom: string;
};

/** Schedule a board meeting. Created as SCHEDULED for the tenant on the X
 *  header; the service authorizes MEETING_CREATE against the meeting's legal
 *  entity and refuses without a principal. */
export async function createBoardMeeting(
  input: CreateBoardMeetingInput,
): Promise<ApiWriteResult<BoardMeeting>> {
  return apiPost<BoardMeeting>("boardResolutions", "/v1/meetings", {
    legal_entity_id: input.identity.legalEntityId,
    title: input.title,
    scheduled_at: input.scheduledAt,
    ...(input.location ? { location: input.location } : {}),
    effective_from: input.effectiveFrom,
    created_by: input.identity.principalId,
  }, { identity: input.identity });
}

export type CreateBoardResolutionInput = {
  identity: Identity & { principalId: string; tenantId: string; legalEntityId: string };
  meetingId?: string;
  resolutionNumber?: string;
  title: string;
  content: string;
  category: ResolutionCategory;
  effectiveFrom: string;
  effectiveTo?: string;
};

/** Propose a board resolution. Always lands in PROPOSED — the service ignores
 *  any status supplied by the caller. */
export async function createBoardResolution(
  input: CreateBoardResolutionInput,
): Promise<ApiWriteResult<BoardResolution>> {
  return apiPost<BoardResolution>("boardResolutions", "/v1/resolutions", {
    ...(input.meetingId ? { meeting_id: input.meetingId } : {}),
    legal_entity_id: input.identity.legalEntityId,
    ...(input.resolutionNumber ? { resolution_number: input.resolutionNumber } : {}),
    title: input.title,
    content: input.content,
    category: input.category,
    effective_from: input.effectiveFrom,
    ...(input.effectiveTo ? { effective_to: input.effectiveTo } : {}),
    created_by: input.identity.principalId,
  }, { identity: input.identity });
}

type BoardWriteIdentity = Identity & { principalId: string; tenantId: string; legalEntityId: string };

const resolutionPath = (id: string, suffix = "") =>
  `/v1/resolutions/${encodeURIComponent(id)}${suffix}`;

export type OpenVotingInput = {
  identity: BoardWriteIdentity;
  resolutionId: string;
  /** Principals entitled to vote. Frozen for the life of the vote. */
  voterPrincipalIds: string[];
  /** Votes that must be cast for quorum, 1..roster size. */
  quorumThreshold: number;
};

/** PROPOSED → OPEN. 400 for an empty roster or a threshold outside 1..roster. */
export async function openResolutionVoting(
  input: OpenVotingInput,
): Promise<ApiWriteResult<BoardResolution>> {
  return apiPost<BoardResolution>(
    "boardResolutions",
    resolutionPath(input.resolutionId, "/open-voting"),
    { voter_principal_ids: input.voterPrincipalIds, quorum_threshold: input.quorumThreshold },
    { identity: input.identity },
  );
}

export type CastVoteInput = {
  /** The voter is the principal on this identity — a vote cannot be cast for
   *  someone else. */
  identity: BoardWriteIdentity;
  resolutionId: string;
  vote: VoteChoice;
};

/** Cast the caller's own vote. 409 if not OPEN or already voted, 403 if the
 *  caller is not on the frozen roster. */
export async function castResolutionVote(
  input: CastVoteInput,
): Promise<ApiWriteResult<CastVoteRecord>> {
  return apiPost<CastVoteRecord>(
    "boardResolutions",
    resolutionPath(input.resolutionId, "/vote"),
    { vote: input.vote },
    { identity: input.identity },
  );
}

export type CloseVotingInput = {
  identity: BoardWriteIdentity;
  resolutionId: string;
  /** Minutes or other evidence document reference. */
  documentVaultId?: string;
};

/**
 * OPEN → PASSED or FAILED.
 *
 * PASSED when the votes cast reach the quorum threshold and FOR outnumbers
 * AGAINST; FAILED otherwise. The proposer may not close their own resolution
 * (403), and a pass is refused with 422 unless the evidence its category
 * requires is on file.
 */
export async function closeResolutionVoting(
  input: CloseVotingInput,
): Promise<ApiWriteResult<BoardResolution>> {
  return apiPost<BoardResolution>(
    "boardResolutions",
    resolutionPath(input.resolutionId, "/close-voting"),
    input.documentVaultId ? { document_vault_id: input.documentVaultId } : {},
    { identity: input.identity },
  );
}

/** PASSED → SUPERSEDED by a later resolution. */
export async function supersedeResolution(input: {
  identity: BoardWriteIdentity;
  resolutionId: string;
  supersededBy: string;
}): Promise<ApiWriteResult<BoardResolution>> {
  return apiPost<BoardResolution>(
    "boardResolutions",
    resolutionPath(input.resolutionId, "/supersede"),
    { superseded_by: input.supersededBy },
    { identity: input.identity },
  );
}

export async function getResolutionRoster(
  resolutionId: string,
  identity: Identity,
): Promise<ApiResult<VoterRosterEntry[]>> {
  const res = await apiGet<{ roster: VoterRosterEntry[] | null }>(
    "boardResolutions",
    resolutionPath(resolutionId, "/roster"),
    { identity },
  );
  return res.ok ? { ok: true, data: Array.isArray(res.data?.roster) ? res.data.roster : [] } : res;
}

export async function getResolutionVotes(
  resolutionId: string,
  identity: Identity,
): Promise<ApiResult<CastVoteRecord[]>> {
  const res = await apiGet<{ votes: CastVoteRecord[] | null }>(
    "boardResolutions",
    resolutionPath(resolutionId, "/votes"),
    { identity },
  );
  return res.ok ? { ok: true, data: Array.isArray(res.data?.votes) ? res.data.votes : [] } : res;
}

export async function getResolutionQuorum(
  resolutionId: string,
  identity: Identity,
): Promise<ApiResult<QuorumEvidence>> {
  return apiGet<QuorumEvidence>("boardResolutions", resolutionPath(resolutionId, "/quorum"), {
    identity,
  });
}

// ─── Reading a board resolution without reading the schema ───────────────────
//
// A resolution is the record of a decision a board took, and the people who need
// to read one — a company secretary, a director, an auditor — are not the people
// who wrote the service. `{"status":"PROPOSED","category":"GOVERNANCE",
// "votes_for":0}` does not tell them whether the board has decided anything yet,
// what happens next, or who is allowed to do it.
//
// These helpers say what a record means in prose. They never alter or drop a
// stored value: the code the service holds stays visible next to the plain
// wording, on the same doctrine the policy and governance consoles already
// follow. A label is this console's reading of a record; the code is the record.

/**
 * The five categories the service accepts.
 *
 * Not decoration, and not free text: the category is the `domain_code` sent to
 * evidence-requirements-svc when a resolution is passed, so it decides which
 * supporting evidence the board must have on file first. The service refuses
 * anything outside this list with 400 — an unrecognised category would ask the
 * catalog about a domain that does not exist, come back with no requirements,
 * and bypass the evidence gate on a typo.
 */
export const RESOLUTION_CATEGORIES: readonly ResolutionCategory[] = [
  "GOVERNANCE",
  "FINANCIAL",
  "OPERATIONAL",
  "EXECUTIVE",
  "STATUTORY",
] as const;

/** Badge tones, matching the vocabulary `Badge` accepts. */
export type BoardTone = "success" | "warning" | "danger" | "neutral" | "info";

export type CategoryDescription = {
  /** Plain-words name for the category. */
  label: string;
  /** What kind of decision belongs in it. */
  meaning: string;
  /** The category exactly as stored. */
  raw: string;
  /** False when the service would refuse this value, or already holds one this
   *  console does not recognise. */
  recognised: boolean;
};

const CATEGORY_MEANING: Record<ResolutionCategory, { label: string; meaning: string }> = {
  GOVERNANCE: {
    label: "How the company is run",
    meaning:
      "Decisions about the company's own governance — appointing or removing directors, " +
      "changing board procedure, amending the constitution.",
  },
  FINANCIAL: {
    label: "Money",
    meaning:
      "Decisions that commit or move money — approving a budget, borrowing, declaring a " +
      "dividend, signing off the accounts.",
  },
  OPERATIONAL: {
    label: "Running the business",
    meaning:
      "Day-to-day decisions the board still has to take — entering a major contract, " +
      "choosing a supplier, taking on premises.",
  },
  EXECUTIVE: {
    label: "Senior people",
    meaning:
      "Decisions about senior officers — appointments, pay, and handing one person the " +
      "authority to act for the company.",
  },
  STATUTORY: {
    label: "Required by law",
    meaning:
      "Decisions the law requires the board to take and to minute, whether or not the " +
      "board would otherwise have discussed them.",
  },
};

/** Name a category in plain words, and say what it decides. */
export function describeResolutionCategory(raw: string): CategoryDescription {
  const stored = raw?.trim() || "(empty)";
  const known = CATEGORY_MEANING[stored as ResolutionCategory];

  if (!known) {
    return {
      label: "Unrecognised category",
      meaning:
        `The record holds the category "${stored}", which is not one of the five this ` +
        "console knows. That matters more than a display problem: the category decides " +
        "which supporting evidence has to be on file before the resolution can be passed, " +
        "and an unrecognised one asks for none. Treat this resolution as ungated until " +
        "whoever operates the service has confirmed the value.",
      raw: stored,
      recognised: false,
    };
  }

  return { ...known, raw: stored, recognised: true };
}

export type StatusDescription = {
  /** Short label for a badge — "Awaiting a decision", "Passed". */
  label: string;
  /** What the status means for the reader, and what it does not. */
  meaning: string;
  tone: BoardTone;
  /** The status exactly as stored. */
  raw: string;
  /** True once the resolution can no longer be voted on or passed. */
  final: boolean;
  unmapped: boolean;
};

const STATUS_MEANING: Record<
  ResolutionStatus,
  { label: string; meaning: string; tone: BoardTone; final: boolean }
> = {
  PROPOSED: {
    label: "Proposed",
    meaning:
      "The resolution has been put to the board and nothing has been settled yet. It has " +
      "no effect at this stage. Voting has not opened: the board first fixes who may vote " +
      "and how many votes make a quorum.",
    tone: "info",
    final: false,
  },
  OPEN: {
    label: "Voting open",
    meaning:
      "The voter roster and quorum are fixed and each person on the roster can cast one " +
      "vote. Nothing is decided until someone other than the proposer closes the vote.",
    tone: "warning",
    final: false,
  },
  PASSED: {
    label: "Passed",
    meaning:
      "Quorum was reached and more votes were cast for it than against. It is in force and " +
      "closed: it cannot be voted on or changed, only superseded by a later resolution.",
    tone: "success",
    final: true,
  },
  FAILED: {
    label: "Not carried",
    meaning:
      "The vote closed without carrying it — quorum was not reached, or the votes in favour " +
      "did not outnumber the votes against. A fresh resolution would have to be proposed.",
    tone: "danger",
    final: true,
  },
  SUPERSEDED: {
    label: "Superseded",
    meaning:
      "This resolution was passed and later replaced by another. The record is kept, so " +
      "both the original decision and what replaced it stay on file.",
    tone: "neutral",
    final: true,
  },
};

/**
 * Say where a resolution stands.
 *
 * An unrecognised status is reported as needing review and is deliberately never
 * described as passed or in force — the safe reading of a value we cannot
 * interpret is that the decision is unconfirmed. It is also treated as final, so
 * this console will not offer to vote on or close a record whose state it does
 * not understand.
 */
export function describeResolutionStatus(raw: string): StatusDescription {
  const stored = raw?.trim() || "(empty)";
  const known = STATUS_MEANING[stored as ResolutionStatus];

  if (!known) {
    return {
      label: "Needs review",
      meaning:
        `The record holds the status "${stored}", which is not one this console knows how ` +
        "to read. It is deliberately not shown as passed or in force. Check with whoever " +
        "operates the service before relying on this record.",
      tone: "warning",
      raw: stored,
      final: true,
      unmapped: true,
    };
  }

  return { ...known, raw: stored, unmapped: false };
}

export type MeetingStatusDescription = {
  label: string;
  meaning: string;
  tone: BoardTone;
  raw: string;
  unmapped: boolean;
};

const MEETING_STATUS_MEANING: Record<
  MeetingStatus,
  { label: string; meaning: string; tone: BoardTone }
> = {
  SCHEDULED: {
    label: "Scheduled",
    meaning:
      "The meeting is in the diary and has not been marked as started, adjourned, or " +
      "cancelled. It moves on only when someone records that it started or was cancelled, " +
      "so this says the meeting was booked, not that it has yet to happen.",
    tone: "info",
  },
  IN_PROGRESS: {
    label: "Sitting",
    meaning: "The meeting is recorded as under way.",
    tone: "success",
  },
  ADJOURNED: {
    label: "Adjourned",
    meaning:
      "The meeting was broken off. Any resolution proposed at it keeps whatever state it " +
      "already had — adjourning a meeting decides nothing.",
    tone: "neutral",
  },
  CANCELLED: {
    label: "Cancelled",
    meaning:
      "The meeting did not go ahead. Resolutions already attached to it are not withdrawn " +
      "by this, and can still be passed.",
    tone: "danger",
  },
  COMPLETED: {
    label: "Completed",
    meaning:
      "The meeting was recorded as held and closed. It is final: no further step applies, " +
      "and no resolution can be added to it.",
    tone: "neutral",
  },
};

/** Say where a meeting stands. */
export function describeMeetingStatus(raw: string): MeetingStatusDescription {
  const stored = raw?.trim() || "(empty)";
  const known = MEETING_STATUS_MEANING[stored as MeetingStatus];

  if (!known) {
    return {
      label: "Needs review",
      meaning: `The record holds the status "${stored}", which is not one this console knows.`,
      tone: "warning",
      raw: stored,
      unmapped: true,
    };
  }

  return { ...known, raw: stored, unmapped: false };
}

export type VoteSummary = {
  inFavour: number;
  against: number;
  abstained: number;
  /** Votes actually cast one way or the other. Abstentions are not votes. */
  cast: number;
  /** Everyone whose position was recorded, abstentions included. */
  recordedPositions: number;
  /** False when no one's position has been recorded yet. */
  anyRecorded: boolean;
  /** True when more voted in favour than against, false when fewer, null on a
   *  tie or an empty tally. This is what the numbers say, not what decides. */
  majorityInFavour: boolean | null;
  /** One line a person can read — "12 in favour, 3 against, 1 abstained". */
  line: string;
  /** What the numbers add up to, in words. */
  headline: string;
};

/**
 * Read a vote tally.
 *
 * The counts on a resolution are written by the service when voting closes,
 * from the per-voter ledger; while voting is open, read getResolutionQuorum()
 * for the live position. This reports what the numbers say — the status says
 * whether they carried it.
 */
export function summariseVotes(votes: {
  votes_for?: number;
  votes_against?: number;
  abstentions?: number;
}): VoteSummary {
  const inFavour = votes.votes_for ?? 0;
  const against = votes.votes_against ?? 0;
  const abstained = votes.abstentions ?? 0;
  const cast = inFavour + against;
  const recordedPositions = cast + abstained;
  const anyRecorded = recordedPositions > 0;

  const majorityInFavour = cast === 0 ? null : inFavour === against ? null : inFavour > against;

  const parts = [`${inFavour} in favour`, `${against} against`];
  if (abstained > 0) parts.push(`${abstained} abstained`);
  const line = anyRecorded ? parts.join(", ") : "No votes recorded";

  let headline: string;
  if (!anyRecorded) {
    headline = "Nobody's vote has been recorded yet.";
  } else if (cast === 0) {
    headline = `Everyone present abstained — ${abstained} ${
      abstained === 1 ? "abstention" : "abstentions"
    } and no votes either way.`;
  } else if (majorityInFavour === null) {
    headline = `The vote is tied — ${inFavour} each way.`;
  } else if (majorityInFavour) {
    headline = `A majority voted in favour — ${inFavour} of the ${cast} votes cast.`;
  } else {
    headline = `A majority voted against — ${against} of the ${cast} votes cast.`;
  }

  return {
    inFavour,
    against,
    abstained,
    cast,
    recordedPositions,
    anyRecorded,
    majorityInFavour,
    line,
    headline,
  };
}

export type ResolutionExplanation = {
  /** One sentence: where this resolution stands. */
  headline: string;
  /** What that means for a reader who does not know the vocabulary. */
  meaning: string;
  status: StatusDescription;
  votes: VoteSummary;
  /** What has to happen next, or why nothing can. */
  nextStep: string;
};

/**
 * Explain one resolution: where it stands, what the votes say, what happens next.
 *
 * The headline names the resolution rather than reporting a bare status, because
 * "Passed" on its own is not a fact anyone can act on.
 *
 * The one thing this must not do is let the vote tally read as the decision. The
 * service will pass a resolution that was voted down and refuse one that was
 * voted through, because the tally and the closing action are unconnected — so
 * the two are always reported as separate facts.
 */
export function explainResolution(resolution: BoardResolution): ResolutionExplanation {
  const status = describeResolutionStatus(resolution.status);
  const votes = summariseVotes(resolution);
  const name = resolution.title?.trim() || "This resolution";

  if (status.unmapped) {
    return {
      headline: `${name}: the recorded state is not one this console recognises`,
      meaning: status.meaning,
      status,
      votes,
      nextStep:
        "Nothing can be done with this record here until the stored status is confirmed.",
    };
  }

  const HEADLINE: Record<ResolutionStatus, string> = {
    PROPOSED: `${name} is on the table; voting has not opened`,
    OPEN: `${name} is open for voting`,
    PASSED: `${name} was passed and is in force`,
    FAILED: `${name} was not carried`,
    SUPERSEDED: `${name} was superseded and no longer applies`,
  };

  return {
    headline: HEADLINE[resolution.status] ?? `${name}: ${status.label}`,
    meaning: status.meaning,
    status,
    votes,
    nextStep: describeNextStep(resolution),
  };
}

/**
 * What to do next with a resolution, in the second person.
 *
 * Says what the service will actually allow rather than what the status implies.
 * Two of those constraints are invisible in the record and would otherwise be
 * discovered as a refusal: the person who proposed a resolution may not be the
 * one who passes it, and the required supporting evidence must already be on
 * file before the pass will go through.
 */
export function describeNextStep(resolution: BoardResolution): string {
  const status = describeResolutionStatus(resolution.status);

  // Checked before `final`, which an unrecognised status also sets. It is set
  // there to stop this console offering to act on a record it cannot read — not
  // because the resolution is known to be closed, and saying it is closed would
  // assert something about the decision that nobody has established.
  if (status.unmapped) {
    return "Nothing can be done with this record here until the stored status is confirmed.";
  }
  if (status.raw === "PASSED") {
    return "Nothing further. This resolution is in force; a later resolution can supersede it.";
  }
  if (status.final) {
    return "Nothing further. This resolution is closed, and a new one would have to be proposed to revisit the decision.";
  }
  if (status.raw === "PROPOSED") {
    return (
      "Open voting: name everyone entitled to vote and how many votes make a quorum. Both are " +
      "frozen once voting opens."
    );
  }

  const quorum = resolution.quorum_threshold
    ? `Quorum is ${resolution.quorum_threshold} vote${resolution.quorum_threshold === 1 ? "" : "s"}. `
    : "";
  return (
    `${quorum}Each person on the roster casts their own vote. Someone other than the proposer ` +
    "then closes the vote: it passes only if quorum is reached and more votes are for it than " +
    "against, and only with the supporting evidence for this kind of decision on file."
  );
}

/**
 * What a board refusal carries beyond its message.
 *
 * board-resolutions-svc answers some refusals with a body the console can match
 * on and others — the envelope middleware's 401, a bare 500 — with something
 * that names a header, or with nothing at all. The status is the only thing
 * present in every case, so it is passed alongside rather than parsed back out
 * of the folded message string.
 */
export type BoardErrorContext = {
  /** The HTTP status, when the failure had one. */
  status?: number;
  /** What a 404 means for this particular write. */
  notFound?: string;
  /** What a 409 means for this particular write. */
  conflict?: string;
};

/** Strip the console's own framing off a refusal, leaving the service's words.
 *
 *  client.ts folds a failure into `board-resolutions-svc rejected the write
 *  (400) — <detail>`. That prefix is for a developer reading a log; quoting it
 *  back at a company secretary names a service and a status code they cannot
 *  act on. Only the detail is ever shown, and only as a marked quotation. */
function boardDetail(message: string): string {
  const separator = message.indexOf(" — ");
  return separator === -1 ? message : message.slice(separator + 3).trim();
}

/**
 * Turn a refused board write into something the reader can act on.
 *
 * The service answers in short machine phrases, so the matching is on those.
 * Each message says what was refused, why, and what would make it go through —
 * a refusal a reader cannot act on is not much better than the status code.
 *
 * Nothing here returns the service's phrasing on its own. A director told
 * `envelope_incomplete: canonical input contract violated: request_id` learns
 * only that something went wrong, and cannot tell whether the board's decision
 * was recorded — which is the one thing they came to find out. Where no wording
 * fits, the fallback says what happened and quotes the service's words as a
 * quotation, so the fact stays reportable without being the answer.
 */
export function explainBoardError(message: string, context: BoardErrorContext = {}): string {
  // ── The request never reached the service ─────────────────────────────────
  //
  // These arrive as sentences already, but they name a port and a URL. Matched
  // first, because the board panel's reads degrade to a written empty state
  // while a write in the same session would otherwise report the same outage
  // as `board-resolutions-svc is unreachable at http://localhost:8122`.
  if (message.includes("is unreachable at")) {
    return (
      "Nothing was saved. The service that holds the board's records is not running, or " +
      "cannot be reached from here — this is not something you entered. It has to be " +
      "started before meetings or resolutions can be recorded."
    );
  }
  if (message.includes("did not respond within")) {
    return (
      "Nothing was saved. The service that holds the board's records did not answer in " +
      "time. Try again — if it keeps happening the service is overloaded or stuck, and " +
      "needs looking into."
    );
  }
  if (message.includes("non-JSON body")) {
    return (
      "The service sent back something this console could not read, so it cannot say " +
      "whether anything was saved. Check the register below before trying again, and " +
      "report it."
    );
  }

  // ── Refused before the handler ever saw the request ───────────────────────
  //
  // Checked ahead of the field branches: the envelope names its unmet fields —
  // `legal_entity_id`, `correlation_id` — in the same string, so a later match
  // on one of those would report a console fault as something the reader left
  // blank and send them back to a form that is already complete.
  if (message.includes("envelope_incomplete")) {
    return (
      "Nothing was saved. The request was missing information the service requires on " +
      "every change. This is a fault in the console rather than in anything you entered — " +
      "report it rather than retyping the form."
    );
  }

  if (message.includes("principal may not approve or decide on their own submission")) {
    return (
      "Refused: the person who proposed a resolution is not allowed to be the one who " +
      "passes it. This split is deliberate — one person must not be able to put their own " +
      "proposal into force on their own. Someone else with the authority to close " +
      "resolutions has to pass this one."
    );
  }
  if (message.includes("passed_by")) {
    return (
      "Refused: the pass has to be attributed to whoever is signed in, and this request " +
      "named someone else. A pass recorded against another person's name would defeat the " +
      "point of recording it."
    );
  }
  // The same control on the way in. Proposing under another person's name would
  // put their name on the record AND leave the proposer free to pass their own
  // resolution afterwards, since the segregation check compares the two names.
  if (message.includes("created_by")) {
    return (
      "Refused: a resolution is filed under whoever is signed in, and this request named " +
      "someone else. Recording it against another person would also leave you free to pass " +
      "your own resolution later, which is the thing the board's rules exist to prevent."
    );
  }
  if (message.includes("forbidden")) {
    return (
      "Refused: your account does not have permission to do this for this legal entity. " +
      "Whoever administers access can grant it."
    );
  }
  if (message.includes("authorization service unavailable")) {
    return (
      "Nothing was changed. Your permission to do this could not be checked, so the request " +
      "was refused rather than allowed through unchecked. This is a safety refusal, not a " +
      "decision about you — try again shortly."
    );
  }
  if (message.includes("principal identity missing") || message.includes("tenant scope missing")) {
    return "Nothing was changed. Your session was not recognised — sign in again.";
  }
  if (message.includes("already finalized")) {
    return (
      "Nothing was changed. This resolution has already been closed — passed, turned down, " +
      "or withdrawn — so its votes and its outcome are fixed. To revisit the decision, " +
      "propose a new resolution."
    );
  }
  if (message.includes("required evidence is missing")) {
    return (
      "Nothing was changed. The board's own rules require supporting evidence on file for " +
      "this kind of decision, and some of it is not there yet. Attach what is required, " +
      "then pass the resolution again."
    );
  }
  if (message.includes("evidence-requirements-svc unavailable")) {
    return (
      "Nothing was changed. Whether the required supporting evidence is on file could not be " +
      "checked, so the resolution was not passed. It is refused rather than allowed through " +
      "unchecked — try again shortly."
    );
  }
  if (message.includes("resolution is not open for voting")) {
    return (
      "Nothing was changed. This resolution is not open for voting — voting has not been " +
      "opened yet, or it has already closed. Reload to see where it stands."
    );
  }
  if (message.includes("principal has already voted")) {
    return "You have already voted on this resolution. A vote is recorded once and cannot be changed.";
  }
  if (message.includes("not on the resolution's voter roster")) {
    return (
      "You are not on the voter roster for this resolution, so your vote was not recorded. " +
      "The roster was fixed when voting opened."
    );
  }
  if (message.includes("voter roster must not be empty")) {
    return "Name at least one person entitled to vote before opening the vote.";
  }
  if (message.includes("quorum threshold must be between")) {
    return "The quorum must be at least 1 and no more than the number of people on the roster.";
  }
  if (message.includes("vote must be one of")) {
    return "Choose For, Against, or Abstain.";
  }
  if (message.includes("only a passed resolution may be superseded")) {
    return "Only a passed resolution can be superseded.";
  }
  if (message.includes("superseded_by is required")) {
    return "Name the resolution that supersedes this one.";
  }
  if (message.includes("category must be one of")) {
    return (
      "Pick one of the five categories offered. The category is not a label — it decides " +
      "which supporting evidence the board needs before the resolution can be passed."
    );
  }
  if (message.includes("title and scheduled_at")) {
    return "A meeting needs a title and the date and time it is set for.";
  }
  if (message.includes("title, content, and category")) {
    return "A resolution needs a title, its wording, and a category.";
  }
  if (message.includes("effective_from")) {
    return "A start date is required — the date from which the decision applies.";
  }
  if (message.includes("legal_entity_id")) {
    return "The company this applies to is missing from your session. Sign in again.";
  }
  if (message.includes("not a valid value")) {
    return (
      "One of the values submitted was not in a form the service could store — most often a " +
      "date. Check the dates and try again."
    );
  }
  if (message.includes("request body exceeds")) {
    return "The wording is too long to store. Shorten it, or attach the full text as a document instead.";
  }
  // Distinct from "a submitted field is not a valid value": that is a value the
  // service understood and would not accept, this is a request it could not
  // read at all. Nothing the reader typed produces it.
  if (message.includes("invalid request body")) {
    return (
      "Nothing was saved. The service could not read the request this console sent. That is " +
      "a fault in the console rather than in what you entered — report it."
    );
  }
  // Paging, from the register's own reads rather than from a form. Named so it
  // cannot fall through to "check what you entered", which would send the
  // reader to a form that had nothing to do with it.
  if (message.includes("limit must be an integer") || message.includes("offset must be")) {
    return (
      "The list could not be fetched: this console asked for the records in a way the " +
      "service would not accept. Nothing is wrong with the board's records — report it."
    );
  }
  if (message.includes("not found")) {
    return (
      "No such record exists for your organisation. A record belonging to another " +
      "organisation reads the same way, so this does not confirm it exists elsewhere."
    );
  }

  // ── Status-based fallback ─────────────────────────────────────────────────
  //
  // The branch that catches whatever the service adds later without the console
  // being taught its wording. A status alone cannot say which conflict or which
  // missing record it is, so a caller supplies the wording for its own write
  // where it knows it.
  switch (context.status) {
    case 400:
      return "The service rejected this as invalid and saved nothing. Check what you entered and try again.";
    case 401:
      return "The service no longer accepts this session. Sign in again and repeat this.";
    case 403:
      return (
        "You do not have permission to do this for this company. Board records are checked " +
        "against your permissions for the legal entity they belong to — whoever administers " +
        "access can grant it."
      );
    case 404:
      return (
        context.notFound ??
        "Nothing on record matches the reference given. Check it against the register below — " +
          "references are long and easy to mistype."
      );
    case 409:
      return (
        context.conflict ??
        "This clashes with something already on record, so nothing was saved. Reload the page " +
          "to see where the resolution stands now."
      );
    case 413:
      return "The wording is too long to store. Shorten it, or attach the full text as a document instead.";
    case 422:
      return (
        "Nothing was changed. The board's rules were not satisfied, so the service refused " +
        "rather than recording a decision that should not stand."
      );
    case 503:
      return (
        "Nothing was changed. Something the board service depends on was unavailable, so the " +
        "request was refused rather than allowed through unchecked. Try again shortly."
      );
    default:
      break;
  }
  if (context.status !== undefined && context.status >= 500) {
    return (
      "The board service failed while handling this, and nothing was saved. If it keeps " +
      "happening it is a fault in the service rather than in what you entered."
    );
  }

  // Last resort. The service's own words are quoted rather than presented as
  // the answer: a reader cannot act on them, but whoever they report this to
  // can, and dropping them would make the refusal unreportable.
  return (
    "The board service refused this and nothing was saved. It gave a reason this console " +
    `does not have wording for yet, repeated here as it was sent: “${boardDetail(message)}”. ` +
    "Report it with that wording if it keeps happening."
  );
}

// ─── 5. Corporate Actions ────────────────────────────────────────────────────

export type CorporateAction = {
  action_id: string;
  tenant_id: string;
  legal_entity_id: string;
  action_type: string;
  title: string;
  description?: string;
  resolution_id?: string;
  status: string;
  effective_date: string;
  executed_at?: string;
  executed_by?: string;
  created_by: string;
  created_at: string;
};

type CorporateActionsResponse = { actions: CorporateAction[]; total: number };

export async function listCorporateActions(identity?: Identity, options?: { legalEntityId?: string }): Promise<ApiResult<CorporateAction[]>> {
  const base = corporateActionsUrl();
  const url = `${base}/v1/corporate-actions${entityQuery(identity, options?.legalEntityId)}`;

  return fetchDomainService<CorporateActionsResponse, CorporateAction[]>(
    url,
    base,
    "corporate-actions-svc",
    identity,
    (d) => d.actions ?? [],
  );
}


// ─── 6. Counterparty Management ──────────────────────────────────────────────

export type CounterpartyType =
  | "VENDOR"
  | "CUSTOMER"
  | "PARTNER"
  | "REGULATOR"
  | "FINANCIAL_INSTITUTION"
  | "OTHER";

export type CounterpartyStatus =
  | "ONBOARDING"
  | "ACTIVE"
  | "SUSPENDED"
  | "TERMINATED";

export type RiskCategory = "LOW" | "MEDIUM" | "HIGH" | "RESTRICTED";

/**
 * Matches backend domain.Counterparty exactly (counterparty-management-svc, port 8124).
 * Previously the frontend type had stale field names (legal_name, country,
 * tax_identifier, risk_rating) that do not exist in the backend response;
 * those are replaced here with the correct ones from the Go domain model.
 */
export type Counterparty = {
  counterparty_id: string;
  tenant_id: string;
  legal_entity_id: string;
  name: string;
  counterparty_type: CounterpartyType;
  registration_number?: string;
  tax_id?: string;
  jurisdiction_id: string;
  risk_category: RiskCategory;
  status: CounterpartyStatus;
  contact_email?: string;
  phone?: string;
  address?: string;
  compliance_status: string; // VERIFIED | PENDING | REJECTED
  effective_from: string;
  effective_to?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

type CounterpartiesResponse = { counterparties: Counterparty[]; total: number };

export async function listCounterparties(
  identity?: Identity,
  options?: {
    legalEntityId?: string;
    counterpartyType?: CounterpartyType;
    status?: CounterpartyStatus;
  },
): Promise<ApiResult<Counterparty[]>> {
  const base = counterpartyManagementUrl();
  const url = new URL(`${base}/v1/counterparties`);
  if (options?.legalEntityId) url.searchParams.set("legal_entity_id", options.legalEntityId);
  if (options?.counterpartyType) url.searchParams.set("counterparty_type", options.counterpartyType);
  if (options?.status) url.searchParams.set("status", options.status);

  return fetchDomainService<CounterpartiesResponse, Counterparty[]>(
    url.toString(),
    base,
    "counterparty-management-svc",
    identity,
    (d) => d.counterparties ?? [],
  );
}

export async function getCounterparty(
  id: string,
  identity?: Identity,
): Promise<ApiResult<Counterparty>> {
  const base = counterpartyManagementUrl();
  const url = `${base}/v1/counterparties/${encodeURIComponent(id)}`;
  return fetchDomainService<Counterparty, Counterparty>(
    url,
    base,
    "counterparty-management-svc",
    identity,
    (d) => d,
  );
}

/**
 * counterparty-management-svc CreateCounterpartyRequest, minus the fields the
 * session supplies. legal_entity_id and created_by used to be part of this
 * input, so a caller could file a counterparty under any entity or author; the
 * service refuses a created_by that is not the calling principal, and the
 * entity is the session's. Both are now set from the identity here.
 */
export type CreateCounterpartyInput = {
  name: string;
  counterparty_type: CounterpartyType;
  /** A jurisdiction-rules-svc jurisdiction_id (UUID), not a code. */
  jurisdiction_id: string;
  effective_from: string;
  registration_number?: string;
  tax_id?: string;
  risk_category?: RiskCategory;
  contact_email?: string;
  phone?: string;
  address?: string;
};

export const COUNTERPARTY_TYPES: readonly CounterpartyType[] = [
  "VENDOR", "CUSTOMER", "PARTNER", "REGULATOR", "FINANCIAL_INSTITUTION", "OTHER",
];
export const RISK_CATEGORIES: readonly RiskCategory[] = ["LOW", "MEDIUM", "HIGH", "RESTRICTED"];

export async function createCounterparty(
  body: CreateCounterpartyInput,
  identity: Identity & { principalId: string; legalEntityId: string },
): Promise<ApiResult<Counterparty>> {
  const base = counterpartyManagementUrl();
  const url = `${base}/v1/counterparties`;
  return fetchDomainServicePost<Counterparty, Counterparty>(
    url,
    base,
    "counterparty-management-svc",
    { ...body, legal_entity_id: identity.legalEntityId, created_by: identity.principalId },
    identity,
    (d) => d,
  );
}

export type UpdateCounterpartyInput = {
  updated_by: string;
  name?: string;
  counterparty_type?: CounterpartyType;
  registration_number?: string;
  tax_id?: string;
  jurisdiction_id?: string;
  risk_category?: RiskCategory;
  status?: CounterpartyStatus;
  contact_email?: string;
  phone?: string;
  address?: string;
  effective_to?: string;
};

export async function updateCounterparty(
  id: string,
  body: UpdateCounterpartyInput,
  identity?: Identity,
): Promise<ApiResult<Counterparty>> {
  const base = counterpartyManagementUrl();
  const url = `${base}/v1/counterparties/${encodeURIComponent(id)}`;
  return fetchDomainServicePut<Counterparty, Counterparty>(
    url,
    base,
    "counterparty-management-svc",
    body,
    identity,
    (d) => d,
  );
}

export type UpdateComplianceStatusInput = {
  compliance_status: string; // VERIFIED | PENDING | REJECTED
  updated_by: string;
};

export async function updateCounterpartyComplianceStatus(
  id: string,
  body: UpdateComplianceStatusInput,
  identity?: Identity,
): Promise<ApiResult<Counterparty>> {
  const base = counterpartyManagementUrl();
  const url = `${base}/v1/counterparties/${encodeURIComponent(id)}/compliance`;
  return fetchDomainServicePost<Counterparty, Counterparty>(
    url,
    base,
    "counterparty-management-svc",
    body,
    identity,
    (d) => d,
  );
}

// ─── Write Operations ────────────────────────────────────────────────────────

// createContract lived here and was removed: it sent no legal_entity_id or
// created_by, which contract-lifecycle-svc requires, and nothing called it. New
// contracts go through draftContract() in contracts.ts.

/** clause-template-svc CreateClauseRequest; legal entity and author come from the session. */
export type CreateClauseInput = {
  title: string;
  category: "CONFIDENTIALITY" | "INDEMNIFICATION" | "TERMINATION" | "LIABILITY" | "GOVERNING_LAW" | "PAYMENT_TERMS" | "OTHER";
  body: string;
  jurisdiction_id: string;
  effective_from: string;
};

export async function createClause(
  body: CreateClauseInput,
  identity: Identity & { principalId: string },
): Promise<ApiResult<Clause>> {
  const base = clauseTemplateUrl();
  const url = `${base}/v1/clauses`;
  return fetchDomainServicePost<{ clause?: Clause } | Clause, Clause>(
    url, base, "clause-template-svc",
    { ...body, legal_entity_id: identity.legalEntityId, created_by: identity.principalId },
    identity,
    (d) => (d as { clause?: Clause }).clause ?? (d as Clause),
  );
}

/**
 * obligation-tracking-svc CreateObligationRequest, minus the session's fields.
 *
 * The service tracks contract-derived obligations only: obligation_type must be
 * CONTRACTUAL (anything else is a 400 that points at obligations-svc) and the
 * source is a CONTRACT or a CLAUSE. The old input offered REGULATORY/STATUTORY
 * types, a `contract_id` the service has no field for, a caller-set status, and
 * no effective_from; it also sent no legal entity or author.
 */
export type ObligationSourceType = "CONTRACT" | "CLAUSE";
export const OBLIGATION_SOURCE_TYPES: readonly ObligationSourceType[] = ["CONTRACT", "CLAUSE"];
export const RISK_LEVELS: readonly RiskLevel[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

export type CreateObligationInput = {
  source_type: ObligationSourceType;
  source_id: string;
  title: string;
  description?: string;
  obligation_type: "CONTRACTUAL";
  risk_level: RiskLevel;
  /** YYYY-MM-DD. */
  due_date: string;
  assigned_to?: string;
  /** YYYY-MM-DD. */
  effective_from: string;
  effective_to?: string;
};

export async function createObligation(
  body: CreateObligationInput,
  identity: Identity & { principalId: string; legalEntityId: string },
): Promise<ApiResult<Obligation>> {
  const base = obligationTrackingUrl();
  const url = `${base}/v1/obligations`;
  return fetchDomainServicePost<{ obligation?: Obligation } | Obligation, Obligation>(
    url, base, "obligation-tracking-svc",
    { ...body, legal_entity_id: identity.legalEntityId, created_by: identity.principalId },
    identity,
    (d) => (d as { obligation?: Obligation }).obligation ?? (d as Obligation),
  );
}

/** corporate-actions-svc's ActionType constants (domain/types.go). The service
 *  stores any string it is sent, so the form offers only the declared ones. */
export const CORPORATE_ACTION_TYPES = [
  "MERGER", "ACQUISITION", "SHARE_ISSUANCE", "SHARE_BUYBACK", "RESTRUCTURE", "DIVIDEND_DECLARATION", "NAME_CHANGE",
] as const;

/** corporate-actions-svc CreateCorporateActionRequest; the service pins created_by to the principal. */
export type CreateCorporateActionInput = {
  title: string;
  action_type: string;
  description?: string;
  resolution_id?: string;
  effective_date: string;
  valuation_amount?: number;
  currency?: string;
};

export async function createCorporateAction(
  body: CreateCorporateActionInput,
  identity: Identity & { principalId: string },
): Promise<ApiResult<CorporateAction>> {
  const base = corporateActionsUrl();
  const url = `${base}/v1/corporate-actions`;
  return fetchDomainServicePost<{ action?: CorporateAction } | CorporateAction, CorporateAction>(
    url, base, "corporate-actions-svc",
    {
      ...body,
      legal_entity_id: identity.legalEntityId,
      effective_from: body.effective_date,
      created_by: identity.principalId,
    },
    identity,
    (d) => (d as { action?: CorporateAction }).action ?? (d as CorporateAction),
  );
}

// ─── Shared Fetch Helpers ─────────────────────────────────────────────────────

/**
 * The registry key behind each base URL these helpers are given. They used to
 * fetch on their own and sent only tenant/principal/legal entity, so every
 * write failed the services' envelope check (400 envelope_incomplete: no
 * X-Request-Id, X-Source-Channel or Idempotency-Key) and every refusal reached
 * the UI as a bare status. They now go through apiGet/apiPost/apiPut.
 */
const SERVICE_KEY: Record<string, ServiceName> = {
  "contract-lifecycle-svc": "contracts",
  "clause-template-svc": "clauseTemplate",
  "obligation-tracking-svc": "obligationTracking",
  "board-resolutions-svc": "boardResolutions",
  "corporate-actions-svc": "corporateActions",
  "counterparty-management-svc": "counterparty",
};

/** counterparty-management-svc requires X-Purpose-Context on writes. */
const WRITE_PURPOSE: Partial<Record<ServiceName, string>> = {
  counterparty: "legal.counterparty.maintenance",
};

function serviceKey(serviceName: string): ServiceName {
  const key = SERVICE_KEY[serviceName];
  if (!key) throw new Error(`unknown legal service ${serviceName}`);
  return key;
}

function unwrapWrite<TRaw, TOut>(res: ApiWriteResult<TRaw>, transform: (raw: TRaw) => TOut): ApiResult<TOut> {
  return res.ok ? { ok: true, data: transform(res.data) } : res;
}

async function fetchDomainServicePost<TRaw, TOut>(
  urlStr: string,
  base: string,
  serviceName: string,
  body: unknown,
  identity: Identity | undefined,
  transform: (raw: TRaw) => TOut,
): Promise<ApiResult<TOut>> {
  const key = serviceKey(serviceName);
  return unwrapWrite(
    await apiPost<TRaw>(key, urlStr.slice(base.length), body, { identity, purposeContext: WRITE_PURPOSE[key] }),
    transform,
  );
}

async function fetchDomainServicePut<TRaw, TOut>(
  urlStr: string,
  base: string,
  serviceName: string,
  body: unknown,
  identity: Identity | undefined,
  transform: (raw: TRaw) => TOut,
): Promise<ApiResult<TOut>> {
  const key = serviceKey(serviceName);
  return unwrapWrite(
    await apiPut<TRaw>(key, urlStr.slice(base.length), body, { identity, purposeContext: WRITE_PURPOSE[key] }),
    transform,
  );
}

// ─── Shared Fetch Helper with Fallback ────────────────────────────────────────

/**
 * GET a JSON resource from a domain service and report what actually happened.
 *
 * This replaces `fetchServiceWithFallback`, which substituted hardcoded sample
 * data and reported it as `{ ok: true }`. It did so in three cases — a non-OK
 * status, a thrown request, AND **a successful response whose list was empty** —
 * and that last one is the dangerous one: a healthy service with no records
 * displayed invented rows indistinguishable from real ones. There was no way for a
 * caller, or a reader of the page, to tell.
 *
 * It also made the panels' own error handling unreachable. Every consumer of these
 * functions already branches on `!res.ok` to render a "service unavailable" state;
 * because the helper never returned `ok: false`, that branch was dead code. Failing
 * honestly is what makes it live again.
 *
 * An empty list is now an empty list. An unreachable service is an error.
 */
async function fetchDomainService<TRaw, TOut>(
  urlStr: string,
  base: string,
  serviceName: string,
  identity: Identity | undefined,
  transform: (raw: TRaw) => TOut,
): Promise<ApiResult<TOut>> {
  const res = await apiGet<TRaw>(serviceKey(serviceName), urlStr.slice(base.length), { identity });
  return res.ok ? { ok: true, data: transform(res.data) } : res;
}
