import { Skeleton } from "@/shared/ui/skeleton";

/** Holds the place of a list of meetings. Appears only when loading takes a while. */
export function MeetingsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Načítám"
      className="mx-auto w-full max-w-7xl animate-in px-4 py-8 delay-300 fill-mode-backwards fade-in sm:px-6"
    >
      <Skeleton className="h-9 w-48" />
      <div className="mt-8 divide-y rounded-xl border bg-card">
        {["a", "b", "c", "d"].map((key) => (
          <div key={key} className="flex gap-4 p-5">
            <Skeleton className="h-4 w-10" />
            <div className="flex-1">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="mt-3 h-4 w-4/5" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
