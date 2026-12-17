// general-ledger-svc: the books, as opposed to the journals.
//
// lib/api/general-ledger.ts covers the journal lifecycle (record, validate,
// post, reverse). This module covers what the posted journals become:
//
//  - ACC-01 Chart of Accounts  GET  /v1/chart-of-accounts
//  - ACC-05 General Ledger     GET  /v1/ledger/entries, /v1/ledger/balance
//  - ACC-15 Trial Balance      POST /v1/trial-balance/compile
//                              GET  /v1/trial-balance/{id}
//                              POST /v1/trial-balance/{id}/validate
//                              GET  /v1/trial-balance/{id}/export (CSV)
//
// Money arrives as exact decimal strings on everything in this module. It is
// kept as a string all the way to the screen and formatted with lib/decimal,
// never passed through Number. Nothing here adds amounts up: totals and
// whether a dataset balances are the service's to state (ZS-API-001 §13,
// ZS-FIN-FE-DEC-001 §04), so a total the service did not return is not shown.
//
// Every route here is authorized inside the service against authorization-svc,
// failing closed. The ledger and trial-balance routes check the legal entity
// they read; the chart of accounts is a tenant-wide master and is checked
// against the service's platform scope. Nothing here pre-empts that answer.

import { apiGet, apiPost, type ApiError, type ApiResult, type Identity } from "./client";
import { REQUEST_TIMEOUT_MS, serviceUrl } from "./config";
import { envelopeHeaders } from "./envelope";

type Scoped = Identity & { tenantId: string };

// ─── ACC-01 Chart of Accounts ────────────────────────────────────────────────

export const ACCOUNT_TYPES = ["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export function isAccountType(value: string): value is AccountType {
  return (ACCOUNT_TYPES as readonly string[]).includes(value);
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  ASSET: "Asset",
  LIABILITY: "Liability",
  EQUITY: "Equity",
  REVENUE: "Revenue",
  EXPENSE: "Expense",
};

/** Wire shape of a chart-of-accounts entry. Field names match the Go json tags. */
export type Account = {
  account_id: string;
  tenant_id: string;
  account_code: string;
  account_name: string;
  account_type: AccountType;
  /** References another account's account_id, not its code. */
  parent_account_id?: string | null;
  is_control_account: boolean;
  direct_posting_restricted: boolean;
  is_intercompany_account: boolean;
  status: "ACTIVE" | "INACTIVE" | string;
  /** Derived by the service from the type: DEBIT for assets and expenses. */
  normal_balance?: "DEBIT" | "CREDIT";
  created_at: string;
  created_by_principal_id: string;
  version: number;
};

export async function listAccounts(identity: Scoped): Promise<ApiResult<Account[]>> {
  const result = await apiGet<Account[] | null>("generalLedger", "/v1/chart-of-accounts", { identity });
  if (!result.ok) return result;
  if (result.data === null) return { ok: true, data: [] };
  if (!Array.isArray(result.data)) {
    return { ok: false, error: { kind: "malformed", message: "general-ledger-svc returned a non-array chart of accounts" } };
  }
  return { ok: true, data: result.data };
}

/** One account placed in the hierarchy, depth-first in code order. */
export type AccountNode = { account: Account; depth: number; children: number };

/**
 * Lay the chart out as a tree: each parent followed by its children, siblings
 * in code order.
 *
 * An account whose parent is not in the list (filtered out, or a reference to
 * an account this tenant cannot see) is shown at the top level rather than
 * dropped, so the table never hides an account. A cycle cannot come from the
 * service, which refuses a reparent that would create one, but a visited set
 * guards against it anyway: a loop here would hang the render.
 */
export function accountTree(accounts: Account[]): AccountNode[] {
  const byId = new Map(accounts.map((a) => [a.account_id, a]));
  const kids = new Map<string, Account[]>();
  const roots: Account[] = [];
  for (const a of accounts) {
    const parent = a.parent_account_id;
    if (parent && parent !== a.account_id && byId.has(parent)) {
      kids.set(parent, [...(kids.get(parent) ?? []), a]);
    } else {
      roots.push(a);
    }
  }
  const byCode = (x: Account, y: Account) => x.account_code.localeCompare(y.account_code, "en", { numeric: true });
  const out: AccountNode[] = [];
  const seen = new Set<string>();
  const walk = (a: Account, depth: number) => {
    if (seen.has(a.account_id)) return;
    seen.add(a.account_id);
    const children = (kids.get(a.account_id) ?? []).sort(byCode);
    out.push({ account: a, depth, children: children.length });
    for (const c of children) walk(c, depth + 1);
  };
  for (const r of roots.sort(byCode)) walk(r, 0);
  // Anything only reachable through a cycle is still listed.
  for (const a of [...accounts].sort(byCode)) if (!seen.has(a.account_id)) walk(a, 0);
  return out;
}

