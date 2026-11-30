import { Card, Skeleton } from "@/components/ui";

/**
 * Route-level fallback for Tasks & Approvals, shaped like the page — header,
 * four KPI cards, the queue with six rows and the details card beside it — so
 * the layout does not jump when the page arrives.
 */
export default function Loading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading Tasks & Approvals">
      <div className="mb-2">
        <Skeleton className="h-4 w-48 rounded" />
        <div className="mt-3 flex items-center justify-between gap-4">
          <Skeleton className="h-10 w-80 rounded-lg" />
          <Skeleton className="h-11 w-48 rounded-lg" />
        </div>
        <Skeleton className="mt-2 h-4 w-full max-w-md rounded" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="flex h-[7.25rem] items-center gap-4 p-4">
            <Skeleton className="h-13 w-13 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-32 rounded" />
              <Skeleton className="h-7 w-12 rounded" />
              <Skeleton className="h-3 w-24 rounded" />
            </div>
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Card className="space-y-3 p-4">
          <Skeleton className="h-9 w-96 max-w-full rounded-lg" />
          <Skeleton className="h-11 w-full rounded-lg" />
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </Card>
        <Card className="space-y-3 p-5">
          <Skeleton className="h-7 w-48 rounded" />
          <Skeleton className="h-16 w-full rounded-lg" />
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-6 w-full rounded" />
          ))}
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-11 w-full rounded-lg" />
        </Card>
      </div>
    </div>
  );
}
