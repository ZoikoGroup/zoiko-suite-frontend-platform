import { afterEach, describe, expect, it, vi } from "vitest";
import {
  accountTree,
  ledgerTotals,
  queryLedger,
  summariseAccounts,
  trialBalanceTotals,
  validateTrialBalance,
  type Account,
  type LedgerEntry,
  type TrialBalance,
} from "./general-ledger-books";

const identity = { principalId: "p-1", tenantId: "t-1", legalEntityId: "e-1" };

function acct(id: string, code: string, parent?: string, extra: Partial<Account> = {}): Account {
  return {
    account_id: id,
    tenant_id: "t-1",
    account_code: code,
    account_name: `Account ${code}`,
    account_type: "ASSET",
    parent_account_id: parent ?? null,
    is_control_account: false,
    direct_posting_restricted: false,
    is_intercompany_account: false,
    status: "ACTIVE",
    created_at: "2026-12-01T00:00:00Z",
    created_by_principal_id: "p-1",
    version: 1,
    ...extra,
  };
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

afterEach(() => vi.restoreAllMocks());

describe("accountTree", () => {
  it("puts children under their parent, in numeric code order", () => {
    const rows = accountTree([acct("c", "1010", "a"), acct("a", "1000"), acct("b", "2000"), acct("d", "1002", "a")]);
    expect(rows.map((r) => [r.account.account_code, r.depth])).toEqual([
      ["1000", 0],
      ["1002", 1],
      ["1010", 1],
      ["2000", 0],
    ]);
    expect(rows[0].children).toBe(2);
  });

  it("keeps an account whose parent is missing, at the top level", () => {
    expect(accountTree([acct("x", "5000", "gone")]).map((r) => r.depth)).toEqual([0]);
  });

  it("terminates on a cycle and still lists every account", () => {
    const rows = accountTree([acct("a", "1", "b"), acct("b", "2", "a"), acct("s", "3", "s")]);
    expect(rows.map((r) => r.account.account_id).sort()).toEqual(["a", "b", "s"]);
  });
});

describe("summariseAccounts", () => {
  it("counts status, flags and types", () => {
    const s = summariseAccounts([
      acct("a", "1", undefined, { is_control_account: true, direct_posting_restricted: true }),
      acct("b", "2", undefined, { status: "INACTIVE", account_type: "EXPENSE", is_intercompany_account: true }),
    ]);
    expect(s).toMatchObject({ total: 2, active: 1, inactive: 1, control: 1, restricted: 1, intercompany: 1 });
    expect(s.byType.ASSET).toBe(1);
    expect(s.byType.EXPENSE).toBe(1);
  });
});

describe("ledgerTotals", () => {
  const e = (ccy: string, dr: string, cr: string) => ({ currency_code: ccy, debit_amount: dr, credit_amount: cr }) as LedgerEntry;
  it("never adds across currencies, and sums exactly", () => {
    expect(ledgerTotals([e("USD", "0.1", "0"), e("GBP", "5", "0"), e("USD", "0.2", "0"), e("USD", "0", "0.3")])).toEqual([
      { currency: "GBP", debit: "5.00", credit: "0.00", net: "5.00", lines: 1 },
      { currency: "USD", debit: "0.30", credit: "0.30", net: "0.00", lines: 3 },
    ]);
  });
});

describe("trialBalanceTotals", () => {
  const base = { lines: [], total_debit: null, total_credit: null, line_count: null } as unknown as TrialBalance;
  it("prefers the recorded totals", () => {
    const t = trialBalanceTotals({ ...base, total_debit: "10.00", total_credit: "10.00", line_count: 2, lines: [{ account_code: "1", net_balance: "10" }, { account_code: "2", net_balance: "-10" }] });
    expect(t).toMatchObject({ debit: "10.00", credit: "10.00", balanced: true, lines: 2, recorded: true });
  });

  it("sums the sides from lines on a dataset with no recorded totals", () => {
    const t = trialBalanceTotals({ ...base, lines: [{ account_code: "1", net_balance: "5", debit_total: "5", credit_total: "0" }, { account_code: "2", net_balance: "-4.99", debit_total: "0", credit_total: "4.99" }] });
    expect(t).toMatchObject({ debit: "5.00", credit: "4.99", net: "0.01", balanced: false, recorded: false });
  });

  it("shows no sides when an older dataset carries only net balances", () => {
    expect(trialBalanceTotals({ ...base, lines: [{ account_code: "1", net_balance: "0" }] })).toMatchObject({ debit: null, credit: null, balanced: true });
  });
});

describe("queryLedger", () => {
  it("sends the filters and maps the page cursor", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, { entries: [{ entry_seq: 7 }], next_cursor: 7 }));
    const r = await queryLedger({ identity, legalEntityId: "e-1", accountCode: "1000", fiscalPeriod: "2026-07", journalStatus: "FINALIZED", after: 3, limit: 100 });
    expect(r).toEqual({ ok: true, data: { entries: [{ entry_seq: 7 }], nextCursor: 7 } });
    const url = new URL(String(fetch.mock.calls[0][0]));
    expect(url.pathname).toBe("/v1/ledger/entries");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      legal_entity_id: "e-1",
      account_code: "1000",
      fiscal_period: "2026-07",
      journal_status: "FINALIZED",
      after_entry_seq: "3",
      limit: "100",
    });
  });

  it("treats a null page as empty and a wrong shape as malformed", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json(200, { entries: null }));
    expect(await queryLedger({ identity, legalEntityId: "e-1" })).toEqual({ ok: true, data: { entries: [], nextCursor: undefined } });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json(200, { entries: "nope" }));
    expect((await queryLedger({ identity, legalEntityId: "e-1" })).ok).toBe(false);
  });
});

describe("validateTrialBalance", () => {
  it("reads the differences out of a 422 mismatch", async () => {
    const validation = { matched: false, ledger_total_debit: "1", ledger_total_credit: "1", differences: [{ account_code: "1000", dataset_net: "5", ledger_net: "6", difference_net: "-1" }], validated_at: "", validated_by: "p" };
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(422, { error: "trial_balance_mismatch", message: "x", validation }));
    expect(await validateTrialBalance(identity, "id")).toEqual({ kind: "mismatch", validation });
  });

  it("reports any other refusal as refused", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(409, { error: "trial_balance_superseded" }));
    const r = await validateTrialBalance(identity, "id");
    expect(r.kind).toBe("refused");
  });
});
