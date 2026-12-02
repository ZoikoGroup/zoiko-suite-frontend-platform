import { Card, Skeleton } from "@/components/ui";

/** Matches the real page's shape: header, five figures, three panels, then the register. */
export default function Loading() {
  return (
    <div className="space-y-5" aria-busy="true">
      <div className="mb-7 space-y-3">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-4 w-full max-w-2xl" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-72 rounded-xl" />
        ))}
      </div>

      <Card className="p-5">
        <Skeleton className="mb-4 h-9 w-full" />
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="mb-2 h-10 w-full" />
        ))}
      </Card>
    </div>
  );
}
