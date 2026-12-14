import { cookies } from "next/headers";
import { CloudOff, ShieldAlert } from "lucide-react";
import { PanelEmptyState } from "@/components/admin/shared";
import { SESSION_COOKIE, decodeSession } from "@/lib/auth";
import {
  getContractSummary, listContractsPage, listContracts,
  type ContractFilters, type WriteIdentity,
} from "@/lib/api/contracts";
import { getObligationRollup, getObligationSummary } from "@/lib/api/legal";
import { AttentionQueue, KpiTiles, PipelineCard, PortfolioCard } from "./Cards";
import { Inspector } from "./Inspector";
import { ContractRows, Filters, ObligationRollupTable, Pagination, Tabs } from "./Register";
import { PAGE_SIZE, parseParams, RENEWAL_WINDOW_DAYS, type SearchParams, type WorkspaceParams } from "./params";

/** Which contracts a tab lists, on top of the user's own search and jurisdiction. */
function tabFilters(p: WorkspaceParams): ContractFilters & { q?: string } {
  const base: ContractFilters = { q: p.q || undefined, jurisdiction: p.jurisdiction || undefined };
  switch (p.tab) {
    case "draft-review": return { ...base, status: ["DRAFT", "REVIEW"] };
    case "signatures": return { ...base, signatureStatus: ["SENT", "PARTIALLY_SIGNED"], status: ["APPROVED"] };
    case "renewals": return { ...base, renewalWithinDays: RENEWAL_WINDOW_DAYS };
    case "clause-risk": return { ...base, hasOpenDeviations: true };
    default: return { ...base, status: p.status ? [p.status] : undefined };
  }
}

/**
 * The Legal & Contracts workspace: KPI tiles, portfolio, pipeline and attention
 * queue over a tabbed register with a contract inspector. All state lives in the
 * URL, so every view is a link and nothing here needs client JavaScript.
 *
 * Each read reports its own failure; one service being down blanks only the part
 * that depends on it, and never shows a zero in place of "could not be read".
 */
export async function LegalWorkspace({ searchParams }: { searchParams: SearchParams }) {
  const session = decodeSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) {
    return <PanelEmptyState icon={ShieldAlert} tone="warning" label="No active session" hint="Sign in again to read contracts." />;
  }
  const p = parseParams(searchParams);
  const identity: WriteIdentity = { principalId: session.principalId, tenantId: session.tenantId, legalEntityId: session.legalEntityId };

  const [summary, obligationSummary] = await Promise.all([
    getContractSummary(identity),
    getObligationSummary(identity),
  ]);

  if (!summary.ok) {
    return <PanelEmptyState icon={CloudOff} tone="warning" label="Contracts unavailable" hint={summary.error.message} />;
  }

  return (
    <div className="space-y-5">
      <KpiTiles s={summary.data} p={p} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <PortfolioCard s={summary.data} />
        <PipelineCard s={summary.data} />
        <AttentionQueue s={summary.data} p={p} />
      </div>

      <section aria-label="Contracts" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <Tabs p={p} s={summary.data} obligationsOpen={obligationSummary.ok ? obligationSummary.data.open : null} />
        <div className={p.contract ? "grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_22rem]" : ""}>
          <div className="min-w-0">
            <Filters p={p} />
            <Body p={p} identity={identity} />
          </div>
          {p.contract && <Inspector id={p.contract} p={p} identity={identity} />}
        </div>
      </section>
    </div>
  );
}

async function Body({ p, identity }: { p: WorkspaceParams; identity: WriteIdentity }) {
  if (p.tab === "obligations") {
    const [rollup, all] = await Promise.all([
      getObligationRollup(identity, { sourceType: "CONTRACT" }),
      listContracts({ identity }),
    ]);
    if (!rollup.ok) return <PanelEmptyState icon={CloudOff} tone="warning" label="Obligations unavailable" hint={rollup.error.message} />;
    // Titles are a convenience: if the contract list is down the ids still show.
    const titles = new Map((all.ok ? all.data : []).map((c) => [c.contract_id, c.title]));
    return <ObligationRollupTable rows={rollup.data} titles={titles} p={p} />;
  }
  const page = await listContractsPage({ identity, ...tabFilters(p), limit: PAGE_SIZE, offset: (p.page - 1) * PAGE_SIZE });
  if (!page.ok) return <PanelEmptyState icon={CloudOff} tone="warning" label="Contract register unavailable" hint={page.error.message} />;
  return (
    <>
      <ContractRows contracts={page.data.contracts} p={p} />
      <Pagination p={p} total={page.data.total} />
    </>
  );
}
