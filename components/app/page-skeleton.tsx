import { Skeleton } from "@/components/ui/skeleton";

/**
 * Loading screens for single-pane pages, used by their loading.tsx. Next
 * prefetches these, so a tap shows the destination's frame immediately
 * while the server fetches from Resend.
 */

/** Matches PageHeader + a stack of sheets (Domains, Settings). */
export function PageSkeleton({ title, rows = 3 }: { title: string; rows?: number }) {
  return (
    <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)]" aria-busy="true">
      <header className="flex shrink-0 flex-col gap-2 border-b bg-card px-4 pt-4 pb-3 lg:bg-transparent lg:px-6">
        <h1 className="font-heading text-2xl leading-none">{title}</h1>
        <Skeleton className="h-4 w-2/3 max-w-sm" />
      </header>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 p-4 lg:p-6">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}

/** Matches the compose screen: top bar plus the field sheet. */
export function ComposeSkeleton() {
  return (
    <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)]" aria-busy="true">
      <header className="flex h-(--topbar-h) shrink-0 items-center gap-2 border-b bg-card px-4 lg:bg-transparent lg:px-6">
        <Skeleton className="h-6 w-36" />
        <Skeleton className="ml-auto h-10 w-24 lg:h-8" />
      </header>
      <div className="mx-auto flex w-full max-w-3xl flex-col sm:p-4 lg:p-6">
        <div className="flex flex-col border-b bg-card sm:rounded-lg sm:border">
          {["w-1/2", "w-2/3", "w-3/5"].map((w) => (
            <div key={w} className="flex items-center gap-3 border-b px-4 py-4">
              <Skeleton className="h-4 w-12" />
              <Skeleton className={`h-4 ${w}`} />
            </div>
          ))}
          <div className="flex flex-col gap-2 px-4 py-4">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
      </div>
    </div>
  );
}
