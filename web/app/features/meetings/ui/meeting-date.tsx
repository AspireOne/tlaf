import { cn } from "cn";
import { ClockIcon, HourglassIcon } from "lucide-react";

import { formatDay, formatDuration, formatTime } from "@/shared/lib/format";

import type { components } from "@generated/api/schema";

const MONTH = new Intl.DateTimeFormat("cs-CZ", { month: "short" });

/** A leaf of a calendar. The day is also written out in `MeetingTimes`. */
export function CalendarLeaf({ instant }: { instant: string }) {
  const date = new Date(instant);
  return (
    <div
      aria-hidden
      className="w-14 shrink-0 overflow-hidden rounded-lg bg-card text-center font-heading shadow-xs ring-1 ring-foreground/10 sm:w-16 workspace:w-14"
    >
      <div className="bg-primary py-0.5 text-xs font-semibold text-primary-foreground">
        {MONTH.format(date)}
      </div>
      <div className="py-1 text-2xl font-bold tabular-nums sm:text-3xl workspace:text-2xl">
        {date.getDate()}
      </div>
    </div>
  );
}

/** When a meeting was, from when to when, and how long that is. */
export function MeetingTimes({
  meeting: { startedAt, durationMs, status },
  className,
}: {
  meeting: Pick<components["schemas"]["MeetingContent"], "startedAt" | "durationMs" | "status">;
  className?: string;
}) {
  const end = new Date(new Date(startedAt).getTime() + durationMs).toISOString();
  return (
    <p
      className={cn(
        "mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-muted-foreground workspace:mt-0.5 workspace:text-sm [&_svg]:size-4",
        className,
      )}
    >
      <span className="font-medium text-foreground first-letter:uppercase">
        {formatDay(startedAt)}
      </span>
      <span className="flex items-center gap-1.5 tabular-nums">
        <ClockIcon aria-hidden />
        {status === "recording"
          ? `od ${formatTime(startedAt)}`
          : `${formatTime(startedAt)}–${formatTime(end)}`}
      </span>
      <span className="flex items-center gap-1.5">
        <HourglassIcon aria-hidden />
        {formatDuration(durationMs)}
      </span>
    </p>
  );
}
