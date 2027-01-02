import { cn } from "cn";
import { ArrowRightIcon } from "lucide-react";

import { meetingName } from "@/features/meetings/lib/meeting-name";
import { MeetingFacts } from "@/features/meetings/ui/meeting-facts";
import { MeetingLink } from "@/features/meetings/ui/meeting-link";
import { ShareStatus } from "@/features/meetings/ui/share-status";
import { TopicTags } from "@/features/meetings/ui/topic-tags";
import { formatDay, formatTime } from "@/shared/lib/format";
import { Card } from "@/shared/ui/card";

import { Highlights } from "./highlights";

import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["MeetingListItem"];

/** The notes people most likely came for, with what came out of the meeting beside them. */
export function LatestNotes({ meeting }: { meeting: Meeting }) {
  const { id, title, startedAt, overview, topics } = meeting;
  const highlights = highlightsOf(meeting);
  return (
    <Card
      interactive
      className={cn(
        "gap-6 px-(--card-spacing) lg:gap-10",
        highlights != null && "lg:grid lg:grid-cols-[minmax(0,1fr)_24rem]",
      )}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <span className="flex items-start justify-between gap-3 text-sm text-muted-foreground">
          <span>
            Poslední zápis, {formatDay(startedAt)} v {formatTime(startedAt)}
          </span>
          <ShareStatus meeting={meeting} />
        </span>
        <span className="max-w-[36ch] font-heading text-2xl leading-tight font-semibold text-balance sm:text-3xl">
          <MeetingLink meetingId={id}>{meetingName(title)}</MeetingLink>
        </span>
        <span className="line-clamp-5 max-w-prose text-base leading-relaxed text-pretty text-prose">
          {overview}
        </span>
        {highlights !== "topics" && <TopicTags topics={topics} />}
        <span className="mt-auto flex flex-wrap items-center justify-between gap-4 pt-1">
          <MeetingFacts meeting={meeting} />
          <span className="flex items-center gap-1.5 font-semibold text-link">
            Otevřít zápis
            <ArrowRightIcon className="size-4 transition-transform group-hover/card:translate-x-0.5" />
          </span>
        </span>
      </div>
      {highlights != null && <Highlights meeting={meeting} kind={highlights} />}
    </Card>
  );
}

/** What there is to show beside the notes: open tasks, or else what the meeting was about. */
function highlightsOf({ openActionItems, topics }: Meeting): "tasks" | "topics" | null {
  if (openActionItems > 0) return "tasks";
  return topics.length > 0 ? "topics" : null;
}
