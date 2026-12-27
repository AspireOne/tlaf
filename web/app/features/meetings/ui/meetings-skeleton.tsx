import { Card } from "@/shared/ui/card";
import { Page } from "@/shared/ui/page";
import { Skeleton } from "@/shared/ui/skeleton";

/** Holds the place of a list of meetings. Appears only when loading takes a while. */
export function MeetingsSkeleton() {
  return (
    <Page
      role="status"
      aria-label="Načítám"
      className="animate-in delay-300 fill-mode-backwards fade-in"
    >
      <Skeleton className="h-10 w-64" />
      <div className="flex flex-col gap-3">
        {["a", "b", "c", "d"].map((key) => (
          <Card key={key} className="flex-row gap-6 px-6">
            <Skeleton className="h-4 w-10" />
            <div className="flex-1">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="mt-3 h-4 w-4/5" />
            </div>
          </Card>
        ))}
      </div>
    </Page>
  );
}
