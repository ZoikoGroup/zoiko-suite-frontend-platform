import { Skeleton } from "@/components/ui";

const CARD = "rounded-[10px] border border-[#e3e8ef] bg-white dark:border-slate-800 dark:bg-slate-900";

/**
 * Route-level fallback for the Secret Vault, shaped like the page (header,
 * five 144px KPI cards, three 325px panels, the register beside the details
 * card) so the layout does not jump when the page arrives.
 */
export default function Loading() {
  return (
    <div className="@container" aria-busy="true" aria-label="Loading Secret Vault">
      <Skeleton className="h-[24px] w-64 rounded" />
      <div className="mt-[14px] flex items-start justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-[44px] w-64 rounded-lg" />
          <Skeleton className="h-4 w-[40rem] max-w-full rounded" />
        </div>
        <div className="hidden gap-[12px] @min-[64rem]:mt-[8px] @min-[64rem]:flex">
          <Skeleton className="h-[44px] w-[150px] rounded-lg" />
          <Skeleton className="h-[44px] w-[130px] rounded-lg" />
          <Skeleton className="h-[44px] w-[160px] rounded-lg" />
        </div>
      </div>
      <div className="mt-[22px] grid grid-cols-1 gap-[16px] @min-[40rem]:grid-cols-2 @min-[64rem]:grid-cols-3 @min-[90rem]:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className={`${CARD} h-[144px] space-y-3 p-[20px]`}>
            <Skeleton className="h-4 w-32 rounded" />
            <Skeleton className="h-9 w-20 rounded" />
            <Skeleton className="h-3 w-40 rounded" />
          </div>
        ))}
      </div>
      <div className="mt-[18px] grid grid-cols-1 gap-[16px] @min-[64rem]:grid-cols-2 @min-[90rem]:grid-cols-[minmax(0,516fr)_minmax(0,550fr)_minmax(0,568fr)]">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className={`${CARD} h-[325px] space-y-3 p-5`}>
            <Skeleton className="h-5 w-56 rounded" />
            <Skeleton className="h-3 w-72 max-w-full rounded" />
            <Skeleton className="h-[200px] w-full rounded-lg" />
          </div>
        ))}
      </div>
      <div className="mt-[18px] grid grid-cols-1 gap-[17px] @min-[90rem]:grid-cols-[minmax(0,1fr)_415px]">
        <div className={`${CARD} space-y-3 p-4 @min-[90rem]:h-[867px]`}>
          <Skeleton className="h-7 w-[34rem] max-w-full rounded" />
          <Skeleton className="h-11 w-full rounded-lg" />
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full rounded" />
          ))}
        </div>
        <div className={`${CARD} hidden space-y-3 p-5 @min-[90rem]:block @min-[90rem]:h-[867px]`}>
          <Skeleton className="h-5 w-40 rounded" />
          <Skeleton className="h-14 w-full rounded-lg" />
          {Array.from({ length: 11 }).map((_, i) => (
            <Skeleton key={i} className="h-6 w-full rounded" />
          ))}
        </div>
      </div>
    </div>
  );
}
