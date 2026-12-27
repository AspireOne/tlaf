import { ArrowRightIcon } from "lucide-react";

import { MeetingFacts } from "@/features/meetings/ui/meeting-facts";
import { MeetingLink } from "@/features/meetings/ui/meeting-link";
import { ShareStatus } from "@/features/meetings/ui/share-status";
import { UNTITLED } from "@/features/meetings/ui/title-field";
import { TopicTags } from "@/features/meetings/ui/topic-tags";
import { formatDay, formatTime } from "@/shared/lib/format";
import { Card } from "@/shared/ui/card";

import type { components } from "@generated/api/schema";

/** The notes people most likely came for. */
export function LatestNotes({ meeting }: { meeting: components["schemas"]["MeetingListItem"] }) {
  const { id, title, startedAt, overview } = meeting;
  return (
    <Card interactive className="gap-4 px-(--card-spacing)">
      <span className="flex items-start justify-between gap-3 text-sm text-muted-foreground">
        <span>
          Poslední zápis, {formatDay(startedAt)} v {formatTime(startedAt)}
        </span>
        <ShareStatus meetingId={id} share={meeting.share} />
      </span>
      <span className="max-w-[36ch] font-heading text-2xl leading-tight font-semibold text-balance sm:text-3xl">
        <MeetingLink meetingId={id}>{title ?? UNTITLED}</MeetingLink>
      </span>
      <span className="line-clamp-5 max-w-prose text-base leading-relaxed text-pretty">
        {overview}
      </span>
      <TopicTags topics={meeting.topics} />
      <span className="mt-1 flex flex-wrap items-center justify-between gap-4">
        <MeetingFacts meeting={meeting} />
        <span className="flex items-center gap-1.5 font-semibold text-link">
          Otevřít zápis
          <ArrowRightIcon className="size-4 transition-transform group-hover/card:translate-x-0.5" />
        </span>
      </span>
    </Card>
  );
}
