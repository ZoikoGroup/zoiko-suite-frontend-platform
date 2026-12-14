import { Card, Skeleton } from "@/components/ui";

/**
 * Route-level fallback for the Obligations console, shaped like the page —
 * header, five KPI cards, the two panels with the details card beside them, and
 * the register — so the layout does not jump when the page arrives.
 */
export default function Loading() {
  return (
    <div className="space-y-3">
      <div className="mb-1">
        <Skeleton className="h-4 w-56 rounded" />
        <div className="mt-3 flex items-center justify-between gap-4">
          <Skeleton className="h-9 w-80 rounded-lg" />
          <div className="flex gap-3">
            <Skeleton className="h-11 w-28 rounded-lg" />
            <Skeleton className="h-11 w-44 rounded-lg" />
          </div>
        </div>
        <Skeleton className="mt-2 h-4 w-full max-w-xl rounded" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Card key={i} className="h-[7.6rem] p-3.5">
            <Skeleton className="h-10 w-10 rounded-xl" />
            <Skeleton className="mt-3 h-6 w-20 rounded" />
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[0.92fr_1fr]">
            <Card className="h-72 p-4"><Skeleton className="h-full w-full rounded-lg" /></Card>
            <Card className="h-72 p-4"><Skeleton className="h-full w-full rounded-lg" /></Card>
          </div>
          <Card className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-11 w-full rounded-lg" />
            ))}
          </Card>
        </div>
        <Card className="hidden h-[40rem] p-4 xl:block"><Skeleton className="h-full w-full rounded-lg" /></Card>
      </div>
    </div>
  );
}