export type AccountStats = {
  total: number;
  active: number;
  inactive: number;
  control: number;
  restricted: number;
  intercompany: number;
  byType: Record<AccountType, number>;
};

export function summariseAccounts(accounts: Account[]): AccountStats {
  const byType = Object.fromEntries(ACCOUNT_TYPES.map((t) => [t, 0])) as Record<AccountType, number>;
  const s: AccountStats = { total: accounts.length, active: 0, inactive: 0, control: 0, restricted: 0, intercompany: 0, byType };
  for (const a of accounts) {
    if (a.status === "ACTIVE") s.active += 1;
    else s.inactive += 1;
    if (a.is_control_account) s.control += 1;
    if (a.direct_posting_restricted) s.restricted += 1;
    if (a.is_intercompany_account) s.intercompany += 1;
    if (isAccountType(a.account_type)) s.byType[a.account_type] += 1;
  }
  return s;
}

// ─── ACC-05 General Ledger ───────────────────────────────────────────────────

/** One append-only ledger entry: a posted journal line as the books hold it. */
export type LedgerEntry = {
  ledger_entry_id: string;
  tenant_id: string;
  legal_entity_id: string;
  book_id?: string;
  fiscal_period: string;
  journal_id: string;
  journal_line_id: string;
  line_number: number;
  account_code: string;
  /** Exact decimal strings. */
  debit_amount: string;
  credit_amount: string;
  currency_code: string;
  dimensions?: Record<string, string> | null;
  transaction_date: string;
  posting_date: string;
  source_event_id?: string | null;
  correlation_id: string;
  /** Monotonic position in the ledger; the keyset cursor. */
  entry_seq: number;
  created_at: string;
};

export type LedgerPage = { entries: LedgerEntry[]; nextCursor?: number };

export type LedgerQuery = {
  identity: Scoped;
  /** Required: the service refuses a ledger read with no entity, so one call
   *  can never return every entity's books at once. */
  legalEntityId: string;
  accountCode?: string;
  fiscalPeriod?: string;
  journalId?: string;
  /** Inclusive YYYY-MM-DD bounds on transaction_date. */
  dateFrom?: string;
  dateTo?: string;
  /** Entries stay listed after their journal is reversed; FINALIZED keeps
   *  only live postings. */
  journalStatus?: "FINALIZED" | "REVERSED";
  /** entry_seq of the last row already shown. */
  after?: number;
  limit?: number;
};

export async function queryLedger(input: LedgerQuery): Promise<ApiResult<LedgerPage>> {
  const result = await apiGet<{ entries: LedgerEntry[] | null; next_cursor?: number | null }>("generalLedger", "/v1/ledger/entries", {
    identity: input.identity,
    query: {
      legal_entity_id: input.legalEntityId,
      account_code: input.accountCode,
      fiscal_period: input.fiscalPeriod,
      journal_id: input.journalId,
      transaction_date_from: input.dateFrom,
      transaction_date_to: input.dateTo,
      journal_status: input.journalStatus,
      after_entry_seq: input.after,
      limit: input.limit,
    },
  });
  if (!result.ok) return result;
  const body = result.data;
  if (!body || typeof body !== "object" || (body.entries !== null && !Array.isArray(body.entries))) {
    return { ok: false, error: { kind: "malformed", message: "general-ledger-svc returned a ledger page of an unexpected shape" } };
  }
  return { ok: true, data: { entries: body.entries ?? [], nextCursor: body.next_cursor ?? undefined } };
}

/** The derived balance projection for one account in one period. */
export type LedgerBalance = {
  tenant_id: string;
  legal_entity_id: string;
  book_id?: string;
  account_code: string;
  fiscal_period: string;
  dimensions_key?: string;
  debit_total: string;
  credit_total: string;
  net_balance: string;
  watermark_entry_seq: number;
  rebuilt_at: string;
};

