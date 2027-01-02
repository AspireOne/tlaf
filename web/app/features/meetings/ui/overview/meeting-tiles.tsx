import { Link } from "@tanstack/react-router";
import { ArrowRightIcon } from "lucide-react";

import { meetingName } from "@/features/meetings/lib/meeting-name";
import { MeetingFacts } from "@/features/meetings/ui/meeting-facts";
import { MeetingLink } from "@/features/meetings/ui/meeting-link";
import { ShareStatus } from "@/features/meetings/ui/share-status";
import { StatusBadge } from "@/features/meetings/ui/status-badge";
import { TopicTags } from "@/features/meetings/ui/topic-tags";
import { formatDay, formatTime } from "@/shared/lib/format";
import { Card } from "@/shared/ui/card";

import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["MeetingListItem"];

/** Meetings in two columns. The way to all of them takes the place that is left, or a row. */
export function MeetingTiles({ meetings }: { meetings: readonly Meeting[] }) {
  return (
    <ul className="grid gap-4 lg:grid-cols-2">
      {meetings.map((meeting) => (
        <MeetingTile key={meeting.id} meeting={meeting} />
      ))}
      <li className="lg:odd:col-span-full">
        <Link
          to="/meetings"
          className="group/all flex h-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-input px-6 py-5 text-center text-sm transition-colors outline-none hover:border-link/30 hover:bg-link-soft/50 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span className="flex items-center gap-1.5 text-base font-semibold group-hover/all:text-link">
            Všechny schůzky
            <ArrowRightIcon className="size-4 transition-transform group-hover/all:translate-x-0.5" />
          </span>
          <span className="text-muted-foreground">
            Hledejte podle názvu, lidí i toho, co zaznělo.
          </span>
        </Link>
      </li>
    </ul>
  );
}

function MeetingTile({ meeting }: { meeting: Meeting }) {
  const { id, title, startedAt, status, overview, topics } = meeting;
  return (
    <li className="min-w-0">
      <Card
        interactive
        className="h-full gap-2.5 px-(--card-spacing) sm:[--card-spacing:--spacing(5)]"
      >
        <span className="flex items-center justify-between gap-3 text-muted-foreground">
          <span className="first-letter:uppercase">
            {formatDay(startedAt)} v {formatTime(startedAt)}
          </span>
          <span className="flex shrink-0 items-center gap-3">
            <StatusBadge status={status} />
            <ShareStatus meeting={meeting} />
          </span>
        </span>
        <span className="line-clamp-2 text-base font-semibold">
          <MeetingLink meetingId={id}>{meetingName(title)}</MeetingLink>
        </span>
        {overview != null && (
          <span className="line-clamp-2 text-pretty text-muted-foreground">{overview}</span>
        )}
        <TopicTags topics={topics} />
        <span className="mt-auto pt-1">
          <MeetingFacts meeting={meeting} />
        </span>
      </Card>
    </li>
  );
}
