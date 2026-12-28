import { Link } from "@tanstack/react-router";

import { meetingName } from "@/features/meetings/lib/meeting-name";
import { ProcessingSteps } from "@/features/meetings/ui/processing-steps";
import { SharedBy } from "@/features/meetings/ui/shared-by";
import { Waveform } from "@/features/meetings/ui/waveform";
import { formatTime } from "@/shared/lib/format";
import { Card } from "@/shared/ui/card";

import type { components } from "@generated/api/schema";

/** Meetings being recorded or processed right now. */
export function OngoingMeetings({
  meetings,
}: {
  meetings: readonly components["schemas"]["MeetingListItem"][];
}) {
  return (
    <section
      aria-label="Právě probíhá"
      className="grid animate-in gap-3 fade-in slide-in-from-top-2"
    >
      {meetings.map(({ id, title, status, startedAt, share, ownerName }) => (
        <Card key={id} interactive className="gap-0 py-0">
          <Link
            to="/meetings/$meetingId"
            params={{ meetingId: id }}
            className="group/ongoing flex flex-wrap items-center gap-x-4 gap-y-4 px-4 py-4 outline-none focus-visible:bg-link-soft sm:px-6"
          >
            <Waveform isRecording={status === "recording"} />
            <span className="min-w-0 flex-1 basis-48">
              <span className="block truncate text-base font-semibold transition-colors group-hover/ongoing:text-link">
                {meetingName(title)}
              </span>
              <span className="text-muted-foreground">Začalo v {formatTime(startedAt)}</span>
            </span>
            {share == null && <SharedBy ownerName={ownerName} />}
            <ProcessingSteps status={status} />
          </Link>
        </Card>
      ))}
    </section>
  );
}
