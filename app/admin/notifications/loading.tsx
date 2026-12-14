import { Skeleton } from "@/components/ui";

const CARD = "rounded-[12px] border border-[#e4e9f0] bg-white dark:border-slate-800 dark:bg-slate-900";

/**
 * Route-level fallback for Notifications & Communications, shaped like the
 * page (header, five 127px KPI cards, the 1102px inbox beside the 822px
 * details and 309px health cards) so the layout does not jump.
 */
export default function Loading() {
  return (
    <div className="@container" aria-busy="true" aria-label="Loading Notifications & Communications">
      <Skeleton className="h-4 w-64 rounded" />
      <div className="mt-[15px] flex items-start justify-between gap-4">
        <div className="space-y-3">
          <Skeleton className="h-10 w-[30rem] max-w-full rounded-lg" />
          <Skeleton className="h-4 w-[44rem] max-w-full rounded" />
        </div>
        <div className="hidden gap-[12px] @min-[64rem]:mt-[15px] @min-[64rem]:flex">
          <Skeleton className="h-[44px] w-[152px] rounded-lg" />
          <Skeleton className="h-[44px] w-[207px] rounded-lg" />
          <Skeleton className="h-[44px] w-[170px] rounded-lg" />
        </div>
      </div>
      <div className="mt-[22px] grid grid-cols-1 gap-[18px] @min-[40rem]:grid-cols-2 @min-[64rem]:grid-cols-3 @min-[80rem]:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className={`${CARD} flex h-[127px] gap-[17px] px-[20px] pt-[20px]`}>
            <Skeleton className="h-[46px] w-[46px] rounded-[10px]" />
            <div className="space-y-3">
              <Skeleton className="h-4 w-28 rounded" />
              <Skeleton className="h-8 w-12 rounded" />
              <Skeleton className="h-3 w-40 rounded" />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-[20px] grid grid-cols-1 gap-[18px] @min-[80rem]:grid-cols-[minmax(0,1111fr)_minmax(0,537fr)]">
        <div className={`${CARD} space-y-4 p-5 @min-[80rem]:h-[1102px]`}>
          <Skeleton className="h-7 w-72 rounded" />
          <Skeleton className="h-8 w-full rounded" />
          <Skeleton className="h-11 w-full rounded-lg" />
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-[92px] w-full rounded-lg" />
          ))}
        </div>
        <div className="space-y-[19px]">
          <div className={`${CARD} space-y-4 p-5 @min-[80rem]:h-[822px]`}>
            <Skeleton className="h-7 w-56 rounded" />
            <Skeleton className="h-12 w-full rounded" />
            <Skeleton className="h-24 w-full rounded-lg" />
            <Skeleton className="h-64 w-full rounded-lg" />
          </div>
          <div className={`${CARD} space-y-3 p-5 @min-[80rem]:h-[309px]`}>
            <Skeleton className="h-6 w-56 rounded" />
            <Skeleton className="h-40 w-full rounded" />
          </div>
        </div>
      </div>
    </div>
  );
}