export async function getAccountBalance(input: {
  identity: Scoped;
  legalEntityId: string;
  accountCode: string;
  fiscalPeriod: string;
}): Promise<ApiResult<LedgerBalance>> {
  return apiGet<LedgerBalance>("generalLedger", "/v1/ledger/balance", {
    identity: input.identity,
    query: { legal_entity_id: input.legalEntityId, account_code: input.accountCode, fiscal_period: input.fiscalPeriod },
  });
}

// ─── ACC-15 Trial Balance ────────────────────────────────────────────────────

export type TrialBalanceStatus = "GENERATED" | "VALIDATED" | "SUPERSEDED";

export type TrialBalanceLine = {
  account_code: string;
  net_balance: string;
  /** Absent on a dataset compiled before the service recorded them. */
  debit_total?: string | null;
  credit_total?: string | null;
};

export type TrialBalanceDifference = {
  account_code: string;
  dataset_net: string;
  ledger_net: string;
  difference_net: string;
};

export type TrialBalanceValidation = {
  matched: boolean;
  ledger_total_debit: string;
  ledger_total_credit: string;
  differences: TrialBalanceDifference[] | null;
  validated_at: string;
  validated_by: string;
  superseded?: string[] | null;
};

export type TrialBalance = {
  trial_balance_snapshot_id: string;
  tenant_id: string;
  legal_entity_id: string;
  fiscal_period: string;
  ledger_watermark: number;
  compiled_at: string;
  compiled_by_principal_id: string;
  lines: TrialBalanceLine[] | null;
  book_id: string | null;
  ledger_entry_watermark: number | null;
  total_debit: string | null;
  total_credit: string | null;
  line_count: number | null;
  status: TrialBalanceStatus | string;
  validation?: TrialBalanceValidation | null;
  superseded_by?: string | null;
};

/**
 * Compile a new trial-balance dataset for one entity and period, pinned to the
 * ledger as it stands now. Every call writes a new, immutable dataset; an older
 * one is not changed, it is superseded when a newer one is validated.
 */
export async function compileTrialBalance(input: {
  identity: Scoped & { principalId: string };
  legalEntityId: string;
  fiscalPeriod: string;
  bookId?: string;
}): Promise<ApiResult<TrialBalance>> {
  const result = await apiPost<TrialBalance>(
    "generalLedger",
    "/v1/trial-balance/compile",
    { legal_entity_id: input.legalEntityId, fiscal_period: input.fiscalPeriod, book_id: input.bookId || undefined },
    { identity: input.identity },
  );
  return result.ok ? { ok: true, data: result.data } : result;
}

export async function getTrialBalance(identity: Scoped, snapshotId: string): Promise<ApiResult<TrialBalance>> {
  return apiGet<TrialBalance>("generalLedger", `/v1/trial-balance/${encodeURIComponent(snapshotId)}`, { identity });
}

export type ValidateOutcome =
  | { kind: "validated"; snapshot: TrialBalance }
  /** The dataset does not agree with the ledger at its watermark. Recorded by
   *  the service; the differences say which accounts. */
  | { kind: "mismatch"; validation: TrialBalanceValidation | null }
  | { kind: "refused"; error: ApiError };

export async function validateTrialBalance(identity: Scoped & { principalId: string }, snapshotId: string): Promise<ValidateOutcome> {
  const result = await apiPost<TrialBalance>("generalLedger", `/v1/trial-balance/${encodeURIComponent(snapshotId)}/validate`, {}, { identity });
  if (result.ok) return { kind: "validated", snapshot: result.data };
  if (result.error.status === 422 && result.error.message.includes("trial_balance_mismatch")) {
    const body = result.error.body as { validation?: TrialBalanceValidation } | undefined;
    return { kind: "mismatch", validation: body?.validation ?? null };
  }
  return { kind: "refused", error: result.error };
}

/**
 * The dataset as CSV, as the service renders it. Passed through untouched so
 * the file is the service's, with its id, status and watermark headers.
 * Exporting is its own grant (GL_TRIAL_BALANCE_EXPORT): viewing does not
 * imply it.
 */
export async function fetchTrialBalanceExport(
  identity: Scoped,
  snapshotId: string,
): Promise<{ ok: true; response: Response } | { ok: false; error: ApiError }> {
  const url = `${serviceUrl("generalLedger")}/v1/trial-balance/${encodeURIComponent(snapshotId)}/export`;
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: "text/csv", ...envelopeHeaders({ identity, materialWrite: false }) },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS * 4),
    });
  } catch (cause) {
    const timeout = cause instanceof DOMException && cause.name === "TimeoutError";
    return { ok: false, error: { kind: timeout ? "timeout" : "unreachable", message: timeout ? "general-ledger-svc did not answer in time" : "general-ledger-svc could not be reached" } };
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    return { ok: false, error: { kind: "http", status: response.status, message: `general-ledger-svc refused the export (${response.status}) ${text}`.trim() } };
  }
  return { ok: true, response };
}

