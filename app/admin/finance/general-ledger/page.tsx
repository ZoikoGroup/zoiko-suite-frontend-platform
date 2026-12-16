import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ShieldAlert } from "lucide-react";
import { Breadcrumbs } from "@/components/admin/shared/Breadcrumbs";
import { PanelEmptyState } from "@/components/admin/shared";
import { Card } from "@/components/ui";
import { SESSION_COOKIE, decodeSession, toIdentity } from "@/lib/auth";
import { listJournals } from "@/lib/api/general-ledger";
import { listAccounts } from "@/lib/api/general-ledger-books";
import {
  AccountsView,
  GlKpis,
  GlTabs,
  JournalsView,
  LedgerView,
  RejectedNotice,
  TrialBalanceView,
} from "@/components/admin/finance/general-ledger/views";
import { queryOf } from "@/components/admin/finance/general-ledger/state";

export const metadata: Metadata = { title: "General Ledger | Zoiko Suite" };

// Every view reads live ledger state for the signed-in tenant.
export const dynamic = "force-dynamic";

export default async function GeneralLedgerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q = queryOf(await searchParams);
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);

  const header = (
    <header className="mb-2 animate-fade-up">
      <Breadcrumbs />
      <h1 className="mt-2 text-[28px] font-bold leading-tight tracking-tight text-navy-950 sm:text-[30px] dark:text-white">General Ledger</h1>
      <p className="mt-1.5 text-[14px] text-slate-500 dark:text-slate-400">
        Journals, the chart of accounts, posted ledger entries and trial balances, read live from general-ledger-svc.
      </p>
    </header>
  );

  if (!session?.principalId || !session.tenantId) {
    return (
      <div className="space-y-4">
        {header}
        <Card className="p-5">
          <PanelEmptyState icon={ShieldAlert} tone="warning" label="No active session" hint="Sign in again to read the ledger." />
        </Card>
      </div>
    );
  }

  const identity = toIdentity(session);
  // Both feed the tiles; the accounts also name the codes on every other tab.
  // Read once here rather than once per view.
  const [journals, accounts] = await Promise.all([listJournals({ identity }), listAccounts(identity)]);

  return (
    <div className="space-y-4">
      {header}
      <GlKpis journals={journals} accounts={accounts} />
      <GlTabs q={q} />
      <RejectedNotice q={q} />

      {q.tab === "journals" && <JournalsView q={q} />}
      {q.tab === "accounts" && <AccountsView q={q} accounts={accounts} />}
      {q.tab === "ledger" && <LedgerView q={q} identity={identity} accounts={accounts} />}
      {q.tab === "trial-balance" && <TrialBalanceView q={q} identity={identity} accounts={accounts} />}

      {/* pr-24 keeps the text clear of the floating assistant button. */}
      <Card className="p-4 pr-24 text-[12px] text-slate-500 dark:text-slate-400">
        <span className="font-semibold text-slate-600 dark:text-slate-300">Source.</span> general-ledger-svc: journals (ACC-03), chart of accounts
        (ACC-01), ledger entries and balances (ACC-05), trial balance (ACC-15). Amounts are shown exactly as the service stores them, never
        rounded through floating point. Every read and write is authorized by the service against your session, failing closed.
      </Card>
    </div>
  );
}
