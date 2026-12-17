import { Suspense } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  CloudOff,
  Download,
  FileStack,
  Hourglass,
  Landmark,
  ListTree,
  Scale,
  SearchX,
  Undo2,
} from "lucide-react";
import { Badge, Card, Skeleton } from "@/components/ui";
import { CopyableId, LookupById, PanelEmptyState } from "@/components/admin/shared";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import { GeneralLedgerPanel, RecordJournalForm } from "@/components/admin/finance";
import { lookupJournal } from "@/app/admin/finance/actions";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/format";
import { formatDecimal, isZeroDecimal } from "@/lib/decimal";
import type { ApiResult } from "@/lib/api/client";
import { explainLedgerError, summariseJournals, type JournalHeader } from "@/lib/api/general-ledger";
import {
  ACCOUNT_TYPES,
  ACCOUNT_TYPE_LABELS,
  accountTree,
  explainBooksError,
  getAccountBalance,
  getTrialBalance,
  queryLedger,
  summariseAccounts,
  trialBalanceFigures,
  type Account,
  type TrialBalance,
} from "@/lib/api/general-ledger-books";
import { BASE, REJECTED_LABEL, TABS, carried, href, type GlQuery } from "./state";
import { CompileTrialBalanceForm, ValidateTrialBalanceButton } from "./TrialBalanceForms";

type Scoped = { principalId: string; tenantId: string; legalEntityId: string; envelopeJwt?: string };

const H2 = "text-[16px] font-semibold tracking-tight text-navy-950 dark:text-slate-100";
const SUB = "mt-0.5 text-[12px] text-slate-500 dark:text-slate-400";
const INPUT =
  "h-9 rounded-lg border border-slate-300 bg-white px-3 text-[13px] outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-500/20 dark:border-slate-700 dark:bg-slate-900";
const APPLY = "h-9 rounded-lg bg-navy-900 px-3 text-[13px] font-semibold text-white hover:bg-navy-800 dark:bg-navy-600";
const TH = "px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400";
const TD = "px-3 py-2 text-[13px] text-slate-700 dark:text-slate-300";
const NUM = "px-3 py-2 text-right text-[13px] tabular-nums text-slate-700 dark:text-slate-300";

function Unavailable({ what, message }: { what: string; message: string }) {
  // The books' own wording first; the journal wording covers the shared codes
  // (store, identity) the books explainer does not name.
  const books = explainBooksError(message);
  const hint = books !== message ? books : explainLedgerError(message);
  return <PanelEmptyState icon={CloudOff} tone="warning" label={`${what} unavailable`} hint={hint} />;
}

// ── KPI tiles ────────────────────────────────────────────────────────────────

export function GlKpis({ journals, accounts }: { journals: ApiResult<JournalHeader[]>; accounts: ApiResult<Account[]> }) {
  const j = journals.ok ? summariseJournals(journals.data) : null;
  const a = accounts.ok ? summariseAccounts(accounts.data) : null;
  // listJournals reads one page (the service's default of 200, newest first).
  // A full page means the counts describe the latest 200, not the whole ledger.
  const capped = journals.ok && journals.data.length >= 200;
  const scope = capped ? "Of the latest 200 journals" : "All journals in this tenant";
  const tiles = [
    { icon: ListTree, value: a ? `${a.active}` : "—", label: "Active accounts", note: a ? `${a.total} in the chart · ${a.inactive} inactive` : "Chart of accounts unavailable", tab: "accounts" as const },
    { icon: Hourglass, value: j ? `${j.inFlight}` : "—", label: "Journals in flight", note: j ? `${j.pending} pending · ${j.validated} validated` : "Journal register unavailable", tab: "journals" as const, warn: (j?.inFlight ?? 0) > 0 },
    { icon: BookOpen, value: j ? `${j.finalized}` : "—", label: "Posted to the ledger", note: j ? scope : "Journal register unavailable", tab: "ledger" as const },
    { icon: Undo2, value: j ? `${j.reversed}` : "—", label: "Reversed", note: j ? "Corrected by an inverse posting" : "Journal register unavailable", tab: "journals" as const },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {tiles.map((t) => (
        <Link key={t.label} href={href({ tab: t.tab })} className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400/70">
          <Card className="flex h-full items-center gap-3 p-4 transition-colors hover:border-slate-300 dark:hover:border-slate-700">
            <span
              className={cn(
                "flex h-11 w-11 shrink-0 items-center justify-center rounded-full",
                t.warn ? "bg-amber-50 text-amber-600 dark:bg-amber-500/10" : "bg-navy-50 text-navy-700 dark:bg-navy-500/10 dark:text-navy-300",
              )}
            >
              <t.icon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[24px] font-bold leading-none text-navy-950 dark:text-white">{t.value}</p>
              <p className="mt-1 text-[13px] font-semibold text-navy-950 dark:text-slate-100">{t.label}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.note}</p>
            </div>
          </Card>
        </Link>
      ))}
    </div>
  );
}

