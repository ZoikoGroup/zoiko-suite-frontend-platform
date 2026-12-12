import { Skeleton } from "@/components/ui";

const CARD = "rounded-[12px] border border-[#e6ebf3] bg-white dark:border-slate-800 dark:bg-slate-900";

/**
 * Route-level fallback for Exceptions, shaped like the page (header, five KPI
 * cards, the register beside the insights card, three charts) so the layout
 * does not jump when the page arrives.
 */
export default function Loading() {
  return (
    <div className="@container" aria-busy="true" aria-label="Loading Exceptions">
      <div className="@min-[67.5rem]:-mb-[10px] @min-[67.5rem]:-ml-[12px] @min-[67.5rem]:-mr-[13px] @min-[67.5rem]:-mt-[14px]">
        <div className="flex items-start justify-between gap-4 @min-[67.5rem]:h-[61px]">
          <div className="space-y-2">
            <Skeleton className="h-9 w-80 rounded-lg" />
            <Skeleton className="h-4 w-[34rem] max-w-full rounded" />
          </div>
          <Skeleton className="h-10 w-44 rounded-lg" />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 @min-[36rem]:grid-cols-2 @min-[52rem]:grid-cols-3 @min-[67.5rem]:mt-[14px] @min-[67.5rem]:grid-cols-5 @min-[67.5rem]:gap-[13px]">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className={`${CARD} flex h-[135px] gap-4 p-[14px]`}>
              <Skeleton className="h-[47px] w-[47px] rounded-[10px]" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-28 rounded" />
                <Skeleton className="h-7 w-12 rounded" />
                <Skeleton className="h-3 w-24 rounded" />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 @min-[67.5rem]:mt-[10px] @min-[67.5rem]:grid-cols-[minmax(0,863fr)_minmax(0,322fr)] @min-[67.5rem]:gap-x-[15px]">
          <div className={`${CARD} space-y-3 p-4 @min-[67.5rem]:h-[432px]`}>
            <Skeleton className="h-8 w-[28rem] max-w-full rounded-lg" />
            <Skeleton className="h-9 w-full rounded-lg" />
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-7 w-full rounded" />
            ))}
          </div>
          <div className={`${CARD} space-y-4 p-4 @min-[67.5rem]:mt-[59px] @min-[67.5rem]:h-[389px]`}>
            <Skeleton className="h-6 w-40 rounded" />
            <Skeleton className="mx-auto h-[132px] w-[132px] rounded-full" />
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-3 w-full rounded" />
            ))}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 @min-[48rem]:grid-cols-2 @min-[67.5rem]:mt-[13px] @min-[67.5rem]:grid-cols-[minmax(0,394fr)_minmax(0,370fr)_minmax(0,406fr)] @min-[67.5rem]:gap-[14px]">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className={`${CARD} h-[234px] space-y-3 p-4`}>
              <Skeleton className="h-6 w-44 rounded" />
              <Skeleton className="h-[150px] w-full rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
