import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Skeleton } from "@/components/ui";
import { PageHeader } from "@/components/admin/shared";
import { RaiseRequestForm, DecideRequestForm, PurchaseRequestLookup } from "@/components/admin/purchase-requests";
import { PurchaseRequestsWorkspace } from "@/components/admin/purchase-requests/workspace/PurchaseRequestsWorkspace";
import type { SearchParams } from "@/components/admin/purchase-requests/workspace/params";
import { DOMAINS } from "@/lib/constants";

export const metadata: Metadata = { title: "Purchase Requests | Zoiko Suite" };

const DOMAIN = DOMAINS.find((d) => d.key === "purchase-requests")!;

export default async function PurchaseRequestsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  // Re-key on the whole query so a changed view shows the skeleton instead of stale rows.
  const key = JSON.stringify(params);

  return (
    <div>
      <PageHeader
        title={DOMAIN.label}
        description="Create, review and route spend requests without bypassing budgets or approval authority."
        actions={
          <Link href="#new-request" className="inline-flex h-9 items-center rounded-lg bg-amber-500 px-4 text-sm font-medium text-white hover:bg-amber-600">
            New request
          </Link>
        }
      />

      <Suspense key={key} fallback={<WorkspaceSkeleton />}>
        <PurchaseRequestsWorkspace searchParams={params} />
      </Suspense>

      <Card id="new-request" className="mt-6">
        <CardHeader>
          <div>
            <CardTitle>Raise a purchase request</CardTitle>
            <CardDescription>
              A new request is raised as a draft and authorises nothing on its own: no order can be
              placed against it until somebody else approves it, and only then for this organisation
              and company.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <RaiseRequestForm />
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <div>
            <CardTitle>Submit, approve, reject or cancel a request</CardTitle>
            <CardDescription>
              One decision, either way, and it is final. A second decision is refused rather than
              applied, so who decided a request and when cannot be overwritten. Rejecting needs a
              reason: that reason is the record of why the spend was refused.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <DecideRequestForm />
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <div>
            <CardTitle>Look up a request</CardTitle>
            <CardDescription>Fetch one request by ID to read its decision trail.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <PurchaseRequestLookup
            label="Purchase request ID"
            hint="Paste a request ID from the register above, or from an order that was issued against it."
            buttonLabel="Look up"
          />
        </CardContent>
      </Card>

      <p className="mt-6 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
        Self-approval is refused: the same principal cannot decide its own request.
      </p>
    </div>
  );
}

function WorkspaceSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true">
      <Skeleton className="h-10 w-full rounded-lg" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
      </div>
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}