// ── tabs and notices ─────────────────────────────────────────────────────────

export function GlTabs({ q }: { q: GlQuery }) {
  return (
    <nav aria-label="General ledger views" className="flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
      {TABS.map(([key, label]) => {
        const active = q.tab === key;
        return (
          <Link
            key={key}
            // Entity and period carry across tabs: they are the same question
            // asked of a different view.
            href={href({ tab: key, entity: q.entity, period: q.period })}
            aria-current={active ? "page" : undefined}
            className={cn(
              "whitespace-nowrap border-b-2 px-4 py-2.5 text-[13px] font-semibold transition-colors",
              active ? "border-gold-500 text-navy-950 dark:text-white" : "border-transparent text-slate-500 hover:text-navy-900 dark:text-slate-400 dark:hover:text-slate-100",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function RejectedNotice({ q }: { q: GlQuery }) {
  if (q.rejected.length === 0) return null;
  return (
    <div role="status" className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p className="font-semibold">Some filters were ignored and not sent to the service.</p>
        <ul className="mt-0.5 list-disc pl-4">
          {q.rejected.map((k) => (
            <li key={k}>{REJECTED_LABEL[k] ?? k}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function RegisterSkeleton() {
  return (
    <div className="space-y-2">
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="h-9 w-full" />
      ))}
    </div>
  );
}

// ── journals ─────────────────────────────────────────────────────────────────

const STAGES = [
  ["", "All stages"],
  ["PENDING", "Pending"],
  ["VALIDATED", "Validated"],
  ["FINALIZED", "Finalized"],
  ["REVERSED", "Reversed"],
] as const;

export function JournalsView({ q }: { q: GlQuery }) {
  const filtered = Boolean(q.stage || q.period || q.entity);
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <details>
          <summary className="cursor-pointer list-none">
            <span className={H2}>Record a journal</span>
            <p className={SUB}>
              A journal lands Pending and reaches the books only after it is validated (debits must equal credits) and posted. Each step is a
              separate permission. Click to open the form.
            </p>
          </summary>
          <div className="mt-4">
            <RecordJournalForm />
          </div>
        </details>
      </Card>

      <Card className="p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className={H2}>Journal register</h2>
            <p className={SUB}>Newest first, scoped to your session&apos;s tenant. Each row offers only the next step that is legal from its stage.</p>
          </div>
          <form action={BASE} method="get" className="flex flex-wrap items-center gap-2">
            {carried(q, ["stage", "period", "entity", "after"]).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <FilterSelect name="stage" defaultValue={q.stage ?? ""} aria-label="Stage" options={STAGES} />
            <input name="period" defaultValue={q.period ?? ""} placeholder="Period YYYY-MM" aria-label="Fiscal period" autoComplete="off" className={cn(INPUT, "w-36")} />
            <input name="entity" defaultValue={q.entity ?? ""} placeholder="Legal entity UUID" aria-label="Legal entity" autoComplete="off" className={cn(INPUT, "w-72 font-mono text-xs")} />
            <button type="submit" className={APPLY}>Apply</button>
            {filtered && (
              <Link href={href({ tab: "journals" })} className="text-[12px] font-semibold text-slate-500 hover:text-navy-900">
                Clear filters
              </Link>
            )}
          </form>
        </div>
        <div className="mt-4">
          <Suspense key={`${q.stage}:${q.period}:${q.entity}`} fallback={<RegisterSkeleton />}>
            <GeneralLedgerPanel status={q.stage} fiscalPeriod={q.period} legalEntityId={q.entity} />
          </Suspense>
        </div>
        <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
          <LookupById
            action={lookupJournal}
            inputName="lookup_journal_id"
            label="Read one journal"
            placeholder="Journal UUID"
            hint="The full record with every line, each actor and timestamp along the lifecycle, and the reversal link if there is one. An unknown id and another tenant's journal read as absent in the same way."
          />
        </div>
      </Card>
    </div>
  );
}

// ── chart of accounts ────────────────────────────────────────────────────────

const TYPE_TONE: Record<string, "info" | "warning" | "neutral" | "success" | "danger"> = {
  ASSET: "info",
  LIABILITY: "warning",
  EQUITY: "neutral",
  REVENUE: "success",
  EXPENSE: "danger",
};

export function AccountsView({ q, accounts }: { q: GlQuery; accounts: ApiResult<Account[]> }) {
  if (!accounts.ok) {
    return (
      <Card className="p-5">
        <Unavailable what="Chart of accounts" message={accounts.error.message} />
      </Card>
    );
  }
  const all = accounts.data;
  const stats = summariseAccounts(all);
  const needle = q.q?.toLowerCase();
  const shown = all.filter(
    (a) =>
      (!q.type || a.account_type === q.type) &&
      (q.inactive || a.status === "ACTIVE") &&
      (!needle || a.account_code.toLowerCase().includes(needle) || a.account_name.toLowerCase().includes(needle)),
  );
  // The tree is laid out over the filtered set: an account whose parent was
  // filtered out moves to the top level rather than disappearing.
  const rows = accountTree(shown);
  const filtered = Boolean(q.q || q.type || q.inactive);

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <Card className="p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className={H2}>Chart of accounts</h2>
            <p className={SUB}>
              Showing {rows.length} of {all.length} accounts{q.inactive ? "" : ", active only"} · parents before their children
            </p>
          </div>
          <form action={BASE} method="get" className="flex flex-wrap items-center gap-2">
            {carried(q, ["q", "type", "inactive"]).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <input type="search" name="q" defaultValue={q.q ?? ""} placeholder="Search code or name" aria-label="Search accounts" className={cn(INPUT, "w-56")} />
            <FilterSelect
              name="type"
              defaultValue={q.type ?? ""}
              aria-label="Account type"
              options={[["", "All types"], ...ACCOUNT_TYPES.map((t) => [t, ACCOUNT_TYPE_LABELS[t]] as const)]}
            />
            <FilterSelect name="inactive" defaultValue={q.inactive ? "1" : ""} aria-label="Status" options={[["", "Active only"], ["1", "Include inactive"]]} />
            <button type="submit" className={APPLY}>Apply</button>
            {filtered && (
              <Link href={href({ tab: "accounts" })} className="text-[12px] font-semibold text-slate-500 hover:text-navy-900">
                Clear filters
              </Link>
            )}
          </form>
        </div>

        {all.length === 0 ? (
          <div className="mt-4">
            <PanelEmptyState
              icon={ListTree}
              label="No accounts in the chart yet"
              hint="Accounts are created in general-ledger-svc's chart of accounts. Until one exists, journals can still be recorded, but nothing can check their account codes."
            />
          </div>
        ) : rows.length === 0 ? (
          <div className="mt-4">
            <PanelEmptyState icon={SearchX} label="No accounts match these filters" hint="The filters are applied together. Clear one to widen the list." />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className={TH}>Code</th>
                  <th className={TH}>Name</th>
                  <th className={TH}>Type</th>
                  <th className={TH}>Normal side</th>
                  <th className={TH}>Controls</th>
                  <th className={TH}>Status</th>
                  <th className={cn(TH, "text-right")}>Ver.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map(({ account: a, depth, children }) => (
                  <tr key={a.account_id} className={cn(a.status !== "ACTIVE" && "opacity-60")}>
                    <td className={cn(TD, "whitespace-nowrap font-mono")}>
                      <Link href={href({ tab: "ledger", entity: q.entity, period: q.period }, { account: a.account_code })} className="text-navy-700 hover:underline dark:text-navy-300" title="Open this account's ledger">
                        {a.account_code}
                      </Link>
                    </td>
                    <td className={TD}>
                      <span style={{ paddingLeft: `${Math.min(depth, 6) * 1.25}rem` }} className={cn(children > 0 && "font-semibold")}>
                        {depth > 0 && <span className="mr-1 text-slate-300">└</span>}
                        {a.account_name}
                      </span>
                    </td>
                    <td className={TD}>
                      <Badge tone={TYPE_TONE[a.account_type] ?? "neutral"} className="whitespace-nowrap">
                        {ACCOUNT_TYPE_LABELS[a.account_type] ?? a.account_type}
                      </Badge>
                    </td>
                    <td className={cn(TD, "text-[12px]")}>{a.normal_balance === "DEBIT" ? "Debit" : a.normal_balance === "CREDIT" ? "Credit" : "—"}</td>
                    <td className={TD}>
                      <div className="flex flex-wrap gap-1">
                        {a.is_control_account && <Badge tone="info" className="whitespace-nowrap">Control</Badge>}
                        {a.direct_posting_restricted && <Badge tone="warning" className="whitespace-nowrap">No manual posting</Badge>}
                        {a.is_intercompany_account && <Badge className="whitespace-nowrap">Intercompany</Badge>}
                        {!a.is_control_account && !a.direct_posting_restricted && !a.is_intercompany_account && <span className="text-slate-400">—</span>}
                      </div>
                    </td>
                    <td className={TD}>
                      <Badge tone={a.status === "ACTIVE" ? "success" : "neutral"} dot className="whitespace-nowrap">
                        {a.status === "ACTIVE" ? "Active" : a.status === "INACTIVE" ? "Inactive" : a.status}
                      </Badge>
                    </td>
                    <td className={NUM}>{a.version}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="h-fit p-5">
        <h2 className={H2}>By type</h2>
        <p className={SUB}>Every account in the chart, including inactive ones.</p>
        <ul className="mt-3 space-y-2">
          {ACCOUNT_TYPES.map((t) => (
            <li key={t}>
              <Link href={href({ tab: "accounts", inactive: true }, { type: t })} className="flex items-center justify-between rounded-lg px-2 py-1.5 text-[13px] hover:bg-slate-50 dark:hover:bg-slate-800/60">
                <Badge tone={TYPE_TONE[t]}>{ACCOUNT_TYPE_LABELS[t]}</Badge>
                <span className="font-semibold tabular-nums text-navy-950 dark:text-slate-100">{stats.byType[t]}</span>
              </Link>
            </li>
          ))}
        </ul>
        <dl className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-[12px] dark:border-slate-800">
          <div className="flex justify-between"><dt className="text-slate-500">Control accounts</dt><dd className="font-semibold tabular-nums">{stats.control}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-500">Manual posting blocked</dt><dd className="font-semibold tabular-nums">{stats.restricted}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-500">Intercompany</dt><dd className="font-semibold tabular-nums">{stats.intercompany}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-500">Inactive</dt><dd className="font-semibold tabular-nums">{stats.inactive}</dd></div>
        </dl>
      </Card>
    </div>
  );
}

// ── ledger ───────────────────────────────────────────────────────────────────

const PAGE = 100;

export function LedgerView({ q, identity, accounts }: { q: GlQuery; identity: Scoped; accounts: ApiResult<Account[]> }) {
  const entity = q.entity ?? identity.legalEntityId;
  const filtered = Boolean(q.account || q.period || q.from || q.to || q.live || q.journal);
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <h2 className={H2}>General ledger</h2>
        <p className={SUB}>
          Posted entries, oldest first, for one legal entity. The ledger is append-only: a reversed journal&apos;s entries stay listed next to the
          inverse entries that cancel them.
        </p>
        <form action={BASE} method="get" className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-[2fr_1.2fr_1fr_1fr_1fr_1fr_auto]">
          <input type="hidden" name="tab" value="ledger" />
          {q.journal && <input type="hidden" name="journal" value={q.journal} />}
          <input name="entity" defaultValue={entity} placeholder="Legal entity UUID" aria-label="Legal entity" required autoComplete="off" className={cn(INPUT, "font-mono text-xs")} />
          <input name="account" list="gl-accounts" defaultValue={q.account ?? ""} placeholder="Account code" aria-label="Account code" autoComplete="off" className={INPUT} />
          {accounts.ok && (
            <datalist id="gl-accounts">
              {accounts.data.map((a) => (
                <option key={a.account_id} value={a.account_code}>{a.account_name}</option>
              ))}
            </datalist>
          )}
          <input name="period" defaultValue={q.period ?? ""} placeholder="Period YYYY-MM" aria-label="Fiscal period" autoComplete="off" className={INPUT} />
          <input type="date" name="from" defaultValue={q.from ?? ""} aria-label="Transaction date from" className={INPUT} />
          <input type="date" name="to" defaultValue={q.to ?? ""} aria-label="Transaction date to" className={INPUT} />
          <FilterSelect name="live" defaultValue={q.live ?? ""} aria-label="Journal state" options={[["", "All posted"], ["FINALIZED", "Live only"], ["REVERSED", "Reversed only"]]} />
          <button type="submit" className={APPLY}>Query</button>
        </form>
        {(filtered || q.entity) && (
          <p className="mt-2 text-[12px] text-slate-500">
            {q.journal && <>Narrowed to journal <span className="font-mono">{q.journal}</span>. </>}
            <Link href={href({ tab: "ledger" })} className="font-semibold hover:text-navy-900">Reset to your session&apos;s entity</Link>
          </p>
        )}
      </Card>

      {entity && q.account && q.period && (
        <Suspense key={`bal:${entity}:${q.account}:${q.period}`} fallback={<Skeleton className="h-24 w-full" />}>
          <AccountBalanceCard identity={identity} entity={entity} account={q.account} period={q.period} accounts={accounts} />
        </Suspense>
      )}

      <Card className="p-5">
        {entity ? (
          <Suspense key={JSON.stringify([entity, q.account, q.period, q.from, q.to, q.live, q.journal, q.after])} fallback={<RegisterSkeleton />}>
            <LedgerEntries q={q} identity={identity} entity={entity} accounts={accounts} />
          </Suspense>
        ) : (
          <PanelEmptyState icon={Landmark} label="Choose a legal entity" hint="Your session carries no legal entity, and the ledger is read one entity at a time. Enter one above." />
        )}
      </Card>
    </div>
  );
}

async function AccountBalanceCard({ identity, entity, account, period, accounts }: { identity: Scoped; entity: string; account: string; period: string; accounts: ApiResult<Account[]> }) {
  const result = await getAccountBalance({ identity, legalEntityId: entity, accountCode: account, fiscalPeriod: period });
  const meta = accounts.ok ? accounts.data.find((a) => a.account_code === account) : undefined;
  if (!result.ok) {
    return (
      <Card className="p-5">
        <Unavailable what="Account balance" message={result.error.message} />
      </Card>
    );
  }
  const b = result.data;
  return (
    <Card className="grid gap-4 p-5 sm:grid-cols-[1fr_repeat(3,auto)] sm:items-center">
      <div>
        <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">Balance · {period}</p>
        <p className="mt-0.5 text-[15px] font-semibold text-navy-950 dark:text-slate-100">
          <span className="font-mono">{account}</span> {meta ? `· ${meta.account_name}` : <span className="text-[12px] font-normal text-amber-700">· not in the chart of accounts</span>}
        </p>
        <p className="text-[11px] text-slate-500">
          From the balance projection, as of ledger position {b.watermark_entry_seq} · rebuilt {formatDateTime(b.rebuilt_at)}
        </p>
      </div>
      {[
        ["Debits", b.debit_total],
        ["Credits", b.credit_total],
        ["Net (debit − credit)", b.net_balance],
      ].map(([label, value]) => (
        <div key={label} className="text-right">
          <p className="text-[11px] text-slate-500">{label}</p>
          <p className="text-[18px] font-bold tabular-nums text-navy-950 dark:text-white">{formatDecimal(value)}</p>
        </div>
      ))}
    </Card>
  );
}

async function LedgerEntries({ q, identity, entity, accounts }: { q: GlQuery; identity: Scoped; entity: string; accounts: ApiResult<Account[]> }) {
  const result = await queryLedger({
    identity,
    legalEntityId: entity,
    accountCode: q.account,
    fiscalPeriod: q.period,
    journalId: q.journal,
    dateFrom: q.from,
    dateTo: q.to,
    journalStatus: q.live,
    after: q.after,
    limit: PAGE,
  });
  if (!result.ok) return <Unavailable what="Ledger" message={result.error.message} />;
  const { entries, nextCursor } = result.data;
  const names = new Map(accounts.ok ? accounts.data.map((a) => [a.account_code, a.account_name]) : []);

  if (entries.length === 0) {
    return (
      <PanelEmptyState
        icon={FileStack}
        label={q.after ? "No more entries" : "No ledger entries match"}
        hint={
          q.after
            ? "This is the end of the result."
            : "Only posted journals reach the ledger. A journal that is still Pending or Validated has not affected the books yet."
        }
      />
    );
  }
  return (
    <div className="space-y-4">
      <div>
        <h2 className={H2}>Entries</h2>
        <p className={SUB}>
          {entries.length} {entries.length === 1 ? "entry" : "entries"} on this page{q.after ? `, after ledger position ${q.after}` : ""}
          {nextCursor != null ? "; more follow" : ""}.{" "}
          {q.account && q.period
            ? "The account's totals for the period are the service's balance, shown above."
            : "The ledger returns entries, not totals. For an account's debits, credits and net balance, choose an account and a period: the service's balance is shown above the entries."}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className={cn(TH, "text-right")}>#</th>
              <th className={TH}>Posted</th>
              <th className={TH}>Txn date</th>
              <th className={TH}>Period</th>
              <th className={TH}>Account</th>
              <th className={TH}>Journal</th>
              <th className={cn(TH, "text-right")}>Debit</th>
              <th className={cn(TH, "text-right")}>Credit</th>
              <th className={TH}>Ccy</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {entries.map((e) => (
              <tr key={e.ledger_entry_id}>
                <td className={cn(NUM, "text-slate-400")}>{e.entry_seq}</td>
                <td className={cn(TD, "whitespace-nowrap")}>{e.posting_date}</td>
                <td className={cn(TD, "whitespace-nowrap")}>{e.transaction_date}</td>
                <td className={cn(TD, "whitespace-nowrap")}>{e.fiscal_period}</td>
                <td className={TD}>
                  <span className="font-mono">{e.account_code}</span>
                  {names.has(e.account_code) ? (
                    <span className="block text-[11px] text-slate-500">{names.get(e.account_code)}</span>
                  ) : (
                    accounts.ok && <span className="block text-[11px] text-amber-700">Not in the chart</span>
                  )}
                </td>
                <td className={TD}>
                  <Link href={href({ tab: "ledger", entity: q.entity }, { journal: e.journal_id })} className="font-mono text-[12px] text-navy-700 hover:underline dark:text-navy-300" title="Show only this journal's entries">
                    {e.journal_id.slice(0, 8)}
                  </Link>
                  <span className="text-[11px] text-slate-400"> · line {e.line_number}</span>
                </td>
                <td className={NUM}>{isZeroDecimal(e.debit_amount) ? "" : formatDecimal(e.debit_amount)}</td>
                <td className={NUM}>{isZeroDecimal(e.credit_amount) ? "" : formatDecimal(e.credit_amount)}</td>
                <td className={cn(TD, "text-[12px]")}>{e.currency_code}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-[12px]">
        {q.after ? (
          <Link href={href(q, { after: undefined })} className="font-semibold text-slate-600 hover:text-navy-900">
            ← Back to the first page
          </Link>
        ) : (
          <span />
        )}
        {nextCursor != null ? (
          <Link href={href(q, { after: nextCursor })} className="font-semibold text-navy-700 hover:underline dark:text-navy-300">
            Next {PAGE} entries →
          </Link>
        ) : (
          <span className="text-slate-500">End of the result</span>
        )}
      </div>
    </div>
  );
}

// ── trial balance ────────────────────────────────────────────────────────────

const TB_STATUS: Record<string, { label: string; tone: "success" | "info" | "neutral" }> = {
  VALIDATED: { label: "Validated", tone: "success" },
  GENERATED: { label: "Generated", tone: "info" },
  SUPERSEDED: { label: "Superseded", tone: "neutral" },
};

export function TrialBalanceView({ q, identity, accounts }: { q: GlQuery; identity: Scoped; accounts: ApiResult<Account[]> }) {
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <h2 className={H2}>Compile a trial balance</h2>
        <p className={SUB}>Every account&apos;s net balance for one entity and period, from posted and reversed journals.</p>
        <div className="mt-4">
          <CompileTrialBalanceForm entity={q.entity ?? identity.legalEntityId} period={q.period} />
        </div>
        <form action={BASE} method="get" className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <input type="hidden" name="tab" value="trial-balance" />
          <label htmlFor="tb-open" className="text-[12px] font-medium text-slate-600 dark:text-slate-400">Open an earlier dataset</label>
          <input id="tb-open" name="tb" defaultValue={q.tb ?? ""} placeholder="Trial balance UUID" autoComplete="off" className={cn(INPUT, "w-80 font-mono text-xs")} />
          <button type="submit" className={APPLY}>Open</button>
        </form>
      </Card>

      {q.tb ? (
        <Suspense key={q.tb} fallback={<RegisterSkeleton />}>
          <TrialBalanceDataset id={q.tb} identity={identity} accounts={accounts} />
        </Suspense>
      ) : (
        <Card className="p-5">
          <PanelEmptyState
            icon={Scale}
            label="No dataset open"
            hint="Compile one above, or open an earlier one by its id. The service keeps every dataset it has compiled; it does not list them, so keep the id of one you need again."
          />
        </Card>
      )}
    </div>
  );
}

async function TrialBalanceDataset({ id, identity, accounts }: { id: string; identity: Scoped; accounts: ApiResult<Account[]> }) {
  const result = await getTrialBalance(identity, id);
  if (!result.ok) {
    return (
      <Card className="p-5">
        <Unavailable what="Trial balance" message={result.error.message} />
      </Card>
    );
  }
  const tb: TrialBalance = result.data;
  const figures = trialBalanceFigures(tb);
  const { standing } = figures;
  const status = TB_STATUS[tb.status] ?? { label: tb.status, tone: "neutral" as const };
  const byCode = new Map(accounts.ok ? accounts.data.map((a) => [a.account_code, a]) : []);
  const lines = [...(tb.lines ?? [])].sort((a, b) => a.account_code.localeCompare(b.account_code, "en", { numeric: true }));

  return (
    <Card className="p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={H2}>Trial balance · {tb.fiscal_period}</h2>
            <Badge tone={status.tone} dot>{status.label}</Badge>
            {standing.kind === "agreed" && (
              <Badge tone="success"><CheckCircle2 className="h-3 w-3" /> Agreed with the ledger</Badge>
            )}
            {standing.kind === "disagreed" && (
              <Badge tone="danger">
                <AlertTriangle className="h-3 w-3" /> Did not agree with the ledger
                {standing.differences > 0 ? ` · ${standing.differences} ${standing.differences === 1 ? "account differs" : "accounts differ"}` : ""}
              </Badge>
            )}
            {standing.kind === "not-validated" && <Badge tone="neutral">Not validated</Badge>}
          </div>
          <dl className="mt-2 grid gap-x-6 gap-y-1 text-[12px] text-slate-600 sm:grid-cols-2 dark:text-slate-400">
            <div>Dataset <CopyableId value={tb.trial_balance_snapshot_id} /></div>
            <div>Legal entity <CopyableId value={tb.legal_entity_id} /></div>
            <div>Compiled {formatDateTime(tb.compiled_at)}</div>
            <div>By <CopyableId value={tb.compiled_by_principal_id} /></div>
            <div>Book {tb.book_id ? <CopyableId value={tb.book_id} /> : "every book of the entity"}</div>
            <div>
              Ledger position {tb.ledger_entry_watermark ?? "not recorded"} · journal watermark {tb.ledger_watermark}
            </div>
          </dl>
          {tb.status === "SUPERSEDED" && tb.superseded_by && (
            <p className="mt-2 text-[12px] text-slate-600">
              Superseded by{" "}
              <Link href={href({ tab: "trial-balance" }, { tb: tb.superseded_by })} className="font-mono font-semibold text-navy-700 hover:underline">
                {tb.superseded_by.slice(0, 8)}
              </Link>
              .
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-start gap-2 lg:items-end">
          <a
            href={`${BASE}/trial-balance/${tb.trial_balance_snapshot_id}/export`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
          {tb.status === "GENERATED" && <ValidateTrialBalanceButton snapshotId={tb.trial_balance_snapshot_id} />}
        </div>
      </div>

      {standing.kind === "not-validated" ? (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          {tb.status === "GENERATED"
            ? "The service has not checked this dataset against the ledger yet. Validate it to have the service compare every account to the ledger at this dataset's position; this page does not judge whether it balances."
            : "The service holds no validation result for this dataset."}
        </p>
      ) : (
        <p
          className={cn(
            "mt-3 rounded-lg px-3 py-2 text-[12px]",
            standing.kind === "agreed" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300" : "bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-300",
          )}
        >
          {standing.kind === "agreed" ? "Agreed with the ledger" : "Did not agree with the ledger"} when the service validated it{" "}
          {formatDateTime(standing.validation.validated_at)}, by <span className="font-mono">{standing.validation.validated_by.slice(0, 8)}</span>. Ledger
          totals the service recorded then: Dr {formatDecimal(standing.validation.ledger_total_debit)} · Cr {formatDecimal(standing.validation.ledger_total_credit)}.
        </p>
      )}

      {lines.length === 0 ? (
        <div className="mt-4">
          {figures.lineCountDiffers ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
              The service recorded {figures.recordedLines} lines for this dataset but returned none. Use the CSV export or compile again.
            </p>
          ) : (
            <PanelEmptyState icon={Landmark} label="No balances in this period" hint="No posted journal touched this entity in this period when the dataset was compiled." />
          )}
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className={TH}>Account</th>
                <th className={TH}>Name</th>
                <th className={TH}>Type</th>
                <th className={cn(TH, "text-right")}>Debits</th>
                <th className={cn(TH, "text-right")}>Credits</th>
                <th className={cn(TH, "text-right")}>Net balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {lines.map((l) => {
                const a = byCode.get(l.account_code);
                return (
                  <tr key={l.account_code}>
                    <td className={cn(TD, "font-mono")}>
                      <Link
                        href={href({ tab: "ledger", entity: tb.legal_entity_id, period: tb.fiscal_period }, { account: l.account_code })}
                        className="text-navy-700 hover:underline dark:text-navy-300"
                        title="Open this account's ledger for the period"
                      >
                        {l.account_code}
                      </Link>
                    </td>
                    <td className={TD}>{a?.account_name ?? <span className="text-amber-700">Not in the chart of accounts</span>}</td>
                    <td className={TD}>{a ? ACCOUNT_TYPE_LABELS[a.account_type] ?? a.account_type : "—"}</td>
                    <td className={NUM}>{l.debit_total != null ? formatDecimal(l.debit_total) : "—"}</td>
                    <td className={NUM}>{l.credit_total != null ? formatDecimal(l.credit_total) : "—"}</td>
                    <td className={cn(NUM, "font-semibold")}>{formatDecimal(l.net_balance)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t-2 border-slate-200 dark:border-slate-700">
              <tr>
                <td className={cn(TD, "font-semibold")} colSpan={3}>
                  Totals recorded by the service
                  <span className="block text-[11px] font-normal text-slate-500">
                    {figures.recordedLines != null
                      ? `${figures.recordedLines} ${figures.recordedLines === 1 ? "account" : "accounts"}`
                      : `${figures.returnedLines} ${figures.returnedLines === 1 ? "row" : "rows"} shown; no line count recorded`}
                  </span>
                </td>
                <td className={cn(NUM, "font-semibold")}>{figures.totalDebit != null ? formatDecimal(figures.totalDebit) : "—"}</td>
                <td className={cn(NUM, "font-semibold")}>{figures.totalCredit != null ? formatDecimal(figures.totalCredit) : "—"}</td>
                <td className={cn(NUM, "text-slate-400")} title="The service records no net total for a dataset">—</td>
              </tr>
            </tfoot>
          </table>
          {figures.totalDebit == null && (
            <p className="mt-2 text-[11px] text-slate-500">
              This dataset was compiled before the service recorded debit and credit totals, so none are shown: the page does not add the lines up
              to fill the gap. Compile a fresh dataset for totals the service records.
            </p>
          )}
          {figures.lineCountDiffers && (
            <p className="mt-2 text-[11px] text-amber-700">
              The service recorded {figures.recordedLines} lines for this dataset but returned {figures.returnedLines}. Rely on the CSV export or
              compile again before using these figures.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
