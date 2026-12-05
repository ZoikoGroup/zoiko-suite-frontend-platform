import { Skeleton } from "@/components/ui";

const CARD = "rounded-[10px] border border-[#e3e8ef] bg-white dark:border-slate-800 dark:bg-slate-900";

/**
 * Route-level fallback for Tenants & Entities, shaped like the page (header,
 * five 135px KPI cards, three 258px panels, the 534px register) so the layout
 * does not jump when the page arrives.
 */
export default function Loading() {
  return (
    <div className="@container" aria-busy="true" aria-label="Loading Tenants & Entities">
      <Skeleton className="h-[22px] w-60 rounded" />
      <div className="mt-[8px] flex items-start justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-[38px] w-72 rounded-lg" />
          <Skeleton className="h-4 w-[34rem] max-w-full rounded" />
        </div>
        <div className="hidden gap-[10px] @min-[64rem]:mt-[12px] @min-[64rem]:flex">
          <Skeleton className="h-[38px] w-[94px] rounded-lg" />
          <Skeleton className="h-[38px] w-[91px] rounded-lg" />
          <Skeleton className="h-[38px] w-[184px] rounded-lg" />
        </div>
      </div>
      <div className="mt-[17px] grid grid-cols-1 gap-[14px] @min-[40rem]:grid-cols-2 @min-[64rem]:grid-cols-3 @min-[80rem]:grid-cols-5 @min-[80rem]:gap-[12px]">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className={`${CARD} h-[135px] space-y-3 p-[16px]`}>
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-7 w-14 rounded" />
            <Skeleton className="h-3 w-40 rounded" />
          </div>
        ))}
      </div>
      <div className="mt-[15px] grid grid-cols-1 gap-[14px] @min-[64rem]:grid-cols-2 @min-[80rem]:grid-cols-[minmax(0,521fr)_minmax(0,525fr)_minmax(0,380fr)]">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className={`${CARD} h-[258px] space-y-3 p-4`}>
            <Skeleton className="h-5 w-56 rounded" />
            <Skeleton className="h-3 w-72 max-w-full rounded" />
            <Skeleton className="h-[150px] w-full rounded-lg" />
          </div>
        ))}
      </div>
      <div className={`${CARD} mt-[15px] space-y-3 p-4 @min-[80rem]:h-[534px]`}>
        <Skeleton className="h-6 w-[30rem] max-w-full rounded" />
        <Skeleton className="h-9 w-full rounded-lg" />
        {Array.from({ length: 7 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-full rounded" />
        ))}
      </div>
    </div>
  );
}
