import { cookies } from "next/headers";
import { CloudOff, ShieldAlert } from "lucide-react";
import { PanelEmptyState } from "@/components/admin/shared";
import { SESSION_COOKIE, decodeSession } from "@/lib/auth";
import { getPurchaseRequestSummary, listPurchaseRequestsPage, type ListRequestsInput } from "@/lib/api/purchase-requests";
import { ControlGate, KpiTiles } from "./Cards";
import { Inspector } from "./Inspector";
import { Filters, Pagination, RequestRows, Tabs } from "./Register";
import { PAGE_SIZE, parseParams, type SearchParams, type WorkspaceParams } from "./params";

type Identity = ListRequestsInput["identity"] & { principalId: string; legalEntityId: string };

/** Which requests a tab lists, on top of the user's own search, status and entity. */
function tabFilters(p: WorkspaceParams, principalId: string): Omit<ListRequestsInput, "identity"> {
  const base = { q: p.q || undefined, legalEntityId: p.entity };
  switch (p.tab) {
    case "mine": return { ...base, requestedBy: principalId, status: p.status };
    case "budget-holds": return { ...base, budgetDecision: "BLOCKED" };
    case "ready-for-po": return { ...base, statuses: ["APPROVED"] };
    case "history": return { ...base, statuses: ["CONVERTED", "REJECTED", "CANCELLED", "EXPIRED"] };
    default: return { ...base, status: p.status };
  }
}

/**
 * The Purchase Requests workspace: control-gate banner and KPI tiles over a tabbed
 * register with a request inspector. State lives in the URL, so every view is a
 * link and nothing here needs client JavaScript.
 *
 * Budget, approval and purchase-order state are three separate columns, each read
 * from the service that owns it; a source that cannot answer says so and is never
 * shown as a pass or as "not issued".
 */
export async function PurchaseRequestsWorkspace({ searchParams }: { searchParams: SearchParams }) {
  const session = decodeSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) {
    return <PanelEmptyState icon={ShieldAlert} tone="warning" label="No active session" hint="Sign in again to read purchase requests." />;
  }
  const p = parseParams(searchParams);
  const identity: Identity = { principalId: session.principalId, tenantId: session.tenantId, legalEntityId: session.legalEntityId };

  const summary = await getPurchaseRequestSummary(identity, { legalEntityId: p.entity });
  if (!summary.ok) {
    return <PanelEmptyState icon={CloudOff} tone="warning" label="Purchase requests unavailable" hint={summary.error.message} />;
  }

  return (
    <div className="space-y-5">
      <ControlGate />
      <KpiTiles s={summary.data} p={p} />
      <section aria-label="Purchase requests" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <Tabs p={p} s={summary.data} />
        <div className={p.request ? "grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_24rem]" : ""}>
          <div className="min-w-0">
            <Filters p={p} />
            <Body p={p} identity={identity} />
          </div>
          {p.request && <Inspector id={p.request} p={p} identity={identity} />}
        </div>
      </section>
    </div>
  );
}

async function Body({ p, identity }: { p: WorkspaceParams; identity: Identity }) {
  const page = await listPurchaseRequestsPage({
    identity, ...tabFilters(p, identity.principalId), includePoState: true, limit: PAGE_SIZE, offset: (p.page - 1) * PAGE_SIZE,
  });
  if (!page.ok) return <PanelEmptyState icon={CloudOff} tone="warning" label="Request register unavailable" hint={page.error.message} />;
  return (
    <>
      <RequestRows requests={page.data.requests} p={p} />
      <Pagination p={p} total={page.data.total} />
    </>
  );
}
