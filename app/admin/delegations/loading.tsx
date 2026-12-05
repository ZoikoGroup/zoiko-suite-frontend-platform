import { Skeleton } from "@/components/ui";

const CARD = "rounded-[10px] border border-[#e3e8ef] bg-white dark:border-slate-800 dark:bg-slate-900";

/**
 * Route-level fallback for Delegated Authority, shaped like the page (header,
 * five 120px KPI cards, three 262px panels, the 758px register) so the layout
 * does not jump when the page arrives.
 */
export default function Loading() {
  return (
    <div className="@container" aria-busy="true" aria-label="Loading Delegated Authority">
      <Skeleton className="h-4 w-60 rounded" />
      <div className="mt-[14px] flex items-start justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-9 w-72 rounded-lg" />
          <Skeleton className="h-4 w-[38rem] max-w-full rounded" />
        </div>
        <div className="hidden gap-[10px] @min-[64rem]:flex">
          <Skeleton className="h-[38px] w-32 rounded-lg" />
          <Skeleton className="h-[38px] w-32 rounded-lg" />
          <Skeleton className="h-[38px] w-40 rounded-lg" />
        </div>
      </div>
      <div className="mt-[15px] grid grid-cols-1 gap-[14px] @min-[40rem]:grid-cols-2 @min-[64rem]:grid-cols-3 @min-[80rem]:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className={`${CARD} h-[120px] space-y-3 p-[15px]`}>
            <Skeleton className="h-8 w-40 rounded" />
            <Skeleton className="h-7 w-14 rounded" />
            <Skeleton className="h-3 w-44 rounded" />
          </div>
        ))}
      </div>
      <div className="mt-[16px] grid grid-cols-1 gap-[14px] @min-[64rem]:grid-cols-2 @min-[80rem]:grid-cols-[minmax(0,556fr)_minmax(0,424fr)_minmax(0,461fr)]">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className={`${CARD} h-[262px] space-y-3 p-4`}>
            <Skeleton className="h-5 w-56 rounded" />
            <Skeleton className="h-3 w-72 rounded" />
            <Skeleton className="h-[150px] w-full rounded-lg" />
          </div>
        ))}
      </div>
      <div className={`${CARD} mt-[17px] space-y-3 p-4 @min-[80rem]:h-[758px]`}>
        <Skeleton className="h-6 w-[36rem] max-w-full rounded" />
        <Skeleton className="h-9 w-full rounded-lg" />
        {Array.from({ length: 10 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full rounded" />
        ))}
      </div>
    </div>
  );
}
