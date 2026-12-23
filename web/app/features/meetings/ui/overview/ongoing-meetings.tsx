import { Link } from "@tanstack/react-router";

import { ProcessingSteps } from "@/features/meetings/ui/processing-steps";
import { UNTITLED } from "@/features/meetings/ui/title-field";
import { formatTime } from "@/shared/lib/format";

import type { components } from "@generated/api/schema";

/** Meetings being recorded or processed right now. */
export function OngoingMeetings({
  meetings,
}: {
  meetings: readonly components["schemas"]["MeetingListItem"][];
}) {
  return (
    <section aria-label="Právě probíhá" className="grid gap-3">
      {meetings.map(({ id, title, status, startedAt }) => (
        <Link
          key={id}
          to="/meetings/$meetingId"
          params={{ meetingId: id }}
          className="flex animate-in flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-xl border bg-card px-4 py-4 transition-colors outline-none fade-in slide-in-from-top-2 hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50 sm:px-5"
        >
          <span className="min-w-0">
            <span className="block truncate font-medium">{title ?? UNTITLED}</span>
            <span className="text-sm text-muted-foreground">Začalo v {formatTime(startedAt)}</span>
          </span>
          <ProcessingSteps status={status} />
        </Link>
      ))}
    </section>
  );
}
