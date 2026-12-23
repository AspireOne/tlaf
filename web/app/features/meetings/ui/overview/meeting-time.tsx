import { useMemo } from "react";

import { toWeeks, type Week } from "@/features/meetings/lib/weeks";
import { formatDuration } from "@/shared/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

import type { components } from "@generated/api/schema";

const WEEKS = 8;
const WEEK = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric" });

/** How much time meetings take, week by week. */
export function MeetingTime({
  meetings,
}: {
  meetings: readonly components["schemas"]["MeetingListItem"][];
}) {
  const weeks = useMemo(() => toWeeks(meetings, WEEKS), [meetings]);
  const longestMs = Math.max(...weeks.map((week) => week.durationMs), 1);
  const current = weeks.at(-1);
  return (
    <Card className="sm:[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardDescription>Tento týden na schůzkách</CardDescription>
        <CardTitle className="text-2xl font-semibold">{describe(current)}</CardTitle>
      </CardHeader>
      <CardContent>
        <ol aria-label="Čas na schůzkách po týdnech" className="-mx-1 flex h-28 items-stretch">
          {weeks.map((week) => {
            const label = WEEK.format(week.monday);
            return (
              <li key={week.monday.getTime()} className="flex min-w-0 flex-1 flex-col">
                <Tooltip>
                  <TooltipTrigger
                    aria-label={`Týden od ${label}: ${describe(week)}`}
                    className="group/bar flex flex-1 flex-col justify-end rounded-md px-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span
                      aria-hidden
                      className={`mx-auto block w-full max-w-6 origin-bottom animate-grow-up rounded-t-sm transition-colors ${
                        week === current
                          ? "bg-primary"
                          : "bg-muted-foreground/35 group-hover/bar:bg-muted-foreground/60"
                      }`}
                      // An empty week still shows where it is.
                      style={{ height: `max(2px, ${(week.durationMs / longestMs) * 100}%)` }}
                    />
                  </TooltipTrigger>
                  <TooltipContent>
                    Od {label}: {describe(week)}
                  </TooltipContent>
                </Tooltip>
                <span
                  aria-hidden
                  className="border-t pt-1.5 text-center text-[0.6875rem] text-muted-foreground tabular-nums"
                >
                  {label.replaceAll(" ", "")}
                </span>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}

const describe = (week: Week | undefined) =>
  week == null || week.count === 0 ? "nic" : formatDuration(week.durationMs);
