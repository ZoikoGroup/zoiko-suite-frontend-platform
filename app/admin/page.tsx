import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { currentSession } from "@/lib/authz-inbox";
import { WelcomeHero } from "@/components/admin/overview/executive/hero";
import { DecisionKpiCards, KpiSkeletons, ObligationKpiCards } from "@/components/admin/overview/executive/kpis";
import { ApprovalOutcomesCard, ChartSkeleton, GovernedActionsCard } from "@/components/admin/overview/executive/charts";
import { DomainStatusCard, MyWorkCard, PanelSkeleton, RecentActivityCard, workTabOf } from "@/components/admin/overview/executive/panels";
import {
  ACTION_RANGES,
  DEFAULT_ACTION_RANGE,
  DEFAULT_OUTCOME_RANGE,
  OUTCOME_RANGES,
  rangeOf,
  type Query,
} from "@/components/admin/overview/executive/model";

export const metadata: Metadata = {
  title: "Executive Dashboard | Zoiko Suite",
};

/**
 * Executive Dashboard — the console's first page, laid out on the user's
 * 1536-wide mock at 1:1 (hero 105px, KPI row 145px, charts 257px, bottom row
 * 284px), so on a 1536×941 screen it fills the view without scrolling. Every
 * figure is read live with the session's identity; a card whose service could
 * not be read says so instead of showing a number.
 */
export default async function ExecutiveDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await currentSession();
  if (!current) redirect("/login");

  const params = await searchParams;
  const one = (k: string) => {
    const v = params[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const actions = rangeOf(one("actions"), ACTION_RANGES, DEFAULT_ACTION_RANGE);
  const outcomes = rangeOf(one("outcomes"), OUTCOME_RANGES, DEFAULT_OUTCOME_RANGE);
  const work = workTabOf(one("work"));
  // Only non-default choices stay in the URL.
  const query: Query = {
    actions: actions === DEFAULT_ACTION_RANGE ? undefined : String(actions),
    outcomes: outcomes === DEFAULT_OUTCOME_RANGE ? undefined : String(outcomes),
    work: work === "all" ? undefined : work,
  };
  const firstName = current.session.name?.trim().split(/\s+/)[0] || "Administrator";

  return (
    // The mock's grid needs the mock's width, so it switches on the content
    // width (container query), not the window: 1080px+ is a 1536 window with
    // the sidebar open, or 1280 with it collapsed. Narrower, the cards pair up.
    // In the mock grid the page also takes back the shell's wider gutters
    // (mock: 22px left, 19px right, 13px top).
    <div className="@container">
      <div className="@min-[67.5rem]:-mb-4 @min-[67.5rem]:-ml-[14px] @min-[67.5rem]:-mr-[17px] @min-[67.5rem]:-mt-[15px]">
        <WelcomeHero name={firstName} />

        <div className="mt-3 grid grid-cols-1 gap-3 @min-[36rem]:grid-cols-2 @min-[67.5rem]:grid-cols-4">
          <Suspense fallback={<KpiSkeletons count={2} />}>
            <DecisionKpiCards />
          </Suspense>
          <Suspense fallback={<KpiSkeletons count={2} />}>
            <ObligationKpiCards />
          </Suspense>
        </div>

        <div className="mt-[14px] grid grid-cols-1 gap-3 @min-[67.5rem]:grid-cols-[minmax(0,714fr)_minmax(0,471fr)]">
          <Suspense fallback={<ChartSkeleton />}>
            <GovernedActionsCard days={actions} query={query} />
          </Suspense>
          <Suspense fallback={<ChartSkeleton />}>
            <ApprovalOutcomesCard days={outcomes} query={query} />
          </Suspense>
        </div>

        <div className="mt-[15px] grid grid-cols-1 gap-3 @min-[48rem]:grid-cols-2 @min-[67.5rem]:grid-cols-[minmax(0,423fr)_minmax(0,428fr)_minmax(0,321fr)] @min-[67.5rem]:gap-[13px]">
          <Suspense fallback={<PanelSkeleton />}>
            <DomainStatusCard />
          </Suspense>
          <Suspense fallback={<PanelSkeleton />}>
            <MyWorkCard tab={work} query={query} />
          </Suspense>
          <div className="min-w-0 @min-[48rem]:col-span-2 @min-[67.5rem]:col-span-1">
            <Suspense fallback={<PanelSkeleton />}>
              <RecentActivityCard />
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}