/**
 * What the page may say about a dataset's totals and standing: only what the
 * service recorded, never anything worked out here.
 *
 * ZS-FIN-FE-DEC-001 §04: "Exact decimal arithmetic alone does not make a
 * frontend sum authoritative … No client trial balance validation." So:
 * - the totals are the dataset's recorded `total_debit` / `total_credit`, or
 *   absent. A dataset compiled before the service recorded them shows none;
 *   its lines are not summed to fill the gap;
 * - whether it agrees with the ledger comes only from the service's own
 *   validation (`validation.matched`). Comparing debit to credit here would be
 *   a client-side validation, so an unvalidated dataset says "not validated".
 */
export type TrialBalanceStanding =
  | { kind: "agreed"; validation: TrialBalanceValidation }
  | { kind: "disagreed"; validation: TrialBalanceValidation; differences: number }
  | { kind: "not-validated" };

export type TrialBalanceFigures = {
  /** As recorded by the service; null on a dataset compiled before it recorded totals. */
  totalDebit: string | null;
  totalCredit: string | null;
  /** The service's recorded line count; null when it recorded none. */
  recordedLines: number | null;
  /** Lines the service actually returned. */
  returnedLines: number;
  /** The service recorded a line count that is not the number of lines it returned. */
  lineCountDiffers: boolean;
  standing: TrialBalanceStanding;
};

export function trialBalanceFigures(tb: TrialBalance): TrialBalanceFigures {
  const returnedLines = tb.lines?.length ?? 0;
  const recordedLines = tb.line_count ?? null;
  const v = tb.validation ?? null;
  const standing: TrialBalanceStanding = !v
    ? { kind: "not-validated" }
    : v.matched
      ? { kind: "agreed", validation: v }
      : { kind: "disagreed", validation: v, differences: v.differences?.length ?? 0 };
  return {
    totalDebit: tb.total_debit ?? null,
    totalCredit: tb.total_credit ?? null,
    recordedLines,
    returnedLines,
    lineCountDiffers: recordedLines != null && recordedLines !== returnedLines,
    standing,
  };
}

/** Plain words for the refusals this module's routes can bring. */
export function explainBooksError(message: string): string {
  if (message.includes("trial_balance_superseded")) {
    return "This dataset has been superseded by a newer one for the same entity and period, so it can no longer be validated. Open the newer dataset, or compile again.";
  }
  if (message.includes("trial_balance_newer_validated")) {
    return "A newer dataset for this entity and period is already validated. Validating an older one would put the books back in time, so it was refused.";
  }
  if (message.includes("trial_balance_not_validatable")) {
    return "This dataset was compiled before the service recorded the totals and watermark that validation checks against, so it cannot be validated. Compile a fresh one.";
  }
  if (message.includes("trial_balance_not_found")) {
    return "No trial balance with that id exists for this tenant. Another tenant's dataset and an id that is not a UUID read as absent in the same way.";
  }
  if (message.includes("ledger scope") || message.includes("legal_entity_id")) {
    return "A legal entity is required. The ledger is read one entity at a time, so a single query can never return every entity's books.";
  }
  if (message.includes("journal_status must be")) {
    return "Only Finalized or Reversed can narrow the ledger: a journal reaches the ledger only when it is posted.";
  }
  if (message.includes("transaction_date")) {
    return "The date window is not valid. Use YYYY-MM-DD, with the start on or before the end.";
  }
  if (message.includes("authorization_denied")) {
    return "Authorization denied. Viewing the ledger, compiling, validating and exporting a trial balance, and reading the chart of accounts are separate grants, so holding one does not imply another.";
  }
  if (message.includes("authorization_service_unavailable")) {
    return "authorization-svc could not be reached, so the request was refused rather than answered. Nothing was read or written.";
  }
  if (message.includes("store_unavailable")) {
    return "general-ledger-svc could not reach its database. Nothing was read or written.";
  }
  if (message.includes("tenant_scope") || message.includes("identity_missing")) {
    return "No verified tenant or principal reached the service, so it failed closed. Sign in again.";
  }
  return message;
}
