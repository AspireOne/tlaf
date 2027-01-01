import { cn } from "cn";

import { Card, CardContent } from "@/shared/ui/card";
import { Loading } from "@/shared/ui/loading";
import { Page } from "@/shared/ui/page";
import { Skeleton } from "@/shared/ui/skeleton";

const LINE_WIDTHS = ["w-11/12", "w-full", "w-4/5", "w-2/3", "w-full", "w-5/6", "w-1/2"];

/** Holds the place of a meeting with its notes and transcript, as `MeetingView` lays them out. */
export function MeetingSkeleton() {
  return (
    <Loading>
      <Page size="wide" data-workspace className="workspace:gap-4 workspace:py-4">
        <div className="flex items-center gap-4 sm:gap-5">
          <Skeleton className="h-16 w-14 shrink-0 sm:w-16 workspace:h-15 workspace:w-14" />
          <div className="flex-1">
            <Skeleton className="h-10 w-3/5 workspace:h-8" />
            <Skeleton className="mt-2.5 h-5 w-2/5" />
          </div>
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-2 workspace:gap-4">
          <TextPanel />
          <TextPanel className="max-lg:hidden" />
        </div>
      </Page>
    </Loading>
  );
}

function TextPanel({ className }: { className?: string }) {
  return (
    <Card className={className}>
      <CardContent className="flex flex-col gap-4">
        <Skeleton className="mb-2 h-6 w-24" />
        {LINE_WIDTHS.map((width, index) => (
          // oxlint-disable-next-line react/no-array-index-key -- The lines never change.
          <Skeleton key={index} className={cn("h-4", width)} />
        ))}
      </CardContent>
    </Card>
  );
}
